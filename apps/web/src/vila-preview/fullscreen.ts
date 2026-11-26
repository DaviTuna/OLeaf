export async function toggleStageFullscreen(stage: HTMLElement) {
  if (stage.ownerDocument.fullscreenElement === stage) await stage.ownerDocument.exitFullscreen();
  else await stage.requestFullscreen();
}
