import type { AudioTrackInfo, MovieInfo } from "./mp4";

/**
 * Automatische detectie van het syncmoment.
 *  - Flits: helderheidssprong tussen twee opeenvolgende videoframes.
 *  - Handklap: scherpste stijging in het geluidsvolume.
 * Beide zoeken binnen een venster [from, to] (seconden in de video).
 */

export interface DetectResult {
  /** Tijd in de video (s) van het eerste frame/sample van het event. */
  time: number;
  /** >1 = duidelijk; hoe hoger, hoe meer de piek boven de rest uitsteekt. */
  confidence: number;
}

/* ========================================================================== */
/*  Flits                                                                     */
/* ========================================================================== */

const GW = 8; // raster voor helderheidsmeting (8×6 vakken)
const GH = 6;

function cellLuma(ctx: CanvasRenderingContext2D, w: number, h: number): Float32Array {
  const { data } = ctx.getImageData(0, 0, w, h);
  const cells = new Float32Array(GW * GH);
  const cw = w / GW;
  const ch = h / GH;
  for (let y = 0; y < h; y++) {
    const cy = Math.min(GH - 1, Math.floor(y / ch));
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      cells[cy * GW + Math.min(GW - 1, Math.floor(x / cw))] += l;
    }
  }
  const n = cw * ch;
  for (let i = 0; i < cells.length; i++) cells[i] /= n;
  return cells;
}

/** Score van een frame t.o.v. het vorige: gemiddelde van het helderste kwart van de stijgingen. */
function flashScore(prev: Float32Array, cur: Float32Array): number {
  const diffs = Array.from(cur, (v, i) => v - prev[i]).sort((a, b) => b - a);
  const top = diffs.slice(0, Math.max(1, Math.floor(diffs.length / 4)));
  return Math.max(0, top.reduce((a, b) => a + b, 0) / top.length);
}

function pickPeak(times: number[], scores: number[], exclusion: number): DetectResult | null {
  if (scores.length < 3) return null;
  let best = 0;
  for (let i = 1; i < scores.length; i++) if (scores[i] > scores[best]) best = i;
  if (scores[best] <= 0) return null;
  let second = 0;
  for (let i = 0; i < scores.length; i++) {
    if (Math.abs(times[i] - times[best]) > exclusion) second = Math.max(second, scores[i]);
  }
  return { time: times[best], confidence: scores[best] / Math.max(second, 1e-3) };
}

function waitEvent(el: HTMLMediaElement, name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const ok = () => {
      el.removeEventListener("error", bad);
      resolve();
    };
    const bad = () => {
      el.removeEventListener(name, ok);
      reject(new Error("Video kan niet worden gelezen"));
    };
    el.addEventListener(name, ok, { once: true });
    el.addEventListener("error", bad, { once: true });
  });
}

export async function detectFlash(
  url: string,
  fps: number,
  from: number,
  to: number,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<DetectResult | null> {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  // Moet "zichtbaar" in de pagina staan, anders levert Chromium geen frames.
  Object.assign(video.style, {
    position: "fixed",
    right: "0",
    bottom: "0",
    width: "64px",
    height: "36px",
    opacity: "0.01",
    pointerEvents: "none",
    zIndex: "-1",
  });
  document.body.appendChild(video);
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 36;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;

  try {
    video.src = url;
    await waitEvent(video, "loadedmetadata");
    to = Math.min(to, video.duration);
    from = Math.max(0, Math.min(from, to));
    video.currentTime = from;
    await waitEvent(video, "seeked");

    // Helderheid per frame, op framenummer.
    const frames = new Map<number, Float32Array>();
    const sample = (mediaTime: number) => {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      frames.set(Math.round(mediaTime * fps), cellLuma(ctx, canvas.width, canvas.height));
    };
    const seekSample = async (k: number) => {
      video.currentTime = (k + 0.3) / fps;
      await waitEvent(video, "seeked");
      sample(k / fps);
    };
    sample(video.currentTime);
    const kFrom = Math.round(from * fps);
    const kTo = Math.max(kFrom + 1, Math.floor(to * fps) - 1);

    if (typeof video.requestVideoFrameCallback === "function") {
      // Fase 1: afspelen en elk gepresenteerd frame meten (snel). Bij hoge fps
      // (slow-motion) langzamer afspelen zodat er minder frames wegvallen.
      video.playbackRate = Math.max(0.0625, Math.min(1, 50 / fps));
      await new Promise<void>((resolve, reject) => {
        const onFrame = (_now: number, meta: VideoFrameCallbackMetadata) => {
          if (signal?.aborted) return resolve();
          sample(meta.mediaTime);
          onProgress?.((0.9 * (meta.mediaTime - from)) / (to - from || 1));
          if (meta.mediaTime >= to || video.ended) return resolve();
          video.requestVideoFrameCallback(onFrame);
        };
        video.requestVideoFrameCallback(onFrame);
        video.addEventListener("ended", () => resolve(), { once: true });
        video.play().catch(reject);
      });
      video.pause();
    }
    // Fase 2: frames die de browser oversloeg (of alles, zonder rVFC) exact
    // opzoeken — een flits duurt vaak maar één frame.
    const missing: number[] = [];
    for (let k = kFrom; k <= kTo; k++) if (!frames.has(k)) missing.push(k);
    for (let n = 0; n < missing.length; n++) {
      if (signal?.aborted) break;
      await seekSample(missing[n]);
      if (n % 10 === 0) onProgress?.(0.9 + (0.1 * n) / missing.length);
    }
    if (signal?.aborted) return null;

    const times: number[] = [];
    const scores: number[] = [];
    for (let k = kFrom + 1; k <= kTo; k++) {
      const prev = frames.get(k - 1);
      const cur = frames.get(k);
      if (!prev || !cur) continue;
      times.push(k / fps);
      scores.push(flashScore(prev, cur));
    }
    const result = pickPeak(times, scores, 0.3);
    if (!result) return null;
    // Naar het begin van het frame afronden.
    result.time = Math.round(result.time * fps) / fps;
    return result;
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    video.remove();
  }
}

/* ========================================================================== */
/*  Handklap                                                                  */
/* ========================================================================== */

interface Pcm {
  samples: Float32Array; // mono
  sampleRate: number;
  start: number; // tijd (s) van samples[0]
}

/** Decodeer alleen de AAC-frames binnen het venster, met WebCodecs. */
async function decodeWindowWebCodecs(
  file: File,
  audio: AudioTrackInfo,
  from: number,
  to: number,
): Promise<Pcm | null> {
  if (typeof AudioDecoder === "undefined") return null;
  const config: AudioDecoderConfig = {
    codec: audio.codec,
    sampleRate: audio.sampleRate,
    numberOfChannels: audio.channels,
    description: audio.description,
  };
  if (!(await AudioDecoder.isConfigSupported(config)).supported) return null;

  // Een paar frames extra vooraf zodat de decoder "opgewarmd" is.
  const first = Math.max(0, lowerBound(audio.times, from) - 4);
  const last = Math.min(audio.times.length, lowerBound(audio.times, to) + 1);
  if (last <= first) return null;

  const start = audio.times[first];
  const sr = audio.sampleRate;
  const out = new Float32Array(Math.ceil((audio.times[last - 1] - start + 0.1) * sr));
  let failed = false;

  const decoder = new AudioDecoder({
    output: (data) => {
      const n = data.numberOfFrames;
      const ch = data.numberOfChannels;
      // De AAC-decoder levert de inhoud één frame later af dan de tijdstempel
      // (overlap van de MDCT). Gemeten tegen decodeAudioData: precies 1 frame.
      const base = Math.round((data.timestamp / 1e6 - audio.frameDuration - start) * sr);
      const tmp = new Float32Array(n);
      for (let c = 0; c < ch; c++) {
        data.copyTo(tmp, { planeIndex: c, format: "f32-planar" });
        for (let i = 0; i < n; i++) {
          const j = base + i;
          if (j >= 0 && j < out.length) out[j] += tmp[i] / ch;
        }
      }
      data.close();
    },
    error: () => {
      failed = true;
    },
  });
  decoder.configure(config);

  // Aaneengesloten samples in één keer lezen.
  let i = first;
  while (i < last && !failed) {
    let j = i + 1;
    while (j < last && audio.offsets[j] === audio.offsets[j - 1] + audio.sizes[j - 1]) j++;
    const buf = new Uint8Array(
      await file.slice(audio.offsets[i], audio.offsets[j - 1] + audio.sizes[j - 1]).arrayBuffer(),
    );
    let p = 0;
    for (let k = i; k < j; k++) {
      decoder.decode(
        new EncodedAudioChunk({
          type: "key",
          timestamp: Math.round(audio.times[k] * 1e6),
          data: buf.subarray(p, p + audio.sizes[k]),
        }),
      );
      p += audio.sizes[k];
    }
    i = j;
  }
  await decoder.flush().catch(() => (failed = true));
  decoder.close();
  return failed ? null : { samples: out, sampleRate: sr, start };
}

/** Terugval voor kleinere bestanden: hele bestand decoderen met Web Audio. */
async function decodeWholeFile(file: File, from: number, to: number): Promise<Pcm | null> {
  if (file.size > 900 * 1024 * 1024) return null;
  const ctx = new OfflineAudioContext(1, 1, 48000);
  const buf = await ctx.decodeAudioData(await file.arrayBuffer());
  const sr = buf.sampleRate;
  const a = Math.max(0, Math.floor(from * sr));
  const b = Math.min(buf.length, Math.ceil(to * sr));
  const out = new Float32Array(Math.max(0, b - a));
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < out.length; i++) out[i] += d[a + i] / buf.numberOfChannels;
  }
  return { samples: out, sampleRate: sr, start: a / sr };
}

function lowerBound(arr: Float64Array, v: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Zoek de klap: het moment waarop het volume het sterkst stijgt t.o.v. de
 * ~20 ms ervoor. Daarna verfijnen tot het eerste sample van de stijging.
 */
function findOnset(pcm: Pcm, from: number, to: number): DetectResult | null {
  const { samples, sampleRate: sr } = pcm;
  const hop = Math.max(1, Math.round(sr / 1000)); // 1 ms
  const n = Math.floor(samples.length / hop);
  if (n < 50) return null;
  const env = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    let m = 0;
    for (let i = k * hop; i < (k + 1) * hop; i++) m = Math.max(m, Math.abs(samples[i]));
    env[k] = m;
  }
  // Lichte afvlakking (3 ms)
  const smooth = env.map((_, k) => Math.max(env[k], env[k - 1] ?? 0, env[k - 2] ?? 0));

  const times: number[] = [];
  const scores: number[] = [];
  for (let k = 25; k < n; k++) {
    const t = pcm.start + (k * hop) / sr;
    if (t < from || t > to) continue;
    let before = 0;
    for (let j = k - 25; j < k - 5; j++) before = Math.max(before, smooth[j]);
    times.push(t);
    scores.push(Math.max(0, smooth[k] - before));
  }
  const peak = pickPeak(times, scores, 0.25);
  if (!peak) return null;

  // Verfijnen: loop terug naar het eerste sample boven 30% van de piek.
  const pk = Math.round(((peak.time - pcm.start) * sr) / hop);
  let noise = 0;
  for (let j = Math.max(0, pk - 25); j < pk - 5; j++) noise = Math.max(noise, smooth[j]);
  const threshold = noise + 0.3 * (smooth[pk] - noise);
  let i = Math.min(samples.length - 1, (pk + 2) * hop);
  const stop = Math.max(0, (pk - 10) * hop);
  let onset = i;
  for (; i >= stop; i--) if (Math.abs(samples[i]) >= threshold) onset = i;
  return { time: pcm.start + onset / sr, confidence: peak.confidence };
}

export async function detectClap(
  file: File,
  info: MovieInfo | null,
  from: number,
  to: number,
): Promise<DetectResult | null> {
  let pcm: Pcm | null = null;
  if (info?.audio) {
    try {
      pcm = await decodeWindowWebCodecs(file, info.audio, from, to);
    } catch {
      pcm = null;
    }
  }
  if (!pcm) pcm = await decodeWholeFile(file, from, to);
  if (!pcm) return null;
  return findOnset(pcm, from, to);
}
