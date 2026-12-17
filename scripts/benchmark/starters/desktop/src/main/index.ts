import { join } from "node:path"
import { pathToFileURL } from "node:url"

import { app, BrowserWindow, ipcMain, session } from "electron"

import { CHANNELS, type AppInfo } from "../shared/contract.ts"
import { parseVision } from "../shared/vision.ts"
import { installMenu } from "./menu.ts"
import { isOwnPage } from "./security.ts"
import { createWindow } from "./window.ts"

const vision = parseVision(process.argv.slice(1))

// A window never opens another window or leaves the app's own page.
app.on("web-contents-created", (_event, contents) => {
  contents.setWindowOpenHandler(() => ({ action: "deny" }))
  contents.on("will-navigate", (event) => event.preventDefault())
  // A redirect is a navigation too, and `will-navigate` does not see it.
  contents.on("will-redirect", (event) => event.preventDefault())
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

  // Only the app's own page may ask: the check is of the frame that sent the message.
  const pageUrl = pathToFileURL(join(app.getAppPath(), "dist/renderer/index.html")).href
  ipcMain.handle(CHANNELS.info, (event): AppInfo => {
    if (!isOwnPage(event.senderFrame?.url, pageUrl))
      throw new Error(`${CHANNELS.info} is for the app's own page only`)
    return { name: app.name, version: app.getVersion(), platform: process.platform, vision }
  })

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
