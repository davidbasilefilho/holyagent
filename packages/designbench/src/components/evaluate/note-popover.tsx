/** @jsxImportSource react */
import {
  IconComponents,
  IconFile,
  IconQuote,
  IconSquareDashed,
  IconTrash,
} from "@tabler/icons-react"
import { useState } from "react"
import type { ReactNode } from "react"

import type { Pick, PickKind } from "../../frame/protocol.ts"
import { cn } from "../../lib/cn.ts"
import type { NoteRow } from "../../shared/evaluation.ts"
import { Button } from "../ui/button.tsx"
import { Popover } from "../ui/popover.tsx"
import type { Anchor } from "../ui/popover.tsx"

/** The icon of what a note is on: a component, a drawn area or the whole page. */
const KIND_ICONS: Readonly<Record<PickKind, typeof IconComponents>> = {
  component: IconComponents,
  area: IconSquareDashed,
  page: IconFile,
}

/** What a saved note is on, from what it stored. */
const kindOfNote = (note: NoteRow): PickKind =>
  note.selector !== undefined ? "component" : note.region !== undefined ? "area" : "page"

/** A note being written: what it is on, and the words of the judge it answers, if any. */
export interface NoteDraft {
  readonly pick: Pick
  readonly quote: string | undefined
}

/** What a note is on and the words it answers, above the note itself. */
function NoteSubject({
  kind,
  element,
  quote,
}: {
  readonly kind: PickKind
  readonly element: string | undefined
  readonly quote: string | undefined
}) {
  const Icon = KIND_ICONS[kind]
  return (
    <>
      <p className="flex min-w-0 items-center gap-2 t-label text-ink">
        <Icon aria-hidden size={16} className="shrink-0 text-accent" />
        <span className="truncate">{element}</span>
      </p>
      <blockquote
        className={cn(
          "flex gap-2 rounded-lg bg-surface-2 px-3 py-2 t-body text-ink-2",
          quote === undefined && "hidden",
        )}>
        <IconQuote aria-hidden size={16} className="mt-1 shrink-0" />
        <span className="line-clamp-3">{quote}</span>
      </blockquote>
    </>
  )
}

/** The field and the actions a note is written with; Ctrl or Cmd with Enter saves. */
function NoteForm({
  subject,
  text,
  onText,
  onSave,
  onClose,
  extra,
}: {
  readonly subject: ReactNode
  readonly text: string
  readonly onText: (text: string) => void
  readonly onSave: (note: string) => void
  readonly onClose: () => void
  /** An action of its own at the start of the row, such as deleting a saved note. */
  readonly extra?: ReactNode
}) {
  const save = () => {
    const note = text.trim()
    if (note !== "") onSave(note)
  }
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}>
      {subject}
      <label className="sr-only" htmlFor="note-text">
        Note
      </label>
      <textarea
        id="note-text"
        autoFocus
        // Saved words are gone on with from their end.
        ref={(field) => field?.setSelectionRange(field.value.length, field.value.length)}
        rows={3}
        value={text}
        onChange={(event) => onText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault()
            save()
          }
        }}
        placeholder="What do you see?"
        className="field-sizing-content min-h-20 w-full resize-none rounded-lg border border-line bg-surface px-3 py-2 t-body text-ink outline-none placeholder:text-ink-3 focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/25"
      />
      <div className="flex items-center justify-end gap-2">
        {extra}
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" size="sm" disabled={text.trim() === ""}>
          Save note
        </Button>
      </div>
    </form>
  )
}

/**
 * The note form, opened where the gesture ended. What the note is on is already filled in from the
 * gesture, so the only thing to write is the note.
 */
export function NotePopover({
  open,
  draft,
  anchor,
  criterion,
  onSave,
  onClose,
}: {
  readonly open: boolean
  /** The note being written; the last one stays while the form folds away. */
  readonly draft: NoteDraft | undefined
  readonly anchor: Anchor | undefined
  readonly criterion: string
  readonly onSave: (note: string) => void
  readonly onClose: () => void
}) {
  const [text, setText] = useState("")
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      {...(anchor === undefined ? {} : { anchor })}
      side="bottom"
      align="start"
      title={`Note on ${criterion}`}
      className="w-[min(24rem,calc(100vw-1.5rem))]">
      <NoteForm
        subject={
          <NoteSubject
            kind={draft?.pick.kind ?? "page"}
            element={draft?.pick.element}
            quote={draft?.quote}
          />
        }
        text={text}
        onText={setText}
        onSave={(note) => {
          onSave(note)
          setText("")
        }}
        onClose={onClose}
      />
    </Popover>
  )
}

/** A saved note's form. It is mounted with its popover, so each opening starts from the saved words. */
function SavedNoteForm({
  note,
  onSave,
  onRemove,
  onClose,
}: {
  readonly note: NoteRow
  readonly onSave: (note: string) => void
  readonly onRemove: () => void
  readonly onClose: () => void
}) {
  const [text, setText] = useState(note.note)
  return (
    <NoteForm
      subject={
        <NoteSubject kind={kindOfNote(note)} element={note.element} quote={note.about?.quote} />
      }
      text={text}
      onText={setText}
      onSave={onSave}
      onClose={onClose}
      extra={
        <Popover
          title="Delete this note?"
          align="start"
          className="w-auto"
          trigger={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Delete the note"
              className="mr-auto -ml-1.5">
              <IconTrash aria-hidden size={16} />
            </Button>
          }>
          <p className="t-body text-ink-2">It leaves the evaluation for good.</p>
          <div className="mt-3 flex justify-end">
            <Button type="button" size="sm" variant="primary" onClick={onRemove}>
              Delete note
            </Button>
          </div>
        </Popover>
      }
    />
  )
}

/**
 * A saved note opened from its pin on the design, to edit its words or delete it in place; someone
 * who cannot write reads it.
 */
export function SavedNotePopover({
  open,
  note,
  anchor,
  criterion,
  canWrite,
  onSave,
  onRemove,
  onClose,
}: {
  readonly open: boolean
  /** The note opened; the last one stays while the popover folds away. */
  readonly note: NoteRow | undefined
  readonly anchor: Anchor | undefined
  readonly criterion: string
  readonly canWrite: boolean
  readonly onSave: (note: string) => void
  readonly onRemove: () => void
  readonly onClose: () => void
}) {
  return (
    <Popover
      open={open && note !== undefined}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      {...(anchor === undefined ? {} : { anchor })}
      side="bottom"
      align="start"
      title={`Note on ${criterion}`}
      className="w-[min(24rem,calc(100vw-1.5rem))]">
      {note === undefined ? undefined : canWrite ? (
        <SavedNoteForm
          key={note.id}
          note={note}
          onSave={onSave}
          onRemove={onRemove}
          onClose={onClose}
        />
      ) : (
        <div className="flex flex-col gap-3">
          <NoteSubject kind={kindOfNote(note)} element={note.element} quote={note.about?.quote} />
          <p className="t-body whitespace-pre-wrap">{note.note}</p>
        </div>
      )}
    </Popover>
  )
}
