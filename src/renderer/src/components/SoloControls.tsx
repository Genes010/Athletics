import { useEffect, useRef, useState } from "react";
import { fmtTime, type Camera } from "../store";
import { getVideo } from "../lib/engine";
import { endSolo, soloRate, soloSeek, soloStep, soloToTimeline, soloToggle } from "../lib/solo";

const SPEEDS = [0.1, 0.25, 0.5, 1, 2];

/** Eigen afspeelbalk voor een los afgespeelde camera. */
export function SoloControls({ cam }: { cam: Camera }) {
  const [t, setT] = useState(0);
  const [paused, setPaused] = useState(true);
  const [rate, setRate] = useState(1);
  const trackRef = useRef<HTMLDivElement>(null);

  // Positie van de video volgen (alleen dit kleine balkje wordt hertekend).
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const el = getVideo(cam.index);
      if (el) {
        setT(el.currentTime);
        setPaused(el.paused);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [cam.index]);

  const scrub = (clientX: number) => {
    const r = trackRef.current!.getBoundingClientRect();
    soloSeek(Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * cam.duration);
  };
  const frame = Math.floor(t * cam.fps + 1e-6);
  const total = Math.max(0, Math.round(cam.duration * cam.fps) - 1);

  return (
    <div className="solo-bar" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <button className="primary" onClick={soloToggle} title="Afspelen / pauze (spatie)">
        {paused ? "▶" : "❚❚"}
      </button>
      <button onClick={() => soloStep(-1)} title="1 frame terug (←)">
        −1
      </button>
      <button onClick={() => soloStep(1)} title="1 frame vooruit (→)">
        +1
      </button>
      <div
        className="solo-track"
        ref={trackRef}
        onPointerDown={(e) => {
          (e.target as Element).setPointerCapture(e.pointerId);
          scrub(e.clientX);
        }}
        onPointerMove={(e) => e.buttons === 1 && scrub(e.clientX)}
      >
        <div className="solo-fill" style={{ width: `${(100 * t) / (cam.duration || 1)}%` }} />
      </div>
      <span className="solo-frame">
        <strong>Frame {frame}</strong> / {total}
        <small>{fmtTime(t)} s</small>
      </span>
      <select
        value={rate}
        onChange={(e) => {
          const r = Number(e.target.value);
          setRate(r);
          soloRate(r);
        }}
        title="Snelheid"
      >
        {SPEEDS.map((v) => (
          <option key={v} value={v}>
            {v < 1 ? `${Math.round(v * 100)}%` : `${v}×`}
          </option>
        ))}
      </select>
      <button onClick={soloToTimeline} title="Zet de tijdlijn en alle camera's op dit moment">
        Tijdlijn hierheen
      </button>
      <button onClick={endSolo} title="Terug naar synchroon afspelen (Esc)">
        Terug naar sync
      </button>
    </div>
  );
}
