/**
 * Minimale MP4/MOV-lezer. Leest alleen de 'moov'-box (de inhoudsopgave) en
 * daaruit:
 *  - de framerate van het videospoor (uit de stts-tabel)
 *  - de sample-tabel van het audiospoor, zodat we later alleen het stukje audio
 *    rond de handklap uit het bestand hoeven te lezen (ook bij bestanden van
 *    meerdere GB).
 */

interface Box {
  type: string;
  start: number; // begin van de inhoud (na de header)
  end: number;
}

function boxAt(view: DataView, offset: number, limit: number): Box | null {
  if (offset + 8 > limit) return null;
  let size = view.getUint32(offset);
  const type = String.fromCharCode(
    view.getUint8(offset + 4),
    view.getUint8(offset + 5),
    view.getUint8(offset + 6),
    view.getUint8(offset + 7),
  );
  let header = 8;
  if (size === 1) {
    if (offset + 16 > view.byteLength) return null;
    size = Number(view.getBigUint64(offset + 8));
    header = 16;
  }
  if (size === 0) size = limit - offset;
  if (size < header || offset + size > limit) return null;
  return { type, start: offset + header, end: offset + size };
}

function* boxes(view: DataView, start: number, end: number): Generator<Box> {
  while (start < end) {
    const box = boxAt(view, start, end);
    if (!box) return;
    yield box;
    start = box.end;
  }
}

function child(view: DataView, parent: Box | undefined, type: string): Box | undefined {
  if (!parent) return undefined;
  for (const box of boxes(view, parent.start, parent.end)) if (box.type === type) return box;
  return undefined;
}

function fourcc(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  );
}

export interface AudioTrackInfo {
  codec: string; // bv. "mp4a.40.2"
  description: Uint8Array; // AudioSpecificConfig
  sampleRate: number;
  channels: number;
  /** Per audio-sample (AAC-frame): bestandsoffset, grootte en starttijd in seconden. */
  offsets: Float64Array;
  sizes: Uint32Array;
  times: Float64Array;
  /** Duur van één audio-sample/AAC-frame (s), meestal 1024/samplerate. */
  frameDuration: number;
}

export interface MovieInfo {
  fps: number | null;
  variableFps: boolean;
  audio: AudioTrackInfo | null;
}

/** Starttijd van de presentatie volgens de edit list (elst), in track-timescale. */
function editMediaTime(view: DataView, trak: Box): number {
  const elst = child(view, child(view, trak, "edts"), "elst");
  if (!elst) return 0;
  const version = view.getUint8(elst.start);
  const count = view.getUint32(elst.start + 4);
  let p = elst.start + 8;
  for (let i = 0; i < count; i++) {
    const mediaTime =
      version === 1 ? Number(view.getBigInt64(p + 8)) : view.getInt32(p + 4);
    p += version === 1 ? 20 : 12;
    if (mediaTime >= 0) return mediaTime; // -1 = lege edit, overslaan
  }
  return 0;
}

function timescaleOf(view: DataView, mdhd: Box): number {
  const off = mdhd.start + (view.getUint8(mdhd.start) === 1 ? 20 : 12);
  return view.getUint32(off);
}

function readFps(view: DataView, stts: Box, scale: number): { fps: number; variable: boolean } | null {
  const entries = view.getUint32(stts.start + 4);
  if (stts.start + 8 + entries * 8 > stts.end) return null;
  let frames = 0;
  let ticks = 0;
  let first = 0;
  let variable = false;
  for (let i = 0; i < entries; i++) {
    const o = stts.start + 8 + i * 8;
    const count = view.getUint32(o);
    const delta = view.getUint32(o + 4);
    if (!count) continue;
    // Eén afwijkende laatste frame-duur is normaal, die tellen we niet als variabel.
    if (frames === 0) first = delta;
    else if (delta !== first && !(i === entries - 1 && count === 1)) variable = true;
    frames += count;
    ticks += count * delta;
  }
  const fps = (frames * scale) / ticks;
  return fps >= 1 && fps <= 1000 ? { fps, variable } : null;
}

/** Lees een MPEG-4 descriptor-lengte (1–4 bytes van 7 bits). */
function descLen(bytes: Uint8Array, p: number): [number, number] {
  let len = 0;
  for (let i = 0; i < 4; i++) {
    const b = bytes[p++];
    len = (len << 7) | (b & 0x7f);
    if (!(b & 0x80)) break;
  }
  return [len, p];
}

/** Haal de AudioSpecificConfig uit een esds-box. */
function parseEsds(bytes: Uint8Array): Uint8Array | null {
  let p = 4; // version + flags
  if (bytes[p++] !== 0x03) return null;
  [, p] = descLen(bytes, p);
  p += 2; // ES_ID
  const flags = bytes[p++];
  if (flags & 0x80) p += 2;
  if (flags & 0x40) p += 1 + bytes[p];
  if (flags & 0x20) p += 2;
  if (bytes[p++] !== 0x04) return null;
  [, p] = descLen(bytes, p);
  p += 13;
  if (bytes[p++] !== 0x05) return null;
  let len: number;
  [len, p] = descLen(bytes, p);
  return bytes.slice(p, p + len);
}

function readAudio(view: DataView, trak: Box, mdia: Box, scale: number): AudioTrackInfo | null {
  const stbl = child(view, child(view, mdia, "minf"), "stbl");
  const stsd = child(view, stbl, "stsd");
  const stsz = child(view, stbl, "stsz");
  const stsc = child(view, stbl, "stsc");
  const stts = child(view, stbl, "stts");
  const stco = child(view, stbl, "stco") ?? child(view, stbl, "co64");
  if (!stsd || !stsz || !stsc || !stts || !stco) return null;

  // Sample entry (mp4a)
  const entry = boxAt(view, stsd.start + 8, stsd.end);
  if (!entry || entry.type !== "mp4a") return null;
  const channels = view.getUint16(entry.start + 16);
  const sampleRate = view.getUint32(entry.start + 24) >>> 16;
  // esds kan direct in mp4a zitten of (QuickTime) in een 'wave'-box: zoek gewoon.
  let esds: Uint8Array | null = null;
  for (let p = entry.start + 28; p + 8 <= entry.end; p++) {
    if (fourcc(view, p + 4) === "esds") {
      const size = view.getUint32(p);
      esds = new Uint8Array(view.buffer, view.byteOffset + p + 8, size - 8);
      break;
    }
  }
  const asc = esds ? parseEsds(esds) : null;
  if (!asc || asc.length < 2) return null;
  const objectType = asc[0] >> 3;
  const codec = `mp4a.40.${objectType}`;

  // Groottes
  const fixedSize = view.getUint32(stsz.start + 4);
  const count = view.getUint32(stsz.start + 8);
  const sizes = new Uint32Array(count);
  for (let i = 0; i < count; i++) sizes[i] = fixedSize || view.getUint32(stsz.start + 12 + i * 4);

  // Chunk-offsets
  const is64 = stco.type === "co64";
  const chunkCount = view.getUint32(stco.start + 4);
  const chunkOffsets = new Float64Array(chunkCount);
  for (let i = 0; i < chunkCount; i++) {
    chunkOffsets[i] = is64
      ? Number(view.getBigUint64(stco.start + 8 + i * 8))
      : view.getUint32(stco.start + 8 + i * 4);
  }

  // Sample → bestandsoffset via stsc
  const offsets = new Float64Array(count);
  const stscCount = view.getUint32(stsc.start + 4);
  let sample = 0;
  for (let e = 0; e < stscCount && sample < count; e++) {
    const firstChunk = view.getUint32(stsc.start + 8 + e * 12) - 1;
    const perChunk = view.getUint32(stsc.start + 12 + e * 12);
    const nextFirst =
      e + 1 < stscCount ? view.getUint32(stsc.start + 8 + (e + 1) * 12) - 1 : chunkCount;
    for (let c = firstChunk; c < nextFirst && sample < count; c++) {
      let off = chunkOffsets[c];
      for (let s = 0; s < perChunk && sample < count; s++) {
        offsets[sample] = off;
        off += sizes[sample];
        sample++;
      }
    }
  }

  // Tijden via stts, gecorrigeerd voor de edit list
  const shift = editMediaTime(view, trak);
  const times = new Float64Array(count);
  const sttsCount = view.getUint32(stts.start + 4);
  const frameDuration = sttsCount ? view.getUint32(stts.start + 12) / scale : 1024 / sampleRate;
  let t = 0;
  sample = 0;
  for (let e = 0; e < sttsCount; e++) {
    const n = view.getUint32(stts.start + 8 + e * 8);
    const delta = view.getUint32(stts.start + 12 + e * 8);
    for (let k = 0; k < n && sample < count; k++) {
      times[sample++] = (t - shift) / scale;
      t += delta;
    }
  }

  return { codec, description: asc, sampleRate, channels, offsets, sizes, times, frameDuration };
}

function parseMoov(view: DataView): MovieInfo {
  const info: MovieInfo = { fps: null, variableFps: false, audio: null };
  for (const trak of boxes(view, 0, view.byteLength)) {
    if (trak.type !== "trak") continue;
    const mdia = child(view, trak, "mdia");
    const hdlr = child(view, mdia, "hdlr");
    const mdhd = child(view, mdia, "mdhd");
    if (!hdlr || !mdhd || hdlr.start + 12 > hdlr.end) continue;
    const handler = fourcc(view, hdlr.start + 8);
    const scale = timescaleOf(view, mdhd);
    try {
      if (handler === "vide" && info.fps === null) {
        const stts = child(view, child(view, child(view, mdia, "minf"), "stbl"), "stts");
        const r = stts ? readFps(view, stts, scale) : null;
        if (r) {
          info.fps = r.fps;
          info.variableFps = r.variable;
        }
      } else if (handler === "soun" && !info.audio && mdia) {
        info.audio = readAudio(view, trak, mdia, scale);
      }
    } catch {
      /* kapotte box: dit spoor overslaan */
    }
  }
  return info;
}

/** Zoek de moov-box in het bestand (staat vaak achteraan) en lees hem uit. */
export async function readMovieInfo(file: File): Promise<MovieInfo | null> {
  for (let offset = 0; offset + 8 <= file.size; ) {
    const header = new DataView(await file.slice(offset, offset + 16).arrayBuffer());
    const size = boxSizeLoose(header, file.size - offset);
    if (!size || offset + size > file.size) return null;
    const type = fourcc(header, 4);
    if (type === "moov") {
      const headerLen = header.getUint32(0) === 1 ? 16 : 8;
      if (size > 128 * 1024 * 1024) return null;
      const data = await file.slice(offset + headerLen, offset + size).arrayBuffer();
      return parseMoov(new DataView(data));
    }
    offset += size;
  }
  return null;
}

function boxSizeLoose(view: DataView, remaining: number): number {
  if (view.byteLength < 8) return 0;
  let size = view.getUint32(0);
  if (size === 1 && view.byteLength >= 16) size = Number(view.getBigUint64(8));
  if (size === 0) size = remaining;
  return size >= 8 ? size : 0;
}
