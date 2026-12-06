import { useEffect, useRef } from "react";
import { cameraFrame, NO_ALIGN, useStore, type Blend, type Camera, type OverlaySettings } from "../store";
import { nudgeAlign, nudgeSync, setAlign } from "../lib/actions";
import { registerVideo, refreshVideos } from "../lib/engine";
import { useSize } from "../lib/useSize";
import { errorText, markLoaded, PRELOAD, recoverVideo, rememberTime } from "../lib/videoErrors";

/** Zelfde herstel als in de camerategel, voor de video's in de overlap. */
function recoveryProps(cam: Camera) {
  return {
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLVideoElement>) => {
      markLoaded(e.currentTarget);
      refreshVideos();
    },
    onTimeUpdate: (e: React.SyntheticEvent<HTMLVideoElement>) => rememberTime(e.currentTarget),
    onSeeked: (e: React.SyntheticEvent<HTMLVideoElement>) => rememberTime(e.currentTarget),
    onError: (e: React.SyntheticEvent<HTMLVideoElement>) => {
      const v = e.currentTarget;
      if (!recoverVideo(v)) useStore.getState().set({ status: `${cam.name} (${cam.fileName}): ${errorText(v)}.` });
    },
  };
}

const BLENDS: Array<{ id: Blend; label: string; title: string }> = [
  { id: "transparant", label: "Doorzichtig", title: "Camera B half doorzichtig over camera A" },
  { id: "kleur", label: "Rood / cyaan", title: "A in rood, B in cyaan: waar ze gelijk zijn wordt het grijs, verschillen kleuren op" },
  { id: "verschil", label: "Verschil", title: "Alleen wat verschilt tussen A en B licht op" },
  { id: "oplichten", label: "Oplichten", title: "Lichtste van beide beelden — goed bij donkere achtergrond" },
  { id: "schuif", label: "Schuif", title: "Schuifbalk: links A, rechts B" },
];

/**
 * Twee camera's over elkaar heen. De video-elementen worden hier zelf
 * aangemaakt en bij de afspeelmotor aangemeld, zodat ze synchroon lopen.
 */
export function OverlayView() {
  const cameras = useStore((s) => s.cameras);
  const ov = useStore((s) => s.overlay);
  const set = useStore((s) => s.set);
  const ready = cameras.filter((c) => c.ready);
  const setOv = (patch: Partial<OverlaySettings>) => set({ overlay: { ...useStore.getState().overlay, ...patch } });

  // Zorg dat A en B geldige, verschillende camera's met video zijn.
  useEffect(() => {
    if (ready.length < 2) return;
    const ids = ready.map((c) => c.index);
    let { a, b } = ov;
    if (!ids.includes(a)) a = ids.find((i) => i !== b) ?? ids[0];
    if (!ids.includes(b) || b === a) b = ids.find((i) => i !== a)!;
    if (a !== ov.a || b !== ov.b) setOv({ a, b });
  }, [ready.map((c) => c.index).join(","), ov.a, ov.b]);

  if (ready.length < 2) {
    return (
      <div className="overlay-empty">
        <p>Voor overlap zijn minimaal twee camera's met video nodig.</p>
        <div className="row gap">
          <button className="primary" onClick={() => document.querySelector<HTMLButtonElement>(".add-cam")?.click()}>
            + Camera toevoegen
          </button>
          <button onClick={() => set({ layout: "raster" })}>Terug naar raster</button>
        </div>
      </div>
    );
  }
  const camA = cameras[ov.a];
  const camB = cameras[ov.b];
  if (!camA?.ready || !camB?.ready || ov.a === ov.b) return null;
  const moving = ov.move === "a" ? camA : camB;

  return (
    <section className="overlap">
      <div className="overlap-bar">
        <label>
          <span className="swatch-dot a" /> A
          <select value={ov.a} onChange={(e) => setOv({ a: Number(e.target.value) })}>
            {ready.map((c) => (
              <option key={c.index} value={c.index} disabled={c.index === ov.b}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <button className="icon" title="A en B omwisselen" onClick={() => setOv({ a: ov.b, b: ov.a })}>
          ⇄
        </button>
        <label>
          <span className="swatch-dot b" /> B
          <select value={ov.b} onChange={(e) => setOv({ b: Number(e.target.value) })}>
            {ready.map((c) => (
              <option key={c.index} value={c.index} disabled={c.index === ov.a}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <div className="btn-group">
          {BLENDS.map((m) => (
            <button key={m.id} className={ov.blend === m.id ? "on" : ""} title={m.title} onClick={() => setOv({ blend: m.id })}>
              {m.label}
            </button>
          ))}
        </div>
        {ov.blend !== "verschil" && (
          <label className="amount">
            {ov.blend === "schuif" ? "Positie" : "A"}
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={ov.amount}
              onChange={(e) => setOv({ amount: Number(e.target.value) })}
            />
            {ov.blend === "schuif" ? "" : "B"}
          </label>
        )}
        <span className="spacer" />
      </div>
      <div className="overlap-bar second">
        <span className="muted">Bijstellen:</span>
        <div className="btn-group">
          <button className={ov.move === "a" ? "on" : ""} onClick={() => setOv({ move: "a" })} title="Camera A bijstellen">
            <span className="swatch-dot a" /> A
          </button>
          <button className={ov.move === "b" ? "on" : ""} onClick={() => setOv({ move: "b" })} title="Camera B bijstellen">
            <span className="swatch-dot b" /> B
          </button>
        </div>
        <span className="group-label">Sync</span>
        <button onClick={() => nudgeSync(moving.index, -1, false)} title="Clip 1 frame terug">
          −1
        </button>
        <button onClick={() => nudgeSync(moving.index, 1, false)} title="Clip 1 frame vooruit">
          +1
        </button>
        <span className="group-label">Positie</span>
        <div className="arrows" title="Clip per pixel verschuiven (Alt + pijltjes; Shift = 10 px)">
          <button onClick={(e) => nudgeAlign(e.shiftKey ? -10 : -1, 0)}>←</button>
          <button onClick={(e) => nudgeAlign(0, e.shiftKey ? -10 : -1)}>↑</button>
          <button onClick={(e) => nudgeAlign(0, e.shiftKey ? 10 : 1)}>↓</button>
          <button onClick={(e) => nudgeAlign(e.shiftKey ? 10 : 1, 0)}>→</button>
        </div>
        <span className="group-label">Grootte</span>
        <button onClick={() => setAlign(moving.index, { scale: moving.align.scale / 1.01 })} title="1% kleiner">
          −
        </button>
        <span className="num">{Math.round(moving.align.scale * 100)}%</span>
        <button onClick={() => setAlign(moving.index, { scale: moving.align.scale * 1.01 })} title="1% groter">
          +
        </button>
        <span className="num muted">
          {Math.round(moving.align.dx * camA.width)}, {Math.round(moving.align.dy * camA.height)} px
        </span>
        {(moving.align.dx !== 0 || moving.align.dy !== 0 || moving.align.scale !== 1) && (
          <button onClick={() => setAlign(moving.index, NO_ALIGN)} title="Positie en grootte van deze clip terugzetten">
            Reset
          </button>
        )}
      </div>
      <OverlayStage camA={camA} camB={camB} ov={ov} setOv={setOv} />
    </section>
  );
}

function OverlayStage(props: {
  camA: Camera;
  camB: Camera;
  ov: OverlaySettings;
  setOv: (p: Partial<OverlaySettings>) => void;
}) {
  const { camA, camB, ov, setOv } = props;
  const [stageRef, stage] = useSize<HTMLDivElement>();
  const refA = useRef<HTMLVideoElement>(null);
  const refB = useRef<HTMLVideoElement>(null);
  const drag = useRef<{ x: number; y: number; dx: number; dy: number; mode: "move" | "wipe" } | null>(null);
  const moving = ov.move === "a" ? camA : camB;

  useEffect(() => {
    registerVideo(camA.index, refA.current);
    registerVideo(camB.index, refB.current);
    refreshVideos();
    return () => {
      registerVideo(camA.index, null);
      registerVideo(camB.index, null);
    };
  }, [camA.index, camB.index, camA.url, camB.url]);

  // Vak met de beeldverhouding van camera A
  const ar = camA.width / camA.height;
  let bw = stage.width;
  let bh = bw / ar;
  if (bh > stage.height) {
    bh = stage.height;
    bw = bh * ar;
  }

  const place = (al: Camera["align"]) => `translate(${al.dx * 100}%, ${al.dy * 100}%) scale(${al.scale})`;
  const styleB: React.CSSProperties = { transform: place(camB.align) };
  const styleA: React.CSSProperties = { transform: place(camA.align) };
  switch (ov.blend) {
    case "transparant":
      styleB.opacity = ov.amount;
      break;
    case "kleur":
      styleA.filter = "url(#tint-red)";
      styleB.filter = "url(#tint-cyan)";
      styleB.mixBlendMode = "screen";
      // Schuif bepaalt de verhouding: helderheid van A vs B
      styleA.opacity = Math.min(1, 2 * (1 - ov.amount));
      styleB.opacity = Math.min(1, 2 * ov.amount);
      break;
    case "verschil":
      styleB.mixBlendMode = "difference";
      break;
    case "oplichten":
      styleB.mixBlendMode = "lighten";
      styleA.opacity = Math.min(1, 2 * (1 - ov.amount));
      styleB.opacity = Math.min(1, 2 * ov.amount);
      break;
    case "schuif":
      styleB.clipPath = `inset(0 0 0 ${ov.amount * 100}%)`;
      break;
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = {
      x: e.clientX,
      y: e.clientY,
      dx: moving.align.dx,
      dy: moving.align.dy,
      mode: ov.blend === "schuif" && !e.shiftKey ? "wipe" : "move",
    };
    if (drag.current.mode === "wipe") moveWipe(e.clientX);
  };
  const moveWipe = (clientX: number) => {
    const r = stageRef.current!.querySelector(".ov-box")!.getBoundingClientRect();
    setOv({ amount: Math.max(0, Math.min(1, (clientX - r.left) / r.width)) });
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (d.mode === "wipe") return moveWipe(e.clientX);
    setAlign(moving.index, { dx: d.dx + (e.clientX - d.x) / bw, dy: d.dy + (e.clientY - d.y) / bh });
  };
  const onWheel = (e: React.WheelEvent) => {
    setAlign(moving.index, { scale: Math.max(0.2, Math.min(5, moving.align.scale * Math.exp(-e.deltaY * 0.001))) });
  };

  return (
    <div
      ref={stageRef}
      className="overlap-stage"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={() => (drag.current = null)}
      onWheel={onWheel}
    >
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
        <filter id="tint-red" colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values="0.3 0.59 0.11 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" />
        </filter>
        <filter id="tint-cyan" colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values="0 0 0 0 0  0.3 0.59 0.11 0 0  0.3 0.59 0.11 0 0  0 0 0 1 0" />
        </filter>
      </svg>
      <div className="ov-box" style={{ width: bw, height: bh }}>
        <video ref={refA} src={camA.url} muted playsInline preload={PRELOAD} style={styleA} {...recoveryProps(camA)} />
        <video ref={refB} src={camB.url} muted playsInline preload={PRELOAD} className="ov-b" style={styleB} {...recoveryProps(camB)} />
        {ov.blend === "schuif" && <div className="wipe-line" style={{ left: `${ov.amount * 100}%` }} />}
      </div>
      <div className="frame-badge ov-badge-a">
        A · {camA.name} · F <LiveFrame cam={camA} />
      </div>
      <div className="frame-badge ov-badge-b">
        B · {camB.name} · F <LiveFrame cam={camB} />
      </div>
      <div className="ov-hint">
        {ov.blend === "schuif" ? `Sleep om te schuiven · Shift+slepen verplaatst ${ov.move.toUpperCase()}` : `Sleep om ${ov.move.toUpperCase()} te verplaatsen`} · scroll = grootte · Alt+pijltjes = per pixel
      </div>
    </div>
  );
}

/** Alleen dit getal volgt de tijd, zodat de video's niet elk frame opnieuw worden opgebouwd. */
function LiveFrame({ cam }: { cam: Camera }) {
  const time = useStore((s) => s.time);
  return <>{cameraFrame(cam, time)}</>;
}
