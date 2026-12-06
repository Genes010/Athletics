import { useRef } from "react";
import { CAMERA_COUNT, DRAW_COLORS, useStore, type Layout, type Tool } from "../store";
import { loadFiles, loadIntoSlot, openSession, saveSession } from "../lib/actions";

const TOOLS: Array<{ id: Tool; label: string; key: string; title: string }> = [
  { id: "pan", label: "✋", key: "V", title: "Verschuiven / zoomen (V) — scroll om te zoomen" },
  { id: "lijn", label: "╱", key: "L", title: "Lijn met hoek t.o.v. horizontaal (L)" },
  { id: "hoek", label: "∠", key: "A", title: "Hoek meten: klik arm, hoekpunt, arm (A)" },
  { id: "pijl", label: "➚", key: "R", title: "Pijl (R)" },
  { id: "cirkel", label: "◯", key: "C", title: "Cirkel (C)" },
  { id: "pen", label: "✎", key: "P", title: "Vrij tekenen (P)" },
];

const LAYOUTS: Array<{ id: Layout; label: string }> = [
  { id: "raster", label: "Raster" },
  { id: "focus", label: "Focus" },
  { id: "enkel", label: "Enkel" },
  { id: "overlap", label: "Overlap" },
];

export function Toolbar() {
  const tool = useStore((s) => s.tool);
  const color = useStore((s) => s.color);
  const layout = useStore((s) => s.layout);
  const syncOpen = useStore((s) => s.syncOpen);
  const markersOpen = useStore((s) => s.markersOpen);
  const markerCount = useStore((s) => s.markers.length);
  const set = useStore((s) => s.set);
  const fileRef = useRef<HTMLInputElement>(null);
  const addRef = useRef<HTMLInputElement>(null);
  const cameras = useStore((s) => s.cameras);
  const used = cameras.filter((c) => c.file || c.fileName).length;
  const freeSlot = cameras.find((c) => !c.file && !c.fileName);

  return (
    <header className="toolbar">
      <h1>Camera Analyse</h1>
      <button className="primary" onClick={() => fileRef.current?.click()}>
        Video's openen
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="video/*,.mp4,.mov,.m4v,.webm,.mkv"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files?.length) loadFiles(Array.from(e.target.files));
          e.target.value = "";
        }}
      />
      {used > 0 && (
        <button
          className="add-cam"
          disabled={!freeSlot}
          title={freeSlot ? "Nog een camera toevoegen" : `Maximaal ${CAMERA_COUNT} camera's`}
          onClick={() => addRef.current?.click()}
        >
          + Camera <span className="muted">{used}/{CAMERA_COUNT}</span>
        </button>
      )}
      <input
        ref={addRef}
        type="file"
        accept="video/*,.mp4,.mov,.m4v,.webm,.mkv"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length === 1 && freeSlot) loadIntoSlot(freeSlot.index, files[0]);
          else if (files.length) loadFiles(files);
          e.target.value = "";
        }}
      />
      <button className={syncOpen ? "on" : ""} onClick={() => set({ syncOpen: !syncOpen, markersOpen: false })}>
        ⚡ Synchroniseren
      </button>

      <div className="btn-group">
        {LAYOUTS.map((l) => (
          <button key={l.id} className={layout === l.id ? "on" : ""} onClick={() => set({ layout: l.id })}>
            {l.label}
          </button>
        ))}
      </div>

      <div className="btn-group tools">
        {TOOLS.map((t) => (
          <button key={t.id} className={tool === t.id ? "on" : ""} title={t.title} onClick={() => set({ tool: t.id })}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="colors">
        {DRAW_COLORS.map((c) => (
          <button
            key={c}
            className={`swatch${color === c ? " on" : ""}`}
            style={{ background: c }}
            onClick={() => set({ color: c })}
            aria-label={`Kleur ${c}`}
          />
        ))}
      </div>

      <button
        className={markersOpen && !syncOpen ? "on" : ""}
        onClick={() => set({ markersOpen: !(markersOpen && !syncOpen), syncOpen: false })}
        title="Lijst met markers tonen/verbergen"
      >
        Markers{markerCount ? ` (${markerCount})` : ""}
      </button>
      <span className="spacer" />
      <button
        className="icon"
        title={"Sneltoetsen:\nSpatie  afspelen / pauze\n← →  1 frame (Shift: 10)\nHome  naar syncpunt\nI / O  begin / eind\nM  marker\n1–5 / Esc  camera groot / raster\nV L A R C P  gereedschap\nCtrl+Z  tekening ongedaan\nScroll  zoomen\nAlt + pijltjes  clip verschuiven (overlap)"}
      >
        ⌨
      </button>
      <button onClick={() => void openSession()}>Analyse openen</button>
      <button onClick={() => void saveSession()}>Opslaan</button>
    </header>
  );
}
