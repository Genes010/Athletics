import { contextBridge, ipcRenderer, webUtils } from "electron";

const api = {
  isElectron: true as const,
  saveSession: (json: string, suggestedName: string): Promise<string | null> =>
    ipcRenderer.invoke("session:save", json, suggestedName),
  openSession: (): Promise<{ path: string; json: string } | null> =>
    ipcRenderer.invoke("session:open"),
  /** Volledig pad van een gekozen bestand (alleen in Electron beschikbaar). */
  pathForFile: (file: File): string => webUtils.getPathForFile(file),
};

contextBridge.exposeInMainWorld("api", api);
export type Api = typeof api;
