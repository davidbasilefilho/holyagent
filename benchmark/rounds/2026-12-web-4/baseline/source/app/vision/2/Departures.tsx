"use client"

/** Tide · Departures: the day as a station departures board, with the operator's log beside it. */

import { Button } from "@base-ui/react/button"
import { Tabs } from "@base-ui/react/tabs"
import { IconPlus } from "@tabler/icons-react"
import { useEffect, useRef, useState } from "react"

import { announce, Announcer } from "../../../lib/tide/announce"
import { clock24 } from "../../../lib/tide/format"
import { minuteOfDay, useNow, useReducedMotion, useTide } from "../../../lib/tide/store"
import styles from "./departures.module.css"
import { FlapText, StillContext } from "./Flap"
import { barlow } from "./fonts"
import { Log } from "./Log"
import { firstSlot, nearestFrom, readBoard } from "./model"
import { TaskDialog, type DialogTarget } from "./TaskDialog"
import { Today } from "./Today"

type View = "board" | "log"

export function Departures() {
  const state = useTide()
  const now = useNow(60_000)
  const still = useReducedMotion()
  const [view, setView] = useState<View>("board")
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialog, setDialog] = useState<DialogTarget | null>(null)

  const nowMin = state && now !== null ? minuteOfDay(now, state.dayStart) : null
  const date = state ? new Date(state.dayStart) : null

  // Say when services leave the board by themselves as time passes, and when focus runs out.
  const departedSeen = useRef<Set<string> | null>(null)
  const timerSeen = useRef<string | null>(null)
  useEffect(() => {
    if (!state || nowMin === null) return
    const board = readBoard(state.tasks, state.timer, nowMin)
    const gone = new Set(board.departed.filter((line) => line.status === "departed").map((line) => line.task.id))
    const before = departedSeen.current
    if (before) {
      const fresh = board.departed.filter((line) => line.status === "departed" && !before.has(line.task.id))
      if (fresh.length > 0) announce(`${fresh.map((line) => line.task.title).join(", ")} departed.`)
    }
    departedSeen.current = gone
    const running = state.timer?.taskId ?? null
    const previous = timerSeen.current
    if (previous && !running) {
      const task = state.tasks.find((candidate) => candidate.id === previous)
      if (task && task.focusedMs >= task.duration * 60_000) announce(`Time is up for ${task.title}.`)
    }
    timerSeen.current = running
  }, [state, nowMin])

  function openDialog(mode: "add" | "edit", id: string | null) {
    setDialog((current) => ({ mode, id, serial: (current?.serial ?? 0) + 1 }))
    setDialogOpen(true)
  }

  const suggested =
    state && nowMin !== null
      ? (nearestFrom(state.tasks, "", 30, firstSlot(nowMin) + 15, firstSlot(nowMin)) ?? firstSlot(nowMin))
      : 9 * 60

  return (
    <StillContext value={still}>
      <div className={`${barlow.variable} ${styles.root}`}>
        <Announcer />
        <Tabs.Root value={view} onValueChange={(value) => setView(value as View)} className={styles.frame}>
          <header className={styles.top}>
            <h1 className={styles.brand}>
              <span className={styles.brandMark}>Tide</span>
              <span className={styles.brandName}>Departures</span>
            </h1>
            <Tabs.List className={styles.tabs} aria-label="Board or log">
              <Tabs.Tab value="board" className={styles.tab}>
                Departures
              </Tabs.Tab>
              <Tabs.Tab value="log" className={styles.tab}>
                Operator’s log
              </Tabs.Tab>
            </Tabs.List>
            <div className={styles.clock}>
              <span className={styles.clockDate}>
                {date
                  ? date
                      .toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })
                      .toLocaleUpperCase("en-GB")
                  : ""}
              </span>
              <span className={styles.clockFace}>
                <FlapText
                  text={nowMin === null ? "     " : clock24(Math.floor(nowMin))}
                  cells={5}
                  label={nowMin === null ? null : `The time is ${clock24(Math.floor(nowMin))}`}
                />
              </span>
            </div>
            <Button className={styles.add} disabled={!state} onClick={() => openDialog("add", null)}>
              <IconPlus aria-hidden="true" size="1em" stroke={2.75} />
              <span className={styles.addLabel}>Add service</span>
            </Button>
          </header>

          <Tabs.Panel value="board" className={styles.panel}>
            <Today
              state={state}
              nowMin={nowMin}
              onEdit={(id) => openDialog("edit", id)}
              onAdd={() => openDialog("add", null)}
            />
          </Tabs.Panel>
          <Tabs.Panel value="log" className={styles.panel}>
            <Log state={state} />
          </Tabs.Panel>
        </Tabs.Root>

        <TaskDialog
          open={dialogOpen}
          target={dialog}
          tasks={state?.tasks ?? []}
          suggested={suggested}
          onOpenChange={setDialogOpen}
        />
      </div>
    </StillContext>
  )
}
