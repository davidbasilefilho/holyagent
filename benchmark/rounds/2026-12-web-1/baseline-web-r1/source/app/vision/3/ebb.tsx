"use client"

import { Tabs } from "@base-ui/react/tabs"
import { Toast } from "@base-ui/react/toast"
import { IconArrowLeft, IconPlayerPauseFilled, IconPlayerPlayFilled } from "@tabler/icons-react"
import Link from "next/link"
import { useState } from "react"

import {
  LiveRegion,
  TideProvider,
  formatClock,
  formatLongDate,
  formatTimer,
  minuteOfDay,
  sessionElapsedMs,
  useNow,
  useTide,
} from "../../../lib/tide"
import { EbbProvider, useEbb } from "./context"
import styles from "./ebb.module.css"
import { ReviewView } from "./review"
import { TaskDialog } from "./task-dialog"
import { Toasts } from "./toasts"
import { TodayView } from "./today"

type View = "today" | "week"

/** Vision 3 of Tide: the day as a tide dial. */
export function Ebb() {
  return (
    <TideProvider>
      <Toast.Provider limit={3}>
        <EbbProvider>
          <Shell />
          <TaskDialog />
          <Toasts />
          <Announcer />
        </EbbProvider>
      </Toast.Provider>
    </TideProvider>
  )
}

function Announcer() {
  const { announcement } = useEbb()
  return <LiveRegion message={announcement} />
}

function Shell() {
  const [view, setView] = useState<View>("today")
  return (
    <Tabs.Root
      className={styles.root}
      value={view}
      onValueChange={(value) => setView(value === "week" ? "week" : "today")}
    >
      <header className={styles.top}>
        <Link href="/" className={styles.home}>
          <IconArrowLeft aria-hidden="true" size={16} stroke={1.5} />
          <span>Home</span>
        </Link>
        <div className={styles.brand}>
          <h1 className={styles.wordmark}>Tide</h1>
          <TodayLine />
        </div>
        <div className={styles.topEnd}>
          {view === "week" && <FocusPill onOpen={() => setView("today")} />}
          <Tabs.List className={styles.tabs} aria-label="Views">
            <Tabs.Tab value="today" className={styles.tab}>
              Today
            </Tabs.Tab>
            <Tabs.Tab value="week" className={styles.tab}>
              Last week
            </Tabs.Tab>
            <Tabs.Indicator className={styles.tabIndicator} />
          </Tabs.List>
        </div>
      </header>
      <main className={styles.main}>
        <Tabs.Panel value="today" className={styles.panel}>
          <TodayView />
        </Tabs.Panel>
        <Tabs.Panel value="week" className={styles.panel}>
          <ReviewView />
        </Tabs.Panel>
      </main>
    </Tabs.Root>
  )
}

/** Today's date and the time, once the browser knows them. */
function TodayLine() {
  const now = useNow()
  if (now === null) {
    return (
      <p className={styles.dateLine}>
        <span>Today</span>
      </p>
    )
  }
  return (
    <p className={styles.dateLine}>
      <span>{formatLongDate(new Date(now))}</span>
      <time className={styles.clock} dateTime={new Date(now).toISOString()}>
        <span className={styles.clockDot} aria-hidden="true" />
        {formatClock(minuteOfDay(now))}
      </time>
    </p>
  )
}

/** While the review is open, the running timer stays in reach. */
function FocusPill({ onOpen }: { readonly onOpen: () => void }) {
  const { state } = useTide()
  const ui = useEbb()
  const now = useNow()
  const focus = state.focus
  if (focus === null) return null
  const task = state.tasks.find((entry) => entry.id === focus.taskId)
  if (task === undefined) return null
  const running = focus.status === "running"
  return (
    <div className={styles.pill} data-running={running || undefined}>
      <button type="button" className={styles.pillOpen} onClick={onOpen}>
        <span className={styles.pillDot} aria-hidden="true" />
        <span className={styles.pillTitle}>{task.title}</span>
        <span className={styles.pillTime}>{formatTimer(sessionElapsedMs(focus, now))}</span>
        <span className="sr-only">, open today</span>
      </button>
      <button
        type="button"
        className={styles.pillButton}
        aria-label={running ? "Pause focus" : "Resume focus"}
        onClick={running ? ui.pauseFocus : ui.resumeFocus}
      >
        {running ? (
          <IconPlayerPauseFilled aria-hidden="true" size={14} />
        ) : (
          <IconPlayerPlayFilled aria-hidden="true" size={14} />
        )}
      </button>
    </div>
  )
}
