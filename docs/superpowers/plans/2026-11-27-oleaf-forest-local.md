# OLeaf forest theme and image framing implementation plan

> Use subagent-driven-development for the independent native source-cache task; continue frontend work in the existing user-authorized dirty checkout. Preserve all previous edits; no blanket commit/reset/clean.

**Goal:** Implement the approved green forest interface and image framing, verify behavior, and update only this PC without installers or publishing.

**Architecture:** One static optimized forest asset behind the full app shell, fixed room-card geometry and compositor hover effects. A focused image crop editor produces existing bounded image payloads; the native app retains a bounded local source cache for later reframing. Existing P2P metadata stays unchanged.

**Tech:** React, CSS, Canvas, Electron IPC, native atomic JSON cache, Vitest, Node tests and hidden Electron acceptance checks.

## Constraints

- Match the approved `outputs/OLeaf-previa-floresta-sem-linha-1920x1080.png` reference; preserve all navigation/content and errors/destructive colors.
- No installer, archive, release, external upload, paid service or unrelated network change.
- Shell commands through RTK; serial heavy checks with one worker; preserve user AppData and running app sessions.
- Existing dirty checkout contains the user's latest working source. Do not create a fresh checkout that omits it.
- No unsolicited process termination or automatic restart of the installed app. Prepare a concrete local update and identify any necessary final app handoff.

## Task 1 — bounded local original-image cache

Files: `pilot/room-image-sources.cjs`, its Node test, `pilot/direct-runtime.cjs`, `apps/desktop/preview-direct-ipc.cjs`, `apps/desktop/preview-preload.cjs`, IPC boundary tests.

Interface shared with frontend:

```ts
type ImageFraming={x:number;y:number;zoom:number}; // normalized x/y 0..1, zoom 1..4
type ImageSource={source:string;framing:ImageFraming};
readImageSource(crop:string):Promise<ImageSource|null>;
saveImageSource(input:{crop:string;source:string;framing:ImageFraming}):Promise<void>;
```

- [x] Test source read/write across restart, hash binding to crop, invalid image/frame rejection, disk-write failure and bounded eviction.
- [x] Implement local source cache in the existing profile with atomic writes, maximum source 512 KiB data URL, at most 64 records and 12 MiB serialized cache. Validate JPEG/PNG/WebP signatures and framing; never put originals into room metadata or network messages.
- [x] Bind methods only to trusted main-frame IPC, bounded payload <= 640 KiB; add native runtime methods and preload exposure.
- [x] Run affected native and IPC tests; review exact changes before integration.

## Task 2 — crop editor and approved UI

Files: `room-image-crop.ts`, `RoomImageCropper.tsx`, `RoomVisualEditor.tsx`, their tests, `RoomDialogs.tsx`, `RoomsView.tsx`, `forest-theme.css`, `appearance.ts`, theme assets and minimal desktop brand defaults.

- [x] Test cover-crop math: centered framing, x/y edge clamping, zoom and non-square source dimensions.
- [x] Implement crop rectangle from cover scale × zoom. Render in Canvas only on confirmation; drag preview uses CSS transforms. Cap loaded sources at existing 5 MB/32 MP, optimize uncropped source to longest edge <= 2560 and <= 512 KiB data URL. Final icon 96×96 <= 44000 characters; banner 720×326 <= 76500 characters.
- [x] Editor: pointer drag, zoom slider, arrow-key movement, recenter, cancel/confirm, correct focus/Escape behavior, async/unmount safety. Read/save native sources by cropped payload; browser fallback stays bounded in memory.
- [x] Keep file-picker, preset icons, removing images and color picker working. Save edited source once after crop confirmation, no accumulating intermediate drag frames. Save room remains the final room mutation.
- [x] Add static full-window forest asset, green defaults, transparent navigation/titlebar, no vertical divider, preserve light-theme readability and user accent preference.
- [x] Add 320×300 equal cards, 145 px banners, reserved two-line title/description, aligned status, visible inline error handling without expanding individual cards. Use 100-character description limit for new/changed descriptions; retain existing longer descriptions unless user edits them.
- [x] Add translateY(-5px) scale(1.02), subtle green border/glow, banner light overlay and pressed state; respect `.no-anim` and reduced motion; no permanent large `will-change` or background animation.
- [x] Preserve previous breadcrumb removal, single copy-invite action and disconnected-room save correction; run their existing regressions.

## Task 3 — real UI verification and local-only update

Files: task-owned `.risk` acceptance/desktop-update scripts, implementation status in approved scope, verification report.

- [x] Run web/native/desktop affected suites and typechecks, then a serial full relevant suite once.
- [x] Build TypeScript/Vite/native bundle only. Use a hidden task-owned Electron profile for screenshot comparison at Full HD, card height/banners, hover/focus/reduced motion, narrow window, invitation menu, crop confirm/cancel/reopen and offline saves. Never use real user profile for tests.
- [x] Check a sample of idle CPU/memory and ensure no continuous foreground animation or frame loop from wallpaper; record practical limits without claiming zero GPU usage.
- [x] Locate installed executable/shortcuts read-only. Stage a local application folder with verified source bundle, native audio and existing Electron runtime; do not call packaging/NSIS/DMG or create distribution archives.
- [x] Preserve current user settings/rooms and update the local shortcut/application only within authorized paths. Respect the no-auto-restart rule; if the app must be closed, request the final handoff after the tested local build is ready.
- [x] Verify local target version/assets, mark scope implementation status accurately, and report installed-vs-running status truthfully.

Completed locally as 0.5.2. Installed executable verified in isolated headless profile; production app remains closed. No installers or publishing. See .risk/forest-local-complete.md and outputs/oleaf-forest-local-validation.
