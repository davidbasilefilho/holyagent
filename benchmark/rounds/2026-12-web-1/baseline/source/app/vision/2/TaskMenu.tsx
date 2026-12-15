"use client"

import { Menu } from "@base-ui/react/menu"
import {
  IconArrowBackUp,
  IconCheck,
  IconDots,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconTarget,
  IconTrash,
} from "@tabler/icons-react"

import { useTide, type Task } from "../../../lib/tide"
import base from "./console.module.css"
import p from "./popup.module.css"
import { cx, useConsoleUI } from "./ui"

/** The per-task actions menu: focus, done, edit, schedule/unschedule, remove. */
export function TaskMenu({ task, className }: { readonly task: Task; readonly className?: string }) {
  const { state } = useTide()
  const ui = useConsoleUI()
  const focusing = state.focus?.taskId === task.id
  const running = focusing && state.focus?.status === "running"

  return (
    <Menu.Root>
      <Menu.Trigger className={cx(p.menuTrigger, className)} aria-label={`Actions for ${task.title}`}>
        <IconDots size={14} stroke={2} aria-hidden />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className={cx(base.tokens, p.positioner)} sideOffset={4} align="end">
          <Menu.Popup className={p.popup}>
            <div className={p.menuHead} aria-hidden>
              <span className={p.menuSwatch} data-cat={task.category} />
              <span className={p.menuHeadTitle}>{task.title}</span>
            </div>
            <Menu.Item
              className={p.item}
              onClick={() => {
                if (running) ui.pauseFocus()
                else if (focusing) ui.resumeFocus()
                else ui.startFocus(task.id)
              }}
            >
              {running ? (
                <IconPlayerPauseFilled size={14} aria-hidden />
              ) : (
                <IconPlayerPlayFilled size={14} aria-hidden />
              )}
              <span>{running ? "Pause focus" : focusing ? "Resume focus" : "Start focus"}</span>
            </Menu.Item>
            <Menu.Item className={p.item} onClick={() => ui.toggleDone(task.id)}>
              <IconCheck size={14} stroke={2} aria-hidden />
              <span>{task.done ? "Mark not done" : "Mark done"}</span>
            </Menu.Item>
            <Menu.Item className={p.item} onClick={() => ui.openEditor({ mode: "edit", id: task.id })}>
              <IconPencil size={14} stroke={1.75} aria-hidden />
              <span>Edit…</span>
            </Menu.Item>
            {task.start === null ? (
              <Menu.Item className={p.item} onClick={() => ui.scheduleNext(task.id)}>
                <IconTarget size={14} stroke={1.75} aria-hidden />
                <span>Schedule at next slot</span>
              </Menu.Item>
            ) : (
              <Menu.Item className={p.item} onClick={() => ui.unschedule(task.id)}>
                <IconArrowBackUp size={14} stroke={1.75} aria-hidden />
                <span>Move to clip bin</span>
              </Menu.Item>
            )}
            <Menu.Separator className={p.separator} />
            <Menu.Item className={cx(p.item, p.itemDanger)} onClick={() => ui.removeTask(task.id)}>
              <IconTrash size={14} stroke={1.75} aria-hidden />
              <span>Remove</span>
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
