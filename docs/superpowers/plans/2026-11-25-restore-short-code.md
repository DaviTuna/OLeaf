# Restore short-code connection implementation plan

> **For agentic workers:** Use superpowers:executing-plans for the authorized restoration, with a final independent code review.

**Goal:** Restore the previously working short invitation code through the existing signaling service and public tunnel, retaining 0.4.2 media/UI fixes.

**Architecture:** An explicit optional `oleaf-connection.json` beside the executable selects the existing secure signaling adapter. An application without that file retains direct mode. Test runs without an explicit test configuration remain isolated. The existing task-owned pilot/tunnel is reused only after checking its public endpoint. The configured distribution is local to the user and their invitees; it is not published.

**Tech stack:** Electron CJS, existing TypeScript renderer and WebRTC client, Node pilot, Cloudflare tunnel, Windows x64 packaging.

## Global constraints

- User explicitly authorized restoring the prior working service after its dependency was explained. No purchase or paid service.
- Preserve AppData identity, preferences, source changes, short-code pilot rooms, and direct rooms. Do not silently migrate or delete either namespace.
- Do not commit credentials or copy server secrets into the artifact. Only a validated client connection profile is provisioned intentionally.
- Keep direct mode without a profile; preserve headless-test isolation and all media fixes.
- No automatic Git commits, reset, or new checkout; continue the authorized working copy with an exact small baseline.
- Sequential heavy builds; inspect RAM first; remove only newly generated task caches after delivery.

## Task 1 — Startup configuration regression

Files: `apps/desktop/preview-config.cjs`, `preview.cjs`, `src/preview-web.test.ts`.

- [ ] Snapshot affected files in `.risk/043-before`.
- [ ] Add failing tests for `readStartupPilotConfig({appDirectory, portable, env})`: optional connection profile; no profile yields null; invalid secure profile throws; headless ignores production profile and honors only explicit test config; preserve profileScope.
- [ ] Run desktop targeted test, observe missing-function RED, then implement selection with the existing strict parser.
- [ ] Make preview startup call that helper. Run desktop suite and secure web/CSP regressions.

## Task 2 — Existing service and short-code integration

Files: existing `pilot/Start-Pilot.ps1`, `scripts/verify-oleaf-gameplay-final.cjs`; new task-owned verification helpers under `.risk`.

- [ ] Reuse/start only the processes verified by the pilot's ownership receipt; check public HTTPS health without disclosing access keys.
- [ ] Validate public WebSocket hello, room creation, 8-character code lookup/join between separate clients, cleanup of synthetic test room, and ICE configuration presence. Use the existing service, not a new provider.
- [ ] Validate the actual configured executable selects secure signaling and exposes the short-code UI. Record what is and is not tested across physical networks.

## Task 3 — Configured 0.4.3 distribution

Files: `scripts/package-oleaf.cjs`, `scripts/oleaf-release.cjs` and tests, source-export policy, version manifests/locks, connection docs.

- [ ] Add RED tests for explicit validated profile provisioning and source-export exclusion of real connection profiles. Require `wss`, no `localOnly`, no server/private fields; normal build remains unconfigured.
- [ ] Provision only when `OLEAF_CONNECTION_CONFIG` is explicitly set. Include its bytes in the manifest. Keep the existing private pilot-config prohibitions.
- [ ] Align own version to 0.4.3, build sequentially, extract/verify configured installer and ZIP. Keep only final artifacts and compact evidence.
- [ ] Review the scoped diff independently. Update the local application and its existing shortcut after a graceful user-app exit; verify actual executable and profile preservation.
- [ ] Report that this restored mode depends on the pilot/tunnel and does not meet the superseded zero-external-service constraint. Deliver the configured artifact needed by the friend and identify real WAN verification still pending.
