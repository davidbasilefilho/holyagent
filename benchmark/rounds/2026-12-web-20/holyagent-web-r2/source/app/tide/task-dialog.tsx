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
import { type FormEvent, type ReactNode, useRef, useState } from "react"

import { CATEGORIES, type CategoryId, STEP, type Task } from "./data"
import { freeStarts } from "./schedule"
import { usePortalRoot } from "./stage"
import { span } from "./time"
import type { Draft, Tide } from "./use-tide"

import styles from "./overlay.module.css"

const LONGEST = 240

const WAITS = "waits"

/** Draws the sign of a category, in the vision's own way. */
export type Mark = (category: CategoryId) => ReactNode

const TaskForm = ({
  task,
  tide,
  mark,
  onSave,
}: {
  readonly task: Task | null
  readonly tide: Tide
  readonly mark: Mark
  readonly onSave: (draft: Draft) => void
}) => {
  const root = usePortalRoot()
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<CategoryId>(task?.category ?? "making")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  const [start, setStart] = useState<number | null>(task?.start ?? null)
  const [tried, setTried] = useState(false)
  const titleField = useRef<HTMLInputElement>(null)
  const startField = useRef<HTMLButtonElement>(null)

  const free = freeStarts(tide.tasks, task?.id ?? null, minutes, tide.dayStart)
  const clashes = start !== null && !free.includes(start)
  const untitled = tried && title.trim() === ""
  const options = [
    { value: WAITS, label: "Not yet, let it wait" },
    // What is still to come is what most tasks are planned for, so it stands first.
    ...free
      .filter((minute) => minute >= tide.minute)
      .map((minute) => ({ value: String(minute), label: span(minute, minutes) })),
    ...free
      .filter((minute) => minute < tide.minute)
      .map((minute) => ({ value: String(minute), label: `${span(minute, minutes)}, earlier` })),
  ]

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    if (title.trim() === "") return titleField.current?.focus()
    if (clashes) return startField.current?.focus()
    onSave({ title: title.trim(), category, minutes, start })
  }

  return (
    <form className={styles["form"]} onSubmit={submit} noValidate>
      <Field.Root className={styles["field"]} invalid={untitled}>
        <Field.Label className={styles["label"]}>Task</Field.Label>
        <Field.Control
          ref={titleField}
          className={styles["input"]}
          value={title}
          onValueChange={setTitle}
          placeholder="What needs doing?"
          autoComplete="off"
          maxLength={80}
          required
        />
        <Field.Error className={styles["error"]} match={untitled}>
          Give the task a name to save it.
        </Field.Error>
      </Field.Root>

      <Fieldset.Root
        className={styles["field"]}
        render={
          <RadioGroup value={category} onValueChange={(value: CategoryId) => setCategory(value)} />
        }
      >
        <Fieldset.Legend className={styles["label"]}>Kind</Fieldset.Legend>
        <div className={styles["kinds"]}>
          {CATEGORIES.map(({ id, name }) => (
            <label key={id} className={styles["kind"]}>
              <Radio.Root value={id} className={styles["radio"]} />
              <span className={styles["mark"]} aria-hidden="true">
                {mark(id)}
              </span>
              {name}
            </label>
          ))}
        </div>
      </Fieldset.Root>

      <div className={styles["pair"]}>
        <Field.Root className={styles["field"]}>
          <Field.Label className={styles["label"]}>Minutes</Field.Label>
          <NumberField.Root
            value={minutes}
            onValueChange={(value) => setMinutes(value ?? STEP)}
            min={STEP}
            max={LONGEST}
            step={STEP}
            snapOnStep
          >
            <NumberField.Group className={styles["stepper"]}>
              <NumberField.Decrement className={styles["step"]} aria-label="Shorter">
                <IconMinus size={18} aria-hidden="true" />
              </NumberField.Decrement>
              <NumberField.Input className={styles["amount"]} />
              <NumberField.Increment className={styles["step"]} aria-label="Longer">
                <IconPlus size={18} aria-hidden="true" />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>

        <Field.Root className={styles["field"]} invalid={clashes}>
          <Field.Label className={styles["label"]} nativeLabel={false} render={<div />}>
            When
          </Field.Label>
          <Select.Root
            items={options}
            value={start === null ? WAITS : String(start)}
            onValueChange={(value) => setStart(value === WAITS ? null : Number(value))}
          >
            <Select.Trigger ref={startField} className={styles["select"]}>
              {clashes && start !== null ? span(start, minutes) : <Select.Value />}
              <Select.Icon>
                <IconSelector size={18} aria-hidden="true" />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal container={root}>
              <Select.Positioner sideOffset={6} alignItemWithTrigger={false} style={{ zIndex: 45 }}>
                <Select.Popup className={styles["options"]}>
                  <Select.List>
                    {options.map(({ value, label }) => (
                      <Select.Item key={value} value={value} className={styles["item"]}>
                        <Select.ItemText>{label}</Select.ItemText>
                        <Select.ItemIndicator className={styles["tick"]}>
                          <IconCheck size={16} aria-hidden="true" />
                        </Select.ItemIndicator>
                      </Select.Item>
                    ))}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
          <Field.Error className={styles["error"]} match={clashes}>
            Another task is there. Pick one of the free times.
          </Field.Error>
        </Field.Root>
      </div>

      <div className={styles["actions"]}>
        <Dialog.Close className={styles["button"]}>Cancel</Dialog.Close>
        <Button type="submit" className={styles["primary"]}>
          {task === null ? "Add task" : "Save task"}
        </Button>
      </div>
    </form>
  )
}

/** The form to add a task or to change one, in a dialog over the page. */
export const TaskDialog = ({ tide, mark }: { readonly tide: Tide; readonly mark: Mark }) => {
  const root = usePortalRoot()
  const popup = useRef<HTMLDivElement>(null)
  // The dialog keeps its words while it fades out, when the editor is already closed.
  const [shown, setShown] = useState(tide.editor)
  if (tide.editor !== null && tide.editor !== shown) setShown(tide.editor)
  const task = shown?.mode === "edit" ? tide.byId(shown.id) : null
  return (
    <Dialog.Root
      open={tide.editor !== null}
      onOpenChange={(open) => {
        if (!open) tide.closeEditor()
      }}
    >
      <Dialog.Portal container={root}>
        <Dialog.Backdrop className={styles["backdrop"]} />
        <Dialog.Popup
          ref={popup}
          className={styles["dialog"]}
          initialFocus={() => popup.current?.querySelector("input") ?? true}
        >
          <Dialog.Title className={styles["title"]}>
            {task === null ? "Add a task" : "Edit task"}
          </Dialog.Title>
          <TaskForm task={task} tide={tide} mark={mark} onSave={tide.save} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
