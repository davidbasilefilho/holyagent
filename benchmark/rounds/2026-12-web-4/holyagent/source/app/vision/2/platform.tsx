"use client"

import type { ComponentProps, RefObject } from "react"

import type { Task } from "../../tide/data"
import { speakDuration } from "../../tide/time"
import { Handle, TaskMenu, type MenuAction } from "./controls"
import { Flaps } from "./flaps"
import { durationCode } from "./format"
import type { Carry } from "./use-carry"

import styles from "./departures.module.css"

interface PlatformProps {
  readonly tasks: readonly Task[]
  readonly carry: Carry | null
  readonly handleProps: (task: Task) => ComponentProps<"button">
  readonly actionsFor: (task: Task) => readonly MenuAction[]
  readonly panelRef: RefObject<HTMLElement | null>
}

/**
 * The awaiting platform: tasks with no departure yet. A narrow panel beside the board on wide
 * screens, a strip above it on narrow ones, so a task is always a short drag from its slot.
 */
export function Platform({ tasks, carry, handleProps, actionsFor, panelRef }: PlatformProps) {
  const receiving = carry !== null && carry.target.kind === "platform"
  return (
    <section
      ref={panelRef}
      className={styles.platform}
      aria-labelledby="platform-heading"
      data-receiving={receiving ? "" : undefined}
    >
      <h2 id="platform-heading" className={styles.platformHeading}>
        Awaiting platform
        <span className={styles.count}>{tasks.length}</span>
      </h2>
      {receiving ? (
        <p className={styles.receiveNote} aria-hidden="true">
          Release to return here
        </p>
      ) : null}
      {tasks.length === 0 ? (
        <p className={styles.emptyNote}>
          Every task has a departure. New tasks without a time wait here.
        </p>
      ) : (
        <ul className={styles.platformList} aria-label="Tasks without a departure">
          {tasks.map((task) => (
            <li
              key={task.id}
              className={styles.waiting}
              data-carried={carry?.id === task.id ? "" : undefined}
            >
              <Handle
                title={task.title}
                where="awaiting platform"
                carried={carry?.id === task.id}
                busy={carry !== null}
                {...handleProps(task)}
              />
              <span className={styles.waitingName}>
                <Flaps text={task.title} />
              </span>
              <span className={styles.dur}>
                <Flaps
                  text={durationCode(task.minutes)}
                  label={`, ${speakDuration(task.minutes)}`}
                />
              </span>
              <TaskMenu title={task.title} actions={actionsFor(task)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
