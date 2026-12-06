import { create } from "zustand";
import type { MovieInfo } from "./lib/mp4";

export const CAMERA_COUNT = 5;
export const SPEED_OF_SOUND = 343; // m/s

export type SyncMethod = "flits" | "klap" | "handmatig";
export type FpsSource = "zoeken" | "auto" | "variabel" | "handmatig" | "onbekend";
export type Tool = "pan" | "lijn" | "pijl" | "hoek" | "cirkel" | "pen";
export type Layout = "raster" | "focus" | "enkel" | "overlap";
export type Blend = "transparant" | "kleur" | "verschil" | "oplichten" | "schuif";

export interface OverlaySettings {
  a: number; // onderste camera
  b: number; // bovenste camera
  blend: Blend;
  amount: number; // 0..1: doorzichtigheid of schuifpositie
  /** Welke camera je verschuift met slepen, scrollen en de pijlknoppen. */
  move: "a" | "b";
}

/** Positie-correctie van een clip in de overlap (fractie van het beeld) en schaal. */
export interface Align {
  dx: number;
  dy: number;
  scale: number;
}
export const NO_ALIGN: Align = { dx: 0, dy: 0, scale: 1 };

export interface Pt {
  x: number; // in videopixels
  y: number;
}

export interface Drawing {
  id: string;
  kind: Exclude<Tool, "pan">;
  points: Pt[];
  color: string;
}

export interface Detection {
  time: number;
  confidence: number;
}

export interface Camera {
  index: number;
  name: string;
  file: File | null;
  fileName: string;
  url: string;
  ready: boolean;
  duration: number;
  width: number;
  height: number;
  fps: number;
  fpsSource: FpsSource;
  info: MovieInfo | null;
  /** Videotijd (s) die samenvalt met tijdlijn-tijd 0 (het syncmoment). */
  syncTime: number;
  method: SyncMethod;
  flash: Detection | null;
  clap: Detection | null;
  /** Afstand van de klap tot deze camera (m) — geluid doet er 2,9 ms/m over. */
  clapDistance: number;
  detecting: string | null;
  drawings: Drawing[];
  align: Align;
}

export interface Marker {
  id: string;
  time: number;
  label: string;
}

const COLORS = ["#b9fa75", "#ffbf78", "#78d4ff", "#ff7aa8", "#ffffff"];
export const DRAW_COLORS = COLORS;

function emptyCamera(index: number): Camera {
  return {
    index,
    name: `CAM ${index + 1}`,
    file: null,
    fileName: "",
    url: "",
    ready: false,
    duration: 0,
    width: 16,
    height: 9,
    fps: 30,
    fpsSource: "onbekend",
    info: null,
    syncTime: 0,
    method: "handmatig",
    flash: null,
    clap: null,
    clapDistance: 0,
    detecting: null,
    drawings: [],
    align: NO_ALIGN,
  };
}

/** Bepaal syncTime uit de gekozen methode. */
export function syncFromMethod(cam: Camera): number | null {
  if (cam.method === "flits" && cam.flash) return cam.flash.time;
  if (cam.method === "klap" && cam.clap) return cam.clap.time - cam.clapDistance / SPEED_OF_SOUND;
  return null;
}

interface State {
  cameras: Camera[];
  time: number; // tijdlijn-tijd (s), 0 = syncmoment
  playing: boolean;
  speed: number;
  markerIn: number | null;
  markerOut: number | null;
  loop: boolean;
  markers: Marker[];
  layout: Layout;
  overlay: OverlaySettings;
  focus: number;
  /** Camera die los van de tijdlijn wordt afgespeeld (in focus/enkel), of null. */
  solo: number | null;
  audioCam: number;
  tool: Tool;
  color: string;
  syncOpen: boolean;
  markersOpen: boolean;
  searchFrom: number;
  searchTo: number;
  status: string;
  lastDrawCam: number;

  updateCamera: (i: number, patch: Partial<Camera>) => void;
  setTime: (t: number) => void;
  set: (patch: Partial<State>) => void;
  addDrawing: (i: number, d: Drawing) => void;
  undoDrawing: (i: number) => void;
  clearDrawings: (i: number) => void;
}

export const useStore = create<State>((set) => ({
  cameras: Array.from({ length: CAMERA_COUNT }, (_, i) => emptyCamera(i)),
  time: 0,
  playing: false,
  speed: 1,
  markerIn: null,
  markerOut: null,
  loop: false,
  markers: [],
  layout: "raster",
  overlay: { a: 0, b: 1, blend: "transparant", amount: 0.5, move: "b" },
  focus: 0,
  solo: null,
  audioCam: 0,
  tool: "pan",
  color: COLORS[0],
  syncOpen: false,
  markersOpen: false,
  searchFrom: 0,
  searchTo: 30,
  status: "",
  lastDrawCam: 0,

  updateCamera: (i, patch) =>
    set((s) => ({ cameras: s.cameras.map((c) => (c.index === i ? { ...c, ...patch } : c)) })),
  setTime: (t) => set({ time: t }),
  set: (patch) => set(patch),
  addDrawing: (i, d) =>
    set((s) => ({
      lastDrawCam: i,
      cameras: s.cameras.map((c) => (c.index === i ? { ...c, drawings: [...c.drawings, d] } : c)),
    })),
  undoDrawing: (i) =>
    set((s) => ({
      cameras: s.cameras.map((c) =>
        c.index === i ? { ...c, drawings: c.drawings.slice(0, -1) } : c,
      ),
    })),
  clearDrawings: (i) =>
    set((s) => ({
      cameras: s.cameras.map((c) => (c.index === i ? { ...c, drawings: [] } : c)),
    })),
}));

export function resetCamera(i: number): Camera {
  return emptyCamera(i);
}

/* -------------------------------------------------------------------------- */
/*  Afgeleide waarden                                                          */
/* -------------------------------------------------------------------------- */

export function readyCameras(cams: Camera[]): Camera[] {
  return cams.filter((c) => c.ready);
}

export function timelineBounds(cams: Camera[]): { start: number; end: number; fps: number } {
  const r = readyCameras(cams);
  if (!r.length) return { start: 0, end: 0, fps: 30 };
  return {
    start: Math.min(...r.map((c) => -c.syncTime)),
    end: Math.max(...r.map((c) => c.duration - c.syncTime)),
    fps: Math.max(...r.map((c) => c.fps)),
  };
}

/** Framenummer (0 = eerste beeld) dat een camera toont op tijdlijn-tijd t. */
export function cameraFrame(cam: Camera, t: number): number {
  return Math.floor((t + cam.syncTime) * cam.fps + 1e-6);
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function fmtTime(t: number): string {
  const sign = t < 0 ? "−" : "";
  const a = Math.abs(t);
  const m = Math.floor(a / 60);
  const s = a - m * 60;
  return `${sign}${m > 0 ? m + ":" + s.toFixed(3).padStart(6, "0") : s.toFixed(3)}`;
}
