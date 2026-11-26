# Complete local rooms implementation plan

> Execute inline with superpowers:executing-plans. Do not open, focus, close or automate any user window. Run only code checks and tests without a graphical browser.

**Goal:** complete the room frontend before the backend: persistent creation, automatic entry, consistent selection/presence, editing, confirmed deletion, invitation code and code-based entry.

**Architecture:** RoomService is an asynchronous gateway with list/create/lookup/join/leave/update/remove operations. LocalRoomService persists only room metadata in `vila.connections.rooms.v1`. RoomController exposes an immutable subscribed snapshot and commits selected/active room and membership together. A future remote service replaces the gateway; React views keep the same operations and states.

**Tech stack:** existing React/TypeScript, browser local storage, current Vila CSS/motion, Vitest and React server rendering for non-graphical component checks. No new dependency or backend.

## Constraints

- No microphone, fake participants, seeded demonstration rooms, remote API calls, installer or native audio changes.
- Preserve theme/accent/motion and existing native screen/audio capture.
- Names: 3–40 normalized characters; description: up to 160; capacity: 2–6; room type: screen/cinema/focus.
- Invitation code: 8 unambiguous uppercase letters/digits; display as XXXX-XXXX; stable when a room is edited.
- Persist room metadata, never auto-resume a capture or active membership after app restart.
- Storage failures cannot appear as successful creation. Do not overwrite corrupt data silently.
- Creating enters the new room. Sidebar opens a room; cards select details. Show which room is actually active. Confirm switching while capturing and deletion before stopping/deleting.
- Invitation lookup is local until the backend is added. Do not claim a different computer can join yet.

## Task 1: service and controller

- [x] Add failing tests for atomic create/enter, persistence, validation, duplicate names, code lookup, editing, leave, delete-last and storage errors.
- [x] Add `rooms.ts`, `local-room-service.ts`, `room-controller.ts`; run the tests.

## Task 2: complete interface

- [x] Add room create/edit/join/invite/delete/switch dialogs with pending states, validation and feedback.
- [x] Refactor RoomsView for empty/search/error states, member counts, active-room indicators, invitation code and management actions; preserve Vila visual identity.
- [x] Integrate controller into PreviewApp; stop capture on confirmed change/leave/delete and keep selection/presence consistent.
- [x] Remove synthetic session fixtures from the active frontend and keep capture/audio working with the real room model.

## Task 3: verification and delivery

- [x] Run service/controller tests, server-render component checks, typecheck and web build. Use no computer/browser automation.
- [x] Review the diff, record frontend/backend boundaries and update the local source archive and instructions.
