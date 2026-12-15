"use client"

import { Tabs } from "@base-ui/react/tabs"
import { Tooltip } from "@base-ui/react/tooltip"
import { IconCalendarWeek, IconFocus2, IconPlus, IconSun, type Icon } from "@tabler/icons-react"
import { useLayoutEffect, useRef, useState } from "react"

import { useAnnouncer } from "../../_tide/drag"
import { useNow } from "../../_tide/hooks"
import { taskRemainingSec, useTide, type Tide } from "../../_tide/store"
import { formatClock, formatTimer } from "../../_tide/time"
import { FocusScreen } from "./focus"
import { IconButton, PortalContext, useMediaQuery } from "./parts"
import { RemoveDialog, TaskDialog, type DialogState, type TaskValues } from "./task-dialog"
import { TodayScreen } from "./today"
import { WeekScreen } from "./week"

import s from "./pebble.module.css"
import ui from "./ui.module.css"

type TabId = "today" | "focus" | "week"

const TABS: readonly { readonly id: TabId; readonly label: string; readonly icon: Icon }[] = [
  { id: "today", label: "Today", icon: IconSun },
  { id: "focus", label: "Focus", icon: IconFocus2 },
  { id: "week", label: "Week", icon: IconCalendarWeek },
]

function isTabId(value: unknown): value is TabId {
  return value === "today" || value === "focus" || value === "week"
}

/** The live timer on the Focus tab while focus runs and another screen is open. */
function FocusBadge({ tide }: { readonly tide: Tide }) {
  const now = useNow()
  const { activeTask, timer } = tide
  if (activeTask === null || timer.status === "idle") return null
  return (
    <span className={s.badge} data-state={timer.status} aria-hidden="true">
      <span className={s.badgeDot} />
      {formatTimer(taskRemainingSec(activeTask, timer, now))}
    </span>
  )
}

/** Vision 4, Pebble: a tactile, app-like Tide made of pebbles and stickers. */
export function Pebble() {
  const tide = useTide()
  const announcer = useAnnouncer()
  const { announce } = announcer
  const wide = useMediaQuery("(min-width: 900px)")
  const [portalRoot, setPortalRoot] = useState<HTMLElement | null>(null)

  const [tab, setTab] = useState<TabId>("today")
  const scrollByTab = useRef<Partial<Record<TabId, number>>>({})
  const mounted = useRef(false)
  const [focusPing, setFocusPing] = useState(0)

  const [dialog, setDialog] = useState<DialogState>({
    open: false,
    mode: "add",
    taskId: null,
    key: 0,
  })
  const [removal, setRemoval] = useState<{
    readonly open: boolean
    readonly taskId: string | null
  }>({ open: false, taskId: null })
  const [popId, setPopId] = useState<string | null>(null)

  // Each screen keeps its own scroll position, since the page itself scrolls.
  useLayoutEffect(() => {
    if (!mounted.current) {
      mounted.current = true
      return
    }
    window.scrollTo(0, scrollByTab.current[tab] ?? 0)
  }, [tab])

  const changeTab = (next: TabId) => {
    if (next === tab) return
    scrollByTab.current[tab] = window.scrollY
    setTab(next)
  }

  const openAdd = () =>
    setDialog((previous) => ({ open: true, mode: "add", taskId: null, key: previous.key + 1 }))
  const openEdit = (taskId: string) =>
    setDialog((previous) => ({ open: true, mode: "edit", taskId, key: previous.key + 1 }))
  const closeDialog = () => setDialog((previous) => ({ ...previous, open: false }))

  const askRemove = (taskId: string) => {
    setDialog((previous) => ({ ...previous, open: false }))
    setRemoval({ open: true, taskId })
  }

  const editedTask =
    dialog.taskId === null ? null : (tide.tasks.find((task) => task.id === dialog.taskId) ?? null)
  const removedTask =
    removal.taskId === null ? null : (tide.tasks.find((task) => task.id === removal.taskId) ?? null)

  const saveTask = (values: TaskValues) => {
    const title = values.title.trim()
    if (dialog.mode === "add") {
      const id = tide.addTask({
        title,
        notes: values.notes,
        tag: values.tag,
        durationMin: values.durationMin,
        start: values.start,
      })
      setPopId(id)
      announce(
        values.start === null
          ? `Added ${title} to the sticker tray.`
          : `Added ${title} at ${formatClock(values.start)}.`,
      )
    } else if (dialog.taskId !== null) {
      tide.updateTask(dialog.taskId, {
        title,
        notes: values.notes,
        tag: values.tag,
        durationMin: values.durationMin,
        start: values.start,
      })
      announce(`Saved ${title}.`)
    }
    closeDialog()
  }

  const confirmRemove = () => {
    if (removedTask !== null) {
      tide.removeTask(removedTask.id)
      announce(`Removed ${removedTask.title}.`)
    }
    setRemoval((previous) => ({ ...previous, open: false }))
  }

  const startFocusOn = (taskId: string) => {
    const task = tide.tasks.find((candidate) => candidate.id === taskId)
    tide.startFocus(taskId)
    changeTab("focus")
    setFocusPing((count) => count + 1)
    if (task !== undefined) {
      announce(`Focus started on ${task.title}. ${task.durationMin} minutes planned.`)
    }
  }

  const timerLive = tide.timer.status !== "idle"

  return (
    <main className={s.root} ref={setPortalRoot}>
      <PortalContext value={portalRoot}>
        <Tooltip.Provider delay={450} closeDelay={80}>
          <Tabs.Root
            className={s.shell}
            value={tab}
            orientation={wide ? "vertical" : "horizontal"}
            onValueChange={(value) => {
              if (isTabId(value)) changeTab(value)
            }}
          >
            <Tabs.List className={s.bar} aria-label="Screens">
              <Tabs.Indicator className={s.indicator} renderBeforeHydration />
              {TABS.map(({ id, label, icon: Glyph }) => (
                <Tabs.Tab key={id} value={id} className={s.tab}>
                  <span className={s.tabIcon}>
                    <Glyph size={26} stroke={2.4} aria-hidden="true" />
                  </span>
                  {label}
                  {id === "focus" && timerLive && tab !== "focus" ? (
                    <>
                      <span className={ui.srOnly}>
                        , timer {tide.timer.status === "running" ? "running" : "paused"}
                      </span>
                      <FocusBadge tide={tide} />
                    </>
                  ) : null}
                </Tabs.Tab>
              ))}
            </Tabs.List>

            {/* Right after the tabs in the tab order, so adding a task is never far away. */}
            {tab === "today" ? (
              <IconButton label="Add a task" className={s.add} onClick={openAdd} data-add="">
                <IconPlus size={36} stroke={3} aria-hidden="true" />
              </IconButton>
            ) : null}

            <Tabs.Panel value="today" keepMounted tabIndex={-1} className={s.panel}>
              <TodayScreen
                tide={tide}
                announce={announce}
                popId={popId}
                onPopDone={() => setPopId(null)}
                onPop={setPopId}
                onEdit={openEdit}
                onRemove={askRemove}
                onFocus={startFocusOn}
                onOpenFocus={() => changeTab("focus")}
              />
            </Tabs.Panel>
            <Tabs.Panel value="focus" keepMounted tabIndex={-1} className={s.panel}>
              <FocusScreen
                tide={tide}
                announce={announce}
                ping={focusPing}
                onAdd={() => {
                  changeTab("today")
                  openAdd()
                }}
              />
            </Tabs.Panel>
            <Tabs.Panel value="week" keepMounted tabIndex={-1} className={s.panel}>
              <WeekScreen />
            </Tabs.Panel>
          </Tabs.Root>

          <TaskDialog
            state={dialog}
            task={editedTask}
            onOpenChange={(open) => {
              if (!open) closeDialog()
            }}
            onSave={saveTask}
            onRemove={askRemove}
          />
          <RemoveDialog
            open={removal.open}
            task={removedTask}
            onOpenChange={(open) => {
              if (!open) setRemoval((previous) => ({ ...previous, open: false }))
            }}
            onConfirm={confirmRemove}
          />

          <output className={ui.srOnly} aria-live="polite" aria-atomic="true">
            {announcer.message}
          </output>
        </Tooltip.Provider>
      </PortalContext>
    </main>
  )
}
