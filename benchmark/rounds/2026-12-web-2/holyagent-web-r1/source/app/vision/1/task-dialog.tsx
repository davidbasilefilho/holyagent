"use client"

/** The dialogs of the vision: add or edit a task, and confirm removing one. */

import { AlertDialog } from "@base-ui/react/alert-dialog"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconChevronDown, IconMinus, IconPlus, IconX } from "@tabler/icons-react"
import { useId, useRef, useState, type FormEvent, type RefObject } from "react"

import {
  DAY_END_MIN,
  DAY_START_MIN,
  SNAP_MIN,
  TAGS,
  TAG_LABELS,
  type Task,
  type TaskTag,
} from "../../_tide/data"
import { formatClock } from "../../_tide/time"
import styles from "./overlays.module.css"
import { TagSwatch, usePortalContainer } from "./ui"

/** What the form hands back when it is saved. */
export interface TaskValues {
  readonly title: string
  readonly notes: string
  readonly tag: TaskTag
  readonly durationMin: number
  readonly start: number | null
}

/** Which task the dialog is on; `key` makes each opening start from a fresh form. */
export interface Editor {
  readonly key: number
  readonly taskId: string | null
}

const TAG_ITEMS = TAGS.map((tag) => ({ value: tag, label: TAG_LABELS[tag] }))

const START_ITEMS = [
  { value: "none", label: "Unscheduled, in the margin" },
  ...Array.from({ length: (DAY_END_MIN - DAY_START_MIN) / SNAP_MIN }, (_, index) => {
    const minute = DAY_START_MIN + index * SNAP_MIN
    return { value: String(minute), label: formatClock(minute) }
  }),
]

interface TaskDialogProps {
  readonly open: boolean
  readonly editor: Editor | null
  /** The task being edited, or undefined when adding. */
  readonly task: Task | undefined
  readonly onClose: () => void
  readonly onSubmit: (values: TaskValues) => void
  readonly onRemove: (taskId: string) => void
  /** Called once the dialog has finished closing, after any exit animation. */
  readonly onClosed: () => void
  readonly finalFocus: () => HTMLElement | null
}

export function TaskDialog({
  open,
  editor,
  task,
  onClose,
  onSubmit,
  onRemove,
  onClosed,
  finalFocus,
}: TaskDialogProps) {
  const container = usePortalContainer()
  const titleRef = useRef<HTMLInputElement>(null)
  const editing = task !== undefined
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      onOpenChangeComplete={(isOpen) => (isOpen ? undefined : onClosed())}
    >
      <Dialog.Portal container={container}>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Viewport className={styles.viewport}>
          <Dialog.Popup
            className={styles.dialog}
            initialFocus={titleRef}
            finalFocus={() => finalFocus()}
          >
            <header className={styles.dialogHead}>
              <Dialog.Title className={styles.dialogTitle}>
                {editing ? "Edit task" : "Add a task"}
              </Dialog.Title>
              <Dialog.Close className={styles.dialogClose} aria-label="Close without saving">
                <IconX aria-hidden="true" size={18} stroke={1.75} />
              </Dialog.Close>
            </header>
            <Dialog.Description className={styles.dialogDeck}>
              {editing
                ? "Change what it is, how long it takes or when it starts."
                : "It goes in the margin until you give it a start time."}
            </Dialog.Description>
            {editor === null ? null : (
              <TaskForm
                key={editor.key}
                task={task}
                titleRef={titleRef}
                onCancel={onClose}
                onSubmit={onSubmit}
                onRemove={onRemove}
              />
            )}
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function TaskForm({
  task,
  titleRef,
  onCancel,
  onSubmit,
  onRemove,
}: {
  readonly task: Task | undefined
  readonly titleRef: RefObject<HTMLInputElement | null>
  readonly onCancel: () => void
  readonly onSubmit: (values: TaskValues) => void
  readonly onRemove: (taskId: string) => void
}) {
  const container = usePortalContainer()
  const lengthId = useId()
  const [title, setTitle] = useState(task?.title ?? "")
  const [notes, setNotes] = useState(task?.notes ?? "")
  const [tag, setTag] = useState<TaskTag>(task?.tag ?? "deep")
  const [length, setLength] = useState(task?.durationMin ?? 30)
  const [start, setStart] = useState(task?.start == null ? "none" : String(task.start))
  const [error, setError] = useState<string | null>(null)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (title.trim() === "") {
      setError("Give the task a title so you can find it on the ledger.")
      titleRef.current?.focus()
      return
    }
    onSubmit({
      title,
      notes,
      tag,
      durationMin: length,
      start: start === "none" ? null : Number(start),
    })
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <Field.Root className={styles.field} invalid={error !== null}>
        <Field.Label className={styles.label}>Title</Field.Label>
        <Field.Control
          ref={titleRef}
          className={styles.input}
          value={title}
          onValueChange={(value) => {
            setTitle(value)
            if (error !== null) setError(null)
          }}
          placeholder="What needs doing?"
          autoComplete="off"
          required
        />
        <Field.Error className={styles.error} match={error !== null}>
          {error}
        </Field.Error>
      </Field.Root>

      <Field.Root className={styles.field}>
        <Field.Label className={styles.label}>Notes</Field.Label>
        <Field.Control
          render={<textarea rows={3} />}
          className={styles.input}
          value={notes}
          onValueChange={setNotes}
          placeholder="Optional"
        />
      </Field.Root>

      <div className={styles.row}>
        <Select.Root
          items={TAG_ITEMS}
          value={tag}
          onValueChange={(value) => {
            if (value !== null) setTag(value)
          }}
        >
          <div className={styles.field}>
            <Select.Label className={styles.label}>Kind</Select.Label>
            <Select.Trigger className={styles.select}>
              <Select.Value className={styles.selectValue}>
                {(value: TaskTag | null) =>
                  value === null ? null : (
                    <span className={styles.withSwatch}>
                      <TagSwatch tag={value} />
                      {TAG_LABELS[value]}
                    </span>
                  )
                }
              </Select.Value>
              <Select.Icon>
                <IconChevronDown aria-hidden="true" size={16} stroke={1.75} />
              </Select.Icon>
            </Select.Trigger>
          </div>
          <Select.Portal container={container}>
            <Select.Positioner className={styles.positioner} sideOffset={4} alignItemWithTrigger={false}>
              <Select.Popup className={styles.selectPopup}>
                <Select.List className={styles.selectList}>
                  {TAGS.map((value) => (
                    <Select.Item key={value} value={value} className={styles.selectItem}>
                      <Select.ItemIndicator className={styles.selectCheck}>
                        <IconCheck aria-hidden="true" size={14} stroke={2.5} />
                      </Select.ItemIndicator>
                      <Select.ItemText className={styles.selectText}>
                        <span className={styles.withSwatch}>
                          <TagSwatch tag={value} />
                          {TAG_LABELS[value]}
                        </span>
                      </Select.ItemText>
                    </Select.Item>
                  ))}
                </Select.List>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>

        <NumberField.Root
          id={lengthId}
          className={styles.field}
          value={length}
          onValueChange={(value) => setLength(value ?? 30)}
          min={5}
          max={480}
          step={5}
          largeStep={15}
        >
          <label className={styles.label} htmlFor={lengthId}>
            Length in minutes
          </label>
          <NumberField.Group className={styles.stepper}>
            <NumberField.Decrement className={styles.stepperButton} aria-label="Five minutes shorter">
              <IconMinus aria-hidden="true" size={14} stroke={2} />
            </NumberField.Decrement>
            <NumberField.Input className={styles.stepperInput} />
            <NumberField.Increment className={styles.stepperButton} aria-label="Five minutes longer">
              <IconPlus aria-hidden="true" size={14} stroke={2} />
            </NumberField.Increment>
          </NumberField.Group>
        </NumberField.Root>
      </div>

      <Select.Root
        items={START_ITEMS}
        value={start}
        onValueChange={(value) => {
          if (value !== null) setStart(value)
        }}
      >
        <div className={styles.field}>
          <Select.Label className={styles.label}>Starts</Select.Label>
          <Select.Trigger className={styles.select}>
            <Select.Value className={styles.selectValue} />
            <Select.Icon>
              <IconChevronDown aria-hidden="true" size={16} stroke={1.75} />
            </Select.Icon>
          </Select.Trigger>
        </div>
        <Select.Portal container={container}>
          <Select.Positioner className={styles.positioner} sideOffset={4} alignItemWithTrigger={false}>
            <Select.Popup className={styles.selectPopup}>
              <Select.List className={styles.selectList}>
                {START_ITEMS.map((item) => (
                  <Select.Item key={item.value} value={item.value} className={styles.selectItem}>
                    <Select.ItemIndicator className={styles.selectCheck}>
                      <IconCheck aria-hidden="true" size={14} stroke={2.5} />
                    </Select.ItemIndicator>
                    <Select.ItemText className={styles.selectText}>{item.label}</Select.ItemText>
                  </Select.Item>
                ))}
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>

      <footer className={styles.actions}>
        {task === undefined ? null : (
          <button
            type="button"
            className={styles.textButton}
            data-danger=""
            onClick={() => onRemove(task.id)}
          >
            Remove task
          </button>
        )}
        <span className={styles.spacer} />
        <button type="button" className={styles.button} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className={styles.button} data-primary="">
          {task === undefined ? "Add task" : "Save changes"}
        </button>
      </footer>
    </form>
  )
}

interface RemoveDialogProps {
  readonly task: Task | undefined
  readonly open: boolean
  readonly onClose: () => void
  readonly onConfirm: (taskId: string) => void
  readonly finalFocus: () => HTMLElement | null
}

/** Removing a task also drops its logged focus, so it is confirmed first. */
export function RemoveDialog({ task, open, onClose, onConfirm, finalFocus }: RemoveDialogProps) {
  const container = usePortalContainer()
  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <AlertDialog.Portal container={container}>
        <AlertDialog.Backdrop className={styles.backdrop} />
        <AlertDialog.Viewport className={styles.viewport}>
          <AlertDialog.Popup className={styles.dialog} data-compact="" finalFocus={() => finalFocus()}>
            <AlertDialog.Title className={styles.dialogTitle}>
              Remove “{task?.title ?? "this task"}”?
            </AlertDialog.Title>
            <AlertDialog.Description className={styles.dialogDeck}>
              It leaves the ledger or the margin, and the focus time logged on it goes too. This
              cannot be undone.
            </AlertDialog.Description>
            <footer className={styles.actions}>
              <span className={styles.spacer} />
              <AlertDialog.Close className={styles.button}>Keep task</AlertDialog.Close>
              <button
                type="button"
                className={styles.button}
                data-danger=""
                data-primary=""
                onClick={() => {
                  if (task !== undefined) onConfirm(task.id)
                }}
              >
                Remove task
              </button>
            </footer>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
