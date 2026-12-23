"use client"

import { type KeyboardEvent, type Ref, useImperativeHandle, useRef, useState } from "react"

import type { Tide } from "../../tide/store"
import { readCommand } from "./commands"

import styles from "./punch.module.css"

export interface CommandLineHandle {
  /** Writes the start of a command and puts the caret behind it. */
  readonly write: (text: string) => void
}

interface CommandLineProps {
  readonly tide: Tide
  readonly show: (view: "day" | "week") => void
  readonly ref: Ref<CommandLineHandle>
}

/** The command line: says what a phrase would do while it is typed, and does it on Enter. */
export function CommandLine({ tide, show, ref }: CommandLineProps) {
  const [text, setText] = useState("")
  const [answer, setAnswer] = useState<string | null>(null)
  const [past, setPast] = useState<ReadonlyArray<string>>([])
  const [recalled, setRecalled] = useState(0)
  const input = useRef<HTMLInputElement>(null)

  useImperativeHandle(ref, () => ({
    write: (written) => {
      setText(written)
      setAnswer(null)
      input.current?.focus()
    },
  }))

  const reading = readCommand(text, tide, show)
  const recall = (steps: number) => {
    const next = Math.min(past.length, Math.max(0, recalled + steps))
    setRecalled(next)
    setText(next === 0 ? "" : (past[past.length - next] ?? ""))
    setAnswer(null)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowUp") {
      event.preventDefault()
      recall(1)
    } else if (event.key === "ArrowDown") {
      event.preventDefault()
      recall(-1)
    } else if (event.key === "Escape") {
      setText("")
      setAnswer(null)
    }
  }

  return (
    <form
      className={styles["line"]}
      onSubmit={(event) => {
        event.preventDefault()
        if (reading.run === undefined) return setAnswer(reading.says)
        setAnswer(reading.run())
        setPast([...past, text])
        setRecalled(0)
        setText("")
      }}
    >
      <label htmlFor="punch-line">Command</label>
      <span aria-hidden="true">&gt;</span>
      <input
        ref={input}
        id="punch-line"
        value={text}
        placeholder="add Swim 45m at 16:30"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        aria-describedby="punch-says"
        onKeyDown={onKeyDown}
        onChange={(event) => {
          setText(event.target.value)
          setAnswer(null)
        }}
      />
      <output
        id="punch-says"
        data-ready={text !== "" && reading.run !== undefined ? "" : undefined}
      >
        {answer ?? (text === "" ? "" : reading.says)}
      </output>
    </form>
  )
}
