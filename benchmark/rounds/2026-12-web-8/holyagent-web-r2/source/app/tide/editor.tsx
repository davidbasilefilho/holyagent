import { Dialog } from "@base-ui/react/dialog"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { IconMinus, IconPlus, IconX } from "@tabler/icons-react"
import { type ComponentType, type ReactNode, useId, useRef, useState } from "react"

import { CATEGORIES, type Category, CATEGORY_NAME, DAY_END, type Task } from "./data"
import { conflictOf, type Tide } from "./store"
import { clock } from "./time"

/** Which task the editor is open on. The last one stays while the dialog closes. */
export const useEditor = () => {
  const [state, setState] = useState<{
    readonly open: boolean
    readonly run: number
    readonly task: Task | null
  }>({ open: false, run: 0, task: null })
  return {
    ...state,
    add: () => setState((current) => ({ open: true, run: current.run + 1, task: null })),
    edit: (task: Task) => setState((current) => ({ open: true, run: current.run + 1, task })),
    close: () => setState((current) => ({ ...current, open: false })),
  }
}

type Editor = ReturnType<typeof useEditor>

interface TaskEditorProps {
  readonly tide: Tide
  readonly editor: Editor
  /** The vision's class for the dialog and everything in it; the parts carry `data-part`. */
  readonly className: string | undefined
  readonly backdropClassName: string | undefined
  /** The mark that stands for a category in this vision. */
  readonly mark: ComponentType<{ readonly category: Category }>
  readonly onAdded?: (id: string) => void
}

/** The dialog that adds a task or edits one. Each vision styles it through its own class. */
export function TaskEditor(props: TaskEditorProps) {
  const { editor, className, backdropClassName } = props
  const title = useRef<HTMLInputElement>(null)
  return (
    <Dialog.Root open={editor.open} onOpenChange={(open) => (open ? undefined : editor.close())}>
      <Dialog.Portal>
        <Dialog.Backdrop className={backdropClassName} />
        <Dialog.Popup className={className} initialFocus={title}>
          <div data-part="head">
            <Dialog.Title data-part="title">
              {editor.task === null ? "Add a task" : "Edit task"}
            </Dialog.Title>
            <Dialog.Close data-part="close" aria-label="Close without saving">
              <IconX aria-hidden="true" size={20} />
            </Dialog.Close>
          </div>
          <EditorForm key={editor.run} {...props} titleRef={title} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function EditorForm({
  tide,
  editor,
  mark: Mark,
  onAdded,
  titleRef,
}: TaskEditorProps & { readonly titleRef: React.RefObject<HTMLInputElement | null> }) {
  const { task } = editor
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<Category>(task?.category ?? "deep")
  const [duration, setDuration] = useState<number | null>(task?.duration ?? 30)
  const [tried, setTried] = useState(false)
  const id = useId()
  const lengthInput = useRef<HTMLInputElement>(null)

  const conflict =
    task !== null && task.start !== null && duration !== null
      ? conflictOf(tide.tasks, task.id, task.start, duration)
      : undefined
  const titleError = title.trim() === "" ? "Give the task a name." : undefined
  const lengthError =
    duration === null
      ? "Say how long it takes, in minutes."
      : conflict !== undefined
        ? `That runs into ${conflict.title} at ${clock(conflict.start ?? 0)}. Shorten it, or move the task first.`
        : task !== null && task.start !== null && task.start + duration > DAY_END
          ? "That runs past midnight. Shorten it, or move the task first."
          : undefined

  const submit = () => {
    setTried(true)
    if (titleError !== undefined) return titleRef.current?.focus()
    if (lengthError !== undefined || duration === null) return lengthInput.current?.focus()
    const draft = { title: title.trim(), category, duration }
    if (task === null) {
      const added = tide.add(draft)
      onAdded?.(added)
    } else tide.update(task.id, draft)
    editor.close()
  }

  return (
    <form
      noValidate
      data-part="form"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <div data-part="field">
        <label data-part="label" htmlFor={`${id}-title`}>
          Name
        </label>
        <input
          ref={titleRef}
          id={`${id}-title`}
          data-part="input"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          autoComplete="off"
          maxLength={80}
          aria-invalid={tried && titleError !== undefined}
          aria-describedby={`${id}-title-error`}
        />
        <Problem id={`${id}-title-error`}>{tried ? titleError : undefined}</Problem>
      </div>
      <div data-part="field">
        <label data-part="label" htmlFor={`${id}-length`}>
          Length in minutes
        </label>
        <NumberField.Root
          id={`${id}-length`}
          value={duration}
          onValueChange={setDuration}
          min={15}
          max={240}
          step={15}
          smallStep={15}
          largeStep={60}
          snapOnStep
          onValueCommitted={(value) =>
            setDuration(value === null ? null : Math.max(15, Math.round(value / 15) * 15))
          }
        >
          <NumberField.Group data-part="stepper">
            <NumberField.Decrement data-part="step" aria-label="15 minutes less">
              <IconMinus aria-hidden="true" size={18} />
            </NumberField.Decrement>
            <NumberField.Input
              ref={lengthInput}
              data-part="number"
              aria-describedby={`${id}-length-error`}
            />
            <NumberField.Increment data-part="step" aria-label="15 minutes more">
              <IconPlus aria-hidden="true" size={18} />
            </NumberField.Increment>
          </NumberField.Group>
        </NumberField.Root>
        <Problem id={`${id}-length-error`}>
          {tried || conflict !== undefined ? lengthError : undefined}
        </Problem>
      </div>
      <div data-part="field">
        <span data-part="label" id={`${id}-category`}>
          Category
        </span>
        <RadioGroup
          data-part="categories"
          aria-labelledby={`${id}-category`}
          value={category}
          onValueChange={(value) => setCategory(value)}
        >
          {CATEGORIES.map((value) => (
            <label key={value} data-part="category" data-category={value}>
              <Radio.Root value={value} data-part="radio">
                <Radio.Indicator data-part="dot" />
              </Radio.Root>
              <Mark category={value} />
              {CATEGORY_NAME[value]}
            </label>
          ))}
        </RadioGroup>
      </div>
      <div data-part="actions">
        <Dialog.Close data-part="cancel">Cancel</Dialog.Close>
        <button type="submit" data-part="save">
          {task === null ? "Add task" : "Save task"}
        </button>
      </div>
    </form>
  )
}

function Problem({ id, children }: { readonly id: string; readonly children: ReactNode }) {
  return (
    <p id={id} data-part="error" aria-live="polite">
      {children}
    </p>
  )
}
