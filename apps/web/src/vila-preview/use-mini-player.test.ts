import { describe, expect, it } from "vitest";
import { createMiniOpenGuard } from "./use-mini-player";
describe("mini player opening race", () => {
  it("admits only one asynchronous opener at a time", () => {
    const guard = createMiniOpenGuard(),
      first = guard.begin();
    expect(first).not.toBeNull();
    expect(guard.begin()).toBeNull();
    expect(guard.current(first!)).toBe(true);
    guard.finish(first!);
    expect(guard.begin()).not.toBeNull();
  });
  it("invalidates an old authorization without unlocking a newer opener", () => {
    const guard = createMiniOpenGuard(),
      old = guard.begin()!;
    guard.cancel();
    const next = guard.begin()!;
    expect(guard.current(old)).toBe(false);
    expect(guard.current(next)).toBe(true);
    guard.finish(old);
    expect(guard.begin()).toBeNull();
    guard.finish(next);
    expect(guard.begin()).not.toBeNull();
  });
});
