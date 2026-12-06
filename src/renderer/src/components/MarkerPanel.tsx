import { fmtTime, useStore } from "../store";
import { addMarker, seekTo } from "../lib/actions";

export function MarkerPanel() {
  const markers = useStore((s) => s.markers);
  const time = useStore((s) => s.time);
  const set = useStore((s) => s.set);
  const hasVideo = useStore((s) => s.cameras.some((c) => c.ready));

  const rename = (id: string, label: string) =>
    set({ markers: markers.map((m) => (m.id === id ? { ...m, label } : m)) });
  const remove = (id: string) => set({ markers: markers.filter((m) => m.id !== id) });

  return (
    <aside className="side markers">
      <div className="side-head">
        <h2>Markers</h2>
        <button disabled={!hasVideo} onClick={() => addMarker()}>
          + Marker (M)
        </button>
      </div>
      {markers.length === 0 && (
        <p className="hint">
          Zet markers bij belangrijke momenten (afzet, landing, finish). Klik om terug te springen; het verschil met het
          vorige moment staat erbij.
        </p>
      )}
      <ol className="marker-list">
        {markers.map((m, i) => {
          const prev = markers[i - 1];
          const near = Math.abs(m.time - time) < 1e-4;
          return (
            <li key={m.id} className={near ? "current" : ""}>
              <button className="jump" onClick={() => seekTo(m.time)} title="Ga naar marker">
                {fmtTime(m.time)}s
              </button>
              <input value={m.label} onChange={(e) => rename(m.id, e.target.value)} aria-label="Markernaam" />
              {prev && <span className="muted">+{(m.time - prev.time).toFixed(3)}</span>}
              <button className="icon" onClick={() => remove(m.id)} title="Verwijderen">
                ✕
              </button>
            </li>
          );
        })}
      </ol>

      <h3>Sneltoetsen</h3>
      <dl className="keys">
        <dt>Spatie</dt>
        <dd>Afspelen / pauze</dd>
        <dt>← →</dt>
        <dd>1 frame (Shift: 10)</dd>
        <dt>Home</dt>
        <dd>Naar syncpunt</dd>
        <dt>I / O</dt>
        <dd>Begin / eind</dd>
        <dt>M</dt>
        <dd>Marker</dd>
        <dt>1–5</dt>
        <dd>Camera groot</dd>
        <dt>Esc</dt>
        <dd>Terug naar raster</dd>
        <dt>V L A R C P</dt>
        <dd>Gereedschap</dd>
        <dt>Ctrl+Z</dt>
        <dd>Tekening ongedaan</dd>
        <dt>Scroll</dt>
        <dd>Zoomen in beeld</dd>
      </dl>
    </aside>
  );
}
