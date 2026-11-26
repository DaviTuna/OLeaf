import React from "react";
import { createRoot } from "react-dom/client";
import { PreviewApp } from "./PreviewApp";
import "./tokens.css";
import "./preview.css";
import "./oleaf.css";
import "./room-final.css";
import "./settings-final.css";
import "./media-final.css";
import "./gameplay-final.css";
import { loadPreferences, makeAccentPalette } from "./appearance";

const initial = loadPreferences(localStorage),
  theme =
    initial.theme === "system"
      ? matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : initial.theme;
document.documentElement.dataset.theme = theme;
const palette = makeAccentPalette(initial.accent, theme);
for (const [key, value] of Object.entries({
  "--gold": palette.color,
  "--gold-hover": palette.hover,
  "--gold-soft": palette.soft,
  "--gold-line": palette.line,
  "--on-gold": palette.ink,
}))
  document.documentElement.style.setProperty(key, value);
document.documentElement.classList.toggle(
  "no-anim",
  !initial.animations || matchMedia("(prefers-reduced-motion: reduce)").matches,
);

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <PreviewApp />
  </React.StrictMode>,
);
