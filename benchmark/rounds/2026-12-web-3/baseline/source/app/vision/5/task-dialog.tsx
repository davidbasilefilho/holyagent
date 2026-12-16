"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Fieldset } from "@base-ui/react/fieldset"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconSelector, IconX } from "@tabler/icons-react"
import { useRef, useState } from "react"

import {
  DURATION_CHOICES,
  formatClock,
  formatDuration,
  type TagId,
  type Task,
  type TaskDraft,
} from "../../../lib/tide"
import styles from "./signal.module.css"
import { TRACKS } from "./tracks"

export type DialogTarget = { readonly mode: "add" } | { readonly mode: "edit"; readonly task: Task }

interface TaskDialogProps {
  readonly target: DialogTarget | null
  readonly onClose: () => void
  readonly onSubmit: (target: DialogTarget, draft: TaskDraft) => void
  readonly announce: (message: string) => void
}

/** Add or edit a task: title, track, length, an optional start time and notes. */
export function TaskDialog({ target, onClose, onSubmit, announce }: TaskDialogProps) {
  const [last, setLast] = useState<DialogTarget | null>(target)
  // Keep the last target while the dialog animates closed, so its content does not blank out.
  if (target !== null && target !== last) setLast(target)
  const shown = target ?? last

  return (
    <Dialog.Root
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.dialogBackdrop} />
        <Dialog.Viewport className={styles.dialogViewport}>
          <Dialog.Popup className={styles.dialogPopup}>
            {shown ? (
              <TaskForm
                key={shown.mode === "edit" ? `edit-${shown.task.id}` : "add"}
                target={shown}
                onSubmit={onSubmit}
                announce={announce}
              />
            ) : null}
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

const toTimeValue = (minute: number | null) => (minute === null ? "" : formatClock(minute))

function fromTimeValue(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(value)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

function TaskForm({
  target,
  onSubmit,
  announce,
}: {
  readonly target: DialogTarget
  readonly onSubmit: (target: DialogTarget, draft: TaskDraft) => void
  readonly announce: (message: string) => void
}) {
  const initial = target.mode === "edit" ? target.task : null
  const [title, setTitle] = useState(initial?.title ?? "")
  const [tag, setTag] = useState<TagId>(initial?.tag ?? "deep")
  const [duration, setDuration] = useState<number>(initial?.duration ?? 30)
  const [start, setStart] = useState(toTimeValue(initial?.start ?? null))
  const [notes, setNotes] = useState(initial?.notes ?? "")
  const [titleMissing, setTitleMissing] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)

  const choices = DURATION_CHOICES.includes(duration)
    ? DURATION_CHOICES
    : [...DURATION_CHOICES, duration].toSorted((a, b) => a - b)
  const durationItems = choices.map((value) => ({ value, label: formatDuration(value) }))

  return (
    <>
      <div className={styles.dialogHead}>
        <Dialog.Title className={styles.dialogTitle}>{target.mode === "add" ? "Add task" : "Edit task"}</Dialog.Title>
        <Dialog.Close className={styles.iconButton} aria-label="Close">
          <IconX aria-hidden="true" size={20} stroke={2.5} />
        </Dialog.Close>
      </div>
      <Dialog.Description className={styles.dialogDescription}>
        {target.mode === "add"
          ? "It waits on the departures board until you give it a time or drag it onto its track."
          : "Changes show on the diagram and the board straight away."}
      </Dialog.Description>
      <form
        className={styles.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          if (title.trim() === "") {
            setTitleMissing(true)
            announce("Add a title to save the task.")
            titleRef.current?.focus()
            return
          }
          const startMinute = fromTimeValue(start)
          const draft: TaskDraft = {
            title: title.trim(),
            notes,
            tag,
            duration,
            ...(target.mode === "add" ? (startMinute === null ? {} : { start: startMinute }) : { start: startMinute }),
          }
          onSubmit(target, draft)
        }}
      >
        <Field.Root className={styles.field} invalid={titleMissing}>
          <Field.Label className={styles.label}>Title</Field.Label>
          <Field.Control
            ref={titleRef}
            className={styles.input}
            value={title}
            required
            autoComplete="off"
            placeholder="What needs doing?"
            onValueChange={(value) => {
              setTitle(value)
              if (value.trim() !== "") setTitleMissing(false)
            }}
          />
          {titleMissing ? (
            <Field.Error className={styles.fieldError} match>
              Add a title to save the task.
            </Field.Error>
          ) : null}
        </Field.Root>

        <Field.Root className={styles.field}>
          <Fieldset.Root
            className={styles.trackChoices}
            render={<RadioGroup<TagId> value={tag} onValueChange={(value) => setTag(value)} />}
          >
            <Fieldset.Legend className={styles.label}>Track</Fieldset.Legend>
            {TRACKS.map((track) => (
              <Field.Item key={track.id} className={styles.trackChoice}>
                <Field.Label className={styles.trackChoiceLabel} data-kind={track.id}>
                  <Radio.Root value={track.id} className={styles.radio}>
                    <Radio.Indicator className={styles.radioDot} />
                  </Radio.Root>
                  <span className={styles.trackChoiceSwatch} data-kind={track.id} aria-hidden="true" />
                  <span>
                    {track.number}. {track.name}
                  </span>
                </Field.Label>
              </Field.Item>
            ))}
          </Fieldset.Root>
        </Field.Root>

        <div className={styles.formRow}>
          <Field.Root className={styles.field}>
            <Select.Root<number>
              items={durationItems}
              value={duration}
              onValueChange={(value) => {
                if (value !== null) setDuration(value)
              }}
            >
              <Select.Label className={styles.label}>Length</Select.Label>
              <Select.Trigger className={styles.selectTrigger}>
                <Select.Value />
                <Select.Icon className={styles.selectIcon}>
                  <IconSelector aria-hidden="true" size={18} />
                </Select.Icon>
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner className={styles.selectPositioner} sideOffset={4} alignItemWithTrigger={false}>
                  <Select.Popup className={styles.selectPopup}>
                    <Select.List>
                      {durationItems.map((item) => (
                        <Select.Item key={item.value} value={item.value} className={styles.selectItem}>
                          <Select.ItemText>{item.label}</Select.ItemText>
                          <Select.ItemIndicator className={styles.selectCheck}>
                            <IconCheck aria-hidden="true" size={16} stroke={2.5} />
                          </Select.ItemIndicator>
                        </Select.Item>
                      ))}
                    </Select.List>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </Field.Root>

          <Field.Root className={styles.field}>
            <Field.Label className={styles.label}>Departs at</Field.Label>
            <Field.Control
              className={styles.input}
              type="time"
              step={900}
              value={start}
              onValueChange={(value) => setStart(value)}
            />
            <Field.Description className={styles.fieldHint}>Leave empty to wait on the board.</Field.Description>
          </Field.Root>
        </div>

        <Field.Root className={styles.field}>
          <Field.Label className={styles.label}>Notes</Field.Label>
          <Field.Control
            className={styles.textarea}
            render={<textarea rows={3} />}
            value={notes}
            onValueChange={(value) => setNotes(value)}
          />
        </Field.Root>

        <div className={styles.formActions}>
          <Dialog.Close className={styles.secondaryButton}>Cancel</Dialog.Close>
          <button type="submit" className={styles.primaryButton}>
            {target.mode === "add" ? "Add task" : "Save changes"}
          </button>
        </div>
      </form>
    </>
  )
}
