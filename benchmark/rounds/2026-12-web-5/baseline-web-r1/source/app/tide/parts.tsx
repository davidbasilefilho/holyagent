"use client"

import { Button } from "@base-ui/react/button"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { Switch } from "@base-ui/react/switch"
import { IconCheck, IconChevronDown, IconX } from "@tabler/icons-react"
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react"

import type { Carrying } from "./carry"
import { CATEGORIES, type Category, CATEGORY_NAME, type Task } from "./data"
import { returnFocus } from "./focus-return"
import { type Draft, freeStarts, type Notice, type Tide } from "./planner"
import { clockText, lengthText, spanText } from "./time"

// The parts every vision needs with the same behaviour. They bring no look of their own: each
// vision passes its class names, so one behaves the same in all five and is drawn differently.

/** The class names of a vision's stylesheet. */
type Styles = Readonly<Record<string, string | undefined>>

/** The last message, read out as it changes, with a way back after a removal. */
export function NoticeLine({
  tide,
  className,
  buttonClassName,
  idle = null,
}: {
  readonly tide: Tide
  readonly className?: string | undefined
  readonly buttonClassName?: string | undefined
  readonly idle?: ReactNode
}) {
  const undo = useRef<HTMLButtonElement>(null)
  const { key, taskId, text, refused, removed }: Notice = tide.notice

  useEffect(() => {
    if (key > 0) return returnFocus(taskId, undo.current)
    return undefined
  }, [key, taskId])

  return (
    <div
      className={className}
      data-refused={refused || undefined}
      data-empty={text === "" || undefined}
    >
      <output>{text}</output>
      {text === "" ? idle : null}
      {removed === null ? null : (
        <Button ref={undo} className={buttonClassName} onClick={tide.restore}>
          Undo
        </Button>
      )}
    </div>
  )
}

/** The switch that lets the example clock run a minute each second, to watch a task go by. */
export function FastClock({ tide, styles }: { readonly tide: Tide; readonly styles: Styles }) {
  const label = useId()
  return (
    <span className={styles["fast"]}>
      <Switch.Root
        aria-labelledby={label}
        checked={tide.fast}
        onCheckedChange={tide.setFast}
        className={styles["fastSwitch"]}
      >
        <Switch.Thumb className={styles["fastThumb"]} />
      </Switch.Root>
      <span id={label}>Clock at 60×</span>
    </span>
  )
}

const MOVES: Readonly<Record<string, number>> = {
  ArrowUp: -15,
  ArrowLeft: -15,
  ArrowDown: 15,
  ArrowRight: 15,
  PageUp: -60,
  PageDown: 60,
}

/**
 * The way to place a task without dragging: buttons that move it by a quarter hour, and the arrow
 * keys while focus is in the bar. Escape puts it back where it was.
 */
export function PlacementBar({
  carrying,
  styles,
}: {
  readonly carrying: Carrying
  readonly styles: Styles
}) {
  const { carry, nudge, confirm, cancel } = carrying
  const place = useRef<HTMLButtonElement>(null)
  const held = carry?.by === "keys" ? carry.task.id : null

  useEffect(() => {
    if (held === null) return undefined
    // A menu that opened the bar hands focus back to its trigger first.
    const timer = setTimeout(() => place.current?.focus(), 60)
    return () => {
      clearTimeout(timer)
      returnFocus(held, null)
    }
  }, [held])

  if (carry === null || carry.by !== "keys" || carry.spot === null) return null
  const { task, spot } = carry

  const onKeyDown = (event: KeyboardEvent) => {
    const move = MOVES[event.key]
    if (move !== undefined) {
      event.preventDefault()
      nudge(move)
    } else if (event.key === "Escape") {
      event.preventDefault()
      cancel()
    }
  }

  return (
    <fieldset
      aria-label={`Place ${task.title}`}
      className={styles["placement"]}
      data-fits={spot.fits || undefined}
    >
      <output className={styles["placementText"]}>
        <strong>{spanText(spot.start, task.duration)}</strong>{" "}
        {spot.clash === null ? "is free" : `overlaps ${spot.clash.title}`}
      </output>
      <div className={styles["placementButtons"]}>
        <Button
          className={styles["placementButton"]}
          onKeyDown={onKeyDown}
          onClick={() => nudge(-15)}
        >
          Earlier
        </Button>
        <Button
          className={styles["placementButton"]}
          onKeyDown={onKeyDown}
          onClick={() => nudge(15)}
        >
          Later
        </Button>
        <Button
          ref={place}
          onKeyDown={onKeyDown}
          className={styles["placementPrimary"]}
          focusableWhenDisabled
          disabled={!spot.fits}
          onClick={confirm}
        >
          Place here
        </Button>
        <Button className={styles["placementButton"]} onKeyDown={onKeyDown} onClick={cancel}>
          Cancel
        </Button>
      </div>
    </fieldset>
  )
}

/** What the task dialog is open for: a new task with a first draft, or a task to change. */
export type Editing =
  | { readonly task: null; readonly draft: Draft }
  | { readonly task: Task; readonly draft: Draft }

/** Opens the dialog on an existing task. */
export const editingOf = (task: Task): Editing => ({
  task,
  draft: {
    title: task.title,
    category: task.category,
    duration: task.duration,
    start: task.start,
  },
})

const LENGTHS = [15, 30, 45, 60, 90, 120] as const

const NOT_ON_DAY = "waiting"

function TaskForm({
  editing,
  tide,
  mark,
  styles,
  theme,
  waitingName,
  onClose,
}: {
  readonly editing: Editing
  readonly tide: Tide
  readonly mark: (category: Category) => ReactNode
  readonly styles: Styles
  readonly theme: string
  readonly waitingName: string
  readonly onClose: () => void
}) {
  const [draft, setDraft] = useState(editing.draft)
  const [tried, setTried] = useState(false)
  const ids = { category: useId(), length: useId(), start: useId(), startError: useId() }
  const { task } = editing
  const starts = freeStarts(tide.tasks, task?.id ?? null, draft.duration)
  const titleMissing = draft.title.trim() === ""
  const startTaken = draft.start !== null && !starts.includes(draft.start)
  const lengths = [...new Set([...LENGTHS, editing.draft.duration])].toSorted((a, b) => a - b)
  const startName = (value: string | null) =>
    value === null || value === NOT_ON_DAY ? waitingName : clockText(Number(value))

  const save = () => {
    setTried(true)
    if (titleMissing || startTaken) return
    const clean = { ...draft, title: draft.title.trim() }
    if (task === null) tide.add(clean)
    else tide.edit(task.id, clean)
    onClose()
  }

  return (
    <form
      noValidate
      className={styles["form"]}
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
    >
      <Field.Root className={styles["field"]} invalid={tried && titleMissing}>
        <Field.Label className={styles["label"]}>Name</Field.Label>
        <Field.Control
          className={styles["input"]}
          autoComplete="off"
          value={draft.title}
          onValueChange={(title) => setDraft({ ...draft, title })}
        />
        <Field.Error className={styles["error"]} match={tried && titleMissing}>
          Give the task a name.
        </Field.Error>
      </Field.Root>

      <div className={styles["field"]}>
        <span id={ids.category} className={styles["label"]}>
          Category
        </span>
        <RadioGroup
          aria-labelledby={ids.category}
          className={styles["options"]}
          value={draft.category}
          onValueChange={(category: Category) => setDraft({ ...draft, category })}
        >
          {CATEGORIES.map((category) => (
            <Radio.Root key={category} value={category} className={styles["option"]}>
              {mark(category)}
              {CATEGORY_NAME[category]}
            </Radio.Root>
          ))}
        </RadioGroup>
      </div>

      <div className={styles["field"]}>
        <span id={ids.length} className={styles["label"]}>
          Length
        </span>
        <RadioGroup
          aria-labelledby={ids.length}
          className={styles["options"]}
          value={draft.duration}
          onValueChange={(duration: number) => setDraft({ ...draft, duration })}
        >
          {lengths.map((length) => (
            <Radio.Root key={length} value={length} className={styles["option"]}>
              {lengthText(length)}
            </Radio.Root>
          ))}
        </RadioGroup>
      </div>

      <div className={styles["field"]}>
        <Select.Root
          value={draft.start === null ? NOT_ON_DAY : String(draft.start)}
          onValueChange={(value) =>
            setDraft({
              ...draft,
              start: value === null || value === NOT_ON_DAY ? null : Number(value),
            })
          }
        >
          <Select.Label className={styles["label"]}>Starts at</Select.Label>
          <Select.Trigger
            className={styles["select"]}
            aria-describedby={startTaken ? ids.startError : undefined}
            aria-invalid={startTaken || undefined}
          >
            <Select.Value>{startName}</Select.Value>
            <Select.Icon className={styles["selectIcon"]}>
              <IconChevronDown size={18} aria-hidden="true" />
            </Select.Icon>
          </Select.Trigger>
          <Select.Portal className={theme}>
            <Select.Positioner
              className={styles["selectPositioner"]}
              alignItemWithTrigger={false}
              sideOffset={4}
            >
              <Select.Popup className={styles["selectPopup"]}>
                <Select.List className={styles["selectList"]}>
                  {[NOT_ON_DAY, ...starts.map(String)].map((value) => (
                    <Select.Item key={value} value={value} className={styles["selectItem"]}>
                      <Select.ItemText>{startName(value)}</Select.ItemText>
                      <Select.ItemIndicator>
                        <IconCheck size={16} aria-hidden="true" />
                      </Select.ItemIndicator>
                    </Select.Item>
                  ))}
                </Select.List>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
        {startTaken ? (
          <p id={ids.startError} role="alert" className={styles["error"]}>
            {lengthText(draft.duration)} from {clockText(draft.start ?? 0)} overlaps another task.
            Choose a free time.
          </p>
        ) : null}
      </div>

      <div className={styles["formButtons"]}>
        <Button type="submit" className={styles["primary"]}>
          {task === null ? "Add task" : "Save changes"}
        </Button>
        <Dialog.Close className={styles["secondary"]}>Cancel</Dialog.Close>
      </div>
    </form>
  )
}

/** The dialog that adds a task or changes one, dressed by the vision that opens it. */
export function TaskDialog({
  editing,
  onClose,
  ...rest
}: {
  readonly editing: Editing | null
  readonly tide: Tide
  /** Draws a category's mark, so colour is never the only cue. */
  readonly mark: (category: Category) => ReactNode
  readonly styles: Styles
  /** The classes that carry the vision's fonts and colours, for what is drawn outside its page. */
  readonly theme: string
  /** What the vision calls a task that has no time yet. */
  readonly waitingName: string
  readonly onClose: () => void
}) {
  const [shown, setShown] = useState(editing)
  // The last content stays while the dialog fades out.
  if (editing !== null && editing !== shown) setShown(editing)
  const { styles, theme } = rest

  return (
    <Dialog.Root open={editing !== null} onOpenChange={(open) => open || onClose()}>
      <Dialog.Portal className={theme}>
        <Dialog.Backdrop className={styles["backdrop"]} />
        <Dialog.Viewport className={styles["dialogViewport"]}>
          <Dialog.Popup className={styles["dialog"]}>
            <div className={styles["dialogHead"]}>
              <Dialog.Title className={styles["dialogTitle"]}>
                {shown === null || shown.task === null ? "Add a task" : "Edit task"}
              </Dialog.Title>
              <Dialog.Close className={styles["iconButton"]} aria-label="Close">
                <IconX size={20} aria-hidden="true" />
              </Dialog.Close>
            </div>
            {shown === null ? null : (
              <TaskForm key={shown.task?.id ?? "new"} {...rest} editing={shown} onClose={onClose} />
            )}
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
