import { refreshVideos } from "./engine";

/**
 * Herstel van video-fouten. Op de iPad kan een video die eerst goed speelde
 * ineens een fout geven als iOS geen videodecoder meer vrij heeft (meerdere
 * 4K/HEVC-clips tegelijk) of het tijdelijke bestand kwijt is. Dan eerst
 * opnieuw laden en terugzetten op dezelfde plek; pas na twee mislukte
 * pogingen een melding.
 */

/**
 * Altijd "auto": met "metadata" stelt Safari op iPad het laden uit tot er
 * afgespeeld wordt, waardoor de video nooit "klaar" meldt en niet verschijnt.
 */
export const PRELOAD = "auto" as const;

const loadedOnce = new WeakSet<HTMLVideoElement>();
const lastTime = new WeakMap<HTMLVideoElement, number>();
const retries = new WeakMap<HTMLVideoElement, { count: number; at: number }>();

export function markLoaded(el: HTMLVideoElement): void {
  loadedOnce.add(el);
}

/** Positie bijhouden zodat we na herladen terug kunnen naar dezelfde plek. */
export function rememberTime(el: HTMLVideoElement): void {
  if (!el.error && el.readyState > 0) lastTime.set(el, el.currentTime);
}

export function errorText(el: HTMLVideoElement): string {
  const code = el.error?.code;
  const worked = loadedOnce.has(el);
  if (code === 4 && !worked) return "dit formaat/deze codec wordt door deze browser niet ondersteund";
  if (code === 2) return "het bestand kon niet meer gelezen worden — open de video opnieuw";
  if (code === 3 || code === 4)
    return "decoderfout: het apparaat had waarschijnlijk geen videodecoder vrij. Probeer minder camera's tegelijk of 1080p-opnames";
  return "laden is afgebroken";
}

/**
 * Probeer de video te herstellen. `freshUrl` mag een nieuwe blob-URL voor
 * hetzelfde bestand teruggeven (tweede poging). Geeft false als het opgegeven
 * moet worden; dan toont de aanroeper de melding.
 */
export function recoverVideo(el: HTMLVideoElement, freshUrl?: () => string | null): boolean {
  const now = Date.now();
  const r = retries.get(el);
  const count = r && now - r.at < 60_000 ? r.count : 0;
  // Nooit geladen + "niet ondersteund": echt een formaatprobleem, niet blijven proberen.
  if (count >= 2 || (el.error?.code === 4 && !loadedOnce.has(el))) return false;
  retries.set(el, { count: count + 1, at: now });

  const t = lastTime.get(el) ?? 0;
  const restore = () => {
    try {
      el.currentTime = t;
    } catch {
      /* nog niet klaar */
    }
    refreshVideos();
  };
  el.addEventListener("loadedmetadata", restore, { once: true });
  const url = count >= 1 && freshUrl ? freshUrl() : null;
  if (url) el.src = url;
  el.load();
  return true;
}
