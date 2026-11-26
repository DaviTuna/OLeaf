'use strict';
function nativeWindowOptions(platform, overlay) {
  return platform === 'darwin' ? {titleBarStyle:'default'} : {titleBarStyle:'hidden',titleBarOverlay:overlay};
}
function updateWindowAppearance(window, overlay, platform) {
  if (platform === 'darwin') window.setBackgroundColor(overlay.color);
  else window.setTitleBarOverlay(overlay);
}
function applicationMenu(platform) {
  return platform === 'darwin' ? [{role:'appMenu'},{role:'editMenu'},{role:'windowMenu'}] : null;
}
module.exports = {nativeWindowOptions, updateWindowAppearance, applicationMenu};
