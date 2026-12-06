import { useStore } from "../store";
import { getVideo } from "./engine";
import { clampTime } from "./actions";

/**
 * Los afspelen: één camera (in focus/enkel) met eigen bediening, los van de
 * tijdlijn. De andere camera's blijven staan waar ze waren.
 */

const get = () => useStore.getState();

function soloVideo(): HTMLVideoElement | undefined {
  const { solo } = get();
  return solo === null ? undefined : getVideo(solo);
}

export function startSolo(i: number): void {
  get().set({ playing: false, solo: i });
}

/** Terug naar de tijdlijn: de clip springt weer naar de positie van de tijdlijn. */
export function endSolo(): void {
  soloVideo()?.pause();
  get().set({ solo: null });
}

/** Zet de tijdlijn (en alle camera's) op het moment dat deze clip nu laat zien. */
export function soloToTimeline(): void {
  const s = get();
  const el = soloVideo();
  if (!el || s.solo === null) return;
  el.pause();
  const cam = s.cameras[s.solo];
  s.set({ solo: null, time: clampTime(el.currentTime - cam.syncTime) });
}

export function soloToggle(): void {
  const el = soloVideo();
  if (!el) return;
  if (el.paused) {
    if (el.ended || el.currentTime >= el.duration - 0.01) el.currentTime = 0;
    el.muted = el.playbackRate < 0.25;
    void el.play().catch(() => {});
  } else el.pause();
}

export function soloStep(n: number): void {
  const s = get();
  const el = soloVideo();
  if (!el || s.solo === null) return;
  const cam = s.cameras[s.solo];
  el.pause();
  const k = Math.floor(el.currentTime * cam.fps + 1e-6) + n;
  el.currentTime = Math.max(0, Math.min(cam.duration - 0.001, k / cam.fps + 0.0002));
}

export function soloSeek(t: number): void {
  const el = soloVideo();
  if (!el) return;
  el.currentTime = Math.max(0, Math.min(el.duration - 0.001, t));
}

export function soloRate(rate: number): void {
  const el = soloVideo();
  if (!el) return;
  el.playbackRate = rate;
  el.muted = rate < 0.25;
}
