import { timelineBounds, useStore, type Camera } from "../store";

/**
 * Afspeelmotor. Eén klok (de tijdlijn) is leidend; alle video's volgen.
 *  - Gepauzeerd: iedere video wordt exact naar zijn frame gezocht.
 *  - Afspelen: video's spelen zelf af; kleine afwijkingen worden gecorrigeerd
 *    door de afspeelsnelheid heel licht aan te passen, grote door te zoeken.
 */

const videos = new Map<number, HTMLVideoElement>();
const corrections = new Map<number, number>();

/** Safari / iPad (alle iOS-browsers): zo min mogelijk aan de video's sleutelen. */
export const WEBKIT =
  typeof navigator !== "undefined" &&
  /AppleWebKit/.test(navigator.userAgent) &&
  !/Chrome|Chromium|Edg|Electron/.test(navigator.userAgent);
const pendingSeek = new Map<number, number>();

export function registerVideo(index: number, el: HTMLVideoElement | null): void {
  if (el) {
    const fresh = videos.get(index) !== el;
    videos.set(index, el);
    // Een nieuw video-element meteen naar het juiste moment zetten.
    if (fresh) queueMicrotask(() => useStore.getState().playing || syncPaused());
    el.addEventListener("seeked", () => {
      const p = pendingSeek.get(index);
      if (p !== undefined) {
        pendingSeek.delete(index);
        if (Math.abs(el.currentTime - p) > 1e-4) el.currentTime = p;
      }
    });
  } else {
    videos.delete(index);
  }
}

export function getVideo(index: number): HTMLVideoElement | undefined {
  return videos.get(index);
}

function target(cam: Camera, t: number): { time: number; inRange: boolean } {
  const v = t + cam.syncTime;
  return {
    time: Math.max(0, Math.min(cam.duration - 0.001, v)),
    inRange: v >= 0 && v < cam.duration,
  };
}

function seek(index: number, el: HTMLVideoElement, time: number): void {
  // Kleine marge zodat we zeker in het juiste frame landen.
  const t = time + 0.0002;
  // Nog niet geladen: Safari geeft dan een fout. Bewaren en uitvoeren zodra
  // de video zijn gegevens heeft.
  if (el.readyState === 0) {
    if (!pendingSeek.has(index)) {
      el.addEventListener(
        "loadedmetadata",
        () => {
          const p = pendingSeek.get(index);
          pendingSeek.delete(index);
          if (p !== undefined) seek(index, el, p - 0.0002);
        },
        { once: true },
      );
    }
    pendingSeek.set(index, t);
    return;
  }
  if (el.seeking) pendingSeek.set(index, t);
  else if (Math.abs(el.currentTime - t) > 1e-4) {
    try {
      el.currentTime = t;
    } catch {
      /* nog niet klaar; volgt bij loadedmetadata */
    }
  }
}

function syncPaused(): void {
  const { cameras, time, solo } = useStore.getState();
  for (const cam of cameras) {
    const el = videos.get(cam.index);
    if (!el || !cam.ready || cam.index === solo) continue;
    if (!el.paused) el.pause();
    seek(cam.index, el, target(cam, time).time);
  }
}

let raf = 0;
let last = 0;
/** Video's waarvan play() nog loopt: niet opnieuw starten of verzetten. */
const starting = new Set<number>();
/** Na een harde correctie even met rust laten zodat de video op gang komt. */
const graceUntil = new Map<number, number>();
/** Sinds wanneer de klok wacht op een video die (nog) niet loopt. */
let stallSince = 0;
const MAX_HOLD_MS = 1200;

function startVideo(index: number, el: HTMLVideoElement): void {
  if (starting.has(index)) return;
  starting.add(index);
  const done = () => starting.delete(index);
  // iPad weigert geluid buiten een tik om: dan zonder geluid afspelen.
  const fail = (e: unknown) => {
    done();
    if ((e as Error)?.name === "NotAllowedError" && !el.muted) {
      el.muted = true;
      useStore.getState().set({ status: "Geluid geblokkeerd door de browser; video speelt zonder geluid." });
    }
  };
  try {
    const p = el.play();
    if (p) p.then(done, fail);
    else done();
  } catch {
    done();
  }
}

/** Een video in beeld die nog aan het zoeken/starten/bufferen is. */
function waiting(cam: Camera, el: HTMLVideoElement, t: number): boolean {
  if (!target(cam, t).inRange) return false;
  return starting.has(cam.index) || el.seeking || (el.readyState < 3 && !el.ended);
}

function tick(now: number): void {
  const s = useStore.getState();
  if (!s.playing) return;
  const { end } = timelineBounds(s.cameras);
  const stop = s.markerOut ?? end;

  // Klok even vasthouden zolang een video nog niet loopt (iPad start traag).
  // Anders loopt de klok weg, wordt de video teruggezet, moet hij opnieuw
  // starten, loopt weer achter... en komt hij nooit op gang.
  let stalled = false;
  for (const cam of s.cameras) {
    const el = videos.get(cam.index);
    if (el && cam.ready && cam.index !== s.solo && waiting(cam, el, s.time)) stalled = true;
  }
  if (stalled && !stallSince) stallSince = now;
  if (!stalled) stallSince = 0;
  const hold = stalled && now - stallSince < MAX_HOLD_MS;

  let t = hold ? s.time : s.time + ((now - last) / 1000) * s.speed;
  last = now;
  if (t >= stop) {
    if (s.loop) {
      t = s.markerIn ?? timelineBounds(s.cameras).start;
      s.setTime(t);
      for (const cam of s.cameras) {
        const el = videos.get(cam.index);
        if (el && cam.ready && cam.index !== s.solo) seek(cam.index, el, target(cam, t).time);
      }
    } else {
      s.set({ playing: false, time: stop });
      return;
    }
  } else if (t !== s.time) {
    s.setTime(t);
  }

  for (const cam of s.cameras) {
    const el = videos.get(cam.index);
    if (!el || !cam.ready || cam.index === s.solo) continue;
    const { time, inRange } = target(cam, t);
    if (!inRange) {
      if (!el.paused) el.pause();
      seek(cam.index, el, time);
      continue;
    }
    // Bezig met starten of zoeken: niet ingrijpen, dat maakt het alleen erger.
    if (starting.has(cam.index) || el.seeking) continue;
    const err = el.currentTime - time;
    if (Math.abs(err) > (WEBKIT ? 0.4 : 0.25) && now >= (graceUntil.get(cam.index) ?? 0)) {
      seek(cam.index, el, time);
      graceUntil.set(cam.index, now + (WEBKIT ? 1500 : 400));
      corrections.set(cam.index, 1);
      continue;
    }
    // Snelheid alleen in vaste stappen bijstellen, en pas buiten een marge van
    // 40 ms: elke wijziging kost de browser moeite (Safari/iPad hapert ervan).
    let factor = 1;
    if (!WEBKIT) {
      const prev = corrections.get(cam.index) ?? 1;
      if (Math.abs(err) < 0.015) factor = 1;
      else if (Math.abs(err) > 0.04) factor = err > 0 ? 0.95 : 1.05;
      else factor = prev; // binnen de marge: niets veranderen
      corrections.set(cam.index, factor);
    }
    const rate = Math.max(0.0625, s.speed * factor);
    if (Math.abs(el.playbackRate - rate) > 0.001) el.playbackRate = rate;
    if (el.paused) startVideo(cam.index, el);
  }
  raf = requestAnimationFrame(tick);
}

function startPlayback(): void {
  const s = useStore.getState();
  const { start, end } = timelineBounds(s.cameras);
  const begin = s.markerIn ?? start;
  const stop = s.markerOut ?? end;
  if (s.time < begin || s.time >= stop - 1e-6) {
    s.setTime(begin);
    syncPaused();
  }
  last = performance.now();
  stallSince = 0;
  graceUntil.clear();
  // Direct (binnen de tik/klik) starten: iPad staat play() met geluid alleen
  // toe vanuit een gebruikersactie, niet later vanuit de animatielus.
  const now = useStore.getState();
  for (const cam of now.cameras) {
    const el = videos.get(cam.index);
    if (!el || !cam.ready || cam.index === now.solo || el.seeking || el.readyState === 0) continue;
    if (!target(cam, now.time).inRange) continue;
    el.playbackRate = Math.max(0.0625, now.speed);
    if (el.paused) startVideo(cam.index, el);
  }
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(tick);
}

function applyAudio(): void {
  const { cameras, audioCam, speed, solo } = useStore.getState();
  for (const cam of cameras) {
    const el = videos.get(cam.index);
    if (!el || cam.index === solo) continue;
    el.muted = cam.index !== audioCam || speed < 0.25;
  }
}

export function initEngine(): () => void {
  const unsub = useStore.subscribe((s, prev) => {
    if (s.playing && !prev.playing) startPlayback();
    if (!s.playing && prev.playing) {
      cancelAnimationFrame(raf);
      syncPaused();
    }
    if (!s.playing && (s.time !== prev.time || s.cameras !== prev.cameras)) syncPaused();
    if (s.solo !== prev.solo && !s.playing) syncPaused();
    if (s.audioCam !== prev.audioCam || s.speed !== prev.speed || s.cameras !== prev.cameras) {
      applyAudio();
    }
  });
  applyAudio();
  return () => {
    unsub();
    cancelAnimationFrame(raf);
  };
}

export function refreshVideos(): void {
  applyAudio();
  if (!useStore.getState().playing) syncPaused();
}
