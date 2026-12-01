import React from "react";
import ReactDOM from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import App from "./App";
import { Pill } from "./pill/Pill";
import "./theme/tokens.css";

// Both windows load this page; each window's label decides what it shows.
// The pill window only draws — all logic runs in the main window.
const isPill = getCurrentWindow().label === "pill";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>{isPill ? <Pill /> : <App />}</React.StrictMode>,
);
