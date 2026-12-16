"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Input } from "@base-ui/react/input"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconSelector, IconX } from "@tabler/icons-react"
import { type CSSProperties, type FormEvent, useId, useRef, useState } from "react"

import {
  DURATION_CHOICES,
  TAGS,
  type TagId,
  type Task,
  type TaskDraft,
  formatClock,
  formatDuration,
} from "../../../lib/tide"
import { KIND_RULE } from "./shared"
import styles from "./vision1.module.css"

export type FormTarget = { readonly mode: "add" } | { readonly mode: "edit"; readonly id: string }

/** The add / edit sheet: a page torn from the pad with the task's fields ruled on it. */
export function TaskDialog({
  open,
  onOpenChange,
  target,
  task,
  onSubmit,
  announce,
  fontClassName,
}: {
  readonly fontClassName: string
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly target: FormTarget | null
  readonly task: Task | undefined
  readonly onSubmit: (draft: TaskDraft) => void
  readonly announce: (message: string) => void
}) {
  const editing = target?.mode === "edit" && task !== undefined
  // A fresh form for every task opened, so its fields start from that task.
  const formKey = target === null ? "none" : target.mode === "add" ? "add" : target.id
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup className={`${styles.dialog} ${fontClassName}`}>
          <div className={styles.dialogHead}>
            <Dialog.Title className={styles.dialogTitle}>{editing ? "Edit task" : "Add a task"}</Dialog.Title>
            <Dialog.Close className={styles.iconButton} aria-label="Close">
              <IconX aria-hidden="true" size={18} stroke={1.75} />
            </Dialog.Close>
          </div>
          <Dialog.Description className={styles.dialogDescription}>
            {editing
              ? "Change what it is, how long it takes or when it happens."
              : "Leave the start empty to keep it in the margin until you place it."}
          </Dialog.Description>
          <TaskForm key={formKey} task={editing ? task : undefined} onSubmit={onSubmit} announce={announce} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function parseTime(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(value)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

function TaskForm({
  task,
  onSubmit,
  announce,
}: {
  readonly task: Task | undefined
  readonly onSubmit: (draft: TaskDraft) => void
  readonly announce: (message: string) => void
}) {
  const [title, setTitle] = useState(task?.title ?? "")
  const [tag, setTag] = useState<TagId>(task?.tag ?? "deep")
  const [duration, setDuration] = useState(task?.duration ?? 30)
  const [start, setStart] = useState(task?.start == null ? "" : formatClock(task.start))
  const [notes, setNotes] = useState(task?.notes ?? "")
  const [error, setError] = useState<string | null>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const kindLabelId = useId()

  const choices = (
    DURATION_CHOICES.includes(duration) ? DURATION_CHOICES : [...DURATION_CHOICES, duration].toSorted((a, b) => a - b)
  ).map((minutes) => ({ value: minutes, label: formatDuration(minutes) }))

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!title.trim()) {
      const message = "Write a title for the task."
      setError(message)
      announce(message)
      titleRef.current?.focus()
      return
    }
    onSubmit({ title, notes, tag, duration, start: parseTime(start) })
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <Field.Root className={styles.field} invalid={error !== null}>
        <Field.Label className={styles.label}>Title</Field.Label>
        <Input
          ref={titleRef}
          className={styles.input}
          value={title}
          required
          autoComplete="off"
          placeholder="What needs doing?"
          onValueChange={(value) => {
            setTitle(value)
            if (error && value.trim()) setError(null)
          }}
        />
        {error ? (
          <Field.Error className={styles.error} match={true} role="alert">
            {error}
          </Field.Error>
        ) : null}
      </Field.Root>

      <div className={styles.field}>
        <span className={styles.label} id={kindLabelId}>
          Kind
        </span>
        <RadioGroup
          className={styles.kinds}
          aria-labelledby={kindLabelId}
          value={tag}
          onValueChange={(value) => setTag(value as TagId)}
        >
          {TAGS.map((option) => (
            // oxlint-disable-next-line jsx-a11y/label-has-associated-control -- Radio.Root renders the control inside the label.
            <label
              key={option.id}
              className={styles.kindOption}
              style={{ "--kind": `var(--kind-${option.id})`, "--rule": KIND_RULE[option.id] } as CSSProperties}
            >
              <Radio.Root value={option.id} className={styles.radio}>
                <Radio.Indicator className={styles.radioDot} />
              </Radio.Root>
              <span className={styles.kindRule} aria-hidden="true" />
              {option.label}
            </label>
          ))}
        </RadioGroup>
      </div>

      <div className={styles.fieldRow}>
        <Field.Root className={styles.field}>
          <Select.Root
            items={choices}
            value={duration}
            onValueChange={(value: number | null) => {
              if (value !== null) setDuration(value)
            }}
          >
            <Select.Label className={styles.label}>Length</Select.Label>
            <Select.Trigger className={styles.select}>
              <Select.Value />
              <Select.Icon className={styles.selectIcon}>
                <IconSelector aria-hidden="true" size={16} stroke={1.75} />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner className={styles.selectPositioner} sideOffset={4} alignItemWithTrigger={false}>
                <Select.Popup className={styles.selectPopup}>
                  <Select.List className={styles.selectList}>
                    {choices.map((choice) => (
                      <Select.Item key={choice.value} value={choice.value} className={styles.selectItem}>
                        <Select.ItemIndicator className={styles.selectCheck}>
                          <IconCheck aria-hidden="true" size={15} stroke={2} />
                        </Select.ItemIndicator>
                        <Select.ItemText>{choice.label}</Select.ItemText>
                      </Select.Item>
                    ))}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </Field.Root>

        <Field.Root className={styles.field}>
          <Field.Label className={styles.label}>Starts at</Field.Label>
          <Input
            className={styles.input}
            type="time"
            step={900}
            value={start}
            onValueChange={(value) => setStart(value)}
          />
          <Field.Description className={styles.hint}>Optional</Field.Description>
        </Field.Root>
      </div>

      <Field.Root className={styles.field}>
        <Field.Label className={styles.label}>Notes</Field.Label>
        <Field.Control
          render={<textarea rows={3} />}
          className={`${styles.input} ${styles.textarea}`}
          value={notes}
          onValueChange={(value) => setNotes(String(value))}
        />
      </Field.Root>

      <div className={styles.formActions}>
        <Dialog.Close className={styles.button}>Cancel</Dialog.Close>
        <button type="submit" className={`${styles.button} ${styles.primary}`}>
          {task ? "Save changes" : "Add task"}
        </button>
      </div>
    </form>
  )
}
