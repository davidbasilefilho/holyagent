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

/**
 * Whether a frame that sent a message is the app's own page: the same file, whatever its query or
 * fragment (the page is opened with `?vision=<n>`). Check it in every `ipcMain` handler, so a
 * frame that is not the app's page (an iframe, or a page the window was somehow sent to) gets no
 * answer. A missing URL is not the app's page.
 */
export const isOwnPage = (frameUrl: string | undefined, pageUrl: string) => {
  if (frameUrl === undefined) return false
  try {
    const frame = new URL(frameUrl)
    const page = new URL(pageUrl)
    return frame.origin === page.origin && frame.pathname === page.pathname
  } catch {
    return false
  }
}
