"use client"

import { useEffect, useState } from "react"

import type { Planner } from "../lib/planner"

import styles from "./ui.module.css"

const SHOWN_MS = 7000

interface Props {
  readonly planner: Planner
  readonly theme: string | undefined
}

/** Says what just happened, on screen and to a screen reader, and offers to take it back. */
export function NoticeBar({ planner, theme }: Props) {
  const { notice, dismiss } = planner
  const shown = notice?.quiet === false ? notice : null
  const [last, setLast] = useState(shown)
  const [held, setHeld] = useState(false)
  // The words stay while the bar fades out.
  if (shown !== null && shown !== last) setLast(shown)

  const key = notice?.key
  useEffect(() => {
    if (key === undefined || held) return
    const timer = setTimeout(dismiss, SHOWN_MS)
    return () => clearTimeout(timer)
    // `dismiss` only dispatches, so a new copy of it is no reason to start the wait again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, held])

  return (
    <>
      <output className={styles["spoken"]}>{notice?.text}</output>
      <div
        className={`${theme} ${styles["notice"]}`}
        data-open={shown === null ? undefined : ""}
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
      >
        <p>{last?.text}</p>
        {last?.undo === true && (
          <button type="button" className={styles["noticeAction"]} onClick={planner.undo}>
            Undo
          </button>
        )}
      </div>
    </>
  )
}
