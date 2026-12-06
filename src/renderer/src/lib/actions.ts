import {
  CAMERA_COUNT,
  cameraFrame,
  resetCamera,
  syncFromMethod,
  timelineBounds,
  uid,
  useStore,
  type Camera,
  type Drawing,
  type Marker,
  type SyncMethod,
} from "../store";
import { detectClap, detectFlash } from "./detect";
import { readMovieInfo } from "./mp4";
import { getVideo } from "./engine";

const get = () => useStore.getState();

/* -------------------------------------------------------------------------- */
/*  Video's laden                                                             */
/* -------------------------------------------------------------------------- */

export function loadIntoSlot(i: number, file: File): void {
  const s = get();
  const old = s.cameras[i];
  if (old.url) URL.revokeObjectURL(old.url);
  // Bij een geopende analyse met hetzelfde bestand blijven sync en tekeningen bewaard.
  const keep = old.fileName === file.name && !old.file;
  const base = keep ? old : { ...resetCamera(i), name: old.name };
  const url = URL.createObjectURL(file);
  s.updateCamera(i, {
    ...base,
    file,
    fileName: file.name,
    url,
    ready: false,
    fpsSource: keep && old.fpsSource === "handmatig" ? "handmatig" : "zoeken",
  });

  readMovieInfo(file)
    .catch(() => null)
    .then((info) => {
      const cam = get().cameras[i];
      if (cam.url !== url) return;
      if (cam.fpsSource === "handmatig") return s.updateCamera(i, { info });
      if (!info?.fps) return s.updateCamera(i, { info, fpsSource: "onbekend" });
      s.updateCamera(i, {
        info,
        fps: Number(info.fps.toFixed(6)),
        fpsSource: info.variableFps ? "variabel" : "auto",
      });
    });
}

/** Meerdere bestanden: eerst op naam matchen (geopende analyse), dan lege plekken. */
export function loadFiles(files: File[], startSlot?: number): void {
  const s = get();
  if (startSlot !== undefined) {
    files.slice(0, CAMERA_COUNT - startSlot).forEach((f, n) => loadIntoSlot(startSlot + n, f));
    return;
  }
  const used = new Set<number>();
  const rest: File[] = [];
  for (const f of files) {
    const match = s.cameras.find((c) => c.fileName === f.name && !c.file && !used.has(c.index));
    if (match) {
      used.add(match.index);
      loadIntoSlot(match.index, f);
    } else rest.push(f);
  }
  const free = s.cameras.filter((c) => !c.file && !used.has(c.index)).map((c) => c.index);
  const others = s.cameras.filter((c) => c.file && !used.has(c.index)).map((c) => c.index);
  const order = [...free, ...others];
  rest.slice(0, order.length).forEach((f, n) => loadIntoSlot(order[n], f));
  if (rest.length > order.length) {
    s.set({ status: `Maximaal ${CAMERA_COUNT} camera's — ${rest.length - order.length} bestand(en) overgeslagen` });
  }
}

export function removeCamera(i: number): void {
  const s = get();
  const cam = s.cameras[i];
  if (cam.url) URL.revokeObjectURL(cam.url);
  s.updateCamera(i, { ...resetCamera(i), name: cam.name });
}

/* -------------------------------------------------------------------------- */
/*  Tijd & frames                                                             */
/* -------------------------------------------------------------------------- */

/** Camera waarvan het frameraster leidend is bij frame-stappen. */
export function referenceCamera(): Camera | null {
  const s = get();
  const ready = s.cameras.filter((c) => c.ready);
  if (!ready.length) return null;
  const focused = s.cameras[s.focus];
  if (s.layout !== "raster" && focused.ready) return focused;
  return ready.reduce((a, b) => (b.fps > a.fps ? b : a));
}

export function clampTime(t: number): number {
  const { start, end } = timelineBounds(get().cameras);
  return Math.max(start, Math.min(end, t));
}

export function seekTo(t: number): void {
  get().set({ playing: false, time: clampTime(t) });
}

export function stepFrames(n: number): void {
  const cam = referenceCamera();
  if (!cam) return;
  const k = cameraFrame(cam, get().time) + n;
  seekTo(k / cam.fps - cam.syncTime);
}

export function togglePlay(): void {
  const s = get();
  if (!s.cameras.some((c) => c.ready)) return;
  s.set({ playing: !s.playing });
}

export function setMarkerIn(): void {
  const s = get();
  s.set({ markerIn: s.time, markerOut: s.markerOut !== null && s.markerOut <= s.time ? null : s.markerOut });
}

export function setMarkerOut(): void {
  const s = get();
  s.set({ markerOut: s.time, markerIn: s.markerIn !== null && s.markerIn >= s.time ? null : s.markerIn });
}

export function addMarker(label?: string): void {
  const s = get();
  const marker: Marker = { id: uid(), time: s.time, label: label ?? `Marker ${s.markers.length + 1}` };
  s.set({ markers: [...s.markers, marker].sort((a, b) => a.time - b.time) });
}

/* -------------------------------------------------------------------------- */
/*  Synchronisatie                                                            */
/* -------------------------------------------------------------------------- */

export function setSyncTime(i: number, syncTime: number, method: SyncMethod = "handmatig"): void {
  const cam = get().cameras[i];
  const max = Math.max(0, cam.duration - 1 / cam.fps);
  get().updateCamera(i, { syncTime: Math.max(0, Math.min(max, syncTime)), method });
}

/**
 * Syncframe ±n frames verschuiven (blijft daarna handmatig).
 * +1 = deze camera toont op hetzelfde tijdstip één frame later beeld.
 */
export function nudgeSync(i: number, frames: number, toSyncPoint = true): void {
  const cam = get().cameras[i];
  const k = Math.round(cam.syncTime * cam.fps) + frames;
  setSyncTime(i, k / cam.fps);
  if (toSyncPoint) seekTo(0);
  else get().set({ playing: false });
}

/** Het beeld dat deze camera nu toont wordt het syncmoment. */
export function syncToCurrentFrame(i: number): void {
  const s = get();
  const cam = s.cameras[i];
  const el = getVideo(i);
  const vt = el ? el.currentTime : s.time + cam.syncTime;
  setSyncTime(i, Math.floor(vt * cam.fps + 1e-6) / cam.fps);
  seekTo(0);
}

export function chooseMethod(i: number, method: SyncMethod): void {
  const cam = { ...get().cameras[i], method };
  const t = syncFromMethod(cam);
  get().updateCamera(i, t === null ? { method } : { method, syncTime: t });
}

export function setClapDistance(i: number, meters: number): void {
  const cam = { ...get().cameras[i], clapDistance: Math.max(0, meters) };
  const t = syncFromMethod(cam);
  get().updateCamera(i, t === null ? { clapDistance: cam.clapDistance } : { clapDistance: cam.clapDistance, syncTime: t });
}

export async function detect(i: number, kind: "flits" | "klap"): Promise<void> {
  const s = get();
  const cam = s.cameras[i];
  if (!cam.ready || !cam.file) return;
  const from = Math.max(0, s.searchFrom);
  const to = Math.min(cam.duration, Math.max(from + 0.5, s.searchTo));
  s.updateCamera(i, { detecting: kind === "flits" ? "Flits zoeken…" : "Klap zoeken…" });
  try {
    if (kind === "flits") {
      const r = await detectFlash(cam.url, cam.fps, from, to, (f) =>
        get().updateCamera(i, { detecting: `Flits zoeken… ${Math.round(Math.min(1, f) * 100)}%` }),
      );
      get().updateCamera(i, { flash: r, detecting: null });
    } else {
      const r = await detectClap(cam.file, cam.info, from, to);
      get().updateCamera(i, { clap: r, detecting: null });
    }
  } catch (e) {
    get().updateCamera(i, { detecting: null });
    get().set({ status: `${cam.name}: detectie mislukt (${(e as Error).message})` });
    return;
  }
  // Kies automatisch de methode als die nog niet bewust gekozen is.
  const now = get().cameras[i];
  const found = kind === "flits" ? now.flash : now.clap;
  if (!found) {
    get().set({ status: `${cam.name}: geen ${kind} gevonden tussen ${from}s en ${to}s` });
    return;
  }
  // Flits heeft de voorkeur: licht heeft geen vertraging, geluid 2,9 ms per meter.
  const preferFlash = kind === "flits" && found.confidence >= 3 && now.method === "klap";
  if (now.method === "handmatig" || now.method === kind || preferFlash) chooseMethod(i, kind);
}

export async function detectAll(kind: "flits" | "klap"): Promise<void> {
  const ready = get().cameras.filter((c) => c.ready);
  get().set({ playing: false });
  // Klapdetectie is licht: allemaal tegelijk. Flits: max 3 tegelijk.
  const limit = kind === "klap" ? ready.length : 3;
  const queue = [...ready];
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (queue.length) await detect(queue.shift()!.index, kind);
    }),
  );
  seekTo(0);
  get().set({ status: `${kind === "flits" ? "Flits" : "Klap"}detectie klaar` });
}

/* -------------------------------------------------------------------------- */
/*  Overlap: clip verschuiven                                                  */
/* -------------------------------------------------------------------------- */

/** Camera die in de overlap verschoven wordt. */
export function overlayMoving(): number {
  const { overlay } = get();
  return overlay.move === "a" ? overlay.a : overlay.b;
}

export function setAlign(i: number, patch: Partial<Camera["align"]>): void {
  const cam = get().cameras[i];
  get().updateCamera(i, { align: { ...cam.align, ...patch } });
}

/** Verschuif de gekozen clip in de overlap met een aantal beeldpixels. */
export function nudgeAlign(px: number, py: number): void {
  const s = get();
  const base = s.cameras[s.overlay.a];
  const i = overlayMoving();
  const { dx, dy } = s.cameras[i].align;
  setAlign(i, { dx: dx + px / base.width, dy: dy + py / base.height });
}

/* -------------------------------------------------------------------------- */
/*  Opslaan / openen                                                          */
/* -------------------------------------------------------------------------- */

interface SessionFile {
  app: "manfred-camera-analyse";
  version: 1;
  cameras: Array<{
    name: string;
    fileName: string;
    fps: number;
    fpsManual: boolean;
    syncTime: number;
    method: SyncMethod;
    flash: Camera["flash"];
    clap: Camera["clap"];
    clapDistance: number;
    drawings: Drawing[];
    align?: Camera["align"];
  }>;
  markers: Marker[];
  markerIn: number | null;
  markerOut: number | null;
  time: number;
}

export function sessionJson(): string {
  const s = get();
  const data: SessionFile = {
    app: "manfred-camera-analyse",
    version: 1,
    cameras: s.cameras.map((c) => ({
      name: c.name,
      fileName: c.fileName,
      fps: c.fps,
      fpsManual: c.fpsSource === "handmatig",
      syncTime: c.syncTime,
      method: c.method,
      flash: c.flash,
      clap: c.clap,
      clapDistance: c.clapDistance,
      drawings: c.drawings,
      align: c.align,
    })),
    markers: s.markers,
    markerIn: s.markerIn,
    markerOut: s.markerOut,
    time: s.time,
  };
  return JSON.stringify(data, null, 2);
}

export function applySession(json: string): void {
  const data = JSON.parse(json) as SessionFile;
  if (data.app !== "manfred-camera-analyse") throw new Error("Geen analysebestand");
  const s = get();
  s.cameras.forEach((c) => c.url && URL.revokeObjectURL(c.url));
  const cameras = s.cameras.map((_, i) => {
    const d = data.cameras[i];
    const base = resetCamera(i);
    if (!d) return base;
    return {
      ...base,
      name: d.name,
      fileName: d.fileName,
      fps: d.fps,
      fpsSource: d.fpsManual ? ("handmatig" as const) : base.fpsSource,
      syncTime: d.syncTime,
      method: d.method,
      flash: d.flash,
      clap: d.clap,
      clapDistance: d.clapDistance,
      drawings: d.drawings ?? [],
      align: d.align ?? base.align,
    };
  });
  s.set({
    cameras,
    markers: data.markers ?? [],
    markerIn: data.markerIn,
    markerOut: data.markerOut,
    time: data.time ?? 0,
    playing: false,
  });
  const names = cameras.filter((c) => c.fileName).map((c) => c.fileName);
  s.set({
    status: names.length
      ? `Analyse geopend — open nu de video's (${names.join(", ")}); ze worden op naam gekoppeld`
      : "Analyse geopend",
  });
}

export async function saveSession(): Promise<void> {
  const json = sessionJson();
  const name = `analyse-${new Date().toISOString().slice(0, 10)}.mca.json`;
  if (window.api) {
    const path = await window.api.saveSession(json, name);
    if (path) get().set({ status: `Opgeslagen: ${path}` });
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function openSession(): Promise<void> {
  if (window.api) {
    const res = await window.api.openSession();
    if (res) applySession(res.json);
    return;
  }
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,application/json";
  input.onchange = async () => {
    const f = input.files?.[0];
    if (!f) return;
    try {
      applySession(await f.text());
    } catch (e) {
      get().set({ status: `Kan analyse niet openen: ${(e as Error).message}` });
    }
  };
  input.click();
}
