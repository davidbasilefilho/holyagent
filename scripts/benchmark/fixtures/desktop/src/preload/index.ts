import { contextBridge } from "electron"

contextBridge.exposeInMainWorld("tide", { platform: process.platform })
