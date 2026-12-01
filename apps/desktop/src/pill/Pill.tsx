import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { Menu, MenuItem, PredefinedMenuItem } from "@tauri-apps/api/menu";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { PILL_EVENTS, type PillAction, type PillSize, type PillView } from "./protocol";
import "./pill.css";

const DRAG_THRESHOLD_PX = 4;
const sendAction = (action: PillAction) => void emit(PILL_EVENTS.action, action);

async function showContextMenu() {
  const menu = await Menu.new({
    items: [
      await MenuItem.new({ id: "hide-hour", text: "Hide for 1 hour", action: () => sendAction("hide-hour") }),
      await MenuItem.new({ id: "hide-next", text: "Hide until the next prayer", action: () => sendAction("hide-next-prayer") }),
      await MenuItem.new({ id: "off", text: "Turn off the pill", action: () => sendAction("turn-off") }),
      await PredefinedMenuItem.new({ item: "Separator" }),
      await MenuItem.new({ id: "open", text: "Open Waqt", action: () => void invoke("show_panel") }),
    ],
  });
  await menu.popup();
}

/** The floating pill. It only draws what the main window sends and reports what the user does. */
export function Pill() {
  const [view, setView] = useState<PillView | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; y: number; dragging: boolean } | null>(null);

  useEffect(() => {
    document.documentElement.classList.add("pill-window");
    const unlisten = listen<PillView>(PILL_EVENTS.state, (e) => setView(e.payload));
    void emit(PILL_EVENTS.ready, null);
    return () => void unlisten.then((u) => u());
  }, []);

  // Tell the main window how big the content is, so it can size and place the window.
  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const report = () => {
      const size: PillSize = { width: Math.ceil(el.scrollWidth), height: Math.ceil(el.offsetHeight) };
      void emit(PILL_EVENTS.size, size);
    };
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [view?.label, view?.canTick]);

  if (!view) return null;

  // Click opens the panel; press-and-move drags the pill.
  const onMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    press.current = { x: e.screenX, y: e.screenY, dragging: false };
  };
  const onMouseMove = (e: React.MouseEvent) => {
    const p = press.current;
    if (!p || p.dragging) return;
    if (Math.abs(e.screenX - p.x) + Math.abs(e.screenY - p.y) >= DRAG_THRESHOLD_PX) {
      p.dragging = true;
      void getCurrentWindow().startDragging();
    }
  };
  const onMouseUp = (e: React.MouseEvent) => {
    const p = press.current;
    press.current = null;
    if (e.button === 0 && p && !p.dragging) void invoke("show_panel");
  };

  return (
    <div
      ref={contentRef}
      className={`pill pill--${view.mode}`}
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onMouseLeave={() => (press.current = null)}
      onContextMenu={(e) => {
        e.preventDefault();
        void showContextMenu();
      }}
      role="status"
      aria-live="polite"
    >
      <span className="pill__label">{view.label}</span>
      {view.canTick && (
        <button
          className="pill__tick"
          title={view.tickName ? `Mark ${view.tickName} prayed` : "Mark prayed"}
          aria-label={view.tickName ? `Mark ${view.tickName} prayed` : "Mark prayed"}
          onMouseDown={(e) => e.stopPropagation()}
          onMouseUp={(e) => e.stopPropagation()}
          onClick={() => sendAction("tick")}
        >
          ✓
        </button>
      )}
    </div>
  );
}
