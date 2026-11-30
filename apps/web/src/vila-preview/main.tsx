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
import "./forest-theme.css";
import "./interface-refinement.css";
import "./environments.css";
import "./app-experience.css";
import "./tour-presentation.css";
import "./menu-surfaces.css";
import { applyAppearance, defaultPreferences, loadStartupPreferences } from "./appearance";

let initial = defaultPreferences;
try { initial = loadStartupPreferences(localStorage); } catch { /* Storage can be unavailable. */ }
applyAppearance(initial);
document.documentElement.classList.toggle(
  "no-anim",
  !initial.animations || matchMedia("(prefers-reduced-motion: reduce)").matches,
);

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <PreviewApp />
  </React.StrictMode>,
);
