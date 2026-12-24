"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Fieldset } from "@base-ui/react/fieldset"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconChevronDown, IconMinus, IconPlus } from "@tabler/icons-react"
import { type ReactNode, type SubmitEvent, useRef, useState } from "react"

import { CATEGORIES, CATEGORY_NAMES, type Category } from "./data"
import { visible } from "./motion"
import { freeStarts } from "./schedule"
import { clock, STEP } from "./time"
import type { Tide } from "./use-tide"

import css from "./shared.module.css"

const LONGEST = 240

interface FormProps {
  readonly tide: Tide
  readonly theme: string | undefined
  readonly mark: (category: Category) => ReactNode
  /** Drawn beside the length, for a vision that shows how large the task will be. */
  readonly size?: ((category: Category, minutes: number) => ReactNode) | undefined
}

function Form({ tide, theme, mark, size }: FormProps) {
  const { editor, tasks } = tide
  const task = editor.mode === "edit" ? editor.task : null
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<Category>(task?.category ?? "work")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  const [start, setStart] = useState(editor.mode === "edit" ? editor.task.start : editor.start)
  const [tried, setTried] = useState(false)
  const titleInput = useRef<HTMLInputElement | null>(null)
  const startTrigger = useRef<HTMLButtonElement | null>(null)

  const starts = freeStarts(tasks, task?.id ?? null, minutes)
  const nameless = title.trim() === ""
  const taken = start !== null && !starts.includes(start)
  const items = [
    { value: null, label: "Not scheduled" },
    ...(taken ? [{ value: start, label: clock(start) }] : []),
    ...starts.map((value) => ({ value, label: clock(value) })),
  ]

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (nameless || taken) {
      setTried(true)
      if (nameless) titleInput.current?.focus()
      else startTrigger.current?.focus()
      return
    }
    const fields = { title: title.trim(), category, minutes, start }
    tide.setEditing(false)
    if (task === null) tide.add(fields)
    else tide.edit(task.id, fields)
  }

  return (
    <form onSubmit={submit} className={css.form} noValidate>
      <Field.Root className={css.field} invalid={tried && nameless}>
        <Field.Label className={css.label}>What needs doing?</Field.Label>
        <Field.Control
          ref={titleInput}
          className={css.input}
          value={title}
          onValueChange={setTitle}
          maxLength={60}
          autoComplete="off"
          enterKeyHint="done"
          required
        />
        <Field.Error className={css.error} match={tried && nameless}>
          Give the task a name.
        </Field.Error>
      </Field.Root>

      <Fieldset.Root
        className={css.field}
        render={
          <RadioGroup value={category} onValueChange={(value: Category) => setCategory(value)} />
        }
      >
        <Fieldset.Legend className={css.label}>Category</Fieldset.Legend>
        <div className={css.chips}>
          {CATEGORIES.map((name) => (
            <label key={name} className={css.chip} data-category={name}>
              <Radio.Root value={name} className={css.radio} />
              {mark(name)}
              {CATEGORY_NAMES[name]}
            </label>
          ))}
        </div>
      </Fieldset.Root>

      <div className={css.pair}>
        <Field.Root className={css.field}>
          <NumberField.Root
            className={css.field}
            value={minutes}
            onValueChange={(value) => setMinutes(value ?? STEP)}
            min={STEP}
            max={LONGEST}
            step={STEP}
            snapOnStep
            onValueCommitted={(value) =>
              setMinutes(
                Math.min(LONGEST, Math.max(STEP, Math.round((value ?? STEP) / STEP) * STEP)),
              )
            }
          >
            <Field.Label className={css.label}>Minutes</Field.Label>
            <NumberField.Group className={css.stepper}>
              <NumberField.Decrement className={css.stepButton} aria-label="15 minutes shorter">
                <IconMinus aria-hidden size={18} />
              </NumberField.Decrement>
              <NumberField.Input className={css.stepInput} />
              <NumberField.Increment className={css.stepButton} aria-label="15 minutes longer">
                <IconPlus aria-hidden size={18} />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>

        <Field.Root className={css.field} invalid={taken}>
          <Select.Root items={items} value={start} onValueChange={(value) => setStart(value)}>
            <Select.Label className={css.label}>Starts at</Select.Label>
            <Select.Trigger ref={startTrigger} className={css.select}>
              <Select.Value />
              <Select.Icon className={css.selectIcon}>
                <IconChevronDown aria-hidden size={18} />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner
                className={`${css.selectPositioner} ${theme}`}
                sideOffset={6}
                alignItemWithTrigger={false}
              >
                <Select.Popup className={css.selectPopup}>
                  <Select.List className={css.selectList}>
                    {items.map((item) => (
                      <Select.Item
                        key={item.label}
                        value={item.value}
                        disabled={taken && item.value === start}
                        className={css.selectItem}
                      >
                        <Select.ItemText>{item.label}</Select.ItemText>
                        <Select.ItemIndicator>
                          <IconCheck aria-hidden size={16} />
                        </Select.ItemIndicator>
                      </Select.Item>
                    ))}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
          <Field.Error className={css.error} match={taken}>
            Another task is in the way. Pick a free time.
          </Field.Error>
        </Field.Root>
        {size?.(category, minutes)}
      </div>

      <div className={css.formActions}>
        <Dialog.Close className={css.secondary}>Cancel</Dialog.Close>
        <button type="submit" className={css.primary}>
          {task === null ? "Add task" : "Save changes"}
        </button>
      </div>
    </form>
  )
}

/** The dialog that adds or edits a task. `theme` carries a vision's fonts, colors and shapes. */
export function TaskDialog(props: FormProps) {
  const { tide, theme } = props
  const { editor } = tide
  const popup = useRef<HTMLDivElement | null>(null)
  return (
    <Dialog.Root open={tide.editing} onOpenChange={tide.setEditing}>
      <Dialog.Portal>
        <Dialog.Backdrop className={`${css.backdrop} ${theme}`} />
        <Dialog.Viewport className={`${css.viewport} ${theme}`}>
          <Dialog.Popup
            ref={popup}
            className={css.dialog}
            initialFocus={() => popup.current?.querySelector("input") ?? true}
            finalFocus={() =>
              editor.mode === "edit" ? (visible(`[data-item="${editor.task.id}"]`) ?? true) : true
            }
          >
            <Dialog.Title className={css.dialogTitle}>
              {editor.mode === "add" ? "New task" : "Edit task"}
            </Dialog.Title>
            <Form {...props} />
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
