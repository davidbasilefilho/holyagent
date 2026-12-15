"use client"

import { Menu } from "@base-ui/react/menu"

import { useTide, type Task } from "../../../lib/tide"
import { PixelIcon } from "./pixel-icon"
import { usePocket } from "./pocket-context"
import s from "./pocket.module.css"

/** The `···` button of a task, with everything you can do to it. */
export function TaskMenu({ task, className }: { readonly task: Task; readonly className?: string }) {
  const { state } = useTide()
  const ui = usePocket()
  const isFocus = state.focus?.taskId === task.id
  const running = isFocus && state.focus?.status === "running"

  return (
    <Menu.Root>
      <Menu.Trigger className={className} aria-label={`Options for ${task.title}`}>
        <PixelIcon name="dots" />
      </Menu.Trigger>
      <Menu.Portal container={ui.portal}>
        <Menu.Positioner className={s.menuPositioner} side="bottom" align="end" sideOffset={4}>
          <Menu.Popup className={s.menu}>
            <Menu.Item
              className={s.menuItem}
              onClick={() => (running ? ui.pauseFocus() : ui.startFocus(task.id))}
            >
              <PixelIcon name={running ? "pause" : "play"} />
              {running ? "Pause focus" : isFocus ? "Resume focus" : "Start focus"}
            </Menu.Item>
            <Menu.Item className={s.menuItem} onClick={() => ui.toggleDone(task.id)}>
              <PixelIcon name="check" />
              {task.done ? "Mark not done" : "Mark done"}
            </Menu.Item>
            <Menu.Item className={s.menuItem} onClick={() => ui.openEdit(task.id)}>
              <PixelIcon name="edit" />
              Edit…
            </Menu.Item>
            {task.start !== null && (
              <Menu.Item className={s.menuItem} onClick={() => ui.unschedule(task.id)}>
                <PixelIcon name="out" />
                Back to inventory
              </Menu.Item>
            )}
            <Menu.Separator className={s.menuSeparator} />
            <Menu.Item className={s.menuItem} data-danger="" onClick={() => ui.removeTask(task.id)}>
              <PixelIcon name="trash" />
              Remove
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
