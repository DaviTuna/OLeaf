// OLeaf ScreenCaptureKit audio bridge. Compiled by the developer on macOS;
// the installed app never downloads a compiler, a driver, or helper code.
import Foundation
import AppKit
import ScreenCaptureKit
import CoreMedia
import AudioToolbox
import Darwin

func status(_ value: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: value) else { return }
    try? FileHandle.standardError.write(contentsOf: data + Data([10]))
}

func fail(_ message: String) -> Never {
    status(["type": "error", "message": message])
    exit(1)
}

struct Route: Decodable {
    let mode: String
    let apps: [String]
    let ownerPid: Int32
    let windowId: UInt32?

    func excludes(_ bundle: String) -> Bool {
        apps.contains { bundle == $0 || bundle.hasPrefix($0 + ".") }
    }

    static func decode(_ data: Data) throws -> Route {
        let route = try JSONDecoder().decode(Route.self, from: data)
        guard ["all", "include", "exclude", "window"].contains(route.mode),
              route.ownerPid > 0, route.apps.count <= 256 else {
            throw NSError(domain: "OLeafAudio", code: 1, userInfo: [NSLocalizedDescriptionKey: "Seleção de áudio inválida."])
        }
        if route.mode == "window" {
            guard let id = route.windowId, id > 0 else {
                throw NSError(domain: "OLeafAudio", code: 2, userInfo: [NSLocalizedDescriptionKey: "Selecione uma janela disponível."])
            }
        }
        if route.mode == "include" || route.mode == "exclude" {
            guard !route.apps.isEmpty, route.apps.allSatisfy({ name in
                name.utf8.count <= 240 && !name.lowercased().hasSuffix(".exe") &&
                name.range(of: "^[A-Za-z0-9_-]+(?:\\.[A-Za-z0-9_-]+)+$", options: .regularExpression) != nil &&
                name.rangeOfCharacter(from: .whitespacesAndNewlines) == nil
            }) else {
                throw NSError(domain: "OLeafAudio", code: 3, userInfo: [NSLocalizedDescriptionKey: "Escolha aplicativos disponíveis no Mac."])
            }
        }
        return route
    }
}

@MainActor final class Recorder: NSObject, SCStreamOutput, SCStreamDelegate {
    private var stream: SCStream?
    private var windowWatch: Task<Void, Never>?
    private let queue = DispatchQueue(label: "oleaf.audio.pcm", qos: .userInitiated)

    func start(_ route: Route) async throws {
        let content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: false)
        guard let display = content.displays.first else {
            throw NSError(domain: "OLeafAudio", code: 4, userInfo: [NSLocalizedDescriptionKey: "Não há uma tela disponível para capturar áudio."])
        }
        let ownerBundle = NSRunningApplication(processIdentifier: route.ownerPid)?.bundleIdentifier
        let isOwner: (SCRunningApplication) -> Bool = { application in
            application.processID == route.ownerPid || application.processID == getpid() ||
            (ownerBundle.map { bundle in application.bundleIdentifier == bundle || application.bundleIdentifier.hasPrefix(bundle + ".") } ?? false)
        }
        let candidates = content.applications.filter { !isOwner($0) }
        let selected = candidates.filter { route.apps.contains($0.bundleIdentifier) }
        let filter: SCContentFilter
        if route.mode == "window" {
            guard let window = content.windows.first(where: { $0.windowID == route.windowId }),
                  let application = window.owningApplication, !isOwner(application) else {
                throw NSError(domain: "OLeafAudio", code: 5, userInfo: [NSLocalizedDescriptionKey: "A janela escolhida não está disponível para capturar seu áudio."])
            }
            // Filtering by the owning application includes its audio, never all
            // system audio. The exact window remains monitored below.
            filter = SCContentFilter(display: display, including: [application], exceptingWindows: [])
        } else if route.mode == "include" {
            guard !selected.isEmpty else {
                throw NSError(domain: "OLeafAudio", code: 6, userInfo: [NSLocalizedDescriptionKey: "Os aplicativos escolhidos não estão disponíveis."])
            }
            filter = SCContentFilter(display: display, including: selected, exceptingWindows: [])
        } else if route.mode == "exclude" {
            // A denylist of live process instances cannot exclude an app that
            // starts later. An explicit allowlist keeps every new process mute
            // until it has been checked against the excluded bundle identities.
            let allowed = candidates.filter { !route.excludes($0.bundleIdentifier) }
            guard !allowed.isEmpty else {
                throw NSError(domain: "OLeafAudio", code: 7, userInfo: [NSLocalizedDescriptionKey: "Não há aplicativos permitidos para capturar áudio. Abra o aplicativo desejado ou altere o filtro."])
            }
            filter = SCContentFilter(display: display, including: allowed, exceptingWindows: [])
        } else {
            let excluded = content.applications.filter { isOwner($0) }
            filter = SCContentFilter(display: display, excludingApplications: excluded, exceptingWindows: [])
        }
        let configuration = SCStreamConfiguration()
        // Image capture is handled by Electron. This stream only consumes audio.
        configuration.width = 2
        configuration.height = 2
        configuration.minimumFrameInterval = CMTime(value: 1, timescale: 1)
        configuration.queueDepth = 3
        configuration.capturesAudio = true
        configuration.excludesCurrentProcessAudio = true
        configuration.sampleRate = 48_000
        configuration.channelCount = 2
        let capture = SCStream(filter: filter, configuration: configuration, delegate: self)
        try capture.addStreamOutput(self, type: .audio, sampleHandlerQueue: queue)
        stream = capture
        try await capture.startCapture()
        status(["type": "ready", "sampleRate": 48_000, "channels": 2])
        if route.mode == "window" || route.mode == "exclude" {
            let selectedOwner = content.windows.first(where: { $0.windowID == route.windowId })?.owningApplication?.processID
            windowWatch = Task {
                var signature = content.applications.map { "\($0.processID):\($0.bundleIdentifier)" }.sorted()
                while !Task.isCancelled {
                    do {
                        try await Task.sleep(nanoseconds: 2_000_000_000)
                        let current = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: false)
                        if route.mode == "window", !current.windows.contains(where: {
                            $0.windowID == route.windowId && $0.owningApplication?.processID == selectedOwner
                        }) {
                            fail("A janela escolhida foi encerrada. Selecione outra fonte.")
                        }
                        if route.mode == "exclude" {
                            let nextSignature = current.applications.map { "\($0.processID):\($0.bundleIdentifier)" }.sorted()
                            if nextSignature != signature {
                                guard let currentDisplay = current.displays.first(where: { $0.displayID == display.displayID }) else {
                                    fail("A tela de áudio não está mais disponível.")
                                }
                                let allowed = current.applications.filter { !isOwner($0) && !route.excludes($0.bundleIdentifier) }
                                guard !allowed.isEmpty else { fail("Não há mais aplicativos permitidos para capturar áudio.") }
                                try await capture.updateContentFilter(SCContentFilter(display: currentDisplay, including: allowed, exceptingWindows: []))
                                signature = nextSignature
                            }
                        }
                    } catch {
                        if !Task.isCancelled { fail("Não foi possível verificar a janela de áudio: \(error.localizedDescription)") }
                        return
                    }
                }
            }
        }
    }

    func stop() async {
        windowWatch?.cancel()
        try? await stream?.stopCapture()
        stream = nil
    }

    nonisolated func stream(_ stream: SCStream, didStopWithError error: Error) {
        fail("A captura de áudio do Mac foi interrompida: \(error.localizedDescription)")
    }

    nonisolated func stream(_ stream: SCStream, didOutputSampleBuffer sample: CMSampleBuffer, of type: SCStreamOutputType) {
        guard type == .audio, sample.isValid, let description = sample.formatDescription,
              let format = CMAudioFormatDescriptionGetStreamBasicDescription(description) else { return }
        let asbd = format.pointee
        guard asbd.mFormatID == kAudioFormatLinearPCM, asbd.mSampleRate == 48_000,
              asbd.mChannelsPerFrame == 2, asbd.mBitsPerChannel == 32,
              asbd.mFormatFlags & kAudioFormatFlagIsFloat != 0,
              asbd.mFormatFlags & kAudioFormatFlagIsBigEndian == 0 else {
            fail("O macOS retornou um formato de áudio incompatível.")
        }
        let frames = CMSampleBufferGetNumSamples(sample)
        guard frames > 0, frames <= 48_000 else { return }
        var required = 0
        _ = CMSampleBufferGetAudioBufferListWithRetainedBlockBuffer(sample,
            bufferListSizeNeededOut: &required, bufferListOut: nil, bufferListSize: 0,
            blockBufferAllocator: nil, blockBufferMemoryAllocator: nil, flags: 0, blockBufferOut: nil)
        guard required >= MemoryLayout<AudioBufferList>.size, required < 4096 else { fail("Buffer de áudio inválido.") }
        let memory = UnsafeMutableRawPointer.allocate(byteCount: required, alignment: MemoryLayout<AudioBufferList>.alignment)
        defer { memory.deallocate() }
        let list = memory.bindMemory(to: AudioBufferList.self, capacity: 1)
        var retained: CMBlockBuffer?
        guard CMSampleBufferGetAudioBufferListWithRetainedBlockBuffer(sample,
            bufferListSizeNeededOut: nil, bufferListOut: list, bufferListSize: required,
            blockBufferAllocator: nil, blockBufferMemoryAllocator: nil,
            flags: UInt32(kCMSampleBufferFlag_AudioBufferList_Assure16ByteAlignment), blockBufferOut: &retained) == noErr else {
            fail("Não foi possível ler o áudio do aplicativo.")
        }
        let buffers = UnsafeMutableAudioBufferListPointer(list)
        let pcm: Data
        if buffers.count == 1, buffers[0].mNumberChannels == 2,
           let bytes = buffers[0].mData, Int(buffers[0].mDataByteSize) >= frames * 8 {
            pcm = Data(bytes: bytes, count: frames * 8)
        } else if buffers.count == 2, buffers.allSatisfy({ $0.mNumberChannels == 1 && $0.mData != nil && Int($0.mDataByteSize) >= frames * 4 }) {
            let left = buffers[0].mData!.assumingMemoryBound(to: Float.self)
            let right = buffers[1].mData!.assumingMemoryBound(to: Float.self)
            var interleaved = [Float](repeating: 0, count: frames * 2)
            for index in 0..<frames { interleaved[index * 2] = left[index]; interleaved[index * 2 + 1] = right[index] }
            pcm = interleaved.withUnsafeBytes { Data($0) }
        } else { fail("O macOS retornou canais de áudio incompatíveis.") }
        do { try FileHandle.standardOutput.write(contentsOf: pcm) }
        catch { exit(0) } // The owning app closed its pipe.
        withExtendedLifetime(retained) {}
    }
}

@main @MainActor struct OLeafAudio {
    static var recorder: Recorder?
    static func main() async {
        signal(SIGPIPE, SIG_IGN)
        let arguments = CommandLine.arguments
        if arguments.dropFirst().first == "--self-test" {
            let valid = #"{"mode":"window","apps":[],"ownerPid":42,"windowId":123}"#
            let invalid = [#"{"mode":"window","apps":[],"ownerPid":42,"windowId":0}"#,
                           #"{"mode":"all","apps":[],"ownerPid":0}"#,
                           #"{"mode":"include","apps":["music.exe"],"ownerPid":42}"#,
                           #"{"mode":"include","apps":[],"ownerPid":42}"#]
            guard (try? Route.decode(Data(valid.utf8)))?.windowId == 123,
                  invalid.allSatisfy({ (try? Route.decode(Data($0.utf8))) == nil }) else { fail("Audio route self-test failed.") }
            let exclusion = try? Route.decode(Data(#"{"mode":"exclude","apps":["com.apple.Music"],"ownerPid":42}"#.utf8))
            guard exclusion?.excludes("com.apple.Music") == true,
                  exclusion?.excludes("com.apple.Music.helper") == true,
                  exclusion?.excludes("com.example.Player") == false else { fail("Audio exclusion self-test failed.") }
            print("macOS audio route self-test: 8 passed")
            return
        }
        do {
            if arguments.dropFirst().first == "list" {
                let owner = arguments.count > 2 ? Int32(arguments[2]) ?? 0 : 0
                let content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: false)
                let apps = content.applications.filter { $0.processID != owner && !$0.bundleIdentifier.isEmpty }
                var seen = Set<String>()
                let items = apps.filter { seen.insert($0.bundleIdentifier).inserted }.map {
                    ["name": $0.bundleIdentifier, "label": $0.applicationName, "playing": false] as [String: Any]
                }
                let data = try JSONSerialization.data(withJSONObject: ["supported": true, "apps": items])
                try FileHandle.standardOutput.write(contentsOf: data)
                return
            }
            guard arguments.dropFirst().first == "stream", let line = readLine(), line.utf8.count <= 65_536 else { fail("Solicitação de áudio inválida.") }
            let route = try Route.decode(Data(line.utf8))
            let capture = Recorder()
            recorder = capture
            try await capture.start(route)
            await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
                DispatchQueue.global(qos: .utility).async {
                    while let command = readLine() { if command == "stop" { break } }
                    Task { await capture.stop(); continuation.resume() }
                }
            }
            recorder = nil
        } catch {
            fail("Não foi possível iniciar o áudio. Autorize a gravação de tela e áudio do OLeaf nos ajustes do macOS. \(error.localizedDescription)")
        }
    }
}
