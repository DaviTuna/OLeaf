import { it, expect, vi } from "vitest";
import { toggleStageFullscreen } from "./fullscreen";
it("exits an active stage instead of requesting fullscreen again", async () => {
  const exitFullscreen = vi.fn().mockResolvedValue(undefined);
  const document = { fullscreenElement: null, exitFullscreen };
  const stage = { requestFullscreen: vi.fn().mockResolvedValue(undefined), ownerDocument: document };
  await toggleStageFullscreen(stage as unknown as HTMLElement);
  expect(stage.requestFullscreen).toHaveBeenCalledOnce();
  document.fullscreenElement = stage as never;
  await toggleStageFullscreen(stage as unknown as HTMLElement);
  expect(exitFullscreen).toHaveBeenCalledOnce(); expect(stage.requestFullscreen).toHaveBeenCalledOnce();
});
