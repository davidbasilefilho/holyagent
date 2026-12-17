import { join } from "node:path"

import { app, BrowserWindow } from "electron"

import { ABORTING, HANGING, MAIN_ERROR } from "../config.ts"

const argument = process.argv.find((entry) => /^--vision=\d$/.test(entry))
const vision = argument === undefined ? "1" : argument.slice("--vision=".length)

app.on("window-all-closed", () => app.quit())

const start = async () => {
  await app.whenReady()
  if (MAIN_ERROR) console.error("main: cannot read the settings file")
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    useContentSize: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      preload: join(app.getAppPath(), "dist/preload/index.cjs"),
    },
  })
  window.once("ready-to-show", () => window.show())
  await window.loadFile(join(app.getAppPath(), "dist/renderer/index.html"), {
    query: { vision },
  })
  // A main process that dies at once, as a native crash would end it.
  if (ABORTING.includes(Number(vision))) process.kill(process.pid, "SIGSEGV")
  // A main process that stops answering, as a deadlocked app would.
  if (HANGING.includes(Number(vision))) for (;;);
}

start().catch((error: unknown) => {
  console.error(error)
  app.exit(1)
})
