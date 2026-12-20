"use client"

import type { RefObject } from "react"

import type { Task } from "../../tide/data"
import { numberWords } from "../../tide/time"
import { type BlockControls, TaskBlock } from "./blocks"
import { capitalize } from "./tiles"

import styles from "./mosaic.module.css"

interface TrayProps {
  readonly unscheduled: readonly Task[]
  readonly controls: BlockControls
  readonly trayRef: RefObject<HTMLElement | null>
}

/** Unscheduled tasks, already sized to their estimates, waiting beside the grid. */
export function Tray({ unscheduled, controls, trayRef }: TrayProps) {
  const over = controls.move?.target.kind === "tray"
  const count = unscheduled.length
  return (
    <section
      ref={trayRef}
      className={styles.trayCol}
      aria-labelledby="mosaic-tray-heading"
      data-over={over ? "" : undefined}
    >
      <div className={styles.colHead}>
        <h2 id="mosaic-tray-heading" className={styles.colTitle}>
          Tray
        </h2>
        <p className={styles.colCount}>
          {count === 0 ? "Empty" : `${capitalize(numberWords(count))} waiting`}
        </p>
      </div>
      {count === 0 ? (
        <p className={styles.trayEmpty}>
          Everything is on the grid. Drop a block here to take it off.
        </p>
      ) : (
        <ul className={styles.trayList}>
          {unscheduled.map((task) => (
            <li key={task.id} className={styles.trayItem}>
              <TaskBlock task={task} controls={controls} placement="tray" />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** What the three tile patterns mean, so the grid reads without relying on colour. */
export function Legend() {
  return (
    <ul className={styles.legend} aria-label="Tile key">
      <li>
        <span className={`${styles.swatch} ${styles.deep}`} data-state="solid" aria-hidden="true" />
        Focused
      </li>
      <li>
        <span className={`${styles.swatch} ${styles.deep}`} data-state="hatch" aria-hidden="true" />
        Planned
      </li>
      <li>
        <span className={styles.swatch} data-state="empty" aria-hidden="true" />
        Free
      </li>
    </ul>
  )
}
