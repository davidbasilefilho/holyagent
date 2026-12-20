"use client"

import { Tabs } from "@base-ui/react/tabs"
import { IconRipple } from "@tabler/icons-react"
import { useState } from "react"

import { Announcer } from "../../../lib/tide/announce"
import { useNow, useReducedMotion, useTide } from "../../../lib/tide/store"
import { figtree } from "./fonts"
import { Review } from "./Review"
import { Today } from "./Today"
import { cx } from "./util"

import s from "./shoreline.module.css"

type View = "today" | "week"

/** Shoreline: the day as a stretch of coast, focus as the tide, the week as a tide chart. */
export function Shoreline() {
  const state = useTide()
  const now = useNow(1000)
  const reduced = useReducedMotion()
  const [view, setView] = useState<View>("today")

  const date = state
    ? new Date(state.dayStart).toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
      })
    : null

  return (
    <div className={cx(figtree.variable, s.root)}>
      <Tabs.Root
        className={s.frame}
        value={view}
        onValueChange={(value) => setView(value === "week" ? "week" : "today")}
      >
        <header className={s.header}>
          <div className={s.brand}>
            <h1 className={s.wordmark}>
              <IconRipple aria-hidden size={22} stroke={1.5} className={s.wordmarkIcon} />
              Tide
            </h1>
            <p className={s.date}>{date ?? "\u00a0"}</p>
          </div>
          <Tabs.List className={s.tabs} aria-label="Views">
            <Tabs.Tab className={s.tab} value="today">
              Today
            </Tabs.Tab>
            <Tabs.Tab className={s.tab} value="week">
              The past week
            </Tabs.Tab>
            <Tabs.Indicator className={s.tabIndicator} />
          </Tabs.List>
        </header>

        <Tabs.Panel className={s.panel} value="today" keepMounted>
          <Today state={state} now={now} reduced={reduced} />
        </Tabs.Panel>
        <Tabs.Panel className={s.panel} value="week">
          <Review state={state} reduced={reduced} />
        </Tabs.Panel>
      </Tabs.Root>
      <Announcer />
    </div>
  )
}
