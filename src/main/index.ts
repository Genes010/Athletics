import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import { join } from "path";
import { readFile, writeFile } from "fs/promises";

// Hardwarematige videodecodering is belangrijk bij 5 gelijktijdige video's.
// Geeft de videokaart problemen (zwart beeld)? Start dan met --no-gpu.
if (process.argv.includes("--no-gpu")) {
  app.disableHardwareAcceleration();
}

app.on("render-process-gone", (_e, _wc, details) => {
  console.error("[camera-analyse] render-process-gone:", details.reason, details.exitCode);
});

let mainWindow: BrowserWindow | null = null;

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1600,
    height: 950,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    backgroundColor: "#0e1013",
    title: "Manfred Camera Analyse",
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, "../preload/index.mjs"),
      sandbox: false,
    },
  });

  mainWindow.on("ready-to-show", () => {
    mainWindow?.maximize();
    mainWindow?.show();
  });
  mainWindow.webContents.setWindowOpenHandler((details) => {
    void shell.openExternal(details.url);
    return { action: "deny" };
  });
  mainWindow.on("closed", () => (mainWindow = null));

  const devUrl = process.env["ELECTRON_RENDERER_URL"];
  if (devUrl) void mainWindow.loadURL(devUrl);
  else void mainWindow.loadFile(join(__dirname, "../renderer/index.html"));
}

ipcMain.handle("session:save", async (_e, json: string, suggestedName: string) => {
  if (!mainWindow) return null;
  const res = await dialog.showSaveDialog(mainWindow, {
    title: "Analyse opslaan",
    defaultPath: suggestedName,
    filters: [{ name: "Camera-analyse", extensions: ["mca.json"] }],
  });
  if (res.canceled || !res.filePath) return null;
  await writeFile(res.filePath, json, "utf8");
  return res.filePath;
});

ipcMain.handle("session:open", async () => {
  if (!mainWindow) return null;
  const res = await dialog.showOpenDialog(mainWindow, {
    title: "Analyse openen",
    properties: ["openFile"],
    filters: [{ name: "Camera-analyse", extensions: ["json"] }],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  return { path: res.filePaths[0], json: await readFile(res.filePaths[0], "utf8") };
});

app.whenReady().then(() => {
  createMainWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
