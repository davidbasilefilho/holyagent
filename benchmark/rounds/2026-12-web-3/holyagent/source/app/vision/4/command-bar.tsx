"use client"

import { Menu } from "@base-ui/react/menu"
import { Tooltip } from "@base-ui/react/tooltip"
import {
  IconAlertTriangle,
  IconCornerDownLeft,
  IconDotsVertical,
  IconPlus,
  IconX,
} from "@tabler/icons-react"
import { useRef } from "react"
import type { KeyboardEvent, RefObject } from "react"

import type { View } from "./model"
import { IconButton, THEME, cx } from "./ui"

import styles from "./command-bar.module.css"
import ui from "./ui.module.css"

export interface Status {
  readonly text: string
  readonly error: boolean
}

interface CommandBarProps {
  readonly value: string
  readonly onChange: (value: string) => void
  readonly onRun: (text: string) => void
  /** Escape in the field: leave it and go back to the card. */
  readonly onLeave: () => void
  readonly inputRef: RefObject<HTMLInputElement | null>
  readonly status: Status | null
  readonly onDismissStatus: () => void
  readonly view: View
  readonly timerStatus: "idle" | "running" | "paused"
  readonly hasSelection: boolean
  readonly onAdd: () => void
}

/** The command bar: a typed route to every action, plus a menu and a button for the pointer. */
export function CommandBar(props: CommandBarProps) {
  const history = useRef<string[]>([])
  const recall = useRef(-1)

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault()
      props.onLeave()
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      const list = history.current
      if (list.length === 0) return
      event.preventDefault()
      const step = event.key === "ArrowUp" ? 1 : -1
      const next = Math.min(Math.max(recall.current + step, -1), list.length - 1)
      recall.current = next
      props.onChange(next === -1 ? "" : (list[next] ?? ""))
    }
  }

  function submit() {
    const text = props.value.trim()
    if (!text) return
    history.current = [text, ...history.current.filter((entry) => entry !== text)].slice(0, 20)
    recall.current = -1
    props.onRun(text)
  }

  const run = (command: string) => props.onRun(command)

  return (
    <div className={styles.bar}>
      <p className={styles.brand}>
        <svg width="28" height="14" viewBox="0 0 28 14" aria-hidden="true" focusable="false">
          <rect x="1" y="1" width="6" height="12" fill="#ffd60a" stroke="#000" strokeWidth="2" />
          <rect x="8" y="1" width="6" height="12" fill="#ffd60a" stroke="#000" strokeWidth="2" />
          <rect x="15" y="1" width="6" height="12" fill="#fff" stroke="#000" strokeWidth="2" />
          <rect x="22" y="1" width="5" height="12" fill="#fff" stroke="#000" strokeWidth="2" />
        </svg>
        <span className={styles.brandName}>Punch</span>
      </p>

      <form
        className={styles.field}
        aria-label="Command bar"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <button
          type="button"
          className={styles.slash}
          aria-label="Focus the command bar"
          aria-keyshortcuts="/"
          onClick={() => props.inputRef.current?.focus()}
        >
          /
        </button>
        <label htmlFor="punch-command" className={ui.sr}>
          Command
        </label>
        <input
          id="punch-command"
          ref={props.inputRef}
          className={styles.input}
          type="text"
          value={props.value}
          placeholder="add Call Sam 30m admin"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          onChange={(event) => {
            recall.current = -1
            props.onChange(event.target.value)
          }}
          onKeyDown={onKeyDown}
        />
        <IconButton label="Run command" type="submit" className={styles.run}>
          <IconCornerDownLeft size={22} stroke={2.5} aria-hidden="true" />
        </IconButton>
      </form>

      <Menu.Root>
        <Tooltip.Root>
          <Tooltip.Trigger
            render={
              <Menu.Trigger aria-label="Actions" className={cx(ui.iconButton, ui.bordered)} />
            }
          >
            <IconDotsVertical size={22} stroke={2.5} aria-hidden="true" />
          </Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Positioner sideOffset={6}>
              <Tooltip.Popup className={cx(THEME, ui.tip)}>Actions</Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        </Tooltip.Root>
        <Menu.Portal>
          <Menu.Positioner sideOffset={6} align="end">
            <Menu.Popup className={cx(THEME, ui.menuPopup)} aria-label="Actions">
              <Menu.Item className={ui.menuItem} onClick={props.onAdd}>
                New task&hellip; <span className={ui.menuHint}>n</span>
              </Menu.Item>
              <Menu.Separator className={ui.menuRule} />
              <Menu.Item
                className={ui.menuItem}
                disabled={!props.hasSelection}
                onClick={() => run("start")}
              >
                Start focus <span className={ui.menuHint}>start</span>
              </Menu.Item>
              <Menu.Item
                className={ui.menuItem}
                disabled={props.timerStatus !== "running"}
                onClick={() => run("pause")}
              >
                Pause <span className={ui.menuHint}>pause</span>
              </Menu.Item>
              <Menu.Item
                className={ui.menuItem}
                disabled={props.timerStatus !== "paused"}
                onClick={() => run("resume")}
              >
                Resume <span className={ui.menuHint}>resume</span>
              </Menu.Item>
              <Menu.Item
                className={ui.menuItem}
                disabled={props.timerStatus === "idle"}
                onClick={() => run("stop")}
              >
                Stop <span className={ui.menuHint}>stop</span>
              </Menu.Item>
              <Menu.Separator className={ui.menuRule} />
              <Menu.Item
                className={ui.menuItem}
                disabled={!props.hasSelection}
                onClick={() => run("done")}
              >
                Mark selected done <span className={ui.menuHint}>done</span>
              </Menu.Item>
              <Menu.Item
                className={ui.menuItem}
                disabled={!props.hasSelection}
                onClick={() => run("edit")}
              >
                Edit selected&hellip; <span className={ui.menuHint}>edit</span>
              </Menu.Item>
              <Menu.Item
                className={ui.menuItem}
                disabled={!props.hasSelection}
                onClick={() => run("remove")}
              >
                Remove selected&hellip; <span className={ui.menuHint}>remove</span>
              </Menu.Item>
              <Menu.Separator className={ui.menuRule} />
              <Menu.Item
                className={ui.menuItem}
                onClick={() => run(props.view === "week" ? "today" : "week")}
              >
                {props.view === "week" ? "Back to today" : "Weekly review"}{" "}
                <span className={ui.menuHint}>{props.view === "week" ? "today" : "week"}</span>
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>

      <button
        type="button"
        className={cx(ui.button, ui.primary, styles.add, styles.addText)}
        onClick={props.onAdd}
      >
        <IconPlus size={18} stroke={3} aria-hidden="true" />
        New task
      </button>
      <IconButton
        label="New task"
        className={cx(ui.primary, ui.bordered, styles.addIcon)}
        onClick={props.onAdd}
      >
        <IconPlus size={22} stroke={3} aria-hidden="true" />
      </IconButton>

      {props.status && (
        <div className={styles.status} data-error={props.status.error || undefined}>
          {props.status.error && (
            <IconAlertTriangle size={20} stroke={2.5} aria-hidden="true" className={styles.alert} />
          )}
          <p className={styles.statusText}>{props.status.text}</p>
          <button
            type="button"
            className={styles.dismiss}
            aria-label="Dismiss message"
            onClick={props.onDismissStatus}
          >
            <IconX size={18} stroke={3} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  )
}
