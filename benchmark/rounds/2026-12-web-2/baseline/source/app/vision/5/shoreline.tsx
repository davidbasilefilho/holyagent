"use client"

import "@fontsource-variable/nunito/wght.css"
import { Tabs } from "@base-ui/react/tabs"
import { Toast } from "@base-ui/react/toast"
import { IconBeach, IconRipple, IconWaveSine, IconX } from "@tabler/icons-react"
import Link from "next/link"
import { useState } from "react"

import { TideProvider, useMediaQuery, useTide } from "../../../lib/tide"
import { type ShoreActions, ShoreContext, type ShoreTab } from "./actions"
import { FocusView } from "./focus-view"
import { type EditorState, TaskDialog } from "./task-dialog"
import { TodayView } from "./today"
import { WeekView } from "./week-view"

import s from "./shoreline.module.css"

/** Vision 5 of Tide: Shoreline, a calm, gap-based day on the beach. */
export function Shoreline() {
  return (
    <TideProvider>
      <Toast.Provider timeout={6000}>
        <App />
        <Toast.Portal>
          <Toast.Viewport className={s.toastViewport}>
            <ToastList />
          </Toast.Viewport>
        </Toast.Portal>
      </Toast.Provider>
    </TideProvider>
  )
}

function ToastList() {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className={s.toast}>
      <Toast.Content className={s.toastContent}>
        <Toast.Title className={s.toastTitle} />
        <Toast.Action className={s.toastAction} />
        <Toast.Close className={s.iconButton} aria-label="Dismiss">
          <IconX size={18} aria-hidden="true" />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ))
}

function App() {
  const tide = useTide()
  const toasts = Toast.useToastManager()
  const wide = useMediaQuery("(min-width: 640px)")
  const [tab, setTab] = useState<ShoreTab>("today")
  const [editor, setEditor] = useState<EditorState>({
    open: false,
    taskId: null,
    start: null,
    version: 0,
  })

  const removeTask = (id: string) => {
    const task = tide.getTask(id)
    if (!task) return
    tide.removeTask(id)
    tide.announce(`Removed ${task.title}.`)
    const toastId = toasts.add({
      title: `Removed “${task.title}”`,
      actionProps: {
        children: "Undo",
        onClick() {
          toasts.close(toastId)
          const restored = tide.addTask({
            title: task.title,
            notes: task.notes,
            tag: task.tag,
            durationMin: task.durationMin,
            startMin: task.startMin,
          })
          if (task.done || task.focusedMs > 0) {
            tide.updateTask(restored, { done: task.done, focusedMs: task.focusedMs })
          }
          tide.announce(`Restored ${task.title}.`)
        },
      },
    })
  }

  const actions: ShoreActions = {
    openEditor: (taskId, start = null) =>
      setEditor((e) => ({ open: true, taskId, start, version: e.version + 1 })),
    removeTask,
    goTo: setTab,
  }

  const focusing = tide.focus !== null

  return (
    <ShoreContext value={actions}>
      <div className={s.root}>
        <Tabs.Root
          className={s.shell}
          value={tab}
          onValueChange={(value) => setTab(value as ShoreTab)}
          orientation={wide ? "vertical" : "horizontal"}
        >
          <nav className={s.rail} aria-label="Shoreline">
            <Link href="/" prefetch={false} className={s.brand} aria-label="Tide, all visions">
              <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
                <circle cx="16" cy="16" r="15" fill="#FFFCF7" />
                <path d="M3 18c3-3 6-3 9 0s6 3 9 0 6-3 8-1v5a13 13 0 0 1-26 0z" fill="#5FB8A6" />
                <circle cx="21" cy="10" r="3.2" fill="#E9725C" />
              </svg>
              <span className={s.brandName}>Tide</span>
            </Link>
            <Tabs.List className={s.tabList}>
              <Tabs.Tab value="today" className={s.tab}>
                <IconBeach size={24} aria-hidden="true" />
                <span>Today</span>
              </Tabs.Tab>
              <Tabs.Tab value="focus" className={s.tab}>
                <IconRipple size={24} aria-hidden="true" />
                <span>Focus</span>
                {focusing && (
                  <>
                    <span className={s.tabDot} aria-hidden="true" />
                    <span className={s.srOnly}>, session active</span>
                  </>
                )}
              </Tabs.Tab>
              <Tabs.Tab value="week" className={s.tab}>
                <IconWaveSine size={24} aria-hidden="true" />
                <span>Week</span>
              </Tabs.Tab>
              <Tabs.Indicator className={s.tabIndicator} />
            </Tabs.List>
          </nav>
          <Tabs.Panel value="today" className={s.panel} keepMounted>
            <TodayView />
          </Tabs.Panel>
          <Tabs.Panel value="focus" className={s.panel}>
            <FocusView />
          </Tabs.Panel>
          <Tabs.Panel value="week" className={s.panel}>
            <WeekView />
          </Tabs.Panel>
        </Tabs.Root>
        <TaskDialog
          editor={editor}
          onOpenChange={(open) => setEditor((e) => ({ ...e, open }))}
          onRemove={removeTask}
        />
      </div>
    </ShoreContext>
  )
}
