// The web preferences every window gets (Electron's security checklist). This file has no imports
// so a test can load it without Electron. `window.ts` spreads it into each `BrowserWindow`: keep
// them as they are, and give a window more power only through the typed bridge in `shared/`.

/** Isolated, sandboxed renderers with no Node.js, no remote content and no embedded webviews. */
export const SECURE_WEB_PREFERENCES = {
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
  nodeIntegrationInWorker: false,
  nodeIntegrationInSubFrames: false,
  webSecurity: true,
  allowRunningInsecureContent: false,
  experimentalFeatures: false,
  webviewTag: false,
} as const
