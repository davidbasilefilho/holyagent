"use client"

import { Tabs } from "@base-ui/react/tabs"
import { IconArrowLeft } from "@tabler/icons-react"
import { GeistSerif } from "geist/font/serif"
import Link from "next/link"
import { useState } from "react"

import {
  TideProvider,
  formatDuration,
  sessionElapsedMs,
  useNow,
  useTide,
} from "../../../lib/tide"
import styles from "./broadsheet.module.css"
import { Review } from "./review"
import { Slip } from "./slip"
import { Today } from "./today"

/** Vision 1, Broadsheet: your day typeset as a morning newspaper. */
export function Broadsheet() {
  return (
    <TideProvider>
      <Paper />
    </TideProvider>
  )
}

function Paper() {
  const [section, setSection] = useState<string>("today")
  const [editing, setEditing] = useState<string | null>(null)
  const [slipOpen, setSlipOpen] = useState(false)
  const [seq, setSeq] = useState(0)

  const openSlip = (id: string) => {
    setEditing(id)
    setSeq((n) => n + 1)
    setSlipOpen(true)
  }

  return (
    <div className={`${styles.root} ${GeistSerif.variable}`}>
      <Tabs.Root value={section} onValueChange={(value) => setSection(String(value))}>
        <Masthead />
        <Tabs.Panel value="today" keepMounted className={styles.panel}>
          <Today onEdit={openSlip} />
        </Tabs.Panel>
        <Tabs.Panel value="review" className={styles.panel}>
          <Review />
        </Tabs.Panel>
      </Tabs.Root>
      <footer className={styles.colophon}>
        <p>
          Set in Geist Serif and Geist Sans. Printed in memory; nothing leaves this page.
        </p>
      </footer>
      <Slip taskId={editing} seq={seq} open={slipOpen} onOpenChange={setSlipOpen} />
    </div>
  )
}

function Masthead() {
  const tide = useTide()
  const now = useNow(30_000)
  const date = now === null ? null : new Date(now)
  const dateline = date
    ? date.toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : null
  const issue = date
    ? Math.floor((date.getTime() - new Date(date.getFullYear(), 0, 0).getTime()) / 86_400_000)
    : null

  const planned = tide.scheduled.reduce((sum, task) => sum + task.durationMin, 0)
  const open = tide.tasks.filter((task) => !task.done).length
  const banked =
    tide.tasks.reduce((sum, task) => sum + task.focusedMs, 0) + sessionElapsedMs(tide.focus, now)

  return (
    <header className={styles.masthead}>
      <div className={styles.topline}>
        <Link href="/" prefetch={false} className={styles.back}>
          <IconArrowLeft size={14} stroke={1.75} aria-hidden="true" />
          All visions
        </Link>
        <span className={styles.toplineMid}>Late city edition</span>
        <span className={styles.toplineEnd}>Price: your attention</span>
      </div>

      <div className={styles.nameplateRow}>
        <p className={styles.ear}>
          <span className={styles.earLabel}>Forecast</span>
          <span className={styles.earValue}>{formatDuration(planned)} planned</span>
          <span className={styles.earNote}>
            {open} {open === 1 ? "story" : "stories"} still open
          </span>
        </p>
        <h1 className={styles.nameplate}>
          <span className={styles.nameplateThe}>The</span> Tide
        </h1>
        <p className={`${styles.ear} ${styles.earRight}`}>
          <span className={styles.earLabel}>Focus so far</span>
          <span className={styles.earValue}>{formatDuration(banked / 60_000)}</span>
          <span className={styles.earNote}>
            {tide.focus ? (tide.focus.status === "running" ? "On the press now" : "Press paused") : "Press idle"}
          </span>
        </p>
      </div>

      <div className={styles.dateline}>
        <span>Vol. XII · No. {issue ?? "—"}</span>
        <span className={styles.datelineDate}>{dateline ?? "Today"}</span>
        <span>A personal day planner</span>
      </div>

      <Tabs.List className={styles.sections} aria-label="Sections">
        <Tabs.Tab value="today" className={styles.section}>
          Today’s Edition
        </Tabs.Tab>
        <Tabs.Tab value="review" className={styles.section}>
          The Week in Review
        </Tabs.Tab>
        <Tabs.Indicator className={styles.sectionIndicator} />
      </Tabs.List>
    </header>
  )
}
