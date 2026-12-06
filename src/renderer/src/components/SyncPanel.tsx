import { useStore, type Camera, type Detection } from "../store";
import {
  chooseMethod,
  detect,
  detectAll,
  nudgeSync,
  seekTo,
  setClapDistance,
  setSyncTime,
  syncToCurrentFrame,
} from "../lib/actions";
import { formatFps } from "./CameraTile";

export function SyncPanel() {
  const cameras = useStore((s) => s.cameras);
  const searchFrom = useStore((s) => s.searchFrom);
  const searchTo = useStore((s) => s.searchTo);
  const set = useStore((s) => s.set);
  const ready = cameras.filter((c) => c.ready);
  const busy = cameras.some((c) => c.detecting);

  return (
    <aside className="side sync">
      <div className="side-head">
        <h2>Synchroniseren</h2>
        <button className="icon" onClick={() => set({ syncOpen: false })} title="Sluiten">
          ✕
        </button>
      </div>
      <p className="hint">
        Geef bij de start een <strong>lichtflits</strong> en een <strong>handklap</strong> die alle camera's zien en horen.
        Na het synchroniseren toont tijd <strong>0</strong> bij elke camera dat moment.
      </p>

      <div className="search-window">
        <span>Zoeken tussen</span>
        <input
          type="number"
          min={0}
          step={1}
          value={searchFrom}
          onChange={(e) => set({ searchFrom: Math.max(0, Number(e.target.value)) })}
        />
        <span>en</span>
        <input
          type="number"
          min={1}
          step={1}
          value={searchTo}
          onChange={(e) => set({ searchTo: Math.max(1, Number(e.target.value)) })}
        />
        <span>s van elke video</span>
      </div>
      <div className="row gap">
        <button className="primary" disabled={!ready.length || busy} onClick={() => detectAll("flits")}>
          ⚡ Zoek flits (alle)
        </button>
        <button className="primary" disabled={!ready.length || busy} onClick={() => detectAll("klap")}>
          👏 Zoek klap (alle)
        </button>
      </div>
      <p className="hint small">
        Tip: houd het zoekvenster kort rond de flits/klap, zodat een startschot of andere knal niet wordt aangezien voor de klap.
      </p>

      {ready.length === 0 && <p className="hint">Open eerst video's.</p>}
      {ready.map((cam) => (
        <CameraSync key={cam.index} cam={cam} />
      ))}

      {ready.length > 0 && (
        <button className="wide" onClick={() => seekTo(0)}>
          ⦿ Controleer: ga naar syncpunt
        </button>
      )}
    </aside>
  );
}

function CameraSync({ cam }: { cam: Camera }) {
  const updateCamera = useStore((s) => s.updateCamera);
  const syncFrame = Math.round(cam.syncTime * cam.fps);
  const busy = !!cam.detecting;
  const diffMs =
    cam.flash && cam.clap ? (cam.clap.time - cam.clapDistance / 343 - cam.flash.time) * 1000 : null;

  return (
    <section className="cam-sync">
      <header>
        <strong>{cam.name}</strong>
        <span className="muted">{cam.fileName}</span>
      </header>

      <div className="grid2">
        <label>
          FPS
          <input
            type="number"
            min={1}
            max={1000}
            step="any"
            value={cam.fps}
            onChange={(e) => {
              const fps = Math.max(1, Math.min(1000, Number(e.target.value) || 30));
              updateCamera(cam.index, { fps, fpsSource: "handmatig" });
            }}
          />
          <span className={`tag ${cam.fpsSource}`}>{fpsLabel(cam)}</span>
        </label>
        <label>
          Syncframe
          <input
            type="number"
            min={0}
            step={1}
            value={syncFrame}
            onChange={(e) => {
              setSyncTime(cam.index, Math.round(Number(e.target.value) || 0) / cam.fps);
              seekTo(0);
            }}
          />
          <span className="muted">{cam.syncTime.toFixed(3)} s</span>
        </label>
      </div>

      <div className="row gap">
        <button onClick={() => nudgeSync(cam.index, -10)}>−10</button>
        <button onClick={() => nudgeSync(cam.index, -1)}>−1</button>
        <button onClick={() => nudgeSync(cam.index, 1)}>+1</button>
        <button onClick={() => nudgeSync(cam.index, 10)}>+10</button>
        <button onClick={() => syncToCurrentFrame(cam.index)} title="Het beeld dat deze camera nu laat zien wordt het syncmoment">
          Zet op huidig beeld
        </button>
      </div>

      <div className="methods">
        <MethodRow
          label="⚡ Flits"
          active={cam.method === "flits"}
          result={cam.flash}
          fps={cam.fps}
          busy={busy}
          onPick={() => chooseMethod(cam.index, "flits")}
          onDetect={() => detect(cam.index, "flits")}
        />
        <MethodRow
          label="👏 Klap"
          active={cam.method === "klap"}
          result={cam.clap}
          fps={cam.fps}
          busy={busy}
          onPick={() => chooseMethod(cam.index, "klap")}
          onDetect={() => detect(cam.index, "klap")}
          extra={
            <label className="distance" title="Geluid reist 343 m/s: per meter afstand komt de klap 2,9 ms later aan.">
              afstand
              <input
                type="number"
                min={0}
                step={0.5}
                value={cam.clapDistance}
                onChange={(e) => setClapDistance(cam.index, Number(e.target.value) || 0)}
              />
              m
            </label>
          }
        />
        <label className={`method${cam.method === "handmatig" ? " on" : ""}`}>
          <input type="radio" checked={cam.method === "handmatig"} onChange={() => chooseMethod(cam.index, "handmatig")} />
          Handmatig
        </label>
      </div>
      {diffMs !== null && (
        <p className={`hint small${Math.abs(diffMs) > 1000 / cam.fps ? " warn" : ""}`}>
          Klap t.o.v. flits: {diffMs >= 0 ? "+" : ""}
          {diffMs.toFixed(1)} ms ({(diffMs / (1000 / cam.fps)).toFixed(1)} frames)
          {Math.abs(diffMs) > 1000 / cam.fps && " — controleer de klapafstand of het zoekvenster"}
        </p>
      )}
    </section>
  );
}

function MethodRow(props: {
  label: string;
  active: boolean;
  result: Detection | null;
  fps: number;
  busy: boolean;
  onPick: () => void;
  onDetect: () => void;
  extra?: React.ReactNode;
}) {
  const { label, active, result, fps, busy, onPick, onDetect, extra } = props;
  return (
    <div className={`method${active ? " on" : ""}`}>
      <label>
        <input type="radio" checked={active} disabled={!result} onChange={onPick} />
        {label}
      </label>
      <span className="result">
        {result ? (
          <>
            frame {Math.round(result.time * fps)} · {result.time.toFixed(3)} s
            <span className={`conf ${result.confidence >= 3 ? "good" : result.confidence >= 1.5 ? "ok" : "bad"}`}>
              {result.confidence >= 3 ? "duidelijk" : result.confidence >= 1.5 ? "redelijk" : "twijfelachtig"}
            </span>
          </>
        ) : (
          <span className="muted">nog niet gezocht</span>
        )}
      </span>
      {extra}
      <button disabled={busy} onClick={onDetect}>
        Zoek
      </button>
    </div>
  );
}

function fpsLabel(cam: Camera): string {
  switch (cam.fpsSource) {
    case "zoeken":
      return "zoeken…";
    case "auto":
      return "automatisch";
    case "variabel":
      return "gemiddeld (variabel)";
    case "handmatig":
      return "handmatig";
    default:
      return `onbekend — controleer (${formatFps(cam.fps)})`;
  }
}
