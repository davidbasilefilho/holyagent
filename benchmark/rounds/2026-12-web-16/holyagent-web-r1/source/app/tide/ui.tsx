"use client"

import { Button } from "@base-ui/react/button"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Fieldset } from "@base-ui/react/fieldset"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { Toast } from "@base-ui/react/toast"
import {
  IconArrowBackUp,
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconMinus,
  IconPlus,
  IconX,
} from "@tabler/icons-react"
import { type ReactNode, useRef, useState } from "react"

import { useInBrowser } from "./clock"
import {
  CATEGORY_IDS,
  CATEGORY_LABEL,
  type CategoryId,
  DAY_START,
  MAX_MINUTES,
  STEP,
  type Task,
} from "./data"
import { clashText, focusOn, type Placement, taskSelector } from "./placement"
import type { Draft, Planner } from "./planner"
import { clashAt, clockSpan, clockTime, lastStart } from "./time"

import base from "./base.module.css"

/**
 * The parts every vision needs and none designs alike: they bring the behaviour, and each vision
 * passes its own CSS module, whose class names say how they look and where they sit.
 */
export type Looks = Readonly<Record<string, string>>

/** The class names of a vision's module, each joined to the bones the shared parts have. */
export const withBones = (styles: Looks): Looks => {
  const names = new Set([...Object.keys(base), ...Object.keys(styles)])
  return Object.fromEntries(
    [...names].map((name) => [name, `${base[name] ?? ""} ${styles[name] ?? ""}`.trim()]),
  )
}

interface StageProps {
  /** The classes that carry the vision's fonts and colours. */
  readonly theme: string
  readonly looks: Looks
  readonly children: () => ReactNode
}

/** Holds a vision back until the browser can tell the time, since the page is generated ahead. */
export function Stage({ theme, looks, children }: StageProps) {
  const live = useInBrowser()
  if (!live)
    return (
      <main className={`${theme} ${looks["opening"]}`}>
        <h1>Tide</h1>
        <p>Opening your day</p>
      </main>
    )
  return (
    <Toast.Provider timeout={6000} limit={2}>
      {children()}
      <Toast.Portal>
        <Toast.Viewport className={`${theme} ${looks["toasts"]}`}>
          <Toasts looks={looks} />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  )
}

function Toasts({ looks }: { readonly looks: Looks }) {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className={looks["toast"]} swipeDirection="down">
      <Toast.Content className={looks["toastContent"]}>
        <div>
          <Toast.Title render={<p />} className={looks["toastTitle"]} />
          <Toast.Description className={looks["toastText"]} />
        </div>
        {toast.actionProps === undefined ? null : <Toast.Action className={looks["toastAction"]} />}
        <Toast.Close className={looks["iconButton"]} aria-label="Dismiss message">
          <IconX size={16} aria-hidden="true" />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ))
}

/** Says out loud what a change did, for people who do not see it happen. */
export function Spoken({ children }: { readonly children: string }) {
  return (
    <output className="spoken" aria-live="polite">
      {children}
    </output>
  )
}

/** The add and edit form's state: which task it is about, kept while the dialog fades out. */
export const useEditor = () => {
  const [state, setState] = useState<{
    readonly open: boolean
    readonly task: Task | undefined
    readonly round: number
  }>({ open: false, task: undefined, round: 0 })
  return {
    ...state,
    add: () => setState((last) => ({ open: true, task: undefined, round: last.round + 1 })),
    edit: (task: Task) => setState((last) => ({ open: true, task, round: last.round + 1 })),
    close: () => setState((last) => ({ ...last, open: false })),
  }
}

export type Editor = ReturnType<typeof useEditor>

interface TaskDialogProps {
  readonly editor: Editor
  readonly planner: Planner
  readonly theme: string
  readonly looks: Looks
  /** How the vision marks a category: an icon, a square, a shape. */
  readonly mark: (category: CategoryId) => ReactNode
  /** Something that shows the length as the vision does, beside the field. */
  readonly preview?: (draft: Draft) => ReactNode
  /** The words for a task that has no time yet. */
  readonly waiting: string
}

export function TaskDialog({ editor, planner, theme, looks, ...rest }: TaskDialogProps) {
  const saved = useRef<string | null>(null)
  const title = useRef<HTMLInputElement>(null)
  return (
    <Dialog.Root
      open={editor.open}
      onOpenChange={(open) => {
        if (!open) editor.close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className={`${theme} ${looks["backdrop"]}`} />
        <Dialog.Popup
          className={`${theme} ${looks["dialog"]}`}
          initialFocus={title}
          finalFocus={() => {
            const id = saved.current ?? editor.task?.id
            saved.current = null
            if (id === undefined) return true
            focusOn(taskSelector(id))
            return false
          }}
        >
          <div className={looks["dialogHead"]}>
            <Dialog.Title className={looks["dialogTitle"]}>
              {editor.task === undefined ? "Add a task" : "Edit task"}
            </Dialog.Title>
            <Dialog.Close className={looks["iconButton"]} aria-label="Close">
              <IconX size={18} aria-hidden="true" />
            </Dialog.Close>
          </div>
          <TaskForm
            key={editor.round}
            task={editor.task}
            planner={planner}
            theme={theme}
            looks={looks}
            titleRef={title}
            onSaved={(id) => {
              saved.current = id
              editor.close()
            }}
            {...rest}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

interface TaskFormProps extends Omit<TaskDialogProps, "editor"> {
  readonly task: Task | undefined
  readonly titleRef: React.RefObject<HTMLInputElement | null>
  readonly onSaved: (id: string) => void
}

const WAITING = -1

function TaskForm({
  task,
  planner,
  theme,
  looks,
  mark,
  preview,
  waiting,
  titleRef,
  onSaved,
}: TaskFormProps) {
  const [draft, setDraft] = useState<Draft>({
    title: task?.title ?? "",
    category: task?.category ?? "deep",
    minutes: task?.minutes ?? 30,
    start: task?.start ?? null,
  })
  const [tried, setTried] = useState(false)
  const startRef = useRef<HTMLButtonElement>(null)
  const id = task?.id ?? ""
  const change = (next: Partial<Draft>) => setDraft((last) => ({ ...last, ...next }))

  const noTitle = draft.title.trim() === ""
  const clash =
    draft.start === null ? undefined : clashAt(planner.tasks, id, draft.start, draft.minutes)
  const late = draft.start !== null && draft.start > lastStart(draft.minutes)

  const starts = [{ value: WAITING, label: waiting, taken: false }]
  for (let start = DAY_START; start <= lastStart(draft.minutes); start += STEP)
    starts.push({
      value: start,
      label: clockTime(start),
      taken: clashAt(planner.tasks, id, start, draft.minutes) !== undefined,
    })

  const save = () => {
    setTried(true)
    if (noTitle) return titleRef.current?.focus()
    if (clash !== undefined || late) return startRef.current?.focus()
    const clean = { ...draft, title: draft.title.trim() }
    if (task === undefined) return onSaved(planner.add(clean))
    planner.edit(task.id, clean)
    return onSaved(task.id)
  }

  return (
    <form
      className={looks["form"]}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
    >
      <Field.Root className={looks["field"]} invalid={tried && noTitle}>
        <Field.Label className={looks["label"]}>Task</Field.Label>
        <Field.Control
          ref={titleRef}
          className={looks["input"]}
          autoComplete="off"
          maxLength={80}
          value={draft.title}
          onValueChange={(title) => change({ title })}
        />
        {tried && noTitle ? (
          <Field.Error match className={looks["error"]}>
            Give the task a name to save it
          </Field.Error>
        ) : null}
      </Field.Root>

      <Field.Root className={looks["field"]} render={<Fieldset.Root />}>
        <Fieldset.Legend className={looks["label"]}>Category</Fieldset.Legend>
        <RadioGroup
          className={looks["choices"]}
          aria-label="Category"
          value={draft.category}
          onValueChange={(category) => change({ category })}
        >
          {CATEGORY_IDS.map((category) => (
            <Field.Item key={category}>
              <Field.Label className={looks["choice"]} data-category={category}>
                <Radio.Root value={category} className={looks["radio"]}>
                  <Radio.Indicator className={looks["radioDot"]} />
                </Radio.Root>
                {mark(category)}
                {CATEGORY_LABEL[category]}
              </Field.Label>
            </Field.Item>
          ))}
        </RadioGroup>
      </Field.Root>

      <div className={looks["fieldRow"]}>
        <Field.Root className={looks["field"]}>
          <Field.Label className={looks["label"]}>Minutes</Field.Label>
          <NumberField.Root
            min={STEP}
            max={MAX_MINUTES}
            step={STEP}
            smallStep={STEP}
            snapOnStep
            value={draft.minutes}
            onValueChange={(minutes) => {
              if (minutes !== null)
                change({ minutes: Math.max(STEP, Math.round(minutes / STEP) * STEP) })
            }}
          >
            <NumberField.Group className={looks["stepper"]}>
              <NumberField.Decrement className={looks["step"]} aria-label="15 minutes less">
                <IconMinus size={16} aria-hidden="true" />
              </NumberField.Decrement>
              <NumberField.Input className={looks["number"]} />
              <NumberField.Increment className={looks["step"]} aria-label="15 minutes more">
                <IconPlus size={16} aria-hidden="true" />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>

        <Field.Root className={looks["field"]} invalid={clash !== undefined || late}>
          <Field.Label className={looks["label"]} nativeLabel={false} render={<div />}>
            Start
          </Field.Label>
          <Select.Root
            items={starts}
            value={draft.start ?? WAITING}
            onValueChange={(start) =>
              change({ start: start === null || start === WAITING ? null : start })
            }
          >
            <Select.Trigger ref={startRef} className={looks["select"]}>
              <Select.Value>{draft.start === null ? waiting : clockTime(draft.start)}</Select.Value>
              <Select.Icon>
                <IconChevronDown size={16} aria-hidden="true" />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner
                className={`${theme} ${looks["layer"]}`}
                alignItemWithTrigger={false}
                sideOffset={6}
              >
                <Select.Popup className={looks["options"]}>
                  <Select.List className={looks["optionList"]}>
                    {starts.map((start) => (
                      <Select.Item
                        key={start.value}
                        value={start.value}
                        disabled={start.taken}
                        className={looks["option"]}
                      >
                        <Select.ItemText>{start.label}</Select.ItemText>
                        {start.taken ? <span>taken</span> : null}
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
        </Field.Root>
        {preview?.(draft)}
      </div>
      {clash === undefined && !late ? null : (
        <p className={looks["error"]} role="alert">
          {clash === undefined
            ? "That runs past midnight. Pick an earlier start or a shorter length."
            : `${clashText(clash)}. Pick another start or a shorter length.`}
        </p>
      )}

      <div className={looks["formActions"]}>
        <Dialog.Close className={looks["button"]}>Cancel</Dialog.Close>
        <Button type="submit" className={looks["primary"]}>
          {task === undefined ? "Add task" : "Save task"}
        </Button>
      </div>
    </form>
  )
}

/** The controls for placing a task without a pointer; the arrow keys do the same on the preview. */
export function PlaceBar({
  placement,
  looks,
}: {
  readonly placement: Placement
  readonly looks: Looks
}) {
  const { placing } = placement
  if (placing === undefined || placing.via === "pointer") return null
  return (
    <fieldset
      className={looks["placeBar"]}
      aria-label={`Place ${placing.task.title}`}
      data-clash={placing.clash === undefined ? undefined : ""}
    >
      <p className={looks["placeText"]}>
        <strong>{placing.task.title}</strong>
        <span>
          {placing.clash === undefined
            ? clockSpan(placing.start, placing.task.minutes)
            : clashText(placing.clash)}
        </span>
      </p>
      <div className={looks["placeActions"]}>
        <Button
          className={looks["button"]}
          onClick={() => placement.moveTo(placing.start - STEP)}
          disabled={placing.start <= DAY_START}
          focusableWhenDisabled
        >
          <IconChevronLeft size={16} aria-hidden="true" />
          Earlier
        </Button>
        <Button
          className={looks["button"]}
          onClick={() => placement.moveTo(placing.start + STEP)}
          disabled={placing.start >= lastStart(placing.task.minutes)}
          focusableWhenDisabled
        >
          Later
          <IconChevronRight size={16} aria-hidden="true" />
        </Button>
        <Button className={looks["button"]} onClick={placement.cancel}>
          <IconArrowBackUp size={16} aria-hidden="true" />
          Cancel
        </Button>
        <Button
          className={looks["primary"]}
          onClick={placement.commit}
          disabled={placing.clash !== undefined}
          focusableWhenDisabled
        >
          <IconCheck size={16} aria-hidden="true" />
          Put here
        </Button>
      </div>
    </fieldset>
  )
}
