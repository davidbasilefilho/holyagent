"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Select } from "@base-ui/react/select"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconCheck, IconSelector, IconX } from "@tabler/icons-react"
import { type FormEvent, useId, useRef, useState } from "react"

import {
  DURATION_CHOICES,
  TAGS,
  type TagId,
  type Task,
  type TaskDraft,
  formatClock,
  formatDuration,
} from "../../../lib/tide"
import { TAG_COLOR } from "./kinds"
import styles from "./vision.module.css"

const DURATION_ITEMS = DURATION_CHOICES.map((minutes) => ({ value: minutes, label: formatDuration(minutes) }))

export interface TaskDialogState {
  readonly open: boolean
  /** The task being edited, or `null` to add a new one. */
  readonly task: Task | null
  /** Bumps on every opening so the form starts fresh. */
  readonly session: number
}

interface TaskDialogProps {
  readonly state: TaskDialogState
  readonly onOpenChange: (open: boolean) => void
  readonly onSubmit: (draft: TaskDraft) => void
  readonly announce: (message: string) => void
}

/** The add / edit form, in a Base UI dialog. */
export function TaskDialog({ state, onOpenChange, onSubmit, announce }: TaskDialogProps) {
  return (
    <Dialog.Root open={state.open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup className={styles.dialog}>
          <TaskForm key={state.session} task={state.task} onSubmit={onSubmit} announce={announce} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function parseTime(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim())
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return null
  return hours * 60 + minutes
}

function TaskForm({
  task,
  onSubmit,
  announce,
}: {
  readonly task: Task | null
  readonly onSubmit: (draft: TaskDraft) => void
  readonly announce: (message: string) => void
}) {
  const [title, setTitle] = useState(task?.title ?? "")
  const [tag, setTag] = useState<TagId>(task?.tag ?? "deep")
  const [duration, setDuration] = useState(task?.duration ?? 30)
  const [start, setStart] = useState(task?.start == null ? "" : formatClock(task.start))
  const [notes, setNotes] = useState(task?.notes ?? "")
  const [titleError, setTitleError] = useState(false)
  const [startError, setStartError] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)
  const startRef = useRef<HTMLInputElement>(null)
  const kindLabelId = useId()

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const missingTitle = title.trim() === ""
    const startMinute = start.trim() === "" ? null : parseTime(start)
    const badStart = start.trim() !== "" && startMinute === null
    setTitleError(missingTitle)
    setStartError(badStart)
    if (missingTitle) {
      announce("Give the task a title to save it.")
      titleRef.current?.focus()
      return
    }
    if (badStart) {
      announce("Enter the start as hours and minutes, like 14:30, or leave it empty.")
      startRef.current?.focus()
      return
    }
    onSubmit({ title, notes, tag, duration, start: startMinute })
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <div className={styles.dialogHead}>
        <Dialog.Title className={styles.dialogTitle}>{task ? "Edit task" : "Add a task"}</Dialog.Title>
        <Dialog.Close className={styles.iconButton} aria-label="Close">
          <IconX size={18} aria-hidden />
        </Dialog.Close>
      </div>
      <Dialog.Description className={styles.dialogDescription}>
        {task
          ? "Change what it is, how long it takes, or when it sits on the dial."
          : "Give it a start time to put it on the dial now, or leave that empty and drag it on later."}
      </Dialog.Description>

      <Field.Root className={styles.field} invalid={titleError}>
        <Field.Label className={styles.label}>Title</Field.Label>
        <Field.Control
          ref={titleRef}
          className={styles.input}
          value={title}
          autoComplete="off"
          placeholder="What will you do?"
          aria-required="true"
          onChange={(event) => {
            setTitle(event.target.value)
            if (titleError && event.target.value.trim() !== "") setTitleError(false)
          }}
        />
        <Field.Error className={styles.error} match={titleError}>
          Give the task a title to save it.
        </Field.Error>
      </Field.Root>

      <div className={styles.field}>
        <span className={styles.label} id={kindLabelId}>
          Kind
        </span>
        <ToggleGroup
          aria-labelledby={kindLabelId}
          className={styles.kindGroup}
          value={[tag]}
          onValueChange={(value) => {
            const next = value[0] as TagId | undefined
            if (next) setTag(next)
          }}
        >
          {TAGS.map((option) => (
            <Toggle key={option.id} value={option.id} className={styles.kindToggle}>
              <span className={styles.kindDot} style={{ background: TAG_COLOR[option.id] }} aria-hidden />
              {option.label}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>

      <div className={styles.fieldRow}>
        <div className={styles.field}>
          <Select.Root
            items={DURATION_ITEMS}
            value={duration}
            onValueChange={(value) => {
              if (typeof value === "number") setDuration(value)
            }}
          >
            <Select.Label className={styles.label}>Length</Select.Label>
            <Select.Trigger className={styles.selectTrigger}>
              <Select.Value />
              <Select.Icon className={styles.selectIcon}>
                <IconSelector size={16} aria-hidden />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner className={styles.selectPositioner} sideOffset={6}>
                <Select.Popup className={styles.selectPopup}>
                  <Select.List>
                    {DURATION_ITEMS.map((item) => (
                      <Select.Item key={item.value} value={item.value} className={styles.selectItem}>
                        <Select.ItemIndicator className={styles.selectCheck}>
                          <IconCheck size={14} aria-hidden />
                        </Select.ItemIndicator>
                        <Select.ItemText>{item.label}</Select.ItemText>
                      </Select.Item>
                    ))}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </div>

        <Field.Root className={styles.field} invalid={startError}>
          <Field.Label className={styles.label}>Starts at</Field.Label>
          <Field.Control
            ref={startRef}
            className={styles.input}
            type="time"
            step={900}
            value={start}
            onChange={(event) => {
              setStart(event.target.value)
              if (startError) setStartError(false)
            }}
          />
          <Field.Description className={styles.hint}>Leave empty to keep it off the dial.</Field.Description>
          <Field.Error className={styles.error} match={startError}>
            Use hours and minutes, like 14:30.
          </Field.Error>
        </Field.Root>
      </div>

      <Field.Root className={styles.field}>
        <Field.Label className={styles.label}>Notes</Field.Label>
        <Field.Control
          className={`${styles.input} ${styles.textarea}`}
          render={<textarea rows={3} />}
          value={notes}
          placeholder="Optional"
          onChange={(event) => setNotes((event.target as unknown as HTMLTextAreaElement).value)}
        />
      </Field.Root>

      <div className={styles.dialogActions}>
        <Dialog.Close className={styles.buttonQuiet}>Cancel</Dialog.Close>
        <button type="submit" className={styles.buttonPrimary}>
          {task ? "Save changes" : "Add task"}
        </button>
      </div>
    </form>
  )
}
