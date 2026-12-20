"use client"

import { Tabs } from "@base-ui/react/tabs"
import { useState } from "react"

import { Announcer } from "../../../lib/tide/announce"
import { useTide } from "../../../lib/tide/store"
import { nunito } from "./fonts"
import s from "./mosaic.module.css"
import { Today } from "./Today"
import { Week } from "./Week"

/** Four tiles, four patterns: the mark of Mosaic. */
function Mark() {
  return (
    <span className={s.mark} aria-hidden="true">
      <span data-kind="focused" />
      <span data-kind="planned" />
      <span data-kind="focused" />
      <span />
    </span>
  )
}

/** Vision 4 of Tide: the day as squared paper, tasks as coloured blocks of quarter-hour tiles. */
export function Mosaic() {
  const state = useTide()
  const [view, setView] = useState<"today" | "week">("today")
  const date = state
    ? new Date(state.dayStart).toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
      })
    : "\u00a0"

  return (
    <div className={`${nunito.variable} ${s.root}`}>
      <Tabs.Root
        className={s.shell}
        value={view}
        onValueChange={(value) => setView(value === "week" ? "week" : "today")}
      >
        <header className={s.header}>
          <div className={s.brand}>
            <Mark />
            <h1 className={s.title}>
              Tide <span className="sr-only">, Mosaic</span>
            </h1>
            <p className={s.date}>{date}</p>
          </div>
          <Tabs.List className={s.tabs} aria-label="View">
            <Tabs.Tab value="today" className={s.tab}>
              Today
            </Tabs.Tab>
            <Tabs.Tab value="week" className={s.tab}>
              Last week
            </Tabs.Tab>
            <Tabs.Indicator className={s.tabIndicator} />
          </Tabs.List>
        </header>
        <Tabs.Panel value="today" keepMounted className={s.panel}>
          <Today state={state} />
        </Tabs.Panel>
        <Tabs.Panel value="week" className={s.panel}>
          <Week state={state} />
        </Tabs.Panel>
      </Tabs.Root>
      <Announcer />
    </div>
  )
}
