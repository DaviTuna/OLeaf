# Audio application filter implementation plan

> Execute sequentially with superpowers:executing-plans in the existing isolated checkout. The user has approved inclusion/exclusion of application audio and requested implementation.

**Goal:** select all applications, selected applications only, or all except selected applications, preserving local playback and never capturing a microphone.

**Architecture:** a bounded native WASAPI mixer captures only allowed process trees and writes 48 kHz stereo float PCM to a child pipe. Electron owns child lifetime and validates a renderer-scoped grant. A Web Audio worklet converts PCM to a MediaStream audio track combined with screen video. SourcePicker displays real audio sessions and stores executable-name selections independently of the video source.

**Tech stack:** Rust, wasapi 0.26.0, sysinfo 0.40.1, Electron 43.4.0, React, Web Audio/AudioWorklet, existing Vitest and Cargo tests.

## Constraints

- Current PC is Windows 10 build 19045. Probe the actual process-loopback API before enabling filtered capture; do not infer support from OS name.
- No driver, paid service, global mixer changes, microphone/device enumeration, or changes to the original Vila installation.
- No silent fallback from a filtered route to system loopback. Stop audio on capture or routing failure.
- Exclude the Vila process family from the captured mix; include Discord only when the user's selection allows it.
- Bound per-source and renderer queues; join stopped threads and terminate only owned helper processes.
- Handle executable casing, paused apps, process restarts, multiple child processes, and exclusion of descendants. Never capture an allowed ancestor that also contains an excluded process.
- Keep native compilation at one job, and run UI/native builds sequentially under the user's RAM rules.

## Task 1: native process capture

Files: `native/audio-router/Cargo.toml`, `Cargo.lock`, `src/main.rs`, `src/policy.rs`, `src/capture.rs`.

- [ ] Compile and run a real loopback capability probe.
- [ ] Write policy tests for include/exclude, process-family deduplication, app restart and forbidden descendants; observe the intended initial failures.
- [ ] Implement audio-session enumeration, executable-based routing, bounded capture workers and a clocked stereo mixer. CLI `list` returns JSON; CLI `stream` reads one JSON configuration and stops on stdin EOF/stop.
- [ ] Test with two controlled audio-producing processes: included tone present, excluded tone absent, and source playback continues.

## Task 2: Electron and media lifecycle

Files: `apps/desktop/preview-audio.cjs`, `preview-capture.cjs`, `preview-preload.cjs`, `apps/desktop/src/preview-audio.test.ts`, `apps/web/src/vila-preview/capture-session.ts`, `process-audio.ts`, `pcm-player.worklet.js` and tests.

- [ ] Add renderer-scoped list/start/stop methods and chunk/error subscriptions. Reject unselected or malformed routing requests; enforce capture IDs so stale cleanup cannot stop the replacement stream.
- [ ] Add a bounded PCM worklet/resampler and merge its destination audio track with display video. Request display media without system audio for native routes; never request microphone media.
- [ ] Test cancellation, source replacement, helper failure, child EOF, track termination and bounded queues.

## Task 3: functional audio selector and delivery

Files: `SourcePicker.tsx`, `CallView.tsx`, `preview.css`, documentation and output archive.

- [ ] Add All / Include / Exclude / None modes and a searchable list of real application sessions. Make current route visible while sharing.
- [ ] Verify native build, JS tests, typecheck and web build; restart only the task's Vila instance.
- [ ] Exercise selecting/excluding apps, capture start/stop and changing routes through the desktop UI. Report exactly which real-audio and UI checks completed.
- [ ] Save verification results, preserve license/attribution, commit locally, and refresh the source deliverable and instructions.
