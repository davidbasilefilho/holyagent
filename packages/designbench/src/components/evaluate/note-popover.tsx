/** @jsxImportSource react */
import { IconComponents, IconFile, IconQuote, IconSquareDashed } from "@tabler/icons-react"
import { useState } from "react"

import type { Pick, PickKind } from "../../frame/protocol.ts"
import { cn } from "../../lib/cn.ts"
import { Button } from "../ui/button.tsx"
import { Popover } from "../ui/popover.tsx"
import type { Anchor } from "../ui/popover.tsx"

/** The icon of what a note is on: a component, a drawn area or the whole page. */
export const KIND_ICONS: Readonly<Record<PickKind, typeof IconComponents>> = {
  component: IconComponents,
  area: IconSquareDashed,
  page: IconFile,
}

/** A note being written: what it is on, and the words of the judge it answers, if any. */
export interface NoteDraft {
  readonly pick: Pick
  readonly quote: string | undefined
}

/**
 * The note form, opened where the gesture ended. What the note is on is already filled in from the
 * gesture, so the only thing to write is the note; Ctrl or Cmd with Enter saves it.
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
  const kind = draft?.pick.kind ?? "page"
  const Icon = KIND_ICONS[kind]
  const save = () => {
    const note = text.trim()
    if (note === "") return
    onSave(note)
    setText("")
  }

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
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          save()
        }}>
        <p className="flex min-w-0 items-center gap-2 t-label text-ink">
          <Icon aria-hidden size={16} className="shrink-0 text-accent" />
          <span className="truncate">{draft?.pick.element}</span>
        </p>
        <blockquote
          className={cn(
            "flex gap-2 rounded-lg bg-surface-2 px-3 py-2 t-body text-ink-2",
            draft?.quote === undefined && "hidden",
          )}>
          <IconQuote aria-hidden size={16} className="mt-1 shrink-0" />
          <span className="line-clamp-3">{draft?.quote}</span>
        </blockquote>
        <label className="sr-only" htmlFor="note-text">
          Note
        </label>
        <textarea
          id="note-text"
          autoFocus
          rows={3}
          value={text}
          onChange={(event) => setText(event.target.value)}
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
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="sm" disabled={text.trim() === ""}>
            Save note
          </Button>
        </div>
      </form>
    </Popover>
  )
}
