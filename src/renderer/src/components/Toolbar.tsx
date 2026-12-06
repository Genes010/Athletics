import { useRef } from "react";
import { DRAW_COLORS, useStore, type Layout, type Tool } from "../store";
import { loadFiles, openSession, saveSession } from "../lib/actions";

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
];

export function Toolbar() {
  const tool = useStore((s) => s.tool);
  const color = useStore((s) => s.color);
  const layout = useStore((s) => s.layout);
  const syncOpen = useStore((s) => s.syncOpen);
  const set = useStore((s) => s.set);
  const fileRef = useRef<HTMLInputElement>(null);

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
      <button className={syncOpen ? "on" : ""} onClick={() => set({ syncOpen: !syncOpen })}>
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

      <span className="spacer" />
      <button onClick={() => void openSession()}>Analyse openen</button>
      <button onClick={() => void saveSession()}>Opslaan</button>
    </header>
  );
}
