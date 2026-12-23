"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Fieldset } from "@base-ui/react/fieldset"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconChevronDown, IconX } from "@tabler/icons-react"
import { type SubmitEvent, useRef, useState } from "react"

import {
  CATEGORY_IDS,
  CATEGORY_NAMES,
  type CategoryId,
  DAY_END,
  DAY_START,
  SLOT,
} from "../lib/data"
import type { Task } from "../lib/data"
import { clock, length } from "../lib/format"
import { conflictAt, type Draft, type Planner } from "../lib/planner"
import { CATEGORY_ICONS } from "./categories"

import styles from "./ui.module.css"

const LENGTHS = [15, 30, 45, 60, 90, 120]
const STARTS = Array.from(
  { length: (DAY_END - DAY_START) / SLOT },
  (_, index) => DAY_START + index * SLOT,
)

/** Which task the dialog edits, or null for a new one. It outlives closing, so the exit is calm. */
export interface Editor {
  readonly open: boolean
  readonly id: string | null
}

export const CLOSED: Editor = { open: false, id: null }

interface FormProps {
  readonly planner: Planner
  readonly task: Task | undefined
  readonly theme: string | undefined
  readonly onDone: () => void
}

function TaskForm({ planner, task, theme, onDone }: FormProps) {
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<CategoryId>(task?.category ?? "writing")
  const [duration, setDuration] = useState(task?.duration ?? 30)
  const [start, setStart] = useState<number | null>(task?.start ?? null)
  const [tried, setTried] = useState(false)
  const titleInput = useRef<HTMLInputElement>(null)
  const startTrigger = useRef<HTMLButtonElement>(null)

  const id = task?.id ?? null
  const conflict = start === null ? undefined : conflictAt(planner.tasks, id, start, duration)
  const late = start !== null && start + duration > DAY_END
  const startError =
    conflict !== undefined && conflict.start !== null
      ? `That overlaps “${conflict.title}”, ${clock(conflict.start)} to ${clock(conflict.start + conflict.duration)}. Pick another time or a shorter length.`
      : late
        ? "That runs past the end of the day at 23:00. Pick an earlier time or a shorter length."
        : null
  const titleError = tried && title.trim() === ""

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setTried(true)
    if (title.trim() === "") return titleInput.current?.focus()
    if (startError !== null) return startTrigger.current?.focus()
    const draft: Draft = { title: title.trim(), category, duration, start }
    if (task === undefined) planner.add(draft)
    else planner.edit(task.id, draft)
    onDone()
  }

  const starts = [
    { label: "Not scheduled yet", value: null },
    ...STARTS.map((value) => ({ label: clock(value), value })),
  ]
  const lengths = LENGTHS.includes(duration)
    ? LENGTHS
    : [...LENGTHS, duration].toSorted((a, b) => a - b)

  return (
    <form className={styles["form"]} onSubmit={submit} noValidate>
      <Field.Root className={styles["field"]} invalid={titleError}>
        <Field.Label className={styles["label"]}>Task</Field.Label>
        <Field.Control
          ref={titleInput}
          className={styles["input"]}
          value={title}
          onValueChange={setTitle}
          autoComplete="off"
          maxLength={80}
        />
        <Field.Error className={styles["error"]} match={titleError}>
          Give the task a name so you can find it.
        </Field.Error>
      </Field.Root>
      <Field.Root className={styles["field"]}>
        <Fieldset.Root
          className={styles["fieldset"]}
          render={
            <RadioGroup
              value={category}
              onValueChange={(value: CategoryId) => setCategory(value)}
            />
          }
        >
          <Fieldset.Legend className={styles["label"]}>Category</Fieldset.Legend>
          <div className={styles["choices"]}>
            {CATEGORY_IDS.map((value) => {
              const Icon = CATEGORY_ICONS[value]
              return (
                <Field.Label key={value} className={styles["choice"]}>
                  <Radio.Root value={value} className={styles["radio"]} />
                  <Icon size={16} aria-hidden="true" />
                  {CATEGORY_NAMES[value]}
                </Field.Label>
              )
            })}
          </div>
        </Fieldset.Root>
      </Field.Root>
      <Field.Root className={styles["field"]}>
        <Fieldset.Root
          className={styles["fieldset"]}
          render={
            <RadioGroup value={duration} onValueChange={(value: number) => setDuration(value)} />
          }
        >
          <Fieldset.Legend className={styles["label"]}>Length</Fieldset.Legend>
          <div className={styles["choices"]}>
            {lengths.map((value) => (
              <Field.Label key={value} className={styles["choice"]}>
                <Radio.Root value={value} className={styles["radio"]} />
                {length(value)}
              </Field.Label>
            ))}
          </div>
        </Fieldset.Root>
      </Field.Root>
      <Field.Root className={styles["field"]} invalid={startError !== null}>
        <Select.Root items={starts} value={start} onValueChange={setStart}>
          <Select.Label className={styles["label"]}>Starts at</Select.Label>
          <Select.Trigger ref={startTrigger} className={styles["select"]}>
            <Select.Value />
            <Select.Icon className={styles["selectIcon"]}>
              <IconChevronDown size={18} aria-hidden="true" />
            </Select.Icon>
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner
              className={`${theme} ${styles["positioner"]}`}
              sideOffset={6}
              alignItemWithTrigger={false}
            >
              <Select.Popup className={styles["popup"]}>
                <Select.List className={styles["selectList"]}>
                  {starts.map(({ label, value }) => (
                    <Select.Item
                      key={label}
                      value={value}
                      className={styles["item"]}
                      disabled={
                        value !== null && conflictAt(planner.tasks, id, value, SLOT) !== undefined
                      }
                    >
                      <Select.ItemText>{label}</Select.ItemText>
                      <Select.ItemIndicator>
                        <IconCheck size={16} aria-hidden="true" />
                      </Select.ItemIndicator>
                    </Select.Item>
                  ))}
                </Select.List>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
        <output className={styles["error"]}>{startError}</output>
      </Field.Root>
      <div className={styles["formActions"]}>
        <Dialog.Close className={styles["quiet"]}>Cancel</Dialog.Close>
        <button type="submit" className={styles["primary"]}>
          {task === undefined ? "Add task" : "Save changes"}
        </button>
      </div>
    </form>
  )
}

interface Props {
  readonly planner: Planner
  readonly editor: Editor
  readonly setEditor: (editor: Editor) => void
  readonly theme: string | undefined
}

/** The form to add a task or edit one. `theme` is the class that carries a vision's look. */
export function TaskDialog({ planner, editor, setEditor, theme }: Props) {
  const close = () => setEditor({ ...editor, open: false })
  return (
    <Dialog.Root open={editor.open} onOpenChange={(open) => (open ? undefined : close())}>
      <Dialog.Portal>
        <Dialog.Backdrop className={`${theme} ${styles["backdrop"]}`} />
        <Dialog.Popup className={`${theme} ${styles["dialog"]}`}>
          <header className={styles["dialogHead"]}>
            <Dialog.Title className={styles["dialogTitle"]}>
              {editor.id === null ? "Add a task" : "Edit task"}
            </Dialog.Title>
            <Dialog.Close className={styles["iconButton"]} aria-label="Close">
              <IconX size={20} aria-hidden="true" />
            </Dialog.Close>
          </header>
          <TaskForm planner={planner} task={planner.find(editor.id)} theme={theme} onDone={close} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
