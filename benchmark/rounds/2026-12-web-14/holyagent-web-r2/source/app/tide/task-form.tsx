"use client"

import { Button } from "@base-ui/react/button"
import { Field } from "@base-ui/react/field"
import { Fieldset } from "@base-ui/react/fieldset"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconChevronDown, IconMinus, IconPlus } from "@tabler/icons-react"
import { type ReactNode, useRef, useState } from "react"

import { CATEGORIES, type CategoryId, DAY_END, DAY_START, STEP, type Task } from "./data"
import { clashAt, clashReason, type Draft } from "./state"
import { clock, length } from "./time"

/** The class names a vision gives the form. */
export type FormClass =
  | "form"
  | "field"
  | "label"
  | "input"
  | "error"
  | "options"
  | "option"
  | "stepper"
  | "select"
  | "selectPopup"
  | "selectItem"
  | "formActions"
  | "primary"
  | "secondary"

const LONGEST = 4 * 60

const EMPTY: Draft = { title: "", category: "making", minutes: 30, start: null }

/** The fields of a task, for adding one and for editing one. */
export function TaskForm({
  task,
  tasks,
  classes,
  mark,
  verb,
  onSave,
  onCancel,
}: {
  readonly task?: Task | undefined
  readonly tasks: ReadonlyArray<Task>
  readonly classes: Readonly<Partial<Record<FormClass, string>>>
  /** How the vision marks a category. */
  readonly mark: (category: CategoryId) => ReactNode
  readonly verb: string
  readonly onSave: (draft: Draft) => void
  readonly onCancel: () => void
}) {
  const [draft, setDraft] = useState<Draft>(() => task ?? EMPTY)
  const [errors, setErrors] = useState<{ title?: string; start?: string }>({})
  const title = useRef<HTMLInputElement>(null)
  const start = useRef<HTMLButtonElement>(null)
  const slot = { id: task?.id ?? null, minutes: draft.minutes }

  const times = Array.from(
    { length: (DAY_END - DAY_START) / STEP },
    (_, index) => DAY_START + index * STEP,
  )
  const items = [
    { value: null, label: "Not yet" },
    ...times.map((time) => ({ value: time, label: clock(time) })),
  ]
  const free = (time: number) =>
    time + draft.minutes <= DAY_END && clashAt(tasks, slot, time) === undefined

  const save = () => {
    const name = draft.title.trim()
    if (name === "") {
      setErrors({ title: "Give the task a name" })
      title.current?.focus()
      return
    }
    if (draft.start !== null && !free(draft.start)) {
      const clash = clashAt(tasks, slot, draft.start)
      setErrors({
        start: `${clash === undefined ? `Runs past ${clock(DAY_END)}` : clashReason(clash)}. Pick another time or a shorter length`,
      })
      start.current?.focus()
      return
    }
    const { category, minutes } = draft
    onSave({ title: name, category, minutes, start: draft.start })
  }

  return (
    <form
      className={classes.form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
    >
      <Field.Root className={classes.field} invalid={errors.title !== undefined}>
        <Field.Label className={classes.label}>Task</Field.Label>
        <Field.Control
          ref={title}
          className={classes.input}
          value={draft.title}
          autoComplete="off"
          maxLength={80}
          placeholder="What needs doing?"
          data-first-field=""
          onValueChange={(value) => {
            setDraft({ ...draft, title: value })
            setErrors({ ...errors, title: undefined })
          }}
        />
        <Field.Error className={classes.error} match={errors.title !== undefined}>
          {errors.title}
        </Field.Error>
      </Field.Root>

      <Fieldset.Root
        className={classes.field}
        render={
          <RadioGroup
            value={draft.category}
            onValueChange={(category: CategoryId) => setDraft({ ...draft, category })}
          />
        }
      >
        <Fieldset.Legend className={classes.label}>Kind</Fieldset.Legend>
        <div className={classes.options}>
          {CATEGORIES.map(({ id, name }) => (
            <label key={id} className={classes.option}>
              <Radio.Root value={id} aria-label={name} className="sr-only" />
              {mark(id)}
              {name}
            </label>
          ))}
        </div>
      </Fieldset.Root>

      <Field.Root className={classes.field}>
        <NumberField.Root
          value={draft.minutes}
          min={STEP}
          max={LONGEST}
          step={STEP}
          largeStep={60}
          onValueChange={(minutes) => {
            if (minutes === null) return
            setDraft({ ...draft, minutes: Math.max(STEP, Math.round(minutes / STEP) * STEP) })
            setErrors({ ...errors, start: undefined })
          }}
        >
          <Field.Label className={classes.label}>Length in minutes</Field.Label>
          <NumberField.Group className={classes.stepper}>
            <NumberField.Decrement aria-label="Shorter">
              <IconMinus size={18} aria-hidden="true" />
            </NumberField.Decrement>
            <NumberField.Input />
            <NumberField.Increment aria-label="Longer">
              <IconPlus size={18} aria-hidden="true" />
            </NumberField.Increment>
          </NumberField.Group>
        </NumberField.Root>
      </Field.Root>

      <Field.Root className={classes.field} invalid={errors.start !== undefined}>
        <Select.Root
          items={items}
          value={draft.start}
          onValueChange={(value) => {
            setDraft({ ...draft, start: value })
            setErrors({ ...errors, start: undefined })
          }}
        >
          <Field.Label className={classes.label} nativeLabel={false} render={<div />}>
            Starts at
          </Field.Label>
          <Select.Trigger ref={start} className={classes.select}>
            <Select.Value />
            <Select.Icon>
              <IconChevronDown size={18} aria-hidden="true" />
            </Select.Icon>
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner alignItemWithTrigger={false} sideOffset={6} style={{ zIndex: 70 }}>
              <Select.Popup className={classes.selectPopup}>
                <Select.List>
                  {items.map(({ value, label }) => (
                    <Select.Item
                      key={label}
                      value={value}
                      disabled={value !== null && !free(value)}
                      className={classes.selectItem}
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
        <Field.Error className={classes.error} match={errors.start !== undefined}>
          {errors.start}
        </Field.Error>
      </Field.Root>

      <div className={classes.formActions}>
        <Button className={classes.secondary} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" className={classes.primary}>
          {verb}
          <span className="sr-only">, {length(draft.minutes)}</span>
        </Button>
      </div>
    </form>
  )
}
