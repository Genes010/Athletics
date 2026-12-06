import { useEffect, useRef, useState } from "react";
import { cameraFrame, uid, useStore, type Camera, type Drawing, type Pt } from "../store";
import { registerVideo, refreshVideos } from "../lib/engine";
import { loadFiles, loadIntoSlot, nudgeSync, removeCamera } from "../lib/actions";
import { DrawingShape } from "./Drawings";
import { SoloControls } from "./SoloControls";
import { errorText, markLoaded, PRELOAD, recoverVideo, rememberTime } from "../lib/videoErrors";
import { soloToTimeline } from "../lib/solo";
import { useSize } from "../lib/useSize";

interface View {
  zoom: number;
  x: number; // pan in schermpixels
  y: number;
}

export function CameraTile({ cam }: { cam: Camera }) {
  const solo = useStore((s) => s.solo);
  const tool = useStore((s) => s.tool);
  const color = useStore((s) => s.color);
  const audioCam = useStore((s) => s.audioCam);
  const layout = useStore((s) => s.layout);
  const focus = useStore((s) => s.focus);
  const set = useStore((s) => s.set);
  const updateCamera = useStore((s) => s.updateCamera);
  const addDrawing = useStore((s) => s.addDrawing);

  const videoRef = useRef<HTMLVideoElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [stageRef, stage] = useSize<HTMLDivElement>();
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 });
  const [draft, setDraft] = useState<Drawing | null>(null);
  const [hover, setHover] = useState<Pt | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const panRef = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);

  useEffect(() => {
    registerVideo(cam.index, videoRef.current);
    return () => {
      // Verdwijnt de camera die in focus los speelt? Eerst zijn moment overnemen.
      if (useStore.getState().solo === cam.index) soloToTimeline();
      registerVideo(cam.index, null);
    };
  }, [cam.index, cam.url]);

  // Nieuwe video → zoom resetten
  useEffect(() => setView({ zoom: 1, x: 0, y: 0 }), [cam.url]);

  // Passend vak met de beeldverhouding van de video
  const ar = cam.width / cam.height;
  let bw = stage.width;
  let bh = bw / ar;
  if (bh > stage.height) {
    bh = stage.height;
    bw = bh * ar;
  }

  const toVideo = (e: React.PointerEvent | React.MouseEvent): Pt | null => {
    const r = boxRef.current?.getBoundingClientRect();
    if (!r || !r.width) return null;
    return {
      x: ((e.clientX - r.left) / r.width) * cam.width,
      y: ((e.clientY - r.top) / r.height) * cam.height,
    };
  };

  const onWheel = (e: React.WheelEvent) => {
    if (!cam.ready) return;
    const r = stageRef.current!.getBoundingClientRect();
    const mx = e.clientX - r.left - r.width / 2;
    const my = e.clientY - r.top - r.height / 2;
    setView((v) => {
      const zoom = Math.max(1, Math.min(12, v.zoom * Math.exp(-e.deltaY * 0.0015)));
      if (zoom === 1) return { zoom: 1, x: 0, y: 0 };
      const k = zoom / v.zoom;
      return { zoom, x: mx - (mx - v.x) * k, y: my - (my - v.y) * k };
    });
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!cam.ready || e.button !== 0) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    if (tool === "pan" || e.altKey) {
      panRef.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
      return;
    }
    const p = toVideo(e);
    if (!p) return;
    if (tool === "hoek") {
      // Hoek: drie klikken (arm, hoekpunt, arm)
      const pts = draft?.kind === "hoek" ? [...draft.points, p] : [p];
      if (pts.length === 3) {
        addDrawing(cam.index, { id: uid(), kind: "hoek", points: pts, color });
        setDraft(null);
      } else setDraft({ id: "draft", kind: "hoek", points: pts, color });
      return;
    }
    setDraft({ id: "draft", kind: tool, points: tool === "pen" ? [p] : [p, p], color });
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (panRef.current) {
      const s = panRef.current;
      setView((v) => (v.zoom === 1 ? v : { ...v, x: s.vx + e.clientX - s.x, y: s.vy + e.clientY - s.y }));
      return;
    }
    const p = toVideo(e);
    if (tool === "hoek") setHover(p);
    if (!draft || !p || draft.kind === "hoek") return;
    if (draft.kind === "pen") setDraft({ ...draft, points: [...draft.points, p] });
    else setDraft({ ...draft, points: [draft.points[0], p] });
  };

  const onPointerUp = () => {
    if (panRef.current) {
      panRef.current = null;
      return;
    }
    if (!draft || draft.kind === "hoek") return;
    const [a, b] = [draft.points[0], draft.points[draft.points.length - 1]];
    if (Math.hypot(b.x - a.x, b.y - a.y) > cam.width / 200) {
      addDrawing(cam.index, { ...draft, id: uid() });
    }
    setDraft(null);
  };

  // Escape annuleert een half getekende vorm
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDraft(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => setDraft(null), [tool]);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    const f = Array.from(e.dataTransfer.files).find((f) => f.type.startsWith("video") || /\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name));
    if (f) loadIntoSlot(cam.index, f);
  };

  const isSolo = solo === cam.index;
  const scale = cam.width / 1280;
  const shownDraft =
    draft?.kind === "hoek" && hover ? { ...draft, points: [...draft.points, hover] } : draft;
  const isFocus = layout !== "raster" && focus === cam.index;

  return (
    <article
      className={`tile${isFocus ? " focused" : ""}${dragOver ? " dragover" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
    >
      <header className="tile-head">
        <input
          className="cam-name"
          value={cam.name}
          onChange={(e) => updateCamera(cam.index, { name: e.target.value })}
          aria-label="Cameranaam"
        />
        {cam.ready && (
          <span className="tile-info" title={cam.fileName}>
            {cam.fileName} · {formatFps(cam.fps)} fps
          </span>
        )}
        <span className="spacer" />
        {cam.ready && (
          <>
            {!isSolo && (
            <span className="nudge" title="Sync van deze clip per frame bijstellen">
              <button onClick={() => nudgeSync(cam.index, -1, false)} title="Clip 1 frame terug: toont op hetzelfde moment het vorige beeld">
                −1
              </button>
              <span>sync</span>
              <button onClick={() => nudgeSync(cam.index, 1, false)} title="Clip 1 frame vooruit: toont op hetzelfde moment het volgende beeld">
                +1
              </button>
            </span>
            )}
            <button
              className={`icon${audioCam === cam.index ? " on" : ""}`}
              title="Geluid van deze camera"
              onClick={() => set({ audioCam: cam.index })}
            >
              {audioCam === cam.index ? "🔊" : "🔈"}
            </button>
            <button className="icon optional" title="Snapshot (PNG) opslaan" onClick={() => snapshot(cam, videoRef.current, boxRef.current)}>
              📷
            </button>
            {cam.drawings.length > 0 && (
              <button className="icon optional" title="Tekeningen wissen" onClick={() => useStore.getState().clearDrawings(cam.index)}>
                ⌫
              </button>
            )}
            {view.zoom > 1 && (
              <button className="icon" title="Zoom resetten" onClick={() => setView({ zoom: 1, x: 0, y: 0 })}>
                {view.zoom.toFixed(1)}×
              </button>
            )}
            <button
              className="icon"
              title={isFocus ? "Terug naar raster" : "Groot weergeven"}
              onClick={() => set(isFocus ? { layout: "raster" } : { layout: "focus", focus: cam.index })}
            >
              {isFocus ? "▣" : "⤢"}
            </button>
          </>
        )}
        <button className="icon optional" title="Video openen" onClick={() => fileRef.current?.click()}>
          📂
        </button>
        {cam.file && (
          <button className="icon optional" title="Camera leegmaken" onClick={() => removeCamera(cam.index)}>
            ✕
          </button>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="video/*,.mp4,.mov,.m4v,.webm,.mkv"
          hidden
          multiple={!cam.file && !cam.fileName}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length > 1) loadFiles(files);
            else if (files[0]) loadIntoSlot(cam.index, files[0]);
            e.target.value = "";
          }}
        />
      </header>

      <div
        ref={stageRef}
        className={`stage tool-${tool}`}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => setHover(null)}
        onDoubleClick={() => tool === "pan" && cam.ready && set(isFocus ? { layout: "raster" } : { layout: "focus", focus: cam.index })}
      >
        {!cam.file && (
          <button className="empty" onClick={() => fileRef.current?.click()}>
            <strong>{cam.fileName ? `Open ${cam.fileName}` : "Video's openen"}</strong>
            <span>{cam.fileName ? "of sleep het bestand hierheen" : "1 tot 5 camera's — of sleep ze hierheen"}</span>
          </button>
        )}
        {cam.url && (
          <div
            ref={boxRef}
            className="box"
            style={{
              width: bw,
              height: bh,
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
            }}
          >
            <video
              ref={videoRef}
              src={cam.url}
              muted
              playsInline
              preload={PRELOAD}
              onTimeUpdate={(e) => rememberTime(e.currentTarget)}
              onSeeked={(e) => rememberTime(e.currentTarget)}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (!Number.isFinite(v.duration)) return;
                markLoaded(v);
                if (cam.ready) return; // herladen na herstel: gegevens zijn al bekend
                updateCamera(cam.index, {
                  ready: true,
                  duration: v.duration,
                  width: v.videoWidth || 16,
                  height: v.videoHeight || 9,
                });
                setTimeout(refreshVideos, 0);
              }}
              onError={(e) => {
                const v = e.currentTarget;
                const recovering = recoverVideo(v, () => {
                  // Tweede poging: nieuwe blob-URL voor hetzelfde bestand.
                  const c = useStore.getState().cameras[cam.index];
                  if (!c.file) return null;
                  const url = URL.createObjectURL(c.file);
                  URL.revokeObjectURL(c.url);
                  updateCamera(cam.index, { url });
                  return url;
                });
                if (!recovering) set({ status: `${cam.name} (${cam.fileName}): ${errorText(v)}.` });
              }}
            />
            <svg viewBox={`0 0 ${cam.width} ${cam.height}`} className="overlay">
              {cam.drawings.map((d) => (
                <DrawingShape key={d.id} d={d} scale={scale / view.zoom} />
              ))}
              {shownDraft && <DrawingShape d={shownDraft} scale={scale / view.zoom} />}
            </svg>
          </div>
        )}
        {cam.ready && !isSolo && <FrameBadge cam={cam} />}
        {cam.detecting && <div className="detecting">{cam.detecting}</div>}
        {cam.file && !cam.ready && <LoadingInfo video={videoRef} />}
      </div>
      {isSolo && <SoloControls cam={cam} />}
    </article>
  );
}

/**
 * Framenummer van deze camera. Apart onderdeel zodat tijdens afspelen alleen
 * dit label per frame wordt bijgewerkt en niet de hele tegel (scheelt veel op iPad).
 */
function FrameBadge({ cam }: { cam: Camera }) {
  const time = useStore((s) => s.time);
  const videoTime = time + cam.syncTime;
  const outOfRange = videoTime < 0 || videoTime >= cam.duration;
  return (
    <>
      <div className="frame-badge">
        F {cameraFrame(cam, time)}
        <small>{videoTime.toFixed(3)}s</small>
      </div>
      {outOfRange && <div className="out-of-range">Buiten opname</div>}
    </>
  );
}

export function formatFps(fps: number): string {
  return new Intl.NumberFormat("nl-NL", { maximumFractionDigits: 3 }).format(fps);
}

/** Huidig frame + tekeningen als PNG downloaden (op volle videoresolutie). */
async function snapshot(cam: Camera, video: HTMLVideoElement | null, box: HTMLDivElement | null) {
  if (!video) return;
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(video, 0, 0);
  const svg = box?.querySelector("svg");
  if (svg && cam.drawings.length) {
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", String(canvas.width));
    clone.setAttribute("height", String(canvas.height));
    const url = URL.createObjectURL(new Blob([clone.outerHTML], { type: "image/svg+xml" }));
    const img = new Image();
    await new Promise((res) => {
      img.onload = res;
      img.onerror = res;
      img.src = url;
    });
    ctx.drawImage(img, 0, 0);
    URL.revokeObjectURL(url);
  }
  const frame = Math.floor(video.currentTime * cam.fps + 1e-6);
  canvas.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${cam.name.replace(/\W+/g, "_")}_frame${frame}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }, "image/png");
}

/** "Laden…", en na 4 s wat de browser over de video meldt (diagnose op iPad). */
function LoadingInfo({ video }: { video: React.RefObject<HTMLVideoElement> }) {
  const [info, setInfo] = useState("");
  useEffect(() => {
    const id = setInterval(() => {
      const v = video.current;
      if (!v) return setInfo("geen video-element");
      setInfo(`readyState ${v.readyState} · network ${v.networkState}${v.error ? ` · fout ${v.error.code}` : ""}`);
    }, 4000);
    return () => clearInterval(id);
  }, [video]);
  return (
    <div className="detecting">
      Laden…{info && <small style={{ display: "block", fontWeight: 400 }}>{info}</small>}
    </div>
  );
}
