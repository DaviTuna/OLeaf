# OLeaf implementation for local solo testing

Approved specification: ../../../../../outputs/escopo-transmissao-vila.md (15 sections plus OLeaf/red identity). User explicitly requested all implementation, local desktop update and NO ZIP. Continue without additional permission gates for routine implementation. Preserve live user windows and profiles.

## Work allocation and acceptance ledger

- [x] Backend agent: concurrent room membership, independent focus/leave, scoped signals/screen/camera metadata, optional capacity and avatar distribution. Meaningful protocol/controller tests.
- [x] Root: quality model (480p–4K,15/30/60,1–50Mbps), capture/sender propagation and regression tests, independent camera lifecycle.
- [x] Root: source picker automatic two-step flow, compact adaptive grid, R refresh, optional animated audio modes, quality advanced controls.
- [x] Root: compositor-friendly modal motion and source loading, no nested scroll, reduced-motion.
- [x] Root: overlay player controls, permanently muted local preview, always-visible stop, camera+screen grade/focus, independent destinations.
- [x] Root: native floating mini player reusing existing media, no audio duplication, geometry restore; integrated titlebar and safe camera grants.
- [x] Root: OLeaf identity, red default preserving custom values, ultra dark theme, color dragging popover, profile crop/avatars, credits/photo3D.
- [x] Root: remove capacity and redundant navigation, integrate concurrent-room UI and isolated per-room media.
- [x] Review: focused/full tests, typechecks, production build, isolated Electron generated-media checks, actual desktop layout review at common viewport/scales without user capture.
- [x] Deliver: update confirmed Desktop/Vila-Conexoes location with backup, preserve profile/native helper/config; no ZIP; concise report with solo vs two-machine validation boundaries.

## Constraints and execution details

Keep legacy localStorage and AppData profile keys to preserve user data. Store camera/screen tracks independently; getUserMedia audio=false. Existing native per-app WASAPI audio remains unchanged. User profile photo stored bounded and validated. Source selection and desktop IPC owner/origin gates remain mandatory. Remote signaling schema remains backwards compatible where possible; all new publication operations include roomId. Protect resource ownership before restarting task server. Test one worker; check RAM before heavy batches. Every shell command begins rtk. All screenshots/deliverables outputs; intermediate work .risk. Credits photo is original saved outputs/assets-oleaf/foto-creditos-davi-tuna.jpg.

Use current task-owned feature checkout codex/vila-local-preview (not main) with clean baseline a5333de; installed dependencies and task server paths depend on this checkout. No new worktree or duplicated dependencies needed. Backend edits and UI edits have separate ownership. Review all changes before local update. No paid generation/services, no microphone, no ZIP or installer. Scope/plan approval already provided by user; routine implementation proceeds autonomously.
