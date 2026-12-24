"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Fieldset } from "@base-ui/react/fieldset"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Toast } from "@base-ui/react/toast"
import { IconX } from "@tabler/icons-react"
import {
  type MouseEvent,
  type ReactNode,
  type RefObject,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"

import { CATEGORY_IDS, type CategoryId, type Task, type TaskDraft } from "./data"
import type { Placing } from "./placing"
import type { Tide } from "./store"
import { snap, span } from "./time"

/** The class names a vision gives to the shared parts, from its CSS module. */
export type Styles = Readonly<Record<string, string>>

const never = () => () => undefined

/**
 * The root of a vision. The day is read from the browser's clock, so the exported page holds only
 * a calm start screen, and the vision opens once it runs in the browser.
 */
export const TideRoot = ({
  className,
  children,
}: {
  readonly className: string | undefined
  readonly children: ReactNode
}) => {
  const isReady = useSyncExternalStore(
    never,
    () => true,
    () => false,
  )
  if (isReady) return <Toast.Provider limit={1}>{children}</Toast.Provider>
  return (
    <main className={className} aria-busy="true">
      <h1 className="sr-only">Tide is opening your day</h1>
    </main>
  )
}

/** Says what changed to a screen reader; each change is also visible on the page. */
export const Announcer = ({ tide }: { readonly tide: Tide }) => (
  <>
    <output className="sr-only">{tide.message}</output>
    <output className="sr-only">{tide.timeUp}</output>
  </>
)

/** The one message on screen, such as a removal with its Undo. */
export const Toasts = ({ styles }: { readonly styles: Styles }) => {
  const { toasts } = Toast.useToastManager()
  return (
    <Toast.Portal>
      <Toast.Viewport className={styles["toasts"]}>
        {toasts.map((toast) => (
          <Toast.Root key={toast.id} toast={toast} className={styles["toast"]}>
            <Toast.Content className={styles["toastContent"]}>
              <Toast.Title className={styles["toastTitle"]} render={<p />} />
              {toast.actionProps === undefined ? null : (
                <Toast.Action className={styles["toastAction"]} />
              )}
              <Toast.Close className={styles["toastClose"]} aria-label="Dismiss">
                <IconX aria-hidden="true" size={16} />
              </Toast.Close>
            </Toast.Content>
          </Toast.Root>
        ))}
      </Toast.Viewport>
    </Toast.Portal>
  )
}

/**
 * The controls of a task that is being placed without a drag: where it would land, a step earlier
 * or later, and setting it down or giving up. It lies over the page, so nothing moves beneath it.
 */
export const PlacingBar = ({
  placing,
  styles,
}: {
  readonly placing: Placing
  readonly styles: Styles
}) => {
  const { task, start, blocker } = placing
  if (task === undefined) return null
  return (
    <fieldset className={styles["placing"]}>
      <legend className="sr-only">Placing {task.title}</legend>
      <p className={styles["placingText"]}>
        <strong>{task.title}</strong>
        <span>
          {blocker === undefined ? span(start, task.minutes) : `Overlaps ${blocker.title}`}
        </span>
      </p>
      <div className={styles["placingButtons"]}>
        <button type="button" className={styles["quiet"]} onClick={() => placing.step(-1)}>
          Earlier
        </button>
        <button type="button" className={styles["quiet"]} onClick={() => placing.step(1)}>
          Later
        </button>
        <button type="button" className={styles["quiet"]} onClick={placing.cancel}>
          Cancel
        </button>
        <button type="button" className={styles["primary"]} onClick={placing.place}>
          Place here
        </button>
      </div>
    </fieldset>
  )
}

/**
 * Covers the timeline while a task is being placed, so a press on it moves the preview there. The
 * preview's arrow keys do the same, so the keyboard and a screen reader pass this by.
 */
export const PlacingSurface = ({
  placing,
  className,
  minuteAt,
}: {
  readonly placing: Placing
  readonly className: string | undefined
  readonly minuteAt: (event: MouseEvent) => number
}) =>
  placing.task === undefined ? null : (
    <button
      type="button"
      className={className}
      tabIndex={-1}
      aria-hidden="true"
      onClick={(event) => placing.moveTo(snap(minuteAt(event)))}
    />
  )

/** What the task dialog is open for: a new task, or changes to one. */
export type Editing = Task | "new"

/** Whether the task dialog is open, and what for; what for outlasts it while it fades out. */
export const useEditor = () => {
  const [state, setState] = useState<{ isOpen: boolean; editing: Editing; round: number }>({
    isOpen: false,
    editing: "new",
    round: 0,
  })
  return {
    ...state,
    setIsOpen: (isOpen: boolean) => setState({ ...state, isOpen }),
    open: (editing: Editing) => setState({ isOpen: true, editing, round: state.round + 1 }),
  }
}

interface TaskDialogProps {
  readonly editor: ReturnType<typeof useEditor>
  readonly styles: Styles
  readonly onSave: (editing: Editing, draft: TaskDraft) => void
  /** The heading and the button of the dialog for a new task, such as `Add pebble`. */
  readonly addLabel: string
  readonly placeholder: string
  /** The control that sets how long the task takes, in this vision's own form. */
  readonly renderMinutes: (minutes: number, setMinutes: (minutes: number) => void) => ReactNode
  /** A category as this vision shows it. */
  readonly renderCategory: (category: CategoryId) => ReactNode
}

/** The dialog that adds or edits a task. Its look and its length control belong to the vision. */
export const TaskDialog = ({ editor, styles, addLabel, ...form }: TaskDialogProps) => {
  const title = useRef<HTMLInputElement>(null)
  const isNew = editor.editing === "new"
  return (
    <Dialog.Root open={editor.isOpen} onOpenChange={editor.setIsOpen}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles["backdrop"]} />
        <Dialog.Viewport className={styles["dialogViewport"]}>
          <Dialog.Popup className={styles["dialog"]} initialFocus={title}>
            <Dialog.Title className={styles["dialogTitle"]}>
              {isNew ? addLabel : "Edit task"}
            </Dialog.Title>
            <TaskForm
              {...form}
              key={editor.round}
              editing={editor.editing}
              styles={styles}
              submitLabel={isNew ? addLabel : "Save changes"}
              titleRef={title}
              onDone={() => editor.setIsOpen(false)}
            />
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

interface TaskFormProps extends Omit<TaskDialogProps, "editor" | "addLabel"> {
  readonly editing: Editing
  readonly submitLabel: string
  readonly titleRef: RefObject<HTMLInputElement | null>
  readonly onDone: () => void
}

const TaskForm = ({
  editing,
  styles,
  submitLabel,
  titleRef,
  placeholder,
  onSave,
  onDone,
  renderMinutes,
  renderCategory,
}: TaskFormProps) => {
  const [draft, setDraft] = useState<TaskDraft>(
    editing === "new" ? { title: "", category: "deep", minutes: 45 } : editing,
  )
  const [isMissing, setIsMissing] = useState(false)
  return (
    <form
      className={styles["form"]}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        const title = draft.title.trim()
        if (title === "") {
          setIsMissing(true)
          titleRef.current?.focus()
          return
        }
        onSave(editing, { title, category: draft.category, minutes: draft.minutes })
        onDone()
      }}
    >
      <Field.Root className={styles["field"]} invalid={isMissing}>
        <Field.Label className={styles["label"]}>Task</Field.Label>
        <Field.Control
          ref={titleRef}
          className={styles["input"]}
          value={draft.title}
          maxLength={80}
          autoComplete="off"
          placeholder={placeholder}
          onValueChange={(title) => {
            setDraft({ ...draft, title })
            if (title.trim() !== "") setIsMissing(false)
          }}
        />
        <Field.Error className={styles["error"]} match={isMissing}>
          Give the task a name to save it.
        </Field.Error>
      </Field.Root>
      {renderMinutes(draft.minutes, (minutes) => setDraft({ ...draft, minutes }))}
      <Fieldset.Root
        className={styles["field"]}
        render={
          <RadioGroup
            value={draft.category}
            onValueChange={(category) => setDraft({ ...draft, category })}
          />
        }
      >
        <Fieldset.Legend className={styles["label"]}>Kind</Fieldset.Legend>
        <div className={styles["categories"]}>
          {CATEGORY_IDS.map((category) => (
            <label key={category} className={styles["category"]}>
              <Radio.Root value={category} className={styles["radio"]}>
                <Radio.Indicator className={styles["radioDot"]} />
              </Radio.Root>
              {renderCategory(category)}
            </label>
          ))}
        </div>
      </Fieldset.Root>
      <div className={styles["dialogActions"]}>
        <Dialog.Close className={styles["quiet"]}>Cancel</Dialog.Close>
        <button type="submit" className={styles["primary"]}>
          {submitLabel}
        </button>
      </div>
    </form>
  )
}
