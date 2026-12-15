"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Select } from "@base-ui/react/select"
import { Tooltip } from "@base-ui/react/tooltip"
import {
  IconAlertTriangle,
  IconCheck,
  IconChevronDown,
  IconMinus,
  IconPlus,
  IconTrash,
  IconX,
} from "@tabler/icons-react"
import { useRef, useState, type FormEvent, type KeyboardEvent } from "react"

import {
  DAY_END_MIN,
  DAY_START_MIN,
  TAG_LABELS,
  TAGS,
  type Task,
  type TaskTag,
} from "../../_tide/data"
import { formatClock } from "../../_tide/time"
import { TagSwatch, usePortalRoot } from "./ui"

import styles from "./dialog.module.css"
import ui from "./ui.module.css"

/** What the task form hands back when it is saved. */
export interface TaskValues {
  readonly title: string
  readonly notes: string
  readonly tag: TaskTag
  readonly durationMin: number
  /** Minutes since midnight, or null to leave the task in the queue. */
  readonly start: number | null
}

const TAG_ITEMS = TAGS.map((tag) => ({ value: tag, label: TAG_LABELS[tag] }))
const FIRST_START = formatClock(DAY_START_MIN)
const LAST_START = formatClock(DAY_END_MIN - 15)

function parseTime(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value)
  if (match === null) return null
  return Number(match[1]) * 60 + Number(match[2])
}

function FieldError({ children }: { readonly children: string }) {
  return (
    <>
      <IconAlertTriangle size={16} aria-hidden="true" />
      {children}
    </>
  )
}

interface TaskDialogProps {
  readonly open: boolean
  readonly mode: "new" | "edit"
  /** The task being edited; null when adding. */
  readonly task: Task | null
  readonly onClose: () => void
  readonly onSave: (values: TaskValues) => void
  readonly onRemove: () => void
  /** The element that gets focus when the dialog closes; null leaves it to the dialog. */
  readonly returnFocus: () => HTMLElement | null
}

/** Add or edit a task: title, notes, tag, length and, optionally, a start time. */
export function TaskDialog({
  open,
  mode,
  task,
  onClose,
  onSave,
  onRemove,
  returnFocus,
}: TaskDialogProps) {
  const portalRoot = usePortalRoot()
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <Dialog.Portal container={portalRoot}>
        <Dialog.Backdrop className={styles.backdrop} />
        <TaskForm
          key={task?.id ?? "new"}
          mode={mode}
          task={task}
          onSave={onSave}
          onRemove={onRemove}
          returnFocus={returnFocus}
        />
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function TaskForm({
  mode,
  task,
  onSave,
  onRemove,
  returnFocus,
}: Pick<TaskDialogProps, "mode" | "task" | "onSave" | "onRemove" | "returnFocus">) {
  const portalRoot = usePortalRoot()
  const [title, setTitle] = useState(task?.title ?? "")
  const [notes, setNotes] = useState(task?.notes ?? "")
  const [tag, setTag] = useState<TaskTag>(task?.tag ?? "deep")
  const [duration, setDuration] = useState<number | null>(task?.durationMin ?? 30)
  const [onTimeline, setOnTimeline] = useState(task?.start != null)
  const [time, setTime] = useState(formatClock(task?.start ?? 9 * 60))
  const [submitted, setSubmitted] = useState(false)
  const titleRef = useRef<HTMLInputElement | null>(null)
  const durationRef = useRef<HTMLInputElement | null>(null)
  const timeRef = useRef<HTMLInputElement | null>(null)
  const durationId = "task-duration"

  const titleInvalid = submitted && title.trim() === ""
  const durationInvalid = submitted && (duration === null || duration < 5)
  const parsedTime = parseTime(time)
  const timeInvalid = submitted && onTimeline && parsedTime === null

  const submit = () => {
    setSubmitted(true)
    if (title.trim() === "") {
      titleRef.current?.focus()
      return
    }
    if (duration === null || duration < 5) {
      durationRef.current?.focus()
      return
    }
    if (onTimeline && parsedTime === null) {
      timeRef.current?.focus()
      return
    }
    onSave({
      title: title.trim(),
      notes: notes.trim(),
      tag,
      durationMin: duration,
      start: onTimeline ? parsedTime : null,
    })
  }

  const onFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    submit()
  }

  /** Enter adds a line in the notes, so Ctrl or Cmd with Enter saves from there. */
  const onNotesKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      submit()
    }
  }

  return (
    <Dialog.Popup
      className={styles.popup}
      initialFocus={titleRef}
      finalFocus={() => returnFocus() ?? true}
    >
      <div className={styles.head}>
        <Dialog.Title className={styles.title}>
          {mode === "new" ? "New task" : "Edit task"}
        </Dialog.Title>
        <CloseButton />
      </div>
      <form className={styles.body} noValidate onSubmit={onFormSubmit}>
        <Dialog.Description className={styles.description}>
          {mode === "new"
            ? "Give it a title and a length. Put it on the timeline now, or leave it in the queue."
            : "Change anything, then save. Escape closes this without saving."}
        </Dialog.Description>

        <Field.Root className={styles.field} invalid={titleInvalid}>
          <Field.Label className={styles.label}>Title</Field.Label>
          <Field.Control
            ref={titleRef}
            className={styles.input}
            value={title}
            placeholder="What needs doing?"
            autoComplete="off"
            required
            onChange={(event) => setTitle(event.target.value)}
          />
          <Field.Error className={styles.error} match={titleInvalid}>
            <FieldError>Enter a title so you can find this task later.</FieldError>
          </Field.Error>
        </Field.Root>

        <Field.Root className={styles.field}>
          <Field.Label className={styles.label}>Notes</Field.Label>
          <Field.Control
            className={styles.input}
            render={<textarea rows={3} />}
            value={notes}
            placeholder="Optional"
            onChange={(event) => setNotes(event.target.value)}
            onKeyDown={onNotesKeyDown}
          />
        </Field.Root>

        <div className={styles.row}>
          <div className={styles.field}>
            <Select.Root
              items={TAG_ITEMS}
              value={tag}
              onValueChange={(next) => {
                if (next !== null) setTag(next)
              }}
            >
              <Select.Label className={styles.label}>Tag</Select.Label>
              <Select.Trigger className={styles.select}>
                <Select.Value className={styles.selectValue}>
                  {(value: TaskTag | null) =>
                    value === null ? (
                      "Pick a tag"
                    ) : (
                      <>
                        <TagSwatch tag={value} />
                        {TAG_LABELS[value]}
                      </>
                    )
                  }
                </Select.Value>
                <Select.Icon>
                  <IconChevronDown size={16} aria-hidden="true" />
                </Select.Icon>
              </Select.Trigger>
              <Select.Portal container={portalRoot}>
                <Select.Positioner
                  className={styles.positioner}
                  sideOffset={4}
                  alignItemWithTrigger={false}
                >
                  <Select.Popup className={styles.listPopup}>
                    <Select.List>
                      {TAG_ITEMS.map((item) => (
                        <Select.Item key={item.value} value={item.value} className={styles.item}>
                          <Select.ItemIndicator>
                            <IconCheck size={16} stroke={3} aria-hidden="true" />
                          </Select.ItemIndicator>
                          <Select.ItemText className={styles.itemText}>
                            <TagSwatch tag={item.value} />
                            {item.label}
                          </Select.ItemText>
                        </Select.Item>
                      ))}
                    </Select.List>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </div>

          <Field.Root className={styles.field} invalid={durationInvalid}>
            <NumberField.Root
              id={durationId}
              value={duration}
              onValueChange={setDuration}
              min={5}
              max={480}
              step={5}
              smallStep={1}
              largeStep={15}
            >
              <label className={styles.label} htmlFor={durationId}>
                Length in minutes
              </label>
              <NumberField.Group className={styles.numberGroup}>
                <NumberField.Decrement className={styles.step} aria-label="Shorter by 5 minutes">
                  <IconMinus size={16} aria-hidden="true" />
                </NumberField.Decrement>
                <NumberField.Input ref={durationRef} className={styles.numberInput} />
                <NumberField.Increment className={styles.step} aria-label="Longer by 5 minutes">
                  <IconPlus size={16} aria-hidden="true" />
                </NumberField.Increment>
              </NumberField.Group>
            </NumberField.Root>
            <Field.Error className={styles.error} match={durationInvalid}>
              <FieldError>Enter a length of at least 5 minutes.</FieldError>
            </Field.Error>
          </Field.Root>
        </div>

        <div className={styles.row}>
          <div className={styles.field}>
            <span className={styles.label}>Schedule</span>
            <label className={styles.checkRow} htmlFor="task-on-timeline">
              <Checkbox.Root
                id="task-on-timeline"
                className={styles.check}
                checked={onTimeline}
                onCheckedChange={setOnTimeline}
                aria-labelledby="task-timeline-text"
              >
                <Checkbox.Indicator className={styles.checkMark}>
                  <IconCheck size={16} stroke={3} aria-hidden="true" />
                </Checkbox.Indicator>
              </Checkbox.Root>
              <span id="task-timeline-text">Put it on the timeline</span>
            </label>
          </div>
          <Field.Root className={styles.field} invalid={timeInvalid}>
            <Field.Label className={styles.label}>Starts at</Field.Label>
            <Field.Control
              ref={timeRef}
              className={styles.input}
              type="time"
              step={900}
              min={FIRST_START}
              max={LAST_START}
              value={time}
              disabled={!onTimeline}
              onChange={(event) => setTime(event.target.value)}
            />
            <Field.Error className={styles.error} match={timeInvalid}>
              <FieldError>Pick a start time.</FieldError>
            </Field.Error>
            <Field.Description className={styles.hint}>
              Snaps to 15 minutes and stays between {FIRST_START} and {formatClock(DAY_END_MIN)}.
            </Field.Description>
          </Field.Root>
        </div>

        <div className={styles.buttons}>
          {mode === "edit" ? (
            <button type="button" className={`${ui.btn} ${styles.remove}`} onClick={onRemove}>
              <IconTrash size={16} aria-hidden="true" />
              Remove task
            </button>
          ) : null}
          <Dialog.Close className={ui.btn}>
            Cancel
            <span className={ui.key} aria-hidden="true">
              [Esc]
            </span>
          </Dialog.Close>
          <button type="submit" className={ui.btn} data-primary="">
            {mode === "new" ? "Add task" : "Save task"}
            <span className={ui.key} aria-hidden="true">
              [Enter]
            </span>
          </button>
        </div>
      </form>
    </Dialog.Popup>
  )
}

function CloseButton() {
  const portalRoot = usePortalRoot()
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={<Dialog.Close />} className={styles.close} aria-label="Close">
        <IconX size={18} aria-hidden="true" />
      </Tooltip.Trigger>
      <Tooltip.Portal container={portalRoot}>
        <Tooltip.Positioner className={styles.tipPositioner} sideOffset={8}>
          <Tooltip.Popup className={styles.tooltip}>Close (Esc)</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

const SHORTCUT_GROUPS: readonly {
  readonly title: string
  readonly rows: readonly { readonly keys: readonly string[]; readonly does: string }[]
}[] = [
  {
    title: "Anywhere",
    rows: [
      { keys: ["N"], does: "Add a task" },
      { keys: ["F"], does: "Focus on the selected task, or pause and resume the timer" },
      { keys: ["S"], does: "Stop the timer" },
      { keys: ["J"], does: "Jump the timeline to now" },
      { keys: ["1", "2"], does: "Show Today or Week" },
      { keys: ["?"], does: "Show this help" },
    ],
  },
  {
    title: "On a selected task",
    rows: [
      { keys: ["↑", "↓"], does: "Select the previous or next task" },
      { keys: ["Enter", "E"], does: "Edit" },
      { keys: ["D"], does: "Mark done, or reopen" },
      { keys: ["M"], does: "Move it on the timeline, or place a queued task" },
      { keys: ["U"], does: "Send it back to the queue" },
      { keys: ["Del"], does: "Remove it" },
      { keys: ["Z"], does: "Undo the last remove" },
    ],
  },
  {
    title: "While moving",
    rows: [
      { keys: ["←", "→"], does: "15 minutes earlier or later" },
      { keys: ["PgUp", "PgDn"], does: "An hour earlier or later" },
      { keys: ["Home", "End"], does: "Start or end of the day" },
      { keys: ["Enter"], does: "Place it here" },
      { keys: ["Esc"], does: "Cancel" },
    ],
  },
  {
    title: "Pointer",
    rows: [
      { keys: ["Drag"], does: "Move a block, or drop a queue row onto the track" },
      { keys: ["Edge"], does: "Hold a drag near the edge to scroll the track" },
      { keys: ["Double-click"], does: "Edit a task" },
    ],
  },
]

/** The shortcut list, opened with the Help command or the ? key. */
export function HelpDialog({
  open,
  onClose,
}: {
  readonly open: boolean
  readonly onClose: () => void
}) {
  const portalRoot = usePortalRoot()
  // Focus starts on the dialog itself, so no tooltip opens and the first Escape closes it.
  const popupRef = useRef<HTMLDivElement | null>(null)
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <Dialog.Portal container={portalRoot}>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup
          ref={popupRef}
          initialFocus={popupRef}
          className={`${styles.popup} ${styles.wide}`}
        >
          <div className={styles.head}>
            <Dialog.Title className={styles.title}>Keyboard shortcuts</Dialog.Title>
            <CloseButton />
          </div>
          <div className={styles.body}>
            <Dialog.Description className={styles.description}>
              Letter keys work when no field has focus. Everything here can also be done with the
              buttons.
            </Dialog.Description>
            <div className={styles.groups}>
              {SHORTCUT_GROUPS.map((group) => (
                <section key={group.title} className={styles.group}>
                  <h3 className={styles.groupTitle}>{group.title}</h3>
                  <dl className={styles.keys}>
                    {group.rows.map((row) => (
                      <div key={row.keys.join("+")} className={styles.pair}>
                        <dt>
                          {row.keys.map((key) => (
                            <kbd key={key} className={styles.kbd}>
                              {key}
                            </kbd>
                          ))}
                        </dt>
                        <dd>{row.does}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))}
            </div>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
