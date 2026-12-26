"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Switch } from "@base-ui/react/switch"
import { type ReactNode, useEffect, useEffectEvent, useId, useRef, useState } from "react"

import {
  blockerAt,
  CATEGORIES,
  type CategoryId,
  clockTime,
  cx,
  DAY_END,
  DAY_START,
  lengthText,
  SLOT,
  spanText,
  type Task,
} from "./tide"
import { focusTask, type Planner, visibleButton } from "./use-planner"
import { type Draft, FAST_RATE, type Tide } from "./use-tide"

/**
 * Unstyled parts with behaviour only. Each takes the vision's own CSS module, which decides what it
 * looks like and how it moves.
 */
type Styles = Readonly<Record<string, string>>

/** How long a message stays: longer when it offers a way back. */
const NOTICE_MS = 5000
const UNDO_MS = 9000

/** Says what just happened: always to a screen reader, and on screen when it needs an answer. */
export function NoticeBar({ tide, styles }: { readonly tide: Tide; readonly styles: Styles }) {
  const { notice } = tide
  const bar = useRef<HTMLDivElement>(null)
  const undo = useRef<HTMLButtonElement>(null)
  const key = notice?.key
  const canUndo = notice !== null && notice.undo !== null
  const dismiss = useEffectEvent(() => tide.dismiss())

  useEffect(() => {
    if (key === undefined) return
    // Removing a task takes its buttons away; keep the keyboard next to the way back.
    if (document.activeElement === document.body || document.activeElement === null)
      undo.current?.focus({ preventScroll: true })
    const id = window.setInterval(
      () => {
        if (bar.current?.matches(":hover, :focus-within") !== true) dismiss()
      },
      canUndo ? UNDO_MS : NOTICE_MS,
    )
    return () => window.clearInterval(id)
  }, [key, canUndo])

  return (
    <div className={styles["noticeDock"]}>
      <output className="sr-only">{notice?.text}</output>
      {notice?.visible === true && (
        <div ref={bar} key={notice.key} className={styles["notice"]}>
          <p aria-hidden="true">{notice.text}</p>
          {notice.undo !== null && (
            <button
              ref={undo}
              type="button"
              onClick={() => {
                if (notice.undo === null) return
                tide.restore(notice.undo)
                focusTask(notice.undo.id)
              }}
            >
              Undo
            </button>
          )}
          <button type="button" onClick={tide.dismiss}>
            Dismiss
          </button>
        </div>
      )}
    </div>
  )
}

/** The controls of keyboard placing: what is being placed, where, and what the keys do. */
export function PlacingBar({
  planner,
  styles,
  words = { earlier: "Earlier", later: "Later", confirm: "Place here" },
}: {
  readonly planner: Planner
  readonly styles: Styles
  readonly words?: { readonly earlier: string; readonly later: string; readonly confirm: string }
}) {
  const { placing } = planner
  const confirm = useRef<HTMLButtonElement>(null)
  const id = placing?.id
  useEffect(() => {
    if (id !== undefined) confirm.current?.focus({ preventScroll: true })
  }, [id])
  if (placing === null || placing.start === null) return null
  const { task, start, blocker } = placing
  return (
    <fieldset className={styles["placing"]} aria-label={`Placing ${task.title}`}>
      <output className={styles["placingText"]}>
        <strong>{task.title}</strong>{" "}
        <span>
          {spanText(start, task.minutes)}
          {blocker !== null && `, taken by ${blocker.title}`}
        </span>
      </output>
      <p className={styles["placingHint"]}>Arrow keys move it, Enter places it, Escape cancels.</p>
      <div className={styles["placingButtons"]}>
        <button type="button" onClick={() => planner.nudge(-SLOT)}>
          {words.earlier}
        </button>
        <button type="button" onClick={() => planner.nudge(SLOT)}>
          {words.later}
        </button>
        <button
          ref={confirm}
          type="button"
          className={styles["placingConfirm"]}
          onClick={planner.commit}
        >
          {words.confirm}
        </button>
        <button type="button" onClick={planner.cancel}>
          Cancel
        </button>
      </div>
    </fieldset>
  )
}

/**
 * A time whose digits each keep to a cell of their own, so a face without tabular figures does not
 * shiver as it counts. A screen reader gets the time as one word.
 */
export function Digits({
  text,
  className,
}: {
  readonly text: string
  readonly className?: string | undefined
}) {
  return (
    <>
      <span className="sr-only">{text}</span>
      <span className={className} aria-hidden="true">
        {Array.from(text, (character, index) => (
          <span key={index} data-colon={character === ":" ? "" : undefined}>
            {character}
          </span>
        ))}
      </span>
    </>
  )
}

/** Runs the example clock sixty times faster, so an hour of focus can be watched in a minute. */
export function FastClock({ tide, styles }: { readonly tide: Tide; readonly styles: Styles }) {
  const id = useId()
  return (
    <span className={styles["fast"]}>
      <Switch.Root
        aria-labelledby={id}
        checked={tide.fast}
        onCheckedChange={(on) => tide.setFast(on)}
        className={styles["fastSwitch"]}
      >
        <Switch.Thumb className={styles["fastThumb"]} />
      </Switch.Root>
      <span id={id}>Preview at {FAST_RATE}× speed</span>
    </span>
  )
}

/** Which task the form is open for: a new one, an existing one, or none. */
export type FormTarget = { readonly task: Task | null } | null

const STARTS = Array.from(
  { length: (DAY_END - DAY_START) / SLOT },
  (_, index) => DAY_START + index * SLOT,
)

interface TaskFormProps {
  readonly tide: Tide
  readonly target: FormTarget
  readonly onClose: () => void
  readonly styles: Styles
  /** The vision's way to choose a length; `labelId` names the control. */
  readonly length: (
    minutes: number,
    onChange: (minutes: number) => void,
    labelId: string,
  ) => ReactNode
  readonly categoryIcon: (category: CategoryId) => ReactNode
  /** Where an unscheduled task waits, in the vision's words. */
  readonly waiting: string
  /** The vision's tokens and fonts: the dialog is portalled out of its root. */
  readonly rootClass?: string | undefined
}

/** The dialog that adds or edits a task. */
export function TaskForm({ onClose, target, styles, rootClass, ...rest }: TaskFormProps) {
  const [shown, setShown] = useState<FormTarget>(target)
  if (target !== null && target !== shown) setShown(target)
  return (
    <Dialog.Root open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className={cx(rootClass, styles["backdrop"])} />
        <Dialog.Popup
          className={cx(rootClass, styles["dialog"])}
          finalFocus={() => (shown?.task == null ? true : (visibleButton(shown.task.id) ?? true))}
        >
          {shown !== null && (
            <FormFields
              key={shown.task?.id ?? "new"}
              task={shown.task}
              onClose={onClose}
              styles={styles}
              {...rest}
            />
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function FormFields({
  tide,
  task,
  onClose,
  styles,
  length,
  categoryIcon,
  waiting,
}: Omit<TaskFormProps, "target"> & { readonly task: Task | null }) {
  const id = useId()
  const [draft, setDraft] = useState<Draft>({
    title: task?.title ?? "",
    category: task?.category ?? "deep",
    minutes: task?.minutes ?? 30,
    start: task?.start ?? null,
  })
  const [tried, setTried] = useState(false)
  const title = useRef<HTMLInputElement>(null)
  const start = useRef<HTMLSelectElement>(null)

  const titleError = draft.title.trim() === "" ? "Give the task a name." : null
  const blocker =
    draft.start === null ? null : blockerAt(tide.tasks, draft.start, draft.minutes, task?.id)
  const startError =
    draft.start === null
      ? null
      : draft.start + draft.minutes > DAY_END
        ? "That runs past midnight. Start earlier or make it shorter."
        : blocker === null
          ? null
          : `${blocker.title} is there, ${spanText(blocker.start ?? 0, blocker.minutes)}. Pick another time.`

  const save = () => {
    setTried(true)
    if (titleError !== null) return title.current?.focus()
    if (startError !== null) return start.current?.focus()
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
      <Dialog.Title className={styles["dialogTitle"]}>
        {task === null ? "Add a task" : "Edit task"}
      </Dialog.Title>
      <div className={styles["field"]}>
        <label htmlFor={`${id}-title`}>Task</label>
        <input
          ref={title}
          id={`${id}-title`}
          className={styles["input"]}
          type="text"
          autoComplete="off"
          maxLength={60}
          value={draft.title}
          aria-invalid={tried && titleError !== null}
          aria-describedby={`${id}-title-error`}
          onChange={(event) => setDraft({ ...draft, title: event.target.value })}
        />
        <p id={`${id}-title-error`} className={styles["error"]} aria-live="polite">
          {tried && titleError}
        </p>
      </div>
      <div className={styles["field"]}>
        <span id={`${id}-length`} className={styles["fieldLabel"]}>
          Length <output className={styles["fieldValue"]}>{lengthText(draft.minutes)}</output>
        </span>
        {length(draft.minutes, (minutes) => setDraft({ ...draft, minutes }), `${id}-length`)}
      </div>
      <div className={styles["field"]}>
        <span id={`${id}-category`} className={styles["fieldLabel"]}>
          Category
        </span>
        <RadioGroup
          aria-labelledby={`${id}-category`}
          className={styles["categories"]}
          value={draft.category}
          onValueChange={(category: CategoryId) => setDraft({ ...draft, category })}
        >
          {CATEGORIES.map((category) => (
            <Radio.Root
              key={category.id}
              value={category.id}
              className={styles["categoryOption"]}
              data-category={category.id}
            >
              {categoryIcon(category.id)}
              {category.name}
            </Radio.Root>
          ))}
        </RadioGroup>
      </div>
      <div className={styles["field"]}>
        <label htmlFor={`${id}-start`}>Start</label>
        <select
          ref={start}
          id={`${id}-start`}
          className={styles["input"]}
          value={draft.start ?? ""}
          aria-invalid={startError !== null}
          aria-describedby={`${id}-start-error`}
          onChange={(event) =>
            setDraft({
              ...draft,
              start: event.target.value === "" ? null : Number(event.target.value),
            })
          }
        >
          <option value="">{waiting}</option>
          {STARTS.map((minutes) => (
            <option key={minutes} value={minutes}>
              {clockTime(minutes)}
            </option>
          ))}
        </select>
        <p id={`${id}-start-error`} className={styles["error"]} aria-live="polite">
          {startError}
        </p>
      </div>
      <div className={styles["formButtons"]}>
        <button type="submit" className={styles["save"]}>
          {task === null ? "Add task" : "Save changes"}
        </button>
        <Dialog.Close className={styles["cancel"]}>Cancel</Dialog.Close>
      </div>
    </form>
  )
}
