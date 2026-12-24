"use client"

import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconMinus, IconPlus, IconSelector } from "@tabler/icons-react"
import { type FormEvent, type ReactNode, type RefObject, useId, useState } from "react"

import { CATEGORIES, type Category } from "./data"
import type { Styles } from "./parts"
import { usePlanner } from "./planner"
import { freeStarts } from "./state"
import { formatTime, QUARTER } from "./time"

const WAITING = "waiting"
const LONGEST = 240

/**
 * The fields of a task. Reads `form`, `field`, `label`, `input`, `error`, `kinds`, `kind`,
 * `stepper`, `step`, `select`, `options`, `option`, `formActions`, `button` and `primary`.
 */
export function TaskForm({
  styles,
  mark,
  titleRef,
}: {
  readonly styles: Styles
  readonly mark: (category: Category) => ReactNode
  readonly titleRef: RefObject<HTMLInputElement | null>
}) {
  const { editor, closeEditor, save, tasks, dayStart, root } = usePlanner()
  const { task } = editor
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<Category>(task?.category ?? "deep")
  const [duration, setDuration] = useState(task?.duration ?? 30)
  const [start, setStart] = useState(task?.start == null ? WAITING : String(task.start))
  const [tried, setTried] = useState(false)
  const kindsLabel = useId()

  const starts = freeStarts(tasks, task?.id ?? "", duration, dayStart)
  const titleMissing = title.trim() === ""
  const startTaken = start !== WAITING && !starts.includes(Number(start))
  const items = [
    { value: WAITING, label: "Not yet, keep it waiting" },
    ...starts.map((at) => ({ value: String(at), label: formatTime(at) })),
    ...(startTaken ? [{ value: start, label: formatTime(Number(start)) }] : []),
  ]

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    if (titleMissing) return titleRef.current?.focus()
    if (startTaken) return
    save({
      title: title.trim(),
      category,
      duration,
      start: start === WAITING ? null : Number(start),
    })
    closeEditor()
  }

  return (
    <form className={styles["form"]} onSubmit={submit} noValidate>
      <Field.Root className={styles["field"]} invalid={tried && titleMissing}>
        <Field.Label className={styles["label"]}>Name</Field.Label>
        <Field.Control
          ref={titleRef}
          className={styles["input"]}
          value={title}
          onValueChange={setTitle}
          autoComplete="off"
          maxLength={80}
        />
        <Field.Error className={styles["error"]} match={tried && titleMissing}>
          Give the task a name, such as “Call the bank”.
        </Field.Error>
      </Field.Root>

      <div className={styles["field"]}>
        <span className={styles["label"]} id={kindsLabel}>
          Kind
        </span>
        <RadioGroup
          aria-labelledby={kindsLabel}
          className={styles["kinds"]}
          value={category}
          onValueChange={setCategory}
        >
          {CATEGORIES.map(({ id, label }) => (
            <Radio.Root key={id} value={id} aria-label={label} className={styles["kind"]}>
              {mark(id)}
              <span>{label}</span>
            </Radio.Root>
          ))}
        </RadioGroup>
      </div>

      <Field.Root className={styles["field"]}>
        <Field.Label className={styles["label"]}>Length in minutes</Field.Label>
        <NumberField.Root
          value={duration}
          min={QUARTER}
          max={LONGEST}
          step={QUARTER}
          largeStep={60}
          snapOnStep
          onValueChange={(value) => value !== null && setDuration(value)}
          onValueCommitted={(value) =>
            setDuration(Math.max(QUARTER, Math.round((value ?? QUARTER) / QUARTER) * QUARTER))
          }
        >
          <NumberField.Group className={styles["stepper"]}>
            <NumberField.Decrement className={styles["step"]} aria-label="15 minutes shorter">
              <IconMinus size={18} aria-hidden="true" />
            </NumberField.Decrement>
            <NumberField.Input className={styles["input"]} />
            <NumberField.Increment className={styles["step"]} aria-label="15 minutes longer">
              <IconPlus size={18} aria-hidden="true" />
            </NumberField.Increment>
          </NumberField.Group>
        </NumberField.Root>
      </Field.Root>

      <Field.Root className={styles["field"]} invalid={startTaken}>
        <Select.Root
          items={items}
          value={start}
          onValueChange={(value) => setStart(value ?? WAITING)}
        >
          <Select.Label className={styles["label"]}>Starts at</Select.Label>
          <Select.Trigger className={styles["select"]}>
            <Select.Value />
            <Select.Icon>
              <IconSelector size={16} aria-hidden="true" />
            </Select.Icon>
          </Select.Trigger>
          <Select.Portal container={root}>
            <Select.Positioner
              sideOffset={4}
              alignItemWithTrigger={false}
              style={{ zIndex: 70 }}
              collisionPadding={8}
            >
              <Select.Popup className={styles["options"]}>
                <Select.List>
                  {items.map(({ value, label }) => (
                    <Select.Item key={value} value={value} className={styles["option"]}>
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
        <Field.Error className={styles["error"]} match={startTaken}>
          {duration} minutes do not fit at {startTaken ? formatTime(Number(start)) : ""}. Pick
          another time.
        </Field.Error>
      </Field.Root>

      <div className={styles["formActions"]}>
        <button type="button" className={styles["button"]} onClick={closeEditor}>
          Cancel
        </button>
        <button type="submit" className={styles["primary"]}>
          {task === null ? "Add task" : "Save task"}
        </button>
      </div>
    </form>
  )
}
