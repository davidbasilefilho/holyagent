"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { Slider } from "@base-ui/react/slider"
import { IconChevronDown, IconMinus, IconPlus } from "@tabler/icons-react"
import { type ReactNode, type RefObject, type SubmitEvent, useRef, useState } from "react"

import { CATEGORIES, type CategoryId, DAY_END, DAY_START, STEP } from "./data"
import { clashAt } from "./state"
import { focusBlock, useHost, useTide } from "./store"
import { clock, length } from "./time"

/** How a vision asks for a task's length: a row of choices, a stepper or a slider. */
export type LengthControl = "choices" | "stepper" | "slider"

const LENGTHS = [15, 30, 45, 60, 90, 120]
const LONGEST = 240
const STARTS = Array.from(
  { length: (DAY_END - DAY_START) / STEP },
  (_, index) => DAY_START + index * STEP,
)

function LengthField({
  kind,
  value,
  onChange,
}: {
  readonly kind: LengthControl
  readonly value: number
  readonly onChange: (minutes: number) => void
}) {
  if (kind === "choices")
    return (
      <div className="te-field">
        <span className="te-label" id="te-length">
          Length
        </span>
        <RadioGroup
          className="te-lengths"
          aria-labelledby="te-length"
          value={value}
          onValueChange={onChange}
        >
          {[...new Set([...LENGTHS, value])]
            .toSorted((a, b) => a - b)
            .map((minutes) => (
              <Radio.Root key={minutes} value={minutes} className="te-length">
                {length(minutes)}
              </Radio.Root>
            ))}
        </RadioGroup>
      </div>
    )
  if (kind === "slider")
    return (
      <Slider.Root
        className="te-field te-slider"
        value={value}
        min={STEP}
        max={Math.max(180, value)}
        step={STEP}
        onValueChange={onChange}
      >
        <Slider.Label className="te-label">Length</Slider.Label>
        <Slider.Value className="te-value">{() => length(value)}</Slider.Value>
        <Slider.Control className="te-slide">
          <Slider.Track className="te-track">
            <Slider.Indicator className="te-fill" />
            <Slider.Thumb className="te-thumb" getAriaValueText={() => length(value)} />
          </Slider.Track>
        </Slider.Control>
      </Slider.Root>
    )
  return (
    <Field.Root className="te-field">
      <Field.Label className="te-label">Length in minutes</Field.Label>
      <NumberField.Root
        value={value}
        min={STEP}
        max={LONGEST}
        step={STEP}
        onValueChange={(next) => {
          if (next !== null) onChange(Math.max(STEP, Math.round(next / STEP) * STEP))
        }}
      >
        <NumberField.Group className="te-stepper">
          <NumberField.Decrement className="te-step" aria-label="15 minutes less">
            <IconMinus aria-hidden="true" size={18} />
          </NumberField.Decrement>
          <NumberField.Input className="te-number" />
          <NumberField.Increment className="te-step" aria-label="15 minutes more">
            <IconPlus aria-hidden="true" size={18} />
          </NumberField.Increment>
        </NumberField.Group>
      </NumberField.Root>
    </Field.Root>
  )
}

function EditorForm({
  lengthControl,
  mark,
  titleRef,
  onSaved,
}: {
  readonly lengthControl: LengthControl
  readonly mark: (category: CategoryId) => ReactNode
  readonly titleRef: RefObject<HTMLInputElement | null>
  readonly onSaved: (id: string) => void
}) {
  const tide = useTide()
  const host = useHost()
  const task = tide.taskOf(tide.editor.id)
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<CategoryId>(task?.category ?? "deep")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  const [start, setStart] = useState<number | null>(task?.start ?? null)
  const [tried, setTried] = useState(false)
  const startRef = useRef<HTMLButtonElement>(null)

  const id = task?.id ?? null
  const clash = start === null ? undefined : clashAt(tide.tasks, id, start, minutes)
  const late = start !== null && start + minutes > DAY_END
  const startError =
    clash !== undefined
      ? `Runs into “${clash.title}”. Choose another start or a shorter length.`
      : late
        ? "Runs past midnight. Choose an earlier start."
        : null
  const noTitle = title.trim() === ""

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setTried(true)
    if (noTitle) return titleRef.current?.focus()
    if (startError !== null) return startRef.current?.focus()
    const saved = tide.save(id, { title: title.trim(), category, minutes, start })
    onSaved(saved)
  }

  return (
    <form className="te-form" onSubmit={submit} noValidate>
      <Field.Root className="te-field" invalid={tried && noTitle}>
        <Field.Label className="te-label">Name</Field.Label>
        <Field.Control
          ref={titleRef}
          className="te-input"
          value={title}
          maxLength={80}
          autoComplete="off"
          onValueChange={setTitle}
        />
        <Field.Error className="te-error" match={tried && noTitle}>
          Give the task a name, such as “Water the plants”.
        </Field.Error>
      </Field.Root>

      <div className="te-field">
        <span className="te-label" id="te-category">
          Category
        </span>
        <RadioGroup
          className="te-categories"
          aria-labelledby="te-category"
          value={category}
          onValueChange={setCategory}
        >
          {CATEGORIES.map((option) => (
            <Radio.Root
              key={option.id}
              value={option.id}
              className="te-category"
              data-category={option.id}
            >
              {mark(option.id)}
              {option.name}
            </Radio.Root>
          ))}
        </RadioGroup>
      </div>

      <LengthField kind={lengthControl} value={minutes} onChange={setMinutes} />

      <Field.Root className="te-field" invalid={startError !== null}>
        <Select.Root
          value={start}
          onValueChange={setStart}
          items={[
            { value: null, label: "Not scheduled" },
            ...STARTS.map((value) => ({ value, label: clock(value) })),
          ]}
        >
          <Select.Label className="te-label">Start</Select.Label>
          <Select.Trigger ref={startRef} className="te-input te-select">
            <Select.Value />
            <Select.Icon className="te-select-icon">
              <IconChevronDown aria-hidden="true" size={18} />
            </Select.Icon>
          </Select.Trigger>
          <Select.Portal container={host}>
            <Select.Positioner
              className="tide-positioner"
              alignItemWithTrigger={false}
              sideOffset={6}
            >
              <Select.Popup className="tide-menu te-options">
                <Select.List>
                  <Select.Item className="tide-item" value={null}>
                    <Select.ItemText>Not scheduled</Select.ItemText>
                  </Select.Item>
                  {STARTS.map((value) => {
                    const taken = clashAt(tide.tasks, id, value, minutes)
                    return (
                      <Select.Item
                        key={value}
                        className="tide-item"
                        value={value}
                        disabled={taken !== undefined || value + minutes > DAY_END}
                      >
                        <Select.ItemText>{clock(value)}</Select.ItemText>
                      </Select.Item>
                    )
                  })}
                </Select.List>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
        {startError !== null && (
          <p className="te-error" role="alert">
            {startError}
          </p>
        )}
      </Field.Root>

      <div className="te-actions">
        <Dialog.Close className="te-button">Cancel</Dialog.Close>
        <button type="submit" className="te-button te-primary">
          {task === undefined ? "Add task" : "Save changes"}
        </button>
      </div>
    </form>
  )
}

/** The dialog a task is added and edited in. Each vision styles it through its `te-` classes. */
export function TaskEditor({
  lengthControl,
  mark,
}: {
  readonly lengthControl: LengthControl
  readonly mark: (category: CategoryId) => ReactNode
}) {
  const tide = useTide()
  const host = useHost()
  const titleRef = useRef<HTMLInputElement>(null)
  const saved = useRef<string | null>(null)
  const { editor } = tide

  return (
    <Dialog.Root
      open={editor.open}
      onOpenChange={(open) => {
        if (!open) tide.closeEditor()
      }}
    >
      <Dialog.Portal container={host}>
        <Dialog.Backdrop className="tide-backdrop" />
        <Dialog.Popup
          className="te-dialog"
          initialFocus={titleRef}
          finalFocus={() => {
            const id = saved.current ?? tide.editor.id
            saved.current = null
            if (id === null) return true
            focusBlock(id)
            return false
          }}
        >
          <Dialog.Title className="te-title">
            {editor.id === null ? "Add a task" : "Edit task"}
          </Dialog.Title>
          <EditorForm
            key={editor.round}
            lengthControl={lengthControl}
            mark={mark}
            titleRef={titleRef}
            onSaved={(id) => {
              saved.current = id
              tide.closeEditor()
            }}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
