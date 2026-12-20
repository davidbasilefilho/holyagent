"use client"

import { Button } from "@base-ui/react/button"
import { Tabs } from "@base-ui/react/tabs"
import { IconPlus } from "@tabler/icons-react"
import { useState } from "react"

import { Announcer } from "../../../lib/tide/announce"
import { useTide } from "../../../lib/tide/store"
import { TaskDialog, type DialogConfig } from "./TaskDialog"
import { Today } from "./Today"
import { Week } from "./Week"
import styles from "./dial.module.css"

/** Tide, as a dial: the whole day on one clock face, the focus timer as its hand. */
export function DialApp() {
  const state = useTide()
  const [view, setView] = useState<string>("today")
  const [dialogOpen, setDialogOpen] = useState(false)
  const [config, setConfig] = useState<DialogConfig>({ mode: "add", serial: 0 })

  const today = state
    ? new Date(state.dayStart)
        .toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })
        .toLowerCase()
    : "\u00a0"

  function openDialog(next: DialogConfig) {
    setConfig(next)
    setDialogOpen(true)
  }

  return (
    <div className={styles.root}>
      <Tabs.Root value={view} onValueChange={(next) => setView(String(next))} className={styles.tabsRoot}>
        <header className={styles.header}>
          <div className={styles.brand}>
            <h1 className={styles.wordmark}>tide</h1>
            <p className={styles.date}>{today}</p>
          </div>
          <Tabs.List className={styles.viewTabs} aria-label="View">
            <Tabs.Tab value="today" className={styles.viewTab}>
              today
            </Tabs.Tab>
            <Tabs.Tab value="week" className={styles.viewTab}>
              week
            </Tabs.Tab>
            <Tabs.Indicator className={styles.viewIndicator} />
          </Tabs.List>
          <div className={styles.headerEnd}>
            <Button
              className={styles.newTask}
              disabled={!state}
              onClick={() => openDialog({ mode: "add", serial: config.serial + 1 })}
            >
              <IconPlus size={16} stroke={1.5} aria-hidden="true" />
              <span>new task</span>
            </Button>
          </div>
        </header>
        <main className={styles.main}>
          <Tabs.Panel value="today" keepMounted className={styles.panel}>
            <h2 className="sr-only">Today</h2>
            <Today
              state={state}
              onEdit={(id) => openDialog({ mode: "edit", id, serial: config.serial + 1 })}
            />
          </Tabs.Panel>
          <Tabs.Panel value="week" className={styles.panel}>
            <Week week={state?.week ?? []} totals={state?.totals ?? null} />
          </Tabs.Panel>
        </main>
      </Tabs.Root>
      <TaskDialog
        open={dialogOpen}
        config={config}
        tasks={state?.tasks ?? []}
        onClose={() => setDialogOpen(false)}
      />
      <Announcer />
    </div>
  )
}
