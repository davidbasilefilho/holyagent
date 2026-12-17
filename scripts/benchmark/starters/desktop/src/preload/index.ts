// The preload script runs in the sandbox with the page's isolated world on one side and Electron's
// IPC on the other. It exposes a small, typed API and no Electron object; keep it that way.
import { contextBridge, ipcRenderer } from "electron"

import { CHANNELS, type Command, type TideApi } from "../shared/contract.ts"

const api: TideApi = {
  getInfo: () => ipcRenderer.invoke(CHANNELS.info),
  onCommand: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, command: Command) => listener(command)
    ipcRenderer.on(CHANNELS.command, handler)
    return () => ipcRenderer.off(CHANNELS.command, handler)
  },
}

contextBridge.exposeInMainWorld("tide", api)
