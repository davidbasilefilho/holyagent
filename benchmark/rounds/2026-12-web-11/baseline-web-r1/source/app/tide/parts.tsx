"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Menu } from "@base-ui/react/menu"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import {
  IconArrowBackUp,
  IconCheck,
  IconChevronDown,
  IconClockHour4,
  IconDots,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconTrash,
  IconX,
} from "@tabler/icons-react"
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react"

import { CATEGORIES, type CategoryId, DAY_END, DAY_START, LENGTHS, STEP, type Task } from "./data"
import { focusTask, leaveTask, type Placement, prefersStill } from "./placement"
import { conflictAt, type Tide } from "./store"
import { clock, length, spokenLength } from "./time"

import landing from "./landing.module.css"

/**
 * The parts that behave the same in every vision and look like none of them: each takes the class
 * names of the vision it is in, so a vision decides everything that can be seen.
 */

export type Classes = Readonly<Record<string, string>>

const join = (...names: ReadonlyArray<string | undefined | false>) =>
  names.filter(Boolean).join(" ")

// The task form

interface Editor {
  readonly open: boolean
  readonly id: string | null
  readonly serial: number
}

/** Which task the form is open for, if any; `id` is null for a new task. */
export const useEditor = () => {
  const [editor, setEditor] = useState<Editor>({ open: false, id: null, serial: 0 })
  return {
    ...editor,
    create: () => setEditor((before) => ({ open: true, id: null, serial: before.serial + 1 })),
    edit: (id: string) => setEditor((before) => ({ open: true, id, serial: before.serial + 1 })),
    close: () => setEditor((before) => ({ ...before, open: false })),
  }
}

export type EditorState = ReturnType<typeof useEditor>

interface FormProps {
  readonly tide: Tide
  readonly editor: EditorState
  readonly c: Classes
  /** How the vision marks a category: a square, an icon, a shape. */
  readonly mark: (category: CategoryId) => ReactNode
  /** What the vision calls the place where tasks wait, such as “the inbox”. */
  readonly shelf: string
}

function TaskForm({ tide, editor, c, mark, shelf }: FormProps) {
  const task = tide.tasks.find((other) => other.id === editor.id)
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<CategoryId>(task?.category ?? "deep")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  const [start, setStart] = useState<number | null>(task?.start ?? null)
  const [tried, setTried] = useState(false)
  const id = useId()

  const lengths = LENGTHS.some((option) => option === minutes)
    ? LENGTHS
    : [...LENGTHS, minutes].toSorted((a, b) => a - b)
  const blocker = start === null ? undefined : conflictAt(tide.tasks, start, minutes, task?.id)
  const late = start !== null && start + minutes > DAY_END
  const startError =
    blocker !== undefined
      ? `${length(minutes)} from ${clock(start ?? 0)} overlaps “${blocker.title}”. Choose another start or a shorter length.`
      : late
        ? "That runs past midnight. Choose an earlier start."
        : null
  const titleError = tried && title.trim() === "" ? "Give the task a name." : null

  const starts: Array<number> = []
  for (let minute = DAY_START; minute + minutes <= DAY_END; minute += STEP)
    if (minute === start || conflictAt(tide.tasks, minute, minutes, task?.id) === undefined)
      starts.push(minute)
  const items = [
    { value: null, label: `Keep in ${shelf}` },
    ...starts.map((minute) => ({ value: minute, label: clock(minute) })),
  ]

  const save = () => {
    setTried(true)
    if (title.trim() === "") {
      document.getElementById(`${id}-title`)?.focus()
      return
    }
    if (startError !== null) return
    const draft = { title: title.trim(), category, minutes, start }
    if (task === undefined) tide.add(draft)
    else tide.edit(task.id, draft)
    editor.close()
  }

  return (
    <form
      className={c["form"]}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
    >
      <Field.Root className={c["formField"]} invalid={titleError !== null}>
        <Field.Label className={c["formLabel"]}>Task</Field.Label>
        <Field.Control
          id={`${id}-title`}
          className={c["formInput"]}
          value={title}
          autoComplete="off"
          maxLength={60}
          onValueChange={setTitle}
        />
        {titleError === null ? null : (
          <Field.Error className={c["formError"]} match>
            {titleError}
          </Field.Error>
        )}
      </Field.Root>
      <div className={c["formField"]}>
        <span className={c["formLabel"]} id={`${id}-category`}>
          Category
        </span>
        <RadioGroup
          className={c["formOptions"]}
          aria-labelledby={`${id}-category`}
          value={category}
          onValueChange={(value) => setCategory(value as CategoryId)}
        >
          {CATEGORIES.map((option) => (
            <label key={option.id} className={c["formOption"]}>
              <Radio.Root value={option.id} className={c["formRadio"]} />
              {mark(option.id)}
              {option.name}
            </label>
          ))}
        </RadioGroup>
      </div>
      <div className={c["formField"]}>
        <span className={c["formLabel"]} id={`${id}-length`}>
          Length
        </span>
        <RadioGroup
          className={c["formOptions"]}
          aria-labelledby={`${id}-length`}
          value={minutes}
          onValueChange={(value) => setMinutes(value as number)}
        >
          {lengths.map((option) => (
            <label key={option} className={c["formOption"]}>
              <Radio.Root value={option} className={c["formRadio"]} />
              {length(option)}
            </label>
          ))}
        </RadioGroup>
      </div>
      <div className={c["formField"]}>
        <Select.Root items={items} value={start} onValueChange={(value) => setStart(value)}>
          <Select.Label className={c["formLabel"]}>Start</Select.Label>
          <Select.Trigger className={c["formSelect"]}>
            <Select.Value />
            <Select.Icon className={c["formSelectIcon"]}>
              <IconChevronDown aria-hidden="true" size={18} />
            </Select.Icon>
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner
              className={join(c["theme"], c["layer"])}
              sideOffset={4}
              alignItemWithTrigger={false}
            >
              <Select.Popup className={c["formList"]}>
                {items.map((item) => (
                  <Select.Item key={item.label} value={item.value} className={c["formItem"]}>
                    <Select.ItemText>{item.label}</Select.ItemText>
                    <Select.ItemIndicator>
                      <IconCheck aria-hidden="true" size={16} />
                    </Select.ItemIndicator>
                  </Select.Item>
                ))}
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
        <p className={c["formError"]} role="alert">
          {startError}
        </p>
      </div>
      <div className={c["formActions"]}>
        <button type="submit" className={c["primary"]}>
          {task === undefined ? "Add task" : "Save task"}
        </button>
        <Dialog.Close className={c["quiet"]}>Cancel</Dialog.Close>
      </div>
    </form>
  )
}

/** The dialog to add a task or to edit one. */
export function TaskDialog(props: FormProps) {
  const { editor, c } = props
  return (
    <Dialog.Root
      open={editor.open}
      onOpenChange={(open) => {
        if (!open) editor.close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className={join(c["theme"], c["backdrop"])} />
        <Dialog.Popup
          className={join(c["theme"], c["dialog"])}
          finalFocus={() =>
            (editor.id === null
              ? null
              : document.querySelector<HTMLElement>(`[data-focus="${editor.id}"]`)) ?? true
          }
        >
          <Dialog.Title className={c["dialogTitle"]}>
            {editor.id === null ? "New task" : "Edit task"}
          </Dialog.Title>
          <TaskForm key={editor.serial} {...props} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

// The menu of a task

interface MenuProps {
  readonly tide: Tide
  readonly task: Task
  readonly placement: Placement
  readonly editor: EditorState
  readonly c: Classes
  readonly shelf: string
  /** Called when focus is started from the menu. */
  readonly onStart?: (id: string) => void
  readonly icon?: ReactNode
}

/** Everything that can be done with a task, in one menu, so no action needs a drag. */
export function TaskMenu({ tide, task, placement, editor, c, shelf, onStart, icon }: MenuProps) {
  // Scheduling and editing move the focus on themselves, so the menu must not take it back.
  const keep = useRef(false)
  const running = tide.running && tide.timer?.taskId === task.id
  const item = (label: string, symbol: ReactNode, run: () => void, movesFocus = false) => (
    <Menu.Item
      className={c["menuItem"]}
      onClick={() => {
        keep.current = movesFocus
        run()
      }}
    >
      {symbol}
      {label}
    </Menu.Item>
  )
  return (
    <Menu.Root
      onOpenChange={(open) => {
        if (open) keep.current = false
      }}
    >
      <Menu.Trigger
        className={c["menuTrigger"]}
        aria-label={`Actions for ${task.title}`}
        data-no-drag=""
      >
        {icon ?? <IconDots aria-hidden="true" size={18} />}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className={join(c["theme"], c["layer"])} sideOffset={4} align="end">
          <Menu.Popup className={c["menu"]} finalFocus={() => !keep.current}>
            {running
              ? item("Pause focus", <IconPlayerPause aria-hidden="true" size={18} />, tide.pause)
              : item(
                  "Start focus",
                  <IconPlayerPlay aria-hidden="true" size={18} />,
                  () => {
                    tide.start(task.id)
                    onStart?.(task.id)
                  },
                  onStart !== undefined,
                )}
            {item(
              task.start === null ? "Schedule" : "Move",
              <IconClockHour4 aria-hidden="true" size={18} />,
              () => placement.begin(task.id),
              true,
            )}
            {item(
              task.done ? "Reopen" : "Mark done",
              <IconCheck aria-hidden="true" size={18} />,
              () => tide.toggle(task.id),
            )}
            {item(
              "Edit",
              <IconPencil aria-hidden="true" size={18} />,
              () => editor.edit(task.id),
              true,
            )}
            {task.start === null
              ? null
              : item(
                  `Back to ${shelf}`,
                  <IconArrowBackUp aria-hidden="true" size={18} />,
                  () => {
                    tide.unschedule(task.id)
                    focusTask(task.id)
                  },
                  true,
                )}
            {item(
              "Remove",
              <IconTrash aria-hidden="true" size={18} />,
              () => {
                leaveTask(task.id)
                tide.remove(task.id)
              },
              true,
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

// The preview that the keyboard moves

interface HandleProps {
  readonly placement: Placement
  /** Which way the arrows up and down go, in minutes; left and right are always a quarter. */
  readonly vertical?: number
  /** Whether the timeline jumps to the preview instead of gliding there. */
  readonly instant?: boolean
  readonly className?: string | undefined
  readonly style?: React.CSSProperties
  readonly children?: ReactNode
}

/** The place where a task would land, as a slider: arrows move it, Enter puts it down. */
export function LandingHandle({
  placement,
  vertical = STEP,
  instant = false,
  className,
  style,
  children,
}: HandleProps) {
  const element = useRef<HTMLInputElement>(null)
  const { placing, task } = placement
  const start = placing?.start ?? DAY_START

  useEffect(() => {
    element.current?.focus({ preventScroll: true })
  }, [])
  useEffect(() => {
    element.current?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: instant || prefersStill() ? "auto" : "smooth",
    })
  }, [start, instant])

  if (placing === null || task === undefined) return null

  const press = (event: KeyboardEvent) => {
    const moves: Readonly<Record<string, () => void>> = {
      ArrowRight: () => placement.step(STEP),
      ArrowLeft: () => placement.step(-STEP),
      ArrowDown: () => placement.step(vertical),
      ArrowUp: () => placement.step(-vertical),
      PageDown: () => placement.step(60),
      PageUp: () => placement.step(-60),
      Home: () => placement.step(-DAY_END),
      End: () => placement.step(DAY_END),
      Enter: placement.commit,
      " ": placement.commit,
      Escape: placement.cancel,
    }
    const move = moves[event.key]
    if (move === undefined) return
    event.preventDefault()
    event.stopPropagation()
    move()
  }

  return (
    <div className={className} style={style} data-landing="">
      {children}
      <input
        ref={element}
        type="range"
        className={landing["input"]}
        min={DAY_START}
        max={DAY_END - task.minutes}
        step={STEP}
        value={start}
        aria-label={`Start of ${task.title}. Arrow keys move it, Enter puts it down, Escape cancels.`}
        aria-valuetext={placement.spoken}
        onChange={(event) => placement.step(event.target.valueAsNumber > start ? STEP : -STEP)}
        onKeyDown={press}
      />
    </div>
  )
}

/** The buttons that do what the keys of the preview do, for a finger or a switch. */
export function LandingControls({
  placement,
  c,
}: {
  readonly placement: Placement
  readonly c: Classes
}) {
  const { task, placing } = placement
  if (task === undefined || placing?.via !== "keys") return null
  return (
    <fieldset
      className={join(landing["controls"], c["landing"])}
      aria-label={`Place ${task.title}`}
    >
      <p className={c["landingText"]}>
        <strong>{task.title}</strong>
        <span>
          {placement.blocker === undefined
            ? placement.label
            : `Overlaps ${placement.blocker.title}`}
        </span>
      </p>
      <div className={c["landingButtons"]}>
        <button type="button" className={c["quiet"]} onClick={() => placement.step(-STEP)}>
          Earlier
        </button>
        <button type="button" className={c["quiet"]} onClick={() => placement.step(STEP)}>
          Later
        </button>
        <button type="button" className={c["quiet"]} onClick={placement.cancel}>
          Cancel
        </button>
        <button type="button" className={c["primary"]} onClick={placement.commit}>
          Put it here
        </button>
      </div>
    </fieldset>
  )
}

// Messages

const SHORT_MS = 5000
const LONG_MS = 12_000

/** The latest message, shown for a while and read out when it changes. */
export function Notices({ tide, c }: { readonly tide: Tide; readonly c: Classes }) {
  const { notice, dismiss } = tide
  const [held, setHeld] = useState(false)
  const key = notice?.key
  const lasting = notice?.undo !== null
  useEffect(() => {
    if (key === undefined || held) return
    const timer = window.setTimeout(dismiss, lasting ? LONG_MS : SHORT_MS)
    return () => window.clearTimeout(timer)
    // The message is known by its key; `dismiss` always does the same.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [key, held, lasting])
  return (
    <output className={join(landing["notices"], c["notices"])}>
      {notice === null ? null : notice.quiet ? (
        <span key={notice.key} className={landing["unseen"]}>
          {notice.text}
        </span>
      ) : (
        <div
          key={notice.key}
          className={c["notice"]}
          onPointerEnter={() => setHeld(true)}
          onPointerLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
        >
          <span>{notice.text}</span>
          {notice.undo === null ? null : (
            <button
              type="button"
              className={c["noticeAction"]}
              onClick={() => {
                setHeld(false)
                tide.undo()
              }}
            >
              Undo
            </button>
          )}
          <button
            type="button"
            className={c["noticeClose"]}
            aria-label="Dismiss the message"
            onClick={() => {
              setHeld(false)
              dismiss()
            }}
          >
            <IconX aria-hidden="true" size={16} />
          </button>
        </div>
      )}
    </output>
  )
}

/** The length of a task as it is read out next to its name. */
export const describeTask = (task: Task) =>
  `${spokenLength(task.minutes)}${task.done ? ", done" : ""}`
