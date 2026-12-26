"use client"

import { Button } from "@base-ui/react/button"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Fieldset } from "@base-ui/react/fieldset"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconSelector } from "@tabler/icons-react"
import { type ReactNode, type SyntheticEvent, useRef, useState } from "react"

import { CATEGORIES, type CategoryId, DURATIONS, type Task } from "./data"
import { CATEGORY_ICON } from "./parts"
import type { Draft, Planner } from "./planner"
import { amount, clock, freeStarts } from "./time"
import { focusOnTask } from "./use-placing"

import styles from "./parts.module.css"

/** The state of the form: open or not, and the task it edits, if any. */
export const useTaskDialog = () => {
  const [state, setState] = useState<{ open: boolean; id: string | null; key: number }>({
    open: false,
    id: null,
    key: 0,
  })
  const openWith = (id: string | null) => setState(({ key }) => ({ open: true, id, key: key + 1 }))
  return {
    ...state,
    add: () => openWith(null),
    edit: (id: string) => openWith(id),
    close: () => setState((current) => ({ ...current, open: false })),
  }
}

export type TaskDialogState = ReturnType<typeof useTaskDialog>

const UNSCHEDULED = "none"

const markOf = (category: CategoryId): ReactNode => {
  const Icon = CATEGORY_ICON[category]
  return <Icon size={18} aria-hidden="true" />
}

function TaskForm({
  planner,
  task,
  theme,
  kindMark,
  lengthMark,
  onDone,
}: {
  readonly planner: Planner
  readonly task: Task | undefined
  readonly theme: string
  readonly kindMark: (category: CategoryId) => ReactNode
  readonly lengthMark: ((minutes: number) => ReactNode) | undefined
  readonly onDone: () => void
}) {
  const [draft, setDraft] = useState<Draft>({
    title: task?.title ?? "",
    category: task?.category ?? "work",
    duration: task?.duration ?? 30,
    start: task?.start ?? null,
  })
  const [tried, setTried] = useState(false)
  const title = useRef<HTMLInputElement>(null)
  const start = useRef<HTMLButtonElement>(null)
  const id = task?.id ?? null
  const free = freeStarts(planner.tasks, id, draft.duration)
  const nameless = draft.title.trim() === ""
  const crowded = draft.start !== null && !free.includes(draft.start)
  const patch = (part: Partial<Draft>) => setDraft((current) => ({ ...current, ...part }))
  const lengths = [...new Set([...DURATIONS, draft.duration])].toSorted((one, two) => one - two)

  const submit = (event: SyntheticEvent) => {
    event.preventDefault()
    setTried(true)
    if (nameless) title.current?.focus()
    else if (crowded) start.current?.focus()
    else {
      const saved = { ...draft, title: draft.title.trim() }
      planner.dispatch(
        id === null ? { type: "add", draft: saved } : { type: "update", id, draft: saved },
      )
      onDone()
    }
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <Field.Root className={styles.field} invalid={tried && nameless}>
        <Field.Label className={styles.label}>Task</Field.Label>
        <Field.Control
          ref={title}
          className={styles.input}
          value={draft.title}
          onValueChange={(value) => patch({ title: value })}
          placeholder="What needs doing?"
          autoComplete="off"
          maxLength={80}
          required
        />
        <Field.Error className={styles.error} match={tried && nameless}>
          Give the task a name.
        </Field.Error>
      </Field.Root>

      <Fieldset.Root className={styles.field}>
        <Fieldset.Legend className={styles.label} render={<div />}>
          Length
        </Fieldset.Legend>
        <RadioGroup
          className={styles.choices}
          aria-label="Length"
          value={draft.duration}
          onValueChange={(duration) => patch({ duration })}
        >
          {lengths.map((minutes) => (
            <label key={minutes} className={styles.choice}>
              <Radio.Root className={styles.radio} value={minutes} />
              {lengthMark === undefined ? null : (
                <span className={styles.mark}>{lengthMark(minutes)}</span>
              )}
              {amount(minutes)}
            </label>
          ))}
        </RadioGroup>
      </Fieldset.Root>

      <Fieldset.Root className={styles.field}>
        <Fieldset.Legend className={styles.label} render={<div />}>
          Kind
        </Fieldset.Legend>
        <RadioGroup
          className={`${styles.choices} ${styles.kinds}`}
          aria-label="Kind"
          value={draft.category}
          onValueChange={(category) => patch({ category })}
        >
          {CATEGORIES.map((category) => (
            <label key={category.id} className={styles.choice}>
              <Radio.Root className={styles.radio} value={category.id} />
              <span className={styles.mark}>{kindMark(category.id)}</span>
              {category.name}
              <IconCheck className={styles.tick} size={16} aria-hidden="true" />
            </label>
          ))}
        </RadioGroup>
      </Fieldset.Root>

      <Field.Root className={styles.field} invalid={crowded}>
        <Field.Label className={styles.label} nativeLabel={false} render={<div />}>
          Starts
        </Field.Label>
        <Select.Root
          value={draft.start === null ? UNSCHEDULED : String(draft.start)}
          onValueChange={(value) =>
            patch({ start: value === null || value === UNSCHEDULED ? null : Number(value) })
          }
        >
          <Select.Trigger ref={start} className={styles.select}>
            <Select.Value>
              {(value: string) =>
                value === UNSCHEDULED ? "Not scheduled yet" : clock(Number(value))
              }
            </Select.Value>
            <Select.Icon>
              <IconSelector size={18} aria-hidden="true" />
            </Select.Icon>
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner
              className={`${theme} ${styles.positioner}`}
              alignItemWithTrigger={false}
              sideOffset={4}
            >
              <Select.Popup className={styles.options}>
                {[UNSCHEDULED, ...free.map(String)].map((value) => (
                  <Select.Item key={value} className={styles.option} value={value}>
                    <Select.ItemText>
                      {value === UNSCHEDULED ? "Not scheduled yet" : clock(Number(value))}
                    </Select.ItemText>
                    <Select.ItemIndicator>
                      <IconCheck size={16} aria-hidden="true" />
                    </Select.ItemIndicator>
                  </Select.Item>
                ))}
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
        <Field.Error className={styles.error} match={crowded}>
          {amount(draft.duration)} does not fit at {clock(draft.start ?? 0)}. Choose another start.
        </Field.Error>
      </Field.Root>

      <div className={styles.buttons}>
        <Dialog.Close className={styles.button}>Cancel</Dialog.Close>
        <Button type="submit" className={styles.button}>
          {id === null ? "Add task" : "Save task"}
        </Button>
      </div>
    </form>
  )
}

/** The form that adds or edits a task. A vision dresses it with its theme and its own marks. */
export function TaskDialog({
  planner,
  dialog,
  theme = "",
  className = "",
  kindMark = markOf,
  lengthMark,
}: {
  readonly planner: Planner
  readonly dialog: TaskDialogState
  readonly theme?: string | undefined
  readonly className?: string | undefined
  readonly kindMark?: (category: CategoryId) => ReactNode
  readonly lengthMark?: (minutes: number) => ReactNode
}) {
  const task = planner.tasks.find(({ id }) => id === dialog.id)
  return (
    <Dialog.Root
      open={dialog.open}
      onOpenChange={(open) => {
        if (!open) dialog.close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className={`${theme} ${styles.backdrop}`} />
        <Dialog.Viewport className={`${theme} ${styles.viewport}`}>
          <Dialog.Popup
            className={`${styles.dialog} ${className}`}
            finalFocus={() => {
              if (dialog.id === null) return true
              focusOnTask(dialog.id)
              return false
            }}
          >
            <Dialog.Title className={styles.dialogTitle}>
              {dialog.id === null ? "Add a task" : "Edit the task"}
            </Dialog.Title>
            <TaskForm
              key={dialog.key}
              planner={planner}
              task={task}
              theme={theme}
              kindMark={kindMark}
              lengthMark={lengthMark}
              onDone={dialog.close}
            />
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
