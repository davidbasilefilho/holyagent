"use client"

import { Button } from "@base-ui/react/button"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Fieldset } from "@base-ui/react/fieldset"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconMinus, IconPlus, IconSelector } from "@tabler/icons-react"
import { type ReactNode, type SubmitEvent, useRef, useState } from "react"

import {
  CATEGORIES,
  type Category,
  CATEGORY_NAMES,
  clamp,
  clock,
  conflict,
  DAY_END,
  DAY_START,
  MAX_MINUTES,
  STEP,
  taken,
  type Task,
} from "./model"
import type { Day } from "./use-day"

import styles from "./task-dialog.module.css"

const WAITING = "waiting"
const STARTS = [
  { value: WAITING, label: "Not yet" },
  ...Array.from({ length: (DAY_END - DAY_START) / STEP }, (_, index) => {
    const minute = DAY_START + index * STEP
    return { value: String(minute), label: clock(minute) }
  }),
]

/** Which task the dialog is about: a new one, or one to edit. */
export interface Editor {
  readonly open: boolean
  readonly task: Task | null
}

export const CLOSED: Editor = { open: false, task: null }

interface TaskDialogProps {
  readonly day: Day
  readonly editor: Editor
  readonly onClose: () => void
  /** The class that sets the vision's custom properties and typeface. */
  readonly theme: string
  readonly popup: string | undefined
  /** The mark a vision gives a category. */
  readonly mark: (category: Category) => ReactNode
}

function TaskForm({
  day,
  task,
  onClose,
  theme,
  mark,
}: Pick<TaskDialogProps, "day" | "onClose" | "theme" | "mark"> & { readonly task: Task | null }) {
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<Category>(task?.category ?? "studio")
  const [minutes, setMinutes] = useState<number | null>(task?.minutes ?? 30)
  const [start, setStart] = useState(
    task === null || task.start === null ? WAITING : String(task.start),
  )
  const [tried, setTried] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)
  const startRef = useRef<HTMLButtonElement>(null)

  const planned = clamp(Math.round((minutes ?? STEP) / STEP) * STEP, STEP, MAX_MINUTES)
  const at = start === WAITING ? null : Number(start)
  const other = at === null ? undefined : conflict(day.tasks, at, planned, task?.id)
  const titleError = title.trim() === "" ? "Give the task a name." : null
  const startError =
    at !== null && at + planned > DAY_END
      ? "The day ends at 23:00. Pick an earlier start or a shorter length."
      : other === undefined
        ? null
        : `${taken(other)} Pick another start.`

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setTried(true)
    if (titleError !== null) return titleRef.current?.focus()
    if (startError !== null) return startRef.current?.focus()
    const draft = { title: title.trim(), category, minutes: planned, start: at }
    if (task === null) day.add(draft)
    else day.update(task.id, draft)
    onClose()
  }

  return (
    <form className={styles.form} noValidate onSubmit={submit}>
      <Field.Root className={styles.field} invalid={tried && titleError !== null}>
        <Field.Label className={styles.label}>Task</Field.Label>
        <Field.Control
          ref={titleRef}
          className={styles.input}
          value={title}
          onValueChange={setTitle}
          placeholder="What needs doing?"
          autoComplete="off"
          maxLength={80}
        />
        <Field.Error className={styles.error} match={tried && titleError !== null}>
          {titleError}
        </Field.Error>
      </Field.Root>

      <Fieldset.Root
        className={styles.field}
        render={
          <RadioGroup value={category} onValueChange={(value) => setCategory(value as Category)} />
        }
      >
        <Fieldset.Legend className={styles.label}>Category</Fieldset.Legend>
        <div className={styles.choices}>
          {CATEGORIES.map((value) => (
            <label key={value} className={styles.choice}>
              <Radio.Root value={value} className={styles.radio}>
                <Radio.Indicator className={styles.dot} />
              </Radio.Root>
              {mark(value)}
              {CATEGORY_NAMES[value]}
            </label>
          ))}
        </div>
      </Fieldset.Root>

      <div className={styles.pair}>
        <Field.Root className={styles.field}>
          <Field.Label className={styles.label}>Minutes</Field.Label>
          <NumberField.Root
            value={minutes}
            onValueChange={setMinutes}
            min={STEP}
            max={MAX_MINUTES}
            step={STEP}
            snapOnStep
          >
            <NumberField.Group className={styles.number}>
              <NumberField.Decrement className={styles.step} aria-label="15 minutes less">
                <IconMinus aria-hidden="true" />
              </NumberField.Decrement>
              <NumberField.Input className={styles.count} />
              <NumberField.Increment className={styles.step} aria-label="15 minutes more">
                <IconPlus aria-hidden="true" />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>

        <Field.Root className={styles.field} invalid={tried && startError !== null}>
          <Field.Label className={styles.label} nativeLabel={false} render={<div />}>
            Starts at
          </Field.Label>
          <Select.Root
            items={STARTS}
            value={start}
            onValueChange={(value) => setStart(value ?? WAITING)}
          >
            <Select.Trigger ref={startRef} className={styles.trigger}>
              <Select.Value />
              <Select.Icon>
                <IconSelector aria-hidden="true" />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner
                className={`${theme} ${styles.positioner}`}
                alignItemWithTrigger={false}
                sideOffset={6}
              >
                <Select.Popup className={styles.menu}>
                  <Select.List className={styles.list}>
                    {STARTS.map(({ value, label }) => (
                      <Select.Item key={value} value={value} className={styles.item}>
                        <Select.ItemText>{label}</Select.ItemText>
                        <Select.ItemIndicator>
                          <IconCheck aria-hidden="true" />
                        </Select.ItemIndicator>
                      </Select.Item>
                    ))}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
          <Field.Error className={styles.error} match={tried && startError !== null}>
            {startError}
          </Field.Error>
        </Field.Root>
      </div>

      <div className={styles.actions}>
        <Dialog.Close className={styles.cancel}>Cancel</Dialog.Close>
        <Button type="submit" className={styles.save}>
          {task === null ? "Add task" : "Save task"}
        </Button>
      </div>
    </form>
  )
}

/** The dialog that adds or edits a task. Its look comes from the vision's theme. */
export function TaskDialog({ day, editor, onClose, theme, popup, mark }: TaskDialogProps) {
  return (
    <Dialog.Root open={editor.open} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className={`${theme} ${styles.backdrop}`} />
        <Dialog.Popup className={`${theme} ${styles.popup} ${popup}`}>
          <Dialog.Title className={styles.title}>
            {editor.task === null ? "New task" : "Edit task"}
          </Dialog.Title>
          <TaskForm day={day} task={editor.task} onClose={onClose} theme={theme} mark={mark} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
