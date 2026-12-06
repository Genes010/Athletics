import { useRef } from "react";
import { formatFps } from "./CameraTile";
import { cameraFrame, fmtTime, timelineBounds, useStore } from "../store";
import {
  addMarker,
  referenceCamera,
  seekTo,
  setMarkerIn,
  setMarkerOut,
  stepFrames,
  togglePlay,
} from "../lib/actions";

const SPEEDS = [0.1, 0.25, 0.5, 1, 1.5, 2];

export function Transport() {
  const cameras = useStore((s) => s.cameras);
  const time = useStore((s) => s.time);
  const playing = useStore((s) => s.playing);
  const speed = useStore((s) => s.speed);
  const markerIn = useStore((s) => s.markerIn);
  const markerOut = useStore((s) => s.markerOut);
  const loop = useStore((s) => s.loop);
  const markers = useStore((s) => s.markers);
  const set = useStore((s) => s.set);
  useStore((s) => s.layout); // referentiecamera hangt af van layout/focus
  useStore((s) => s.focus);

  const { start, end } = timelineBounds(cameras);
  const disabled = end <= start;
  const ref = referenceCamera();
  const span = end - start || 1;
  const pct = (t: number) => `${(100 * (t - start)) / span}%`;
  const trackRef = useRef<HTMLDivElement>(null);

  const scrubAt = (clientX: number) => {
    const r = trackRef.current!.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    seekTo(start + f * span);
  };

  const delta = markerIn !== null && markerOut !== null ? markerOut - markerIn : null;

  return (
    <section className="transport">
      <div className="transport-row">
        <button className="primary play" disabled={disabled} onClick={togglePlay} title="Afspelen / pauzeren (spatie)">
          {playing ? "❚❚ Pauze" : "▶ Afspelen"}
        </button>
        <div className="btn-group">
          <button disabled={disabled} onClick={() => stepFrames(-10)} title="10 frames terug (Shift+←)">
            −10
          </button>
          <button disabled={disabled} onClick={() => stepFrames(-1)} title="1 frame terug (←)">
            −1
          </button>
          <button disabled={disabled} onClick={() => stepFrames(1)} title="1 frame vooruit (→)">
            +1
          </button>
          <button disabled={disabled} onClick={() => stepFrames(10)} title="10 frames vooruit (Shift+→)">
            +10
          </button>
        </div>
        <button disabled={disabled} onClick={() => seekTo(0)} title="Naar syncpunt (Home)">
          ⦿ Syncpunt
        </button>

        <div className="clock">
          <span className="clock-time">Frame {ref ? Math.round((time - start) * ref.fps) : "–"}</span>
          <span className="clock-frame">
            {fmtTime(time)} s{ref ? ` · ${ref.name} beeld ${cameraFrame(ref, time)}` : ""}
          </span>
        </div>

        <span className="spacer" />

        <div className="speed">
          <span>Snelheid</span>
          {SPEEDS.map((v) => (
            <button key={v} className={speed === v ? "on" : ""} onClick={() => set({ speed: v })}>
              {v < 1 ? `${Math.round(v * 100)}%` : `${v}×`}
            </button>
          ))}
        </div>
      </div>

      <div className="timeline-row">
      <div
        className={`track${disabled ? " disabled" : ""}`}
        ref={trackRef}
        onPointerDown={(e) => {
          if (disabled) return;
          (e.target as Element).setPointerCapture(e.pointerId);
          scrubAt(e.clientX);
        }}
        onPointerMove={(e) => e.buttons === 1 && !disabled && scrubAt(e.clientX)}
      >
        {!disabled && (
          <>
            {markerIn !== null && markerOut !== null && (
              <div className="range" style={{ left: pct(markerIn), width: `${(100 * (markerOut - markerIn)) / span}%` }} />
            )}
            {start < 0 && end > 0 && <div className="sync-line" style={{ left: pct(0) }} title="Syncpunt" />}
            {cameras
              .filter((c) => c.ready)
              .map((c) => (
                <div
                  key={c.index}
                  className="cam-span"
                  style={{ left: pct(-c.syncTime), width: `${(100 * c.duration) / span}%`, top: 4 + c.index * 4 }}
                  title={`${c.name}: beschikbare opname`}
                />
              ))}
            {markers.map((m) => (
              <div key={m.id} className="marker-tick" style={{ left: pct(m.time) }} title={m.label} />
            ))}
            {markerIn !== null && <div className="io-tick in" style={{ left: pct(markerIn) }} />}
            {markerOut !== null && <div className="io-tick out" style={{ left: pct(markerOut) }} />}
            <div className="playhead" style={{ left: pct(time) }} />
          </>
        )}
      </div>
        <div
          className="frame-counter"
          title={ref ? `Frame van de tijdlijn (${ref.name}, ${formatFps(ref.fps)} fps). Frame 0 = begin van de tijdlijn.` : ""}
        >
          <span className="fc-label">Frame</span>
          <span className="fc-value">
            {ref ? Math.round((time - start) * ref.fps) : "–"}
            {ref && <small> / {Math.round((end - start) * ref.fps)}</small>}
          </span>
          {ref && <span className="fc-total">sync {fmtFrame(Math.round(time * ref.fps))}</span>}
        </div>
      </div>

      <div className="transport-row small">
        <button disabled={disabled} onClick={setMarkerIn} title="Begin zetten (I)">
          [ Begin
        </button>
        <button disabled={disabled} onClick={setMarkerOut} title="Eind zetten (O)">
          Eind ]
        </button>
        <button disabled={markerIn === null && markerOut === null} onClick={() => set({ markerIn: null, markerOut: null })}>
          Wissen
        </button>
        <label className="check">
          <input type="checkbox" checked={loop} onChange={(e) => set({ loop: e.target.checked })} /> Herhalen
        </label>
        <span className="status">
          Begin {markerIn === null ? "–" : `${fmtTime(markerIn)}s`} · Eind {markerOut === null ? "–" : `${fmtTime(markerOut)}s`}
          {delta !== null && (
            <strong className="delta">
              {" "}
              Δ {delta.toFixed(3)} s{ref ? ` (${Math.round(delta * ref.fps)} frames)` : ""}
            </strong>
          )}
        </span>
        <span className="spacer" />
        <button disabled={disabled} onClick={() => addMarker()} title="Marker toevoegen (M)">
          + Marker
        </button>
        <span className="status">
          {disabled ? "" : `${fmtTime(start)} … ${fmtTime(end)} s`}
        </span>
      </div>
    </section>
  );
}

function fmtFrame(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0";
}
