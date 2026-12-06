import type { Api } from "./index";

declare global {
  interface Window {
    /** Alleen aanwezig in de desktop-app; in de browser undefined. */
    api?: Api;
  }
}
export {};
