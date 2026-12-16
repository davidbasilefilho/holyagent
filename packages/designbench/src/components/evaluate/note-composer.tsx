/** @jsxImportSource react */
import { IconPlus, IconX } from "@tabler/icons-react"
import { useForm } from "@tanstack/react-form"
import { Activity, useRef } from "react"

import type { Reply } from "../../shared/evaluation.ts"
import { Button } from "../ui/button.tsx"

/** What the form hands over: the trimmed text of each field. */
export interface NoteDraft {
  readonly element: string
  readonly note: string
  readonly pattern: string
  readonly selector: string
}

/** A pattern tag and how many notes already carry it, across visions and runs of the round. */
export interface PatternCount {
  readonly pattern: string
  readonly count: number
}

const PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/

/** Turns what was typed into the tag it names: lower case, words joined by hyphens. */
const toPattern = (typed: string): string => typed.trim().toLowerCase().replaceAll(/\s+/g, "-")

const FIELD =
  "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm placeholder:text-ink-2 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-fail"

/** The text a note replies to, as a short line. */
const replyText = (about: Reply): string => {
  if (about.quote !== undefined) return `the judge's words: "${about.quote}"`
  if (about.noteId !== undefined) return `the judge's point ${about.noteId}`
  return "the judge's line on this criterion"
}

/**
 * Writes a note about the selected element: what it is, what is wrong or right with it, an optional
 * pattern tag that is counted across visions and runs, and an optional selector. Errors sit beside
 * their field and focus moves to the first one.
 */
export function NoteComposer({
  disabled,
  about,
  onClearAbout,
  hint,
  patterns,
  onSubmit,
}: {
  readonly disabled: boolean
  readonly about: Reply | undefined
  readonly onClearAbout: () => void
  /** A starting name for the element, such as the judge point being answered. */
  readonly hint: string
  readonly patterns: ReadonlyArray<PatternCount>
  readonly onSubmit: (draft: NoteDraft) => void
}) {
  const formRef = useRef<HTMLFormElement | null>(null)
  const form = useForm({
    defaultValues: { element: "", note: "", pattern: "", selector: "" },
    onSubmit: ({ value, formApi }) => {
      onSubmit({
        element: value.element.trim(),
        note: value.note.trim(),
        pattern: toPattern(value.pattern),
        selector: value.selector.trim(),
      })
      formApi.reset()
    },
    onSubmitInvalid: () => {
      formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus()
    },
  })

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        event.stopPropagation()
        void form.handleSubmit()
      }}
      className="flex flex-col gap-4">
      <Activity mode={about === undefined ? "hidden" : "visible"}>
        <div className="flex items-start justify-between gap-3 rounded-lg bg-surface-2 p-3 text-sm">
          <p>Replying to {about === undefined ? "" : replyText(about)}.</p>
          <Button
            variant="ghost"
            size="sm"
            className="-my-1 shrink-0"
            onClick={onClearAbout}
            aria-label="Stop replying">
            <IconX aria-hidden size={16} />
          </Button>
        </div>
      </Activity>

      <form.Field
        name="element"
        validators={{
          onSubmit: ({ value }) =>
            value.trim() === "" ? "Name the element this note is about." : undefined,
        }}>
        {(field) => (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="note-element" className="text-sm font-medium">
              Element
            </label>
            <input
              id="note-element"
              name="element"
              autoComplete="off"
              disabled={disabled}
              placeholder={hint === "" ? "The header clock" : hint}
              value={field.state.value}
              onChange={(event) => field.handleChange(event.target.value)}
              onBlur={field.handleBlur}
              aria-invalid={field.state.meta.errors.length > 0}
              aria-describedby={
                field.state.meta.errors.length > 0 ? "note-element-error" : undefined
              }
              className={FIELD}
            />
            <p id="note-element-error" role="alert" className="text-sm text-fail empty:hidden">
              {field.state.meta.errors.join(" ")}
            </p>
          </div>
        )}
      </form.Field>

      <form.Field
        name="note"
        validators={{
          onSubmit: ({ value }) =>
            value.trim() === "" ? "Say what you see, and what it should be." : undefined,
        }}>
        {(field) => (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="note-text" className="text-sm font-medium">
              Note
            </label>
            <textarea
              id="note-text"
              name="note"
              rows={4}
              disabled={disabled}
              placeholder="At 375 px the badge covers the 12. It should sit clear of the numerals."
              value={field.state.value}
              onChange={(event) => field.handleChange(event.target.value)}
              onBlur={field.handleBlur}
              aria-invalid={field.state.meta.errors.length > 0}
              aria-describedby={field.state.meta.errors.length > 0 ? "note-text-error" : undefined}
              className={FIELD}
            />
            <p id="note-text-error" role="alert" className="text-sm text-fail empty:hidden">
              {field.state.meta.errors.join(" ")}
            </p>
          </div>
        )}
      </form.Field>

      <form.Field
        name="pattern"
        validators={{
          onSubmit: ({ value }) =>
            value.trim() === "" || PATTERN.test(toPattern(value))
              ? undefined
              : "Use letters, digits and hyphens, such as card-grid.",
        }}>
        {(field) => (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="note-pattern" className="text-sm font-medium">
              Pattern <span className="font-normal text-ink-2">(optional)</span>
            </label>
            <input
              id="note-pattern"
              name="pattern"
              autoComplete="off"
              disabled={disabled}
              placeholder="card-grid"
              value={field.state.value}
              onChange={(event) => field.handleChange(event.target.value)}
              onBlur={field.handleBlur}
              aria-invalid={field.state.meta.errors.length > 0}
              aria-describedby={
                field.state.meta.errors.length > 0 ? "note-pattern-error" : "note-pattern-help"
              }
              className={FIELD}
            />
            <p id="note-pattern-error" role="alert" className="text-sm text-fail empty:hidden">
              {field.state.meta.errors.join(" ")}
            </p>
            <p id="note-pattern-help" className="text-xs text-ink-2">
              A short name for a habit that repeats across designs, so it can be counted.
            </p>
            <Activity mode={patterns.length > 0 ? "visible" : "hidden"}>
              <ul aria-label="Patterns already named" className="flex flex-wrap gap-2">
                {patterns.map((entry) => (
                  <li key={entry.pattern}>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => field.handleChange(entry.pattern)}
                      className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full border border-line px-3 text-sm hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50">
                      {entry.pattern}
                      <span className="text-ink-2">{entry.count}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Activity>
          </div>
        )}
      </form.Field>

      <form.Field name="selector">
        {(field) => (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="note-selector" className="text-sm font-medium">
              Selector <span className="font-normal text-ink-2">(optional)</span>
            </label>
            <input
              id="note-selector"
              name="selector"
              autoComplete="off"
              spellCheck={false}
              disabled={disabled}
              placeholder="header .clock"
              value={field.state.value}
              onChange={(event) => field.handleChange(event.target.value)}
              onBlur={field.handleBlur}
              className={`${FIELD} font-mono`}
            />
          </div>
        )}
      </form.Field>

      <Button type="submit" variant="solid" disabled={disabled} className="self-start">
        <IconPlus aria-hidden size={18} />
        Add note
      </Button>
    </form>
  )
}
