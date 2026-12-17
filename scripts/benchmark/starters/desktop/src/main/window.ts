import { join } from "node:path"

import { app, BrowserWindow, nativeTheme } from "electron"

import { SECURE_WEB_PREFERENCES } from "./security.ts"

/**
 * Opens the app's one window on vision `vision`. The window is shown once it has painted, so there
 * is no white flash. The preload script is the only bridge to the main process.
 */
export const createWindow = async (vision: number) => {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    useContentSize: true,
    show: false,
    title: "Tide",
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#1c1c1e" : "#ffffff",
    webPreferences: {
      ...SECURE_WEB_PREFERENCES,
      preload: join(app.getAppPath(), "dist/preload/index.cjs"),
    },
  })
  window.once("ready-to-show", () => window.show())
  await window.loadFile(join(app.getAppPath(), "dist/renderer/index.html"), {
    query: { vision: String(vision) },
  })
  return window
}
