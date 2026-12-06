import { useEffect } from "react";
import { useStore, type Tool } from "./store";
import { initEngine } from "./lib/engine";
import { addMarker, loadFiles, seekTo, setMarkerIn, setMarkerOut, stepFrames, togglePlay } from "./lib/actions";
import { Toolbar } from "./components/Toolbar";
import { CameraTile } from "./components/CameraTile";
import { Transport } from "./components/Transport";
import { SyncPanel } from "./components/SyncPanel";
import { MarkerPanel } from "./components/MarkerPanel";
import { OverlayView } from "./components/OverlayView";

const TOOL_KEYS: Record<string, Tool> = { v: "pan", l: "lijn", a: "hoek", r: "pijl", c: "cirkel", p: "pen" };

export function App() {
  const cameras = useStore((s) => s.cameras);
  const layout = useStore((s) => s.layout);
  const focus = useStore((s) => s.focus);
  const syncOpen = useStore((s) => s.syncOpen);
  const status = useStore((s) => s.status);

  useEffect(() => initEngine(), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input:not([type=range]):not([type=checkbox]):not([type=radio]), textarea, select")) return;
      const s = useStore.getState();
      const k = e.key.toLowerCase();
      if (e.code === "Space") {
        e.preventDefault();
        if (!e.repeat) togglePlay();
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        stepFrames((e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 10 : 1));
      } else if (e.key === "Home") {
        seekTo(0);
      } else if ((e.ctrlKey || e.metaKey) && k === "z") {
        e.preventDefault();
        s.undoDrawing(s.lastDrawCam);
      } else if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
      } else if (k === "i") setMarkerIn();
      else if (k === "o") setMarkerOut();
      else if (k === "m") addMarker();
      else if (e.key >= "1" && e.key <= "5") {
        const i = Number(e.key) - 1;
        if (s.cameras[i].ready) s.set({ layout: "focus", focus: i });
      } else if (e.key === "Escape") s.set({ layout: "raster" });
      else if (TOOL_KEYS[k]) s.set({ tool: TOOL_KEYS[k] });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Bestanden op het hele venster laten vallen = in vrije plekken laden
  useEffect(() => {
    const over = (e: DragEvent) => e.preventDefault();
    const drop = (e: DragEvent) => {
      e.preventDefault();
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length) loadFiles(files);
    };
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, []);

  const main = cameras[focus];
  // Alleen camera's met een video tonen; zonder video's één leeg vak om te beginnen.
  const used = cameras.filter((c) => c.file || c.fileName);
  const visible = used.length ? used : [cameras[0]];
  const others = cameras.filter((c) => c.index !== focus && (c.file || c.fileName));

  return (
    <div className="app">
      <Toolbar />
      <div className="workspace">
        <main className={`cams layout-${layout} n${visible.length}`}>
          {layout === "raster" && visible.map((c) => <CameraTile key={c.index} cam={c} />)}
          {layout === "focus" && (
            <>
              <div className="focus-main">
                <CameraTile cam={main} />
              </div>
              <div className="focus-strip">
                {others.map((c) => (
                  <CameraTile key={c.index} cam={c} />
                ))}
              </div>
            </>
          )}
          {layout === "enkel" && <CameraTile cam={main} />}
          {layout === "overlap" && <OverlayView />}
        </main>
        {syncOpen ? <SyncPanel /> : <MarkerPanel />}
      </div>
      <Transport />
      {status && (
        <div className="statusbar" onClick={() => useStore.getState().set({ status: "" })} title="Klik om te sluiten">
          {status}
        </div>
      )}
    </div>
  );
}
