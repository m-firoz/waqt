import { invoke } from "@tauri-apps/api/core";

/** Sends a line to the app's terminal/log (the window is usually hidden, so its console isn't seen). */
export function log(level: "info" | "warn" | "error", message: string): void {
  (level === "error" ? console.error : console.log)(message);
  invoke("frontend_log", { level, message }).catch(() => {});
}

/** Report uncaught errors from anywhere in the window. */
export function installErrorReporting(): void {
  window.addEventListener("error", (e) => log("error", `Uncaught: ${e.message}`));
  window.addEventListener("unhandledrejection", (e) =>
    log("error", `Unhandled rejection: ${e.reason instanceof Error ? e.reason.message : String(e.reason)}`),
  );
}
