"use client"

import { Button } from "@base-ui/react/button"
import { Toast } from "@base-ui/react/toast"
import { Tooltip } from "@base-ui/react/tooltip"
import { IconCheck, IconChevronLeft, IconChevronRight, IconX } from "@tabler/icons-react"
import { type ComponentProps, type ReactNode, useEffect } from "react"

import { STEP } from "./data"
import type { Placer } from "./use-placing"

// The parts every vision needs in the same behaviour. Each takes its look from the class names of
// the vision that uses it.

/**
 * What holds a vision: its messages, its tooltips and its fonts. Menus, dialogs and messages are
 * placed at the end of the body, outside the vision's own element, so the fonts go on the body.
 */
export function Providers({
  fonts,
  children,
}: {
  /** The class names that define the vision's font variables. */
  readonly fonts?: string
  readonly children: ReactNode
}) {
  useEffect(() => {
    if (fonts === undefined) return
    const names = fonts.split(" ")
    document.body.classList.add(...names)
    return () => document.body.classList.remove(...names)
  }, [fonts])
  return (
    <Toast.Provider limit={1}>
      <Tooltip.Provider delay={400}>{children}</Tooltip.Provider>
    </Toast.Provider>
  )
}

/** The latest message, with an Undo where the step can be undone. */
export function Messages({
  className,
  toastClass,
}: {
  readonly className: string | undefined
  readonly toastClass: string | undefined
}) {
  const { toasts } = Toast.useToastManager()
  return (
    <Toast.Portal>
      <Toast.Viewport className={className} aria-label="Messages">
        {toasts.map((toast) => (
          <Toast.Root key={toast.id} toast={toast} className={toastClass}>
            <Toast.Content>
              <Toast.Title render={<p />} />
              <Toast.Action />
              <Toast.Close aria-label="Dismiss">
                <IconX size={18} aria-hidden="true" />
              </Toast.Close>
            </Toast.Content>
          </Toast.Root>
        ))}
      </Toast.Viewport>
    </Toast.Portal>
  )
}

/** A button that is only an icon, with its name in a tooltip. */
export function IconButton({
  label,
  tip,
  tipClass,
  children,
  ...props
}: Omit<ComponentProps<typeof Button>, "children" | "aria-label"> & {
  readonly label: string
  /** The words of the tooltip, when they are shorter than the full name. */
  readonly tip?: string
  readonly tipClass: string | undefined
  readonly children: ReactNode
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={<Button aria-label={label} {...props} />}>
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={8} style={{ zIndex: 60 }}>
          <Tooltip.Popup className={tipClass}>{tip ?? label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/** The bar that places a task without dragging: earlier, later, put down or cancel. */
export function PlacingBar({
  placer,
  className,
  verb,
}: {
  readonly placer: Placer
  readonly className: string | undefined
  /** What putting the task down is called here. */
  readonly verb: string
}) {
  const { task, current, words } = placer
  if (task === undefined || current === null || !placer.byKeys) return null
  return (
    <fieldset aria-label={`Place ${task.title}`} className={className}>
      <p>
        <strong>{task.title}</strong> <span>{words}</span>
      </p>
      <div>
        <Button onClick={() => placer.nudge(-STEP)}>
          <IconChevronLeft size={18} aria-hidden="true" />
          Earlier
        </Button>
        <Button onClick={() => placer.nudge(STEP)}>
          Later
          <IconChevronRight size={18} aria-hidden="true" />
        </Button>
        <Button
          data-place-here=""
          data-clash={current.clash === null ? undefined : ""}
          onClick={placer.drop}
        >
          <IconCheck size={18} aria-hidden="true" />
          {verb}
        </Button>
        <Button onClick={placer.cancel}>
          <IconX size={18} aria-hidden="true" />
          Cancel
        </Button>
      </div>
    </fieldset>
  )
}

/** Tells a screen reader where the preview is and what the timer does. */
export function Announcer({ placer, timer }: { readonly placer: Placer; readonly timer: string }) {
  return (
    <>
      <output className="sr-only">
        {placer.byKeys ? `${placer.task?.title}: ${placer.words}` : ""}
      </output>
      <output className="sr-only">{timer}</output>
    </>
  )
}
