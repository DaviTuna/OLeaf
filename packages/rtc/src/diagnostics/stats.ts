import {
  classifySelectedConnectionPath,
  resolveSelectedCandidatePair,
  type NetworkInterfaceDescriptor,
  type SelectedConnectionPath,
  type StatsReportLike,
} from "../connection-path";

type RtpCounterSample = {
  bytes?: number; timestamp: number; frames?: number; processingTime?: number;
  packets?: number; packetSendDelay?: number; packetsLost?: number;
  jitterBufferDelay?: number; jitterBufferEmittedCount?: number; framesReceived?:number;
};
export type OutboundBytesSample = Map<string, RtpCounterSample>;
export type VideoStreamStats = {
  direction: "inbound" | "outbound";
  trackIdentifier?: string;
  codec?: string;
  implementation?: string;
  powerEfficient?: boolean;
  width?: number;
  height?: number;
  fps?: number;
  bitrateKbps?: number;
  frames?: number;
  framesDropped?: number;
  freezeCount?: number;
  qualityLimitationReason?: string;
  sampledAt?: number;
  sampleDurationMs?: number;
  measuredFps?: number;
  sourceWidth?: number;
  sourceHeight?: number;
  sourceFps?: number;
  encodeTimeMs?: number;
  decodeTimeMs?: number;
  jitterBufferDelayMs?: number;
  packetSendDelayMs?: number;
  intervalPacketsLost?: number;
  intervalPacketLossPercent?: number;
  framesReceivedDelta?:number;
  active?:boolean;
};

const finite = (value: unknown): number | undefined => typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const delta = (now: number | undefined, before: number | undefined) =>
  now !== undefined && before !== undefined && now >= before ? now - before : undefined;
const averageMs = (duration: number | undefined, count: number | undefined) =>
  duration !== undefined && count !== undefined && count > 0 ? Math.round(duration * 1000 / count * 100) / 100 : undefined;

export type PeerStatsSummary = {
  roundTripTimeMs?: number;
  packetsLost?: number;
  packetLossPercent?: number;
  jitterMs?: number;
  outboundBitrateKbps?: number;
  outboundSample?: OutboundBytesSample;
  videoStreams: VideoStreamStats[];
  selectedConnectionPath: SelectedConnectionPath;
};

export function summarizePeerStats(
  reports: StatsReportLike,
  previousOutbound: OutboundBytesSample | undefined,
  networkInterfaces: readonly NetworkInterfaceDescriptor[],
): PeerStatsSummary {
  const selectedPair = resolveSelectedCandidatePair(reports);
  let packetsLost: number | undefined;
  let packetsReceived = 0;
  let jitterMs: number | undefined;
  let outboundBitrateKbps: number | undefined;
  const outboundSample: OutboundBytesSample = new Map();
  const videoStreams: VideoStreamStats[] = [];
  reports.forEach((report) => {
    const rtcReport = report as typeof report & {
      isRemote?: boolean;
      packetsLost?: number;
      packetsReceived?: number;
      jitter?: number;
      kind?: string;
      bytesSent?: number;
      timestamp?: number;
    };
    if (rtcReport.type === "inbound-rtp" && !rtcReport.isRemote) {
      if (typeof rtcReport.packetsLost === "number") packetsLost = (packetsLost ?? 0) + rtcReport.packetsLost;
      if (typeof rtcReport.packetsReceived === "number") packetsReceived += rtcReport.packetsReceived;
      if (typeof rtcReport.jitter === "number") jitterMs = Math.max(jitterMs ?? 0, Math.round(rtcReport.jitter * 1000));
    }
    if (rtcReport.kind !== "video" || !["outbound-rtp", "inbound-rtp"].includes(rtcReport.type)) return;
    const r = report as unknown as RTCOutboundRtpStreamStats & RTCInboundRtpStreamStats & {
      encoderImplementation?: string; decoderImplementation?: string;
      powerEfficientEncoder?: boolean; powerEfficientDecoder?: boolean;
      active?:boolean;
    };
    const outbound = rtcReport.type === "outbound-rtp";
    const bytes = outbound ? r.bytesSent : r.bytesReceived;
    const source = r.mediaSourceId ? reports.get(r.mediaSourceId) as { trackIdentifier?: string; width?:number; height?:number; framesPerSecond?:number } | undefined : undefined;
    const codec = r.codecId ? reports.get(r.codecId) as { mimeType?: string } | undefined : undefined;
    let bitrateKbps: number | undefined;
    const current: RtpCounterSample = {
      timestamp:r.timestamp, bytes:finite(bytes), frames:finite(outbound?r.framesEncoded:r.framesDecoded),
      processingTime:finite(outbound?r.totalEncodeTime:r.totalDecodeTime),
      packets:finite(outbound?r.packetsSent:r.packetsReceived), packetSendDelay:finite(r.totalPacketSendDelay),
      packetsLost:finite(r.packetsLost), jitterBufferDelay:finite(r.jitterBufferDelay),
      jitterBufferEmittedCount:finite(r.jitterBufferEmittedCount),
      framesReceived:finite(r.framesReceived),
    };
    const previous = previousOutbound?.get(r.id);
    const sampleDurationMs=previous && finite(r.timestamp)!==undefined && finite(previous.timestamp)!==undefined && r.timestamp>previous.timestamp ? r.timestamp-previous.timestamp:undefined;
    const frameDelta=sampleDurationMs ? delta(current.frames,previous?.frames):undefined;
    const lostDelta=sampleDurationMs && current.packetsLost!==undefined && previous?.packetsLost!==undefined
      ? Math.max(0,current.packetsLost-previous.packetsLost):undefined;
    const packetDelta=sampleDurationMs ? delta(current.packets,previous?.packets):undefined;
    if (Number.isFinite(r.timestamp)) {
      const bytesDelta=sampleDurationMs ? delta(current.bytes,previous?.bytes):undefined;
      if (bytesDelta!==undefined && sampleDurationMs) {
        bitrateKbps = Math.round(bytesDelta * 8 / sampleDurationMs);
        if (outbound) outboundBitrateKbps = (outboundBitrateKbps ?? 0) + bitrateKbps;
      }
      outboundSample.set(r.id, current);
    }
    videoStreams.push({
      direction: outbound ? "outbound" : "inbound",
      trackIdentifier: outbound ? source?.trackIdentifier : r.trackIdentifier,
      codec: codec?.mimeType,
      implementation: outbound ? r.encoderImplementation : r.decoderImplementation,
      powerEfficient: outbound ? r.powerEfficientEncoder : r.powerEfficientDecoder,
      width: r.frameWidth, height: r.frameHeight, fps: r.framesPerSecond,
      frames: outbound ? r.framesEncoded : r.framesDecoded,
      framesDropped: r.framesDropped, freezeCount: r.freezeCount,
      qualityLimitationReason: r.qualityLimitationReason, bitrateKbps,
      sampledAt:finite(r.timestamp),sampleDurationMs,
      active:typeof r.active==='boolean'?r.active:undefined,
      measuredFps:frameDelta!==undefined && sampleDurationMs ? Math.round(frameDelta*1000/sampleDurationMs*100)/100:undefined,
      sourceWidth:finite(source?.width),sourceHeight:finite(source?.height),sourceFps:finite(source?.framesPerSecond),
      encodeTimeMs:outbound && sampleDurationMs ? averageMs(delta(current.processingTime,previous?.processingTime),frameDelta):undefined,
      decodeTimeMs:!outbound && sampleDurationMs ? averageMs(delta(current.processingTime,previous?.processingTime),frameDelta):undefined,
      jitterBufferDelayMs:!outbound && sampleDurationMs ? averageMs(delta(current.jitterBufferDelay,previous?.jitterBufferDelay),delta(current.jitterBufferEmittedCount,previous?.jitterBufferEmittedCount)):undefined,
      packetSendDelayMs:outbound && sampleDurationMs ? averageMs(delta(current.packetSendDelay,previous?.packetSendDelay),packetDelta):undefined,
      intervalPacketsLost:!outbound && packetDelta!==undefined ? lostDelta:undefined,
      intervalPacketLossPercent:!outbound && lostDelta!==undefined && packetDelta!==undefined && lostDelta+packetDelta>0
        ? Math.round(lostDelta*10000/(lostDelta+packetDelta))/100:undefined,
      framesReceivedDelta:!outbound && sampleDurationMs ? delta(current.framesReceived,previous?.framesReceived):undefined,
    });
  });
  const normalizedPacketsLost = packetsLost === undefined ? undefined : Math.max(0, packetsLost);
  return {
    roundTripTimeMs: typeof selectedPair?.pair.currentRoundTripTime === "number"
      ? Math.round(selectedPair.pair.currentRoundTripTime * 1000)
      : undefined,
    packetsLost: normalizedPacketsLost,
    packetLossPercent: normalizedPacketsLost !== undefined && normalizedPacketsLost + packetsReceived > 0
      ? Math.round((normalizedPacketsLost * 10_000) / (normalizedPacketsLost + packetsReceived)) / 100
      : undefined,
    jitterMs,
    outboundBitrateKbps,
    outboundSample,
    videoStreams,
    selectedConnectionPath: classifySelectedConnectionPath(selectedPair, networkInterfaces),
  };
}

export function connectionPathSignature(path: SelectedConnectionPath): string {
  return `${path.kind}:${path.provider ?? ""}:${path.protocol ?? ""}`;
}
