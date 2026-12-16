"use client"

import { Drawer } from "@base-ui/react/drawer"
import { Field } from "@base-ui/react/field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { IconX } from "@tabler/icons-react"
import { type FormEvent, useId, useRef, useState } from "react"

import {
  DURATION_CHOICES,
  TAGS,
  type TagId,
  type Task,
  type TaskDraft,
  formatClock,
  formatDurationShort,
} from "../../../lib/tide"
import styles from "./editor.module.css"

export interface EditorState {
  readonly open: boolean
  /** The task being edited, or `null` to add a new one. */
  readonly task: Task | null
  /** Changes on every opening, so the form starts fresh. */
  readonly key: number
}

interface TaskEditorProps {
  readonly editor: EditorState
  readonly side: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly onSave: (draft: TaskDraft, id: string | null) => void
  readonly onRemove: (id: string) => void
  readonly announce: (message: string) => void
}

/** Add or edit a task: a bottom sheet on phones, a side sheet on wide screens. */
export function TaskEditor({ editor, side, onOpenChange, onSave, onRemove, announce }: TaskEditorProps) {
  const titleRef = useRef<HTMLInputElement>(null)
  return (
    <Drawer.Root
      open={editor.open}
      onOpenChange={(open) => onOpenChange(open)}
      swipeDirection={side ? "right" : "down"}
    >
      <Drawer.Portal>
        <Drawer.Backdrop className={styles.backdrop} />
        <Drawer.Viewport className={styles.viewport}>
          <Drawer.Popup className={styles.popup} initialFocus={titleRef}>
            <div className={styles.grabber} aria-hidden />
            <Drawer.Content className={styles.content}>
              <EditorForm
                key={editor.key}
                task={editor.task}
                titleRef={titleRef}
                onSave={onSave}
                onRemove={onRemove}
                announce={announce}
              />
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  )
}

function toTimeValue(minute: number | null): string {
  return minute === null ? "" : formatClock(minute)
}

function fromTimeValue(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

interface EditorFormProps {
  readonly task: Task | null
  readonly titleRef: React.RefObject<HTMLInputElement | null>
  readonly onSave: (draft: TaskDraft, id: string | null) => void
  readonly onRemove: (id: string) => void
  readonly announce: (message: string) => void
}

function EditorForm({ task, titleRef, onSave, onRemove, announce }: EditorFormProps) {
  const id = useId()
  const [title, setTitle] = useState(task?.title ?? "")
  const [tag, setTag] = useState<TagId>(task?.tag ?? "deep")
  const [duration, setDuration] = useState(task?.duration ?? 30)
  const [time, setTime] = useState(toTimeValue(task?.start ?? null))
  const [notes, setNotes] = useState(task?.notes ?? "")
  const [error, setError] = useState(false)

  const durations = DURATION_CHOICES.includes(duration)
    ? DURATION_CHOICES
    : [...DURATION_CHOICES, duration].toSorted((a, b) => a - b)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!title.trim()) {
      setError(true)
      announce("Give the task a title.")
      titleRef.current?.focus()
      return
    }
    const start = fromTimeValue(time)
    onSave({ title, notes, tag, duration, start }, task?.id ?? null)
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <header className={styles.head}>
        <Drawer.Title className={styles.title}>{task ? "Edit task" : "Add task"}</Drawer.Title>
        <Drawer.Close className={styles.close} aria-label="Close">
          <IconX size={20} aria-hidden />
        </Drawer.Close>
      </header>
      <Drawer.Description className={styles.description}>
        {task ? "Change anything, then save." : "It joins your unscheduled list unless you give it a start time."}
      </Drawer.Description>

      <Field.Root className={styles.field} invalid={error}>
        <Field.Label className={styles.label}>Title</Field.Label>
        <Field.Control
          ref={titleRef}
          className={styles.input}
          value={title}
          autoComplete="off"
          placeholder="What will you do?"
          aria-required
          onChange={(event) => {
            setTitle(event.currentTarget.value)
            if (event.currentTarget.value.trim()) setError(false)
          }}
        />
        <Field.Error className={styles.error} match={error}>
          Give the task a title.
        </Field.Error>
      </Field.Root>

      <div className={styles.field}>
        <div className={styles.label} id={`${id}-kind`}>
          Kind
        </div>
        <RadioGroup
          className={styles.chips}
          aria-labelledby={`${id}-kind`}
          value={tag}
          onValueChange={(value) => setTag(value as TagId)}
        >
          {TAGS.map((option) => (
            <label key={option.id} className={styles.chip} data-kind={option.id}>
              <Radio.Root value={option.id} className={styles.radio}>
                <Radio.Indicator className={styles.radioDot} />
              </Radio.Root>
              {option.label}
            </label>
          ))}
        </RadioGroup>
      </div>

      <div className={styles.field}>
        <div className={styles.label} id={`${id}-duration`}>
          Planned length
        </div>
        <RadioGroup
          className={styles.chips}
          aria-labelledby={`${id}-duration`}
          value={duration}
          onValueChange={(value) => setDuration(value as number)}
        >
          {durations.map((minutes) => (
            <label key={minutes} className={`${styles.chip} ${styles.durationChip}`}>
              <Radio.Root value={minutes} className={styles.hiddenRadio} aria-label={`${minutes} minutes`} />
              {formatDurationShort(minutes)}
            </label>
          ))}
        </RadioGroup>
      </div>

      <Field.Root className={styles.field}>
        <Field.Label className={styles.label}>Start time</Field.Label>
        <div className={styles.timeRow}>
          <Field.Control
            className={`${styles.input} ${styles.time}`}
            type="time"
            step={900}
            value={time}
            onChange={(event) => setTime(event.currentTarget.value)}
          />
          {time ? (
            <button type="button" className={styles.textButton} onClick={() => setTime("")}>
              Leave unscheduled
            </button>
          ) : null}
        </div>
        <Field.Description className={styles.hint}>
          {time ? "It goes on today’s timeline." : "Empty keeps it in the unscheduled list."}
        </Field.Description>
      </Field.Root>

      <Field.Root className={styles.field}>
        <Field.Label className={styles.label}>Notes</Field.Label>
        <Field.Control
          className={`${styles.input} ${styles.notes}`}
          render={<textarea rows={3} />}
          value={notes}
          placeholder="Optional"
          onChange={(event) => setNotes((event.currentTarget as unknown as HTMLTextAreaElement).value)}
        />
      </Field.Root>

      <footer className={styles.actions}>
        {task ? (
          <button type="button" className={styles.remove} onClick={() => onRemove(task.id)}>
            Remove
          </button>
        ) : null}
        <span className={styles.spacer} />
        <Drawer.Close className={styles.secondary}>Cancel</Drawer.Close>
        <button type="submit" className={styles.primary}>
          {task ? "Save" : "Add task"}
        </button>
      </footer>
    </form>
  )
}
