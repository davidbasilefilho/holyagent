import { Button } from "@base-ui/react/button"
import { IconLayoutDashboard } from "@tabler/icons-react"
import { useEffect, useState } from "react"

import type { AppInfo } from "../shared/contract.ts"

/** The window of a vision that has not been designed yet. */
export function Placeholder({ number }: { readonly number: number }) {
  const [info, setInfo] = useState<AppInfo | null>(null)
  const refresh = () => {
    void window.tide.getInfo().then(setInfo)
  }
  useEffect(refresh, [])
  return (
    <main data-starter-placeholder="" className="placeholder">
      <h1>
        <IconLayoutDashboard aria-hidden="true" /> Vision {number}
      </h1>
      <p>This vision has not been designed yet.</p>
      <p>{info === null ? "Reading the app info…" : `Tide ${info.version} on ${info.platform}`}</p>
      <Button onClick={refresh}>Ask the main process</Button>
    </main>
  )
}
