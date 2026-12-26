"use client"

import { Tabs } from "@base-ui/react/tabs"
import { useEffect, useState } from "react"

import { Announcer } from "../../../lib/tide/announce"
import { useNow, useTide } from "../../../lib/tide/store"
import styles from "./daybook.module.css"
import { Review } from "./review"
import { TaskDialog, type DialogState } from "./task-dialog"
import { Today } from "./today"

type View = "today" | "week"

/** Tide as a writer's daybook: today's page, and a letter on the week. */
export function Daybook({ fontClass }: { readonly fontClass: string }) {
  const state = useTide()
  const now = useNow(1000)
  const [view, setView] = useState<View>("today")
  const [dialog, setDialog] = useState<DialogState>({ open: false, task: undefined, serial: 0 })
  const [entered, setEntered] = useState(false)
  const ready = state !== null

  // The lines are written in once, when the day first appears; after that they stay still.
  useEffect(() => {
    if (!ready) return
    const timeout = setTimeout(() => setEntered(true), 1600)
    return () => clearTimeout(timeout)
  }, [ready])

  function openSlip(id: string | null) {
    const task = id === null ? undefined : state?.tasks.find((candidate) => candidate.id === id)
    setDialog((previous) => ({ open: true, task, serial: previous.serial + 1 }))
  }

  return (
    <Tabs.Root
      value={view}
      onValueChange={(value) => setView(value === "week" ? "week" : "today")}
      className={`${fontClass} ${styles.root}`}
    >
      <div className={styles.sheet}>
        <header className={styles.runningHead}>
          <p className={styles.mark}>
            <span className={styles.caps}>Tide</span> <em>a daybook</em>
          </p>
          <Tabs.List className={styles.tabs} aria-label="Pages of the daybook">
            <Tabs.Tab value="today" className={styles.tab}>
              Today
            </Tabs.Tab>
            <Tabs.Tab value="week" className={styles.tab}>
              The week
            </Tabs.Tab>
          </Tabs.List>
        </header>

        <Tabs.Panel value="today" className={styles.panel}>
          <Today
            state={state}
            now={now}
            entered={entered}
            onAdd={() => openSlip(null)}
            onEdit={(id) => openSlip(id)}
          />
        </Tabs.Panel>
        <Tabs.Panel value="week" className={styles.panel}>
          <Review state={state} />
        </Tabs.Panel>
      </div>

      <TaskDialog
        dialog={dialog}
        tasks={state?.tasks ?? []}
        className={fontClass}
        onClose={() => setDialog((previous) => ({ ...previous, open: false }))}
      />
      <Announcer />
    </Tabs.Root>
  )
}
