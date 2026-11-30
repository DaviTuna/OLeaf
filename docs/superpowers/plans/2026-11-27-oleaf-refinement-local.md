# OLeaf approved refinement — implementation plan

> Use superpowers:subagent-driven-development for the independent Settings/Credits deliverable, and inline execution for coupled room/motion integration. Preserve the existing dirty source tree; no blanket commits, resets or extra worktree copying.

**Goal:** Deliver the remaining approved scope locally, matching the final screenshots without changing P2P media behavior or making installers.

**Architecture:** Existing React components and CSS remain the owners of layout. Shared motion tokens and bounded WAAPI transitions animate only interface changes; media nodes keep stable keys. Native room creation persists owner metadata without joining; explicit join keeps existing behavior.

**Tech stack:** React 19, CSS, Web Animations, TypeScript/Vitest, Electron, existing local Node room coordinator.

## Global constraints
- Approved spec: docs/superpowers/specs/2026-11-27-oleaf-green-theme-scope.md. Final preview filenames in that document govern visual choices.
- Retain real room images, names, descriptions, colors, permissions and saved profile. No paid service, new dependency, installer, publishing, firewall change or automatic restart.
- Work in current authorized codex/vila-local-preview checkout with source snapshots under .risk/refinement-053-before. Never stage unrelated preexisting changes.
- All shell commands use rtk. Build/tests serial under memory pressure, hidden UI probe uses its own profile and no real user data mutation.
- Use transform/opacity, finite interaction motion, no whole-app frame loop. Pause credit decoration offscreen/background; honor no-animation and reduced motion.

## Task 1 — Settings and Credits (independent delegated deliverable)
Files: SettingsView.tsx, PilotSettings.tsx, new CreditsPanel.tsx, settings-refinement.css, relevant tests. Do not edit shared main.tsx, PreviewApp.tsx, components.tsx, motion.ts, forest-theme.css or installed app.
- [x] Add tests for social action exact values, no internal OLeaf heading, theme accessibility, pause lifecycle and failure feedback; verify initial failure.
- [x] Match approved settings reference: compact profile, theme mini-previews, aligned controls, two responsive columns, no breadcrumb. Preserve all existing settings and profile behavior. Import scoped new CSS from SettingsView.
- [x] Implement approved green credits with original creator photo, local SVG botanical leaves/light trails, no OLeaf corner mark, Instagram @tuna_ with Abrir, Discord tiotukas_ with Copiar/Copiado, colored platform icons, existing attributions. Copy failures visible; timers cleaned; Instagram exact https://www.instagram.com/tuna_/ handled by existing safe external mechanism.
- [x] Pause bounded CSS decorative effects via visibility/intersection and preference state; no image animation/video/new library.
- [x] Run affected tests/typecheck; self-review; report full evidence in .risk/refinement-settings-report.md. No git commit in dirty checkout.

## Task 2 — Create without joining and room presentation
Files: room-controller.ts, direct-client.ts, pilot/server.cjs, PreviewApp.tsx, RoomDialogs.tsx, CallView.tsx, relevant tests, refinement CSS.
- [x] Add failing regressions: create persists room but no presence, active/joined/focus preserved, explicit join works, failure leaves state unchanged; native integration verifies owner/restart rights.
- [x] Remove implicit join from new coordinator create, preserve knownRooms and broadcast state; controller creation only upserts, UI closes and remains list, no join sound/media.
- [x] Update existing tests that intentionally expected auto-join to explicitly join where necessary, keeping their original assertions meaningful.
- [x] Match dark approved room preview with full-panel static banner, true optional description, accent button, no preview eyebrow/helper. Show idle banner without covering player video. Empty participants reflects ready vs disconnected/unknown state.
- [x] Remove home toolbar divider. Verify responsive room layout and create/edit/crop paths.

## Task 3 — Consistent global motion
Files: motion.ts, shared motion helpers/CSS, PreviewApp.tsx, RoomsView.tsx, CallView.tsx, components.tsx, existing menus/crop/mini-player/tray surfaces and tests.
- [x] Audit existing motion coverage, preserve working interruption/focus handling, centralize timing/curves for controls 90–140ms, menus 140–200ms, panels 200–280ms.
- [x] Add tested finite layout/page transitions with cancellation from current visual position. Preserve live media nodes, direct pointer drags, scroll/focus and immediate actions.
- [x] Apply consistent input/switch/status/navigation/media-control/menu feedback, entry/exit for changed items only; no repeated motion on stats updates or inert elements after exit.
- [x] Honor animation preference/system motion across renderer and native tray; prevent default browser view transitions from snapshotting live media.

## Task 4 — Verification and local update
Files: task-owned .risk probes/build/update scripts and report; version manifests if incrementing local patch.
- [x] Run affected regressions first, then full web/desktop/native relevant suites and typecheck/build serially; inspect every failure.
- [x] Use existing hidden Electron test harness with independent profile: Full HD, 900/compact width, settings/themes/copy/open failure, credits close/Escape/focus, no/reduced motion/background pause, room/banner/create, fast navigation and media element identity. Capture screenshots and idle resource sample.
- [x] Fresh independent review compares source snapshot to final touched files and spec; fix material findings and reverify affected tests.
- [x] Build/stage local executable folder only, verify candidate in separate profile, preserve real AppData hashes and existing shortcuts. If real app is running, request user closure only after verified candidate is ready; do not terminate or restart automatically.
- [x] Apply authorized local update when safe, verify file hashes/target/version, update scope status with observed evidence. No distribution archives/installers.

## Resultado observado

Concluído na atualização local 0.5.3 em 27/11/2026. A aplicação está fechada; dados preservados, atalhos verificados e nenhum instalador gerado. Evidências e limites de medição registrados no escopo consolidado e em `.risk/refinement-053-complete.md`.
