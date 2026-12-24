import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconMinus, IconPlus, IconSelector } from "@tabler/icons-react"
import { type ReactNode, useRef, useState } from "react"

import { CATEGORIES, type CategoryId } from "./content"
import { cx } from "./cx"
import { visibleElement } from "./motion"
import { blockerAt, freeStarts } from "./plan"
import { clock, span, STEP } from "./time"
import type { Tide } from "./use-tide"

import styles from "./kit.module.css"

/** How a vision dresses the parts all visions share. */
export interface Look {
  /** The class that sets the shared parts' custom properties. */
  readonly tokens: string
  /** The sign that stands for a category in this vision. */
  readonly mark: (category: CategoryId) => ReactNode
}

const WAITING = "waiting"
const FORMAT = { style: "unit", unit: "minute", unitDisplay: "short" } as const

const toStep = (minutes: number | null) =>
  Math.min(240, Math.max(STEP, Math.round((minutes ?? STEP) / STEP) * STEP))

function TaskForm({ tide, look }: { readonly tide: Tide; readonly look: Look }) {
  const task = tide.taskOf(tide.form.id)
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<CategoryId>(task?.category ?? "deep")
  const [minutes, setMinutes] = useState<number | null>(task?.minutes ?? 30)
  const [start, setStart] = useState(
    task === null || task.start === null ? WAITING : `${task.start}`,
  )
  const [missing, setMissing] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  const length = toStep(minutes)
  const blocker =
    start === WAITING ? null : blockerAt(tide.tasks, task?.id ?? null, Number(start), length)
  const times = [
    { value: WAITING, label: "Not scheduled yet" },
    ...freeStarts(tide.tasks, task?.id ?? null, length, tide.range).map((free) => ({
      value: `${free}`,
      label: clock(free),
    })),
  ]
  const known = times.some(({ value }) => value === start)
  const items = known ? times : [...times, { value: start, label: clock(Number(start)) }]

  return (
    <form
      noValidate
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault()
        if (title.trim() === "") {
          setMissing(true)
          input.current?.focus()
          return
        }
        if (!known) {
          trigger.current?.focus()
          return
        }
        tide.submitForm({
          title: title.trim(),
          category,
          minutes: length,
          start: start === WAITING ? null : Number(start),
        })
      }}
    >
      <Field.Root className={styles.field} invalid={missing}>
        <Field.Label className={styles.label}>Task</Field.Label>
        <Field.Control
          ref={input}
          className={styles.input}
          value={title}
          autoComplete="off"
          maxLength={80}
          placeholder="What do you want to do?"
          onValueChange={(value) => {
            setTitle(value)
            setMissing(false)
          }}
        />
        <Field.Error className={styles.error} match={missing}>
          Give the task a name to save it.
        </Field.Error>
      </Field.Root>

      <div className={styles.field}>
        <span className={styles.label} id="category-label">
          Category
        </span>
        <RadioGroup
          aria-labelledby="category-label"
          className={styles.choices}
          value={category}
          onValueChange={(value) => setCategory(value)}
        >
          {CATEGORIES.map(({ id, name }) => (
            <label key={id} className={styles.choice}>
              <Radio.Root value={id} className={styles.radio} />
              {look.mark(id)}
              <span>{name}</span>
            </label>
          ))}
        </RadioGroup>
      </div>

      <div className={styles.pair}>
        <Field.Root className={styles.field}>
          <Field.Label className={styles.label}>Length</Field.Label>
          <NumberField.Root
            value={minutes}
            min={STEP}
            max={240}
            step={STEP}
            snapOnStep
            locale="en-GB"
            format={FORMAT}
            onValueChange={setMinutes}
            onValueCommitted={(value) => setMinutes(toStep(value))}
          >
            <NumberField.Group className={styles.stepper}>
              <NumberField.Decrement className={styles.step} aria-label="15 minutes shorter">
                <IconMinus aria-hidden="true" size={18} />
              </NumberField.Decrement>
              <NumberField.Input className={styles.number} />
              <NumberField.Increment className={styles.step} aria-label="15 minutes longer">
                <IconPlus aria-hidden="true" size={18} />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>

        <Field.Root className={styles.field} invalid={blocker !== null}>
          <Select.Root
            items={items}
            value={start}
            onValueChange={(value) => setStart(value ?? WAITING)}
          >
            <Select.Label className={styles.label}>Starts at</Select.Label>
            <Select.Trigger ref={trigger} className={styles.select}>
              <Select.Value />
              <Select.Icon className={styles.selectIcon}>
                <IconSelector aria-hidden="true" size={18} />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner
                className={cx(look.tokens, styles.over)}
                sideOffset={6}
                alignItemWithTrigger={false}
              >
                <Select.Popup className={cx(styles.popup, styles.options)}>
                  <Select.List className={styles.list}>
                    {times.map(({ value, label }) => (
                      <Select.Item key={value} value={value} className={styles.option}>
                        <Select.ItemText>{label}</Select.ItemText>
                        <Select.ItemIndicator className={styles.tick}>
                          <IconCheck aria-hidden="true" size={16} />
                        </Select.ItemIndicator>
                      </Select.Item>
                    ))}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
          <Field.Error className={styles.error} match={blocker !== null}>
            {blocker === null || blocker.start === null
              ? null
              : `${blocker.title} is on from ${span(blocker.start, blocker.minutes)}. Pick another time or a shorter length.`}
          </Field.Error>
        </Field.Root>
      </div>

      <div className={styles.actions}>
        {task === null ? null : (
          <button
            type="button"
            className={cx(styles.button, styles.quiet)}
            onClick={() => {
              tide.closeForm()
              tide.remove(task.id)
            }}
          >
            Remove task
          </button>
        )}
        <Dialog.Close className={cx(styles.button, styles.plain)}>Cancel</Dialog.Close>
        <button type="submit" className={cx(styles.button, styles.primary)}>
          {task === null ? "Add task" : "Save task"}
        </button>
      </div>
    </form>
  )
}

/** The dialog that adds and edits a task. */
export function TaskDialog({ tide, look }: { readonly tide: Tide; readonly look: Look }) {
  const { form } = tide
  return (
    <Dialog.Root
      open={form.open}
      onOpenChange={(open) => {
        if (!open) tide.closeForm()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className={cx(look.tokens, styles.backdrop)} />
        <Dialog.Viewport className={cx(look.tokens, styles.viewport)}>
          <Dialog.Popup
            className={styles.dialog}
            initialFocus={(type) =>
              type === "touch"
                ? true
                : document.querySelector<HTMLInputElement>(`.${styles.form} input`)
            }
            finalFocus={() => {
              const { opener, id } = form
              if (opener instanceof HTMLElement && opener.isConnected && opener.checkVisibility())
                return opener
              return (id === null ? undefined : visibleElement("data-task", id)) ?? true
            }}
          >
            <Dialog.Title className={styles.title}>
              {form.id === null ? "New task" : "Edit task"}
            </Dialog.Title>
            <TaskForm key={form.key} tide={tide} look={look} />
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
