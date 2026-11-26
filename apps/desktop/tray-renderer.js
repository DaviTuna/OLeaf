document.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (button) window.oleafTray.action(button.dataset.action);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") window.oleafTray.action("hide");
});
let layoutRevision = 0, lastLayout = "";
const menu = document.querySelector(".menu");
function reportLayout() {
  if (!layoutRevision) return;
  // A resize can remove a scrollbar and change text wrapping. Measure again
  // after that reflow; suppress identical replies to keep the cycle bounded.
  const height = Math.ceil(menu.scrollHeight + 18);
  const key = `${layoutRevision}:${height}`;
  if (lastLayout === key) return;
  lastLayout = key;
  window.oleafTray.layout({revision: layoutRevision, height});
}
new ResizeObserver(reportLayout).observe(menu);
window.oleafTray.onStatus((state) => {
  layoutRevision = state.layoutRevision;
  document.getElementById("status").textContent = state.rooms
    ? `${state.rooms} ${state.rooms === 1 ? "sala conectada" : "salas conectadas"}`
    : "Em segundo plano";
  document.getElementById("screen").classList.toggle("off", !state.screen);
  document.getElementById("camera").classList.toggle("off", !state.camera);
  document.getElementById("room").classList.toggle("off", !state.rooms);
  document.getElementById("activity").classList.toggle("off", !state.rooms);
  document.getElementById("activity-name").textContent = state.roomName || "Sua sala";
  document.getElementById("activity-kind").textContent = state.screen ? "Transmitindo tela" : state.camera ? "Câmera ligada" : "Na sala";
  document.getElementById("activity-detail").textContent = state.screen ? (state.audio ? "Tela e áudio ativos" : "Tela ativa · áudio desligado") : state.camera ? "Vídeo ativo" : "Conexão mantida em segundo plano";
  // scrollHeight includes the full content even when a short monitor requires
  // scrolling; add the menu border and its two transparent margins.
  reportLayout();
});
