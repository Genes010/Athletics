import { useStore } from "../store";
import { getVideo } from "./engine";
import { clampTime } from "./actions";

/**
 * Focus: één camera met eigen bediening, los van de tijdlijn. De andere camera's blijven staan waar ze waren.
 */

const get = () => useStore.getState();

function soloVideo(): HTMLVideoElement | undefined {
  const { solo } = get();
  return solo === null ? undefined : getVideo(solo);
}

export function startSolo(i: number): void {
  const s = get();
  s.set({ playing: false, solo: i });
  // Begin op het moment waar de tijdlijn staat.
  const cam = s.cameras[i];
  const el = getVideo(i);
  if (el && cam.ready) {
    el.pause();
    const t = Math.max(0, Math.min(cam.duration - 0.001, s.time + cam.syncTime + 0.0002));
    const apply = () => {
      try {
        el.currentTime = t;
      } catch {
        /* Safari: nog niet klaar */
      }
    };
    if (el.readyState > 0) apply();
    else el.addEventListener("loadedmetadata", apply, { once: true });
  }
}

/** Terug naar de tijdlijn: de clip springt weer naar de positie van de tijdlijn. */
export function endSolo(): void {
  soloVideo()?.pause();
  get().set({ solo: null });
}

/** Zet de tijdlijn (en alle camera's) op het moment dat deze clip nu laat zien. */
export function soloToTimeline(): void {
  const s = get();
  if (s.solo === null) return;
  const el = soloVideo();
  const cam = s.cameras[s.solo];
  if (!el || !cam.ready) return s.set({ solo: null });
  el.pause();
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
