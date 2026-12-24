"use client"

import { Popover } from "@base-ui/react/popover"
import { useRef, useState } from "react"

import { actionsOf } from "./controls"
import { categoryLabel, type Task } from "./data"
import type { Placing } from "./placing"
import { cx, type Skin } from "./shell"
import { focusOn, type Tide } from "./store"
import { length, span } from "./time"

import base from "./tide.module.css"

/** The actions of a task beside it. They float over the page, so nothing moves for them. */
export function TaskPopover({
  tide,
  placing,
  edit,
  id,
  close,
  list,
  skin,
  side = "bottom",
  onFocusStart,
}: {
  readonly tide: Tide
  readonly placing: Placing
  readonly edit: (task: Task) => void
  /** The task whose actions show, or null. */
  readonly id: string | null
  readonly close: () => void
  /** What the vision calls the place of the waiting tasks. */
  readonly list: string
  readonly skin: Skin
  readonly side?: "bottom" | "right"
  readonly onFocusStart?: () => void
}) {
  const task = tide.tasks.find((item) => item.id === id)
  // The popup keeps its last task while it fades out.
  const [last, setLast] = useState(task)
  if (task !== undefined && task !== last) setLast(task)
  const shown = task ?? last
  const anchor = () => document.getElementById(`task-${shown?.id ?? ""}`)
  // Some actions take the focus somewhere of their own; the others give it back to the task.
  const moved = useRef(false)
  return (
    <Popover.Root
      open={task !== undefined}
      onOpenChange={(open, { event }) => {
        const inside = event.target instanceof Node && anchor()?.contains(event.target)
        if (!open && inside !== true) close()
      }}
    >
      <Popover.Portal>
        <Popover.Positioner
          className={base["popover"]}
          anchor={anchor}
          side={side}
          sideOffset={10}
          collisionPadding={12}
        >
          <Popover.Popup
            className={cx(skin["theme"], skin["actions"])}
            finalFocus={() => {
              const elsewhere = moved.current
              moved.current = false
              return elsewhere ? false : (anchor() ?? true)
            }}
          >
            {shown && (
              <>
                <Popover.Title className={skin["actionsTitle"]}>
                  {shown.title}
                  <span>
                    {categoryLabel(shown.category)},{" "}
                    {shown.start === null
                      ? length(shown.minutes)
                      : span(shown.start, shown.minutes)}
                  </span>
                </Popover.Title>
                <div className={skin["actionsRow"]}>
                  {actionsOf(tide, shown, { placing, edit, list }).map(
                    ({ key, label, Icon, run }) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          moved.current = key !== "done"
                          close()
                          run()
                          if (key !== "focus") return
                          onFocusStart?.()
                          focusOn("focus-main")
                        }}
                      >
                        <Icon size={20} aria-hidden="true" />
                        {label}
                      </button>
                    ),
                  )}
                </div>
              </>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
