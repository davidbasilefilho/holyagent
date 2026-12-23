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

import { CATEGORIES, type CategoryId } from "./data"
import { conflictAt, type Editor, freeStarts, type Planner } from "./planner"
import { clock, duration, LONGEST, SLOT } from "./time"

/** The class names a vision gives the parts of the form; the form itself has no looks. */
export interface EditorStyles {
  readonly [part: string]: string
}

interface Look {
  readonly styles: EditorStyles
  /** The mark a vision tells categories apart with. */
  readonly mark: (category: CategoryId) => ReactNode
  /** A picture of how big a task of this length is, in the vision's own terms. */
  readonly size?: (minutes: number, category: CategoryId) => ReactNode
}

/** The dialog that adds a task or edits one. */
export function TaskEditor({ planner, ...look }: Look & { readonly planner: Planner }) {
  const { editor } = planner
  const { styles } = look
  return (
    <Dialog.Root open={editor.open} onOpenChange={(open) => !open && planner.closeEditor()}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles["editorBackdrop"]} />
        <Dialog.Popup className={styles["editor"]}>
          <Dialog.Title className={styles["editorTitle"]}>
            {editor.id === null ? "Add a task" : "Edit the task"}
          </Dialog.Title>
          <EditorForm key={editor.key} planner={planner} editor={editor} {...look} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

const quarter = (minutes: number) =>
  Math.min(LONGEST, Math.max(SLOT, Math.round(minutes / SLOT) * SLOT))

function EditorForm({
  planner,
  editor,
  styles,
  mark,
  size,
}: Look & { readonly planner: Planner; readonly editor: Editor }) {
  const task = planner.get(editor.id)
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<CategoryId>(task?.category ?? "deep")
  const [minutes, setMinutes] = useState<number | null>(task?.minutes ?? 30)
  const [start, setStart] = useState(task?.start ?? null)
  const [tried, setTried] = useState(false)
  const titleInput = useRef<HTMLInputElement>(null)
  const startTrigger = useRef<HTMLButtonElement>(null)

  const length = quarter(minutes ?? SLOT)
  const free = freeStarts(planner.tasks, editor.id, length)
  const conflict = start === null ? undefined : conflictAt(planner.tasks, editor.id, start, length)
  const tooLate = start !== null && !free.includes(start) && conflict === undefined
  const titleError = tried && title.trim() === "" ? "Give the task a name." : null
  const startError =
    start === null || (conflict === undefined && !tooLate)
      ? null
      : conflict === undefined
        ? `${duration(length)} from ${clock(start)} runs past midnight. Choose an earlier time.`
        : `“${conflict.title}” is in the way at ${clock(start)}. Choose a free time.`
  const items = [
    { value: null, label: "Not yet" },
    ...[...new Set([...(start === null ? [] : [start]), ...free])]
      .toSorted((left, right) => left - right)
      .map((value) => ({ value, label: clock(value) })),
  ]

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setTried(true)
    if (title.trim() === "") titleInput.current?.focus()
    else if (startError !== null) startTrigger.current?.focus()
    else planner.save(editor.id, { title: title.trim(), category, minutes: length, start })
  }

  return (
    <form className={styles["form"]} onSubmit={submit} noValidate>
      <Field.Root className={styles["field"]} invalid={titleError !== null}>
        <Field.Label className={styles["label"]}>Task</Field.Label>
        <Field.Control
          ref={titleInput}
          className={styles["input"]}
          value={title}
          onValueChange={setTitle}
          maxLength={80}
          autoComplete="off"
        />
        <Field.Error match={titleError !== null} className={styles["error"]}>
          {titleError}
        </Field.Error>
      </Field.Root>

      <Fieldset.Root
        className={styles["field"]}
        render={
          <RadioGroup
            value={category}
            onValueChange={(value) => setCategory(value as CategoryId)}
          />
        }
      >
        <Fieldset.Legend className={styles["label"]}>Category</Fieldset.Legend>
        <div className={styles["choices"]}>
          {CATEGORIES.map(({ id, name }) => (
            <label key={id} className={styles["choice"]} data-category={id}>
              <Radio.Root value={id} className={styles["radio"]} />
              {mark(id)}
              <span>{name}</span>
            </label>
          ))}
        </div>
      </Fieldset.Root>

      <div className={styles["pair"]}>
        <Field.Root className={styles["field"]}>
          <Field.Label className={styles["label"]}>Minutes</Field.Label>
          <NumberField.Root
            value={minutes}
            onValueChange={setMinutes}
            onValueCommitted={(value) => setMinutes(quarter(value ?? SLOT))}
            min={SLOT}
            max={LONGEST}
            step={SLOT}
            largeStep={60}
            snapOnStep
          >
            <NumberField.Group className={styles["stepper"]}>
              <NumberField.Decrement className={styles["step"]} aria-label="Shorter">
                <IconMinus size={16} aria-hidden="true" />
              </NumberField.Decrement>
              <NumberField.Input className={styles["number"]} />
              <NumberField.Increment className={styles["step"]} aria-label="Longer">
                <IconPlus size={16} aria-hidden="true" />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>

        <Field.Root className={styles["field"]} invalid={startError !== null}>
          <Field.Label className={styles["label"]} nativeLabel={false} render={<div />}>
            Starts at
          </Field.Label>
          <Select.Root items={items} value={start} onValueChange={setStart}>
            <Select.Trigger ref={startTrigger} className={styles["select"]}>
              <Select.Value />
              <Select.Icon className={styles["selectIcon"]}>
                <IconChevronDown size={16} aria-hidden="true" />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner
                className={styles["selectLayer"]}
                sideOffset={6}
                alignItemWithTrigger={false}
              >
                <Select.Popup className={styles["selectPopup"]}>
                  <Select.List className={styles["selectList"]}>
                    {items.map(({ value, label }) => (
                      <Select.Item key={label} value={value} className={styles["option"]}>
                        <Select.ItemText>{label}</Select.ItemText>
                        <Select.ItemIndicator>
                          <IconCheck size={14} aria-hidden="true" />
                        </Select.ItemIndicator>
                      </Select.Item>
                    ))}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
          <Field.Error match={startError !== null} className={styles["error"]}>
            {startError}
          </Field.Error>
        </Field.Root>
      </div>

      {size === undefined ? null : (
        <div className={styles["size"]} aria-hidden="true">
          {size(length, category)}
        </div>
      )}

      <div className={styles["formActions"]}>
        <Dialog.Close className={styles["quiet"]}>Cancel</Dialog.Close>
        <button type="submit" className={styles["primary"]}>
          {editor.id === null ? "Add task" : "Save changes"}
        </button>
      </div>
    </form>
  )
}
