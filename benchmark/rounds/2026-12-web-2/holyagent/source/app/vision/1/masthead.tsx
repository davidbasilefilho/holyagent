"use client"

import { Tabs } from "@base-ui/react/tabs"

import styles from "./broadsheet.module.css"
import { dateline, editionNumber } from "./lib"

/** The nameplate, the dateline and edition number, and the section nav. */
export function Masthead({ now }: { readonly now: number | null }) {
  const line = now === null ? null : dateline(now)
  return (
    <header className={styles.masthead}>
      <div className={styles.nameplateRow}>
        <p className={styles.ear} data-side="edition" data-ready={now !== null ? "" : undefined}>
          <span className={styles.label}>Edition</span>
          <span className={styles.earValue}>{now === null ? "" : `No. ${editionNumber(now)}`}</span>
        </p>
        <h1 className={styles.nameplate}>Tide</h1>
        <p className={styles.ear} data-side="date" data-ready={now !== null ? "" : undefined}>
          <span className={styles.label}>{line?.weekday ?? ""}</span>
          <span className={styles.earValue}>{line?.date ?? ""}</span>
        </p>
      </div>
      <Tabs.List className={styles.sections} aria-label="Sections">
        <Tabs.Tab value="today" className={styles.section}>
          Today
        </Tabs.Tab>
        <Tabs.Tab value="week" className={styles.section}>
          The Week
        </Tabs.Tab>
        <Tabs.Indicator className={styles.sectionMark} />
      </Tabs.List>
    </header>
  )
}
