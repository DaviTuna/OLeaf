# Pair connectivity and screen owner captions

> **For agentic workers:** Use systematic-debugging and test-driven-development. Dispatch independent UI work while diagnosing network transport; review before delivery.

**Goal:** Identify/fix the stalled Bernardo–Noyoko media pair and show each screen's owner with an avatar below the video.

**Evidence:** Both 0.4.3 reports show their pair in connecting, data channel connecting, stable signaling, unknown selected path, zero outbound frames. Their connections with Davi are connected, data open and media advancing. Thus capture/codec is demonstrably working for another peer; exact ICE/DTLS failure still requires additional evidence. Configured TURN presence alone does not prove allocation/reachability.

**Approved UI:** Compact avatar and owner name beneath each screen, not overlaying pixels. Preserve established identity/theme, optional stats, keyboard activation, video element identity, self-preview preference and immersive mini player/fullscreen.

## Constraints

- Preserve dirty source, user profiles, old direct-room state and configured short-code service.
- No paid service, purchase or credential disclosure. Existing relay allocation diagnostics use no real media.
- Heavy local tasks sequential; keep RAM checks, only task-owned process cleanup and exact scoped paths.
- No automatic commits, reset or broad cleanup. Snapshot small affected source before edits.
- Do not call the network pair fixed merely because local tests pass or relay servers are configured.

## Task 1 — Connectivity evidence and scoped fix

- [ ] Probe gathering relay candidates with the currently advertised ICE credentials in an isolated Electron profile, no screen/audio capture.
- [ ] Compare recovery logic for a pair stuck in connecting, and copied diagnostic coverage of ICE/gathering/errors.
- [ ] Add a failing test before any actual transport fix; apply only evidence-backed recovery/diagnostic changes. Do not hide an unavailable relay behind a UI promise.
- [ ] Record the distinction between local TURN availability and a real physical-network pair retest.

## Task 2 — Owner captions

- [ ] Snapshot CallView/components/CSS/tests and inspect existing layout/owner data.
- [ ] Add RED tests for stable avatar/name captions under local and remote tiles, safe fallback when metadata is pending, and preserving full/mini behavior.
- [ ] Implement captions without recreating video streams or introducing frame-by-frame work; keep responsive layout and readable contrast.
- [ ] Run focused component tests/typecheck and capture a synthetic UI verification.

## Task 3 — Review and delivery

- [ ] Review the combined scoped diff independently, resolve blockers and run appropriate RTC/desktop/web checks.
- [ ] Version/build/package a configured update only when fixes are ready. Validate hashes and actual executable; preserve the current signaling profile.
- [ ] Update the user's shortcut without killing the running shared application; report whether activation/retest remains pending.
- [ ] Remove only newly generated disposable caches and retain the final artifact and compact evidence.
