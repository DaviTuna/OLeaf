# OLeaf 0.3.3 Optimization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement task by task. No automatic commits in this dirty workspace.

**Goal:** Turn the accepted optimization audit into a verified desktop update and friend ZIP, with compatible codec negotiation, receiver suspension, useful diagnostics and corrected mini window behavior.

**Architecture:** Keep the existing Mesh/PeerSession design and source-scoped viewer receipts. Add compatible H.264-first video codec ordering with all supported alternatives retained, and per-peer sender activity rather than changing the capture track shared by all peers. Diagnostics remain optional fields for compatibility and report real source/encoder/decoder/buffer intervals; UI fixes preserve existing art, preferences and interactions.

**Tech Stack:** Electron, React/TypeScript, WebRTC, Vitest, existing portable PowerShell/Python packaging.

## Global Constraints

- Current user authorization: turn all accepted audit findings into implementation; execute without another confirmation. Windows sound remains deferred.
- Do not restart the user app/public service, change hosting, expose credentials, create paid services or capture real desktop/camera for tests. Preserve profile/config/audio helper and existing 0.3.2 ZIP.
- Dirty repository contains prior authorized work; no reset, stash, checkout or auto commit. Baseline against current source/0.3.2 installed source, not old Git HEAD.
- At most one child agent; heavy local tests sequential, workers=1. Check free RAM before heavy batches. Shell via RTK.
- H.264 is a compatible preference experiment supported by this PC's benchmark, not proof of hardware acceleration or friend CPU savings. Keep codec alternatives and unsupported-method fallback; no forced universal codec/no silent FPS cap.
- Preserve per-receiver max quality choice; show aggregate requested bitrate instead of silently altering it. A missing metric is unavailable, never invented.

## Tasks and ownership

- [x] A. Transport implementer: own packages/rtc/src/transport/{mesh,call-transport}.ts, codec policy helper/tests, apps/web/src/vila-preview/peer-session.ts and tests. Add video codec preference when supported, preserve fallback, and source/per-peer sender pause/resume driven by explicit viewing receipts. Peers with legacy/no receipt continue receiving. Validate messages against actual publisher/stream; do not affect healthy peers, other sources or authorization. Resume survives replace/recovery/new source, no shared track.enabled pause on sender. Name failed participant in room error. Reproduce regressions then implement; test at one worker. Report exact public interface and edits.
- [x] B. Root integration: packages/rtc/src/diagnostics/stats.ts/tests and optional stats contract. Compute interval encode/decode durations, jitter-buffer delay, packet send delay, packet-loss deltas, source FPS/dimensions where present and collect timestamp. UI displays/copies source capture settings/state and requested aggregate bitrate; source metadata is actual settings, no assertion that requested FPS is achieved. Diagnose button must gather a meaningful interval on demand without permanent polling.
- [x] C. Root desktop/UI: align mini minimum 320×180 and 16:9 validity; explicit mini error dismissal wired to toast X, no capture interruption. Verify existing native ownership and controls. Remove any redundant retry/fullscreen side effects only with reproduction.
- [x] D. Integrated verification: codec actually negotiated in real synthetic three-client sessions; pause stops outbound video to one receiver while another continues; resume/recovery and late join recover; test source changes and invalid/legacy viewer receipts. Fullscreen same node/stream and source picker accessible. Repeated open/close/replace bounded resources. Fresh independent review fixes all Critical/Important findings.
- [x] E. Build 0.3.3, hidden package smoke, reversible installed file update with backup, source matched, ZIP scan/hash/CRC verified. Record changed behavior, exact measurements and remaining physical game/fullscreen limitations. Do not declare friend game performance fixed based on canvas.

## Validation commands

Use existing node entry points instead of pnpm auto-installer: in apps/web run `rtk proxy node node_modules/vitest/vitest.mjs run --maxWorkers=1 --minWorkers=1`; analogous desktop and RTC suites. Web typecheck/build via existing local TypeScript and Vite binaries. Renderer fixture `scripts/verify-oleaf-gameplay-ui.cjs`, full app fixture `scripts/verify-oleaf-gameplay-final.cjs`, new transport probe as needed. Existing packaged 0.3.2 scripts must be versioned/parameterized for 0.3.3, not overwrite historical receipts.

## Final validation evidence

Web306pass+1skip, RTC79pass, desktop42pass; typecheck/build passed. Native actual SDP/duplex pause/replace/recovery verified with total-minus-dropped presentation and peer generation checks. Full app31 checks and existing renderer UI fixture passed. Independent review approved after deferred SDP rejection regression. Package/install/ZIP receipt follows in outputs/oleaf-optimization. Physical capture/game/fullscreen performance on friend PC remains unverified.
