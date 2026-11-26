# OLeaf macOS Apple Silicon implementation

Goal: distribute an OLeaf application for the friend's M5, requiring no compiler, Node, Rust, drivers or terminal commands on the recipient's Mac.

Design approved in conversation: reuse the existing OLeaf UI and wire protocol for Mac/Windows interoperability; package an arm64 application; adapt screen capture, application audio, native window controls and permissions. Build and validation are the developer's responsibility. The recipient still grants macOS privacy permissions. Windows releases and running user processes remain untouched.

Approaches considered: a native Mac build is preferred; standard public GitHub Actions macOS runners provide a free build machine when no Mac is available. Cross-assembling an untested application on Windows is insufficient proof of an installable Mac release. A source archive sent to the recipient does not satisfy the request.

## Tasks

- [x] Add a macOS audio route adapter using the existing bounded PCM transport. Select the owning application from the granted window ID. Reject unavailable apps/windows instead of falling back to global audio. Verify route identities, one-use grants, cancellation and PCM lifecycle with desktop tests.
- [ ] Add a ScreenCaptureKit audio helper built with Apple's SDK on macOS, producing the existing 48 kHz stereo float PCM protocol. Support all/include/exclude/window routes, exclude the current application, stop when the selected window disappears, and surface permission/capture errors.
- [x] Adapt native window appearance, application menu and Dock activation for macOS. Preserve Windows behavior. Add platform tests.
- [x] Add a separate arm64 Mac build/package entrypoint using the pinned Electron runtime, privacy strings and entitlements. Include the corresponding source and licenses and optionally provision the same private connection profile as Windows. Never publish connection credentials in source or workflow logs.
- [x] Add a manual-only, read-only GitHub Actions macOS job with bounded artifact retention. Do not publish source, launch CI or configure secrets without authorization. Clearly distinguish development/ad-hoc builds from Developer ID signed/notarized releases. Configured artifacts are encrypted before public upload.
- [x] Run desktop and web regression checks and release contract tests locally.
- [ ] On a Mac runner: compile Swift; verify arm64, signatures and package payload; smoke-test packaged startup. Screen/audio permission and actual Mac/Windows transmission require a real permitted desktop session.
- [ ] Deliver the actual installer only after a successful Mac build. Record remaining blockers explicitly if no build machine or publishing permission is available; do not label source/configuration as an installer.

## Current build access

The current host is Windows x64. The user has no accessible Mac. The origin repository `xxsamboladiones/Risk-P2P` remains read-only. On 2026-11-26 the user authorized publishing the reviewed source in their own public GitHub repository and using free standard macOS runners to deliver the DMG. Authentication as DaviTuna is available through Git Credential Manager. Paid compute, Apple enrollment and a paid signing identity are not authorized. No Actions cache or paid artifact storage is used; an encrypted prerelease asset transfers the configured build to the developer.

## Release gates

A successful Windows unit test run does not prove macOS capture or installation works. An ad-hoc signature does not bypass Gatekeeper; without Developer ID/notarization macOS may require Open Anyway. Do not instruct users to disable Gatekeeper, the firewall, or grant unnecessary microphone permissions.

## Verification in the current Windows host

Desktop: 81 tests passed. Web: 392 passed, 1 skipped. Release/encrypted-transfer contracts: 22 passed. Desktop TypeScript check passed. Workflow YAML and entitlement plist parsed successfully. The Mac packager refuses this Windows host with a nonzero exit and explicitly reports that no installer was generated. No DMG was produced or sent to the user.

Independent review found and resolved: missing camera entitlement under hardened runtime; configured installer exposure through public artifacts (now AES-256-GCM encrypted); exclusion filters tied to stale process snapshots (now explicit allowlists with refreshed permitted instances). Native compilation, OS permissions and actual audio isolation still need verification on macOS.
