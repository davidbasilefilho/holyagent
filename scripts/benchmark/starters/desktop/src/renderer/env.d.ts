/// <reference types="vite/client" />

import type { TideApi } from "../shared/contract.ts"

declare global {
  interface Window {
    /** The typed bridge `src/preload/index.ts` exposes. */
    readonly tide: TideApi
  }
}
