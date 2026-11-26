# OLeaf 0.4.5 — approved fixes

User approved comparing the room-host migration against the last working code, repairing connectivity without paid/GB-quota services, capture-quality restart, automatic media resynchronization, per-source room thumbnails and window-scoped audio. All physical PCs still run0.4.3. Preserve short invitations, existing user data and current processes. No new external service/account/relay activation.

## Investigation and scope

- Compare pre-host Git HEAD room layer and stored0.4.x baselines, not reset the dirty checkout. Native four-PeerSession current WSS/local network succeeds12directional links. Pre-host room layer also links12directions; its legacy UI stream metadata is not a valid new-UI acceptance gate.
- Reproduce stale local RTC identity/epoch when a room survives host handover. Recreate that room context only when its authenticated local identity/epoch changes; maintain captures and reject old callbacks.
- Recover transient room sync/admission/activity errors with bounded1/2/4/8/15s retries, cancel on leave/close, preserve healthy media.
- Restart desktop display capture transactionally when resolution/FPS changes. Keep old source until new capture is ready; bound acquisition and release late results. Bitrate-only changes retain capture. Negotiate a fresh peer if replaceTrack rejects a new codec envelope.
- Bind window audio to the selected HWND's process tree in the native helper. Ignore arbitrary renderer handles, preserve one-use grants, never fall back to whole-PC mix. Screen audio retains explicit all/include/exclude choices. Process isolation is not tab/window isolation inside a shared process.
- Hide/restore any source thumbnail using room/thumbnail context menus; remove global Settings switch. Keep capture/subscription/main selection/native mini-player independent.

## Validation and delivery

RED/GREEN tests for each reproduced failure; native scoped two-tone audio isolation including unrelated same-executable instance; four native PeerSession clients; capture quality/miniature/context-menu packaged interaction; full affected suites, TypeScript, independent review. Then align own versions0.4.5, build configured installer/ZIP, validate payloads/executable/invites, prepare local shortcut without terminating current0.4.3. Clean only proven task-owned build caches after verified final copies.

The failed external relay400 is not proof of the physical Bernardo–Noyoko root cause. Physical pair validation remains necessary; do not present local synthetic success as evidence from their PCs. Do not claim a universal quota-free NAT bypass.
