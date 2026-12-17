import { app, BrowserWindow, ipcMain, session } from "electron"

import { CHANNELS, type AppInfo } from "../shared/contract.ts"
import { parseVision } from "../shared/vision.ts"
import { installMenu } from "./menu.ts"
import { createWindow } from "./window.ts"

const vision = parseVision(process.argv.slice(1))

// A window never opens another window or leaves the app's own page.
app.on("web-contents-created", (_event, contents) => {
  contents.setWindowOpenHandler(() => ({ action: "deny" }))
  contents.on("will-navigate", (event) => event.preventDefault())
})

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit()
})

const start = async () => {
  await app.whenReady()

  // No page needs a permission (camera, location, notifications): refuse them all.
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) =>
    callback(false),
  )
  session.defaultSession.setPermissionCheckHandler(() => false)

  ipcMain.handle(CHANNELS.info, (): AppInfo => ({
    name: app.name,
    version: app.getVersion(),
    platform: process.platform,
    vision,
  }))

  installMenu()
  await createWindow(vision)

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow(vision)
  })
}

start().catch((error: unknown) => {
  console.error(error)
  app.exit(1)
})
