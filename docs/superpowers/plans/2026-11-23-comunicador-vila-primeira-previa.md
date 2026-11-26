# Vila local preview implementation plan

> Execute sequentially with superpowers:executing-plans. No installer, remote publication or changes to the original Vila project.

**Goal:** deliver an isolated Risk checkout and an interactive browser preview with Vila themes, components and motion.

**Architecture:** keep upstream React/Electron and RTC untouched. Add `preview.html` with a separate entry point that imports no calling, signaling or native capture service. Pure appearance and demo-session modules support the UI; future real services can replace the demo adapter.

**Tech stack:** existing React 19, TypeScript, Vite 6, lucide-react, CSS/SVG, Web Animations API and Vitest. No new UI dependency.

## Constraints

- Baseline: Risk `f8ae6fe7b0a11d4ecc6c172e1a5d9a5b5025677a`.
- Local preview listens on `127.0.0.1:1470`, strict port; storage uses its own origin and `vila.communication.preview.preferences.v1` key.
- Participant data and transmission are synthetic and visibly identified.
- No calls to getUserMedia/getDisplayMedia, signaling services, clipboard, notification permissions or Tauri in the preview.
- Vila original files remain read-only. Preserve attribution for adapted visual code.
- Run tests with workspace concurrency 1 and Vitest workers 1. Rust builds use one job and are serialized after a RAM check.

## Task 1: reproduce baseline

- [x] Check commit and create `codex/vila-local-preview`.
- [x] Install locked dependencies using pnpm 10.15.0, initially without lifecycle scripts or Electron binary download.
- [x] Run upstream typecheck, test and web build; record exit codes and counts.
- [x] Run backend Rust tests with one job if memory permits. Record unresolved baseline checks separately from preview acceptance.

## Task 2: behavioral boundaries

Files: create `apps/web/src/vila-preview/appearance.ts`, `appearance.test.ts`, `demo.ts`, `demo.test.ts`.

- [x] First verify tests fail because the new modules do not exist.
- [x] Implement safe normalization of appearance preferences and readable accent palettes from the Vila reference. Corrupt storage cannot crash the app.
- [x] Implement a synthetic session reducer. Sharing requires a joined room; leave and room switch clear microphone/sharing state; unknown rooms are rejected.
- [x] Run focused tests and typecheck before UI integration.

## Task 3: visual preview

Files: create `apps/web/preview.html`, `apps/web/src/vila-preview/main.tsx`, `PreviewApp.tsx`, `components.tsx`, `motion.ts`, `preview.css`. Modify `apps/web/vite.config.ts` only to include both HTML build entries. Add root `dev:preview` and `build:preview` commands.

- [x] Port Vila colors, typography, sidebar, rounded controls, dialogs, check motion, toast and companion SVG with attribution.
- [x] Build Salas, Transmissão and Configurações views; use the demo reducer for join/leave, mute and simulated source selection.
- [x] Implement theme/accent preview with Save/Cancel, HEX/RGB, persistence and reduced motion. Respect system preference and hidden-page motion pause.
- [x] Implement modal focus trapping, Escape/close, restored focus and origin-based growth; no animation delays the underlying command.
- [x] Build both original and preview entries.

## Task 4: operational delivery and browser acceptance

Files: create `scripts/Start-Preview.ps1`, `Abrir-Previa.cmd`, `docs/vila-preview.md`, `VILA_ATTRIBUTION.md`, `docs/verification/vila-preview.md`.

- [x] Launcher reuses only an owned matching server, refuses occupied unrelated ports and never installs or packages software automatically.
- [x] Through browser UI, verify navigation, join/leave/reset, source selection, dialog keyboard behavior, palette/custom color save/cancel, recarga, animation on/off and notification.
- [x] Capture representative rendered states and check console errors. Close only task-owned test tabs.
- [x] Run final tests/typecheck/build and review the diff. Deliver source archive excluding .git, node_modules, runtime state and build caches, plus execution instructions.

## Interfaces

`appearance.ts`: `Preferences`, `defaultPreferences`, `normalizePreferences`, `loadPreferences`, `savePreferences`, `makeAccentPalette`. Preferences contain only theme, accent and animation choice. Storage errors are returned for the UI to display.

`demo.ts`: `DemoRoom`, `DemoState`, `DemoAction`, `demoRooms`, `initialDemoState`, `demoReducer`. Session state contains roomId, muted, sharing and source. No network, device or persistence access.

## Verification commands

Use the repository-pinned pnpm through `npx --yes pnpm@10.15.0` if the system pnpm differs. Prefix commands with RTK.

- `rtk proxy npx --yes pnpm@10.15.0 --workspace-concurrency=1 -r typecheck`
- `rtk proxy npx --yes pnpm@10.15.0 --workspace-concurrency=1 -r test --maxWorkers=1 --minWorkers=1`
- `rtk proxy npx --yes pnpm@10.15.0 build:web`
- `rtk cargo test --manifest-path desktop-backend/Cargo.toml --locked -j 1`

## Completion boundary

This package proves only local UI behavior and the checks actually recorded. A demo session is never described as a real call. Process audio, native Electron acceptance and two-computer connectivity belong to the next packages of the approved roadmap.
