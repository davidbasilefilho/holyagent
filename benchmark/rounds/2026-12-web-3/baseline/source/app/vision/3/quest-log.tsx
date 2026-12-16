"use client"

import { Tabs } from "@base-ui/react/tabs"
import { Toast } from "@base-ui/react/toast"
import { IconDeviceGamepad2, IconTrophy, IconX } from "@tabler/icons-react"
import { useEffect, useId, useRef, useState } from "react"

import {
  DAY_START,
  formatClock,
  MINUTES_IN_DAY,
  nextFreeSlot,
  nowMinute,
  speakTimer,
  useAnnouncer,
  usePlacement,
  usePrefersReducedMotion,
  useTide,
  visuallyHidden,
} from "../../../lib/tide"
import { Board } from "./board"
import { type Pop, type QuestApi, QuestContext } from "./context"
import { KindGlyph } from "./glyphs"
import { HighScores } from "./high-scores"
import { Hud } from "./hud"
import { QuestDialog } from "./quest-dialog"
import s from "./quest.module.css"
import { Track } from "./track"

type View = "today" | "week"

/** Vision 3 of Tide: the day as a side-scrolling level. */
export function QuestLog({ className }: { readonly className: string }) {
  return (
    <Toast.Provider limit={3}>
      <Game className={className} />
    </Toast.Provider>
  )
}

function Game({ className }: { readonly className: string }) {
  const [state, actions] = useTide()
  const [message, announce] = useAnnouncer()
  const reduced = usePrefersReducedMotion()
  const toasts = Toast.useToastManager()
  const instructionsId = useId()

  const portalRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const boardHeadingRef = useRef<HTMLHeadingElement>(null)

  const [view, setView] = useState<View>("today")
  const [dialog, setDialog] = useState<{ open: boolean; id: string | null; n: number }>({
    open: false,
    id: null,
    n: 0,
  })
  const [pop, setPop] = useState<Pop | null>(null)
  const [placed, setPlaced] = useState<string | null>(null)
  const [menuFor, setMenuFor] = useState<string | null>(null)

  const pointToMinute = (clientX: number, clientY: number) => {
    const track = trackRef.current
    const content = contentRef.current
    if (!track || !content) return null
    const box = track.getBoundingClientRect()
    if (clientX < box.left || clientX > box.right || clientY < box.top || clientY > box.bottom) return null
    const inner = content.getBoundingClientRect()
    return ((clientX - inner.left) / inner.width) * MINUTES_IN_DAY
  }

  const placement = usePlacement({
    tasks: state.tasks,
    pointToMinute,
    onPlace: (id, minute) => {
      actions.schedule(id, minute)
      setPlaced(id)
    },
    announce,
    suggestStart: (task) => nextFreeSlot(state.tasks, task.duration, Math.max(DAY_START, nowMinute())),
    scrollContainer: trackRef,
    formatMinute: formatClock,
  })

  const scrollBehavior: ScrollBehavior = reduced ? "instant" : "smooth"

  // Keep a keyboard placement in view: bring the track on screen and scroll it along with the preview.
  const live = placement.placement
  useEffect(() => {
    if (!live || live.mode !== "keyboard") return
    const track = trackRef.current
    const content = contentRef.current
    if (!track || !content) return
    track.scrollIntoView({ block: "nearest", behavior: scrollBehavior })
    const perMinute = content.offsetWidth / MINUTES_IN_DAY
    const left = live.minute * perMinute
    const right = (live.minute + live.duration) * perMinute
    const margin = 56
    if (left < track.scrollLeft + margin) {
      track.scrollTo({ left: left - margin, behavior: scrollBehavior })
    } else if (right > track.scrollLeft + track.clientWidth - margin) {
      track.scrollTo({ left: right - track.clientWidth + margin, behavior: scrollBehavior })
    }
  }, [live, scrollBehavior])

  const jumpToNow = (behavior: ScrollBehavior = scrollBehavior) => {
    const track = trackRef.current
    const content = contentRef.current
    if (!track || !content) return
    const perMinute = content.offsetWidth / MINUTES_IN_DAY
    track.scrollTo({ left: nowMinute() * perMinute - track.clientWidth / 3, behavior })
  }

  // On arrival, bring the current time into view.
  useEffect(() => {
    const track = trackRef.current
    const content = contentRef.current
    if (!track || !content) return
    const perMinute = content.offsetWidth / MINUTES_IN_DAY
    track.scrollTo({ left: nowMinute() * perMinute - track.clientWidth / 3, behavior: "instant" })
  }, [])

  const find = (id: string) => state.tasks.find((task) => task.id === id)

  const api: QuestApi = {
    state,
    actions,
    placement,
    instructionsId,
    portalRef,
    trackRef,
    contentRef,
    announce,
    pop,
    clearPop: (n) => setPop((current) => (current?.n === n ? null : current)),
    placed,
    clearPlaced: () => setPlaced(null),
    menuFor,
    setMenuFor,
    create: () => setDialog((current) => ({ open: true, id: null, n: current.n + 1 })),
    edit: (id) => setDialog((current) => ({ open: true, id, n: current.n + 1 })),
    complete: (id) => {
      const task = find(id)
      if (!task) return
      actions.toggleDone(id)
      if (task.done) {
        announce(`${task.title} is open again. ${task.duration} XP returned.`)
      } else {
        setPop({ id, xp: task.duration, n: Date.now() })
        announce(`Quest complete: ${task.title}. Plus ${task.duration} XP.`)
      }
    },
    remove: (id) => {
      const removed = actions.remove(id)
      if (!removed) return
      const { title } = removed.task
      const toastId = toasts.add({
        title: `Removed “${title}”.`,
        description: `${removed.task.duration} XP left the log.`,
        timeout: 8000,
        actionProps: {
          children: "Undo",
          onClick: () => {
            actions.restore(removed)
            toasts.close(toastId)
            announce(`Restored ${title}.`)
          },
        },
      })
      // The menu's trigger is gone with the quest: land focus on the board instead.
      requestAnimationFrame(() => {
        if (!document.activeElement || document.activeElement === document.body) boardHeadingRef.current?.focus()
      })
    },
    startFocus: (id) => {
      const task = find(id)
      if (!task) return
      actions.startTimer(id)
      const left = task.duration * 60_000 - task.focusedSec * 1000
      announce(
        left > 0
          ? `Focus started on ${task.title}. ${speakTimer(left)} left.`
          : `Focus started on ${task.title}. It is already past its plan.`,
      )
      requestAnimationFrame(() => jumpToNow())
    },
    pause: () => {
      actions.pauseTimer()
      announce("Focus paused.")
    },
    resume: () => {
      actions.resumeTimer()
      announce("Focus resumed.")
    },
    stop: () => {
      const task = state.timer.taskId === null ? undefined : find(state.timer.taskId)
      actions.stopTimer()
      announce(task ? `Focus stopped. Time banked on ${task.title}.` : "Focus stopped.")
    },
    backToBoard: (id) => {
      const task = find(id)
      if (!task) return
      if (state.timer.taskId === id) actions.stopTimer()
      actions.schedule(id, null)
      announce(`${task.title} is back on the quest board.`)
    },
    addToTrack: (id) => {
      const task = find(id)
      if (!task) return
      const start = nextFreeSlot(state.tasks, task.duration, Math.max(DAY_START, nowMinute()))
      actions.schedule(id, start)
      setPlaced(id)
      announce(`${task.title} scheduled at ${formatClock(start)}.`)
    },
    jumpToNow,
  }

  const dragging = placement.placement?.mode === "pointer" ? placement.placement : null
  const ghostTask = dragging ? find(dragging.taskId) : undefined

  return (
    <QuestContext value={api}>
      <div className={`${s.root} ${className}`}>
        <Hud />
        <Tabs.Root className={s.views} value={view} onValueChange={(next) => setView(next as View)}>
          <div className={s.tabBar}>
            <Tabs.List className={s.tabs} aria-label="Views">
              <Tabs.Tab className={s.tab} value="today">
                <IconDeviceGamepad2 aria-hidden="true" size={20} stroke={2.25} />
                Today
              </Tabs.Tab>
              <Tabs.Tab className={s.tab} value="week">
                <IconTrophy aria-hidden="true" size={20} stroke={2.25} />
                High scores
              </Tabs.Tab>
            </Tabs.List>
          </div>
          <Tabs.Panel className={s.panel} value="today" keepMounted>
            <Track />
            <Board headingRef={boardHeadingRef} />
          </Tabs.Panel>
          <Tabs.Panel className={s.panel} value="week">
            <HighScores />
          </Tabs.Panel>
        </Tabs.Root>

        <QuestDialog
          open={dialog.open}
          taskId={dialog.id}
          formKey={dialog.n}
          onClose={() => setDialog((current) => ({ ...current, open: false }))}
          onPlaced={setPlaced}
        />

        {dragging && ghostTask && placement.pointer ? (
          <div
            className={s.ghost}
            data-kind={ghostTask.tag}
            data-over={dragging.overTimeline || undefined}
            style={{ transform: `translate(${placement.pointer.x + 14}px, ${placement.pointer.y + 14}px)` }}
            aria-hidden="true"
          >
            <KindGlyph tag={ghostTask.tag} size={16} />
            <span className={s.ghostTitle}>{ghostTask.title}</span>
            <span className={s.ghostWhere}>
              {dragging.overTimeline ? formatClock(dragging.minute) : "Drop on the track"}
            </span>
          </div>
        ) : null}

        <p id={instructionsId} style={visuallyHidden}>
          {placement.instructions}
        </p>
        <output style={visuallyHidden}>{message}</output>

        <div ref={portalRef} className={s.portal} />
        <Toast.Portal container={portalRef}>
          <Toast.Viewport className={s.toastViewport}>
            <ToastList />
          </Toast.Viewport>
        </Toast.Portal>
      </div>
    </QuestContext>
  )
}

function ToastList() {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className={s.toast}>
      <Toast.Content className={s.toastContent}>
        <div className={s.toastText}>
          <Toast.Title className={s.toastTitle} />
          <Toast.Description className={s.toastDescription} />
        </div>
        <Toast.Action className={`${s.btn} ${s.btnSun} ${s.btnSmall}`} />
        <Toast.Close className={s.toastClose} aria-label="Dismiss">
          <IconX aria-hidden="true" size={18} stroke={2.5} />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ))
}
