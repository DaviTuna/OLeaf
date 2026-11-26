import type { CaptureAudio, CaptureSession, CaptureSource } from "./capture-session";
// Membership is checked before permission UI and after asynchronous native acquisition.
export async function startRoomCapture(capture: CaptureSession, source: CaptureSource, audio: CaptureAudio, roomId: string, currentRoom: () => string | null): Promise<boolean> {
  if (!roomId || currentRoom() !== roomId) return false;
  const started = await capture.start(source, audio);
  if (!started) return false;
  if (currentRoom() !== roomId) { capture.stop(); return false; }
  return true;
}
