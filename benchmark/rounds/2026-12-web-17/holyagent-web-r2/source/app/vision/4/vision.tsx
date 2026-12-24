"use client"

import { Autocomplete } from "@base-ui/react/autocomplete"
import { NumberField } from "@base-ui/react/number-field"
import {
  IconArrowsMove,
  IconGripVertical,
  IconMinus,
  IconPlayerPlay,
  IconPlus,
} from "@tabler/icons-react"
import Link from "next/link"
import { type RefObject, useRef, useState } from "react"

import { taskActions, timerActions, timerStatus } from "../../tide/actions"
import { CATEGORY_NAMES, type Task } from "../../tide/data"
import { useTaskDrag } from "../../tide/drag"
import { flyFrom, taskElement } from "../../tide/motion"
import { Announcer, PlacingBar, TaskDialog, TideRoot, Toasts, useEditor } from "../../tide/parts"
import { usePlacing } from "../../tide/placing"
import { nearestFit, remaining, type Tide, useTide } from "../../tide/store"
import {
  clamp,
  countdown,
  DAY_START,
  hoursAndMinutes,
  HOURS,
  shortWeekday,
  SLOT,
  span,
} from "../../tide/time"
import { isNarrower, useView } from "../../tide/view"
import { Card, punchedSlots, Shape } from "./card"
import { type Answer, COMMANDS, runCommand, suggest } from "./commands"
import { fonts } from "./fonts"
import { Week } from "./week"

import styles from "./vision.module.css"

/** A move in four hard steps, like a carriage. */
const FLIGHT = { duration: 160, easing: "steps(4, end)" }

/** The width of the hour column at the left of the card, in pixels. */
const GUTTER = 44

/** Punch: the day as a punch card. */
export const Vision = () => (
  <TideRoot className={`${styles.root} ${fonts}`}>
    <Punch />
  </TideRoot>
)

const Punch = () => {
  const tide = useTide()
  const [view, setView] = useView(["card", "week"], "card")
  const placing = usePlacing(tide)
  const editor = useEditor()
  const card = useRef<HTMLDivElement>(null)
  const queue = useRef<HTMLElement>(null)
  const machine = useRef<HTMLElement>(null)
  const command = useRef<HTMLInputElement>(null)
  const [typed, setTyped] = useState("")
  const [isSuggesting, setIsSuggesting] = useState(false)
  const [answer, setAnswer] = useState<Answer | null>(null)

  /** The slot under a point of the page, or null off the card. */
  const minuteAt = ({ x, y }: { x: number; y: number }) => {
    const box = card.current?.getBoundingClientRect()
    if (box === undefined || x < box.left || x > box.right + 12) return null
    if (y < box.top - 12 || y > box.bottom + 12) return null
    const row = clamp(Math.floor(((y - box.top) / box.height) * HOURS.length), 0, HOURS.length - 1)
    const column = clamp(
      Math.floor(((x - box.left - GUTTER) / (box.width - GUTTER)) * (60 / SLOT)),
      0,
      60 / SLOT - 1,
    )
    return DAY_START + row * 60 + column * SLOT
  }
  const { drag, ghost, dragProps } = useTaskDrag({
    flight: FLIGHT,
    hold: { x: 16, y: 16 },
    shelf: queue,
    onBegin: placing.cancel,
    // On a narrow screen the timer is fixed over the foot of the card.
    pageFoot: () => (isNarrower(768) ? (machine.current?.offsetHeight ?? 0) : 0),
    locate: (task, point) => {
      const minute = minuteAt(point)
      return minute === null ? null : nearestFit(tide.tasks, minute, task.minutes, task.id)
    },
    onDrop: tide.schedule,
    onShelve: tide.unschedule,
  })
  const place = (task: Task) => {
    setView("card")
    placing.begin(task)
  }

  return (
    <div className={`${styles.root} ${fonts}`} data-view={view}>
      <header>
        <div className={styles.console}>
          <Link href="/" prefetch={false} className={styles.brand}>
            Tide
          </Link>
          <form
            className={styles.command}
            onSubmit={(event) => {
              event.preventDefault()
              const next = runCommand(tide, typed, setView)
              setAnswer(next)
              if (!next.isError) setTyped("")
            }}
          >
            <span aria-hidden="true">&gt;</span>
            <Autocomplete.Root
              items={suggest(tide, typed)}
              mode="none"
              open={isSuggesting}
              onOpenChange={setIsSuggesting}
              value={typed}
              onValueChange={(text) => {
                setTyped(text)
                setAnswer(null)
              }}
            >
              <Autocomplete.Input
                ref={command}
                className={styles.commandInput}
                aria-label="Command"
                aria-describedby="answer"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="add call Ana 30m at 14:00"
              />
              {/* No Popup part: it hides the page, which stays in use, from screen readers. */}
              {isSuggesting ? (
                <Autocomplete.Portal>
                  <Autocomplete.Positioner
                    className={styles.suggestAt}
                    sideOffset={8}
                    align="start"
                  >
                    <div className={`${styles.suggest} ${fonts}`}>
                      <Autocomplete.List aria-label="Suggestions">
                        {(phrase: string) => (
                          <Autocomplete.Item
                            key={phrase}
                            value={phrase}
                            className={styles.phrase}
                            onClick={() => {
                              setTyped(phrase)
                              setIsSuggesting(false)
                            }}
                          >
                            {phrase}
                          </Autocomplete.Item>
                        )}
                      </Autocomplete.List>
                    </div>
                  </Autocomplete.Positioner>
                </Autocomplete.Portal>
              ) : null}
            </Autocomplete.Root>
            <button type="submit" className={styles.send}>
              Run
            </button>
          </form>
          <output id="answer" className={styles.answer} data-error={answer?.isError || undefined}>
            {answer?.text}
          </output>
          <nav className={styles.views} aria-label="Views">
            <button
              type="button"
              aria-current={view === "card" ? "page" : undefined}
              onClick={() => setView("card")}
            >
              Card
            </button>
            <button
              type="button"
              aria-current={view === "week" ? "page" : undefined}
              onClick={() => setView("week")}
            >
              Week
            </button>
          </nav>
          <button type="button" className={styles.add} onClick={() => editor.open("new")}>
            <IconPlus aria-hidden="true" size={18} stroke={3} />
            Add task
          </button>
        </div>

        <div className={styles.header}>
          <h1>
            <span>{shortWeekday(tide.date)}</span> <span>{tide.date.getDate()}</span>
          </h1>
          <dl className={styles.totals}>
            <div>
              <dt>Planned</dt>
              <dd>{hoursAndMinutes(tide.today.planned)}</dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>{hoursAndMinutes(tide.today.focused)}</dd>
            </div>
            <div>
              <dt>Done</dt>
              <dd>
                {tide.today.done}/{tide.today.total}
              </dd>
            </div>
          </dl>
        </div>
      </header>

      {view === "week" ? (
        <Week tide={tide} />
      ) : (
        <main className={styles.day}>
          <section
            ref={queue}
            className={styles.queue}
            data-over={drag?.overShelf === true || undefined}
            aria-labelledby="queue-title"
          >
            <h2 id="queue-title" tabIndex={-1}>
              Queue
            </h2>
            {tide.waiting.length === 0 ? (
              <p className={styles.empty}>The queue is empty. Every task has its slots.</p>
            ) : (
              <ul data-hscroll="">
                {tide.waiting.map((task) => (
                  <li
                    key={task.id}
                    className={styles.queued}
                    data-task={task.id}
                    data-done={task.done || undefined}
                    data-dragged={drag?.task.id === task.id || undefined}
                    data-selected={tide.selected?.id === task.id || undefined}
                    {...dragProps(task)}
                  >
                    <span className={styles.grip} data-grip="" aria-hidden="true">
                      <IconGripVertical size={18} />
                    </span>
                    <button
                      type="button"
                      className={styles.queuedMain}
                      aria-pressed={tide.selected?.id === task.id}
                      onClick={() => tide.select(task.id)}
                    >
                      <span className={styles.queuedTitle}>{task.title}</span>
                      <span className={styles.queuedMeta}>
                        <Shape category={task.category} />
                        {CATEGORY_NAMES[task.category]} {task.minutes}m
                      </span>
                    </button>
                    {task.done ? null : (
                      <span className={styles.queuedActions} data-nodrag="">
                        <button
                          type="button"
                          aria-label={`Place ${task.title} on the card`}
                          title="Place on the card"
                          onClick={() => place(task)}
                        >
                          <IconArrowsMove aria-hidden="true" size={18} stroke={2.25} />
                        </button>
                        <button
                          type="button"
                          aria-label={`Start ${task.title}`}
                          title="Start"
                          onClick={() => {
                            const from = taskElement(task.id)?.getBoundingClientRect()
                            tide.start(task)
                            flyFrom(task.id, from, FLIGHT)
                          }}
                        >
                          <IconPlayerPlay aria-hidden="true" size={18} stroke={2.25} />
                        </button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <div className={styles.manual}>
              <h2>Commands</h2>
              <ul>
                {COMMANDS.map(({ verb, form }) => (
                  <li key={verb}>
                    <button
                      type="button"
                      onClick={() => {
                        setTyped(form === verb ? verb : `${verb} `)
                        setAnswer(null)
                        command.current?.focus()
                      }}
                    >
                      <strong>{verb}</strong>
                      {form.slice(verb.length)}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className={styles.cardPanel} aria-label="The day as a card">
            <Card
              tide={tide}
              drag={drag}
              placing={placing}
              card={card}
              dragProps={dragProps}
              minuteAt={minuteAt}
            />
            <PlacingBar placing={placing} styles={styles} />
          </section>

          <Machine
            tide={tide}
            panel={machine}
            edit={editor.open}
            place={place}
            isPlacing={placing.task !== undefined}
          />
        </main>
      )}

      {drag === null ? null : (
        <div ref={ghost} className={styles.ghost} aria-hidden="true">
          <Shape category={drag.task.category} />
          {drag.task.title}
          <span>
            {drag.start === null ? `${drag.task.minutes}m` : span(drag.start, drag.task.minutes)}
          </span>
        </div>
      )}

      <TaskDialog
        editor={editor}
        styles={{ ...styles, dialog: `${styles.dialog} ${fonts}` }}
        addLabel="Add task"
        placeholder="Call Ana"
        onSave={(editing, draft) => {
          if (editing === "new") tide.add(draft)
          else tide.edit(editing, draft)
        }}
        renderMinutes={(minutes, setMinutes) => (
          <NumberField.Root
            id="slots"
            className={styles.field}
            value={minutes / SLOT}
            min={1}
            max={16}
            step={1}
            format={{ maximumFractionDigits: 0 }}
            onValueChange={(slots) => setMinutes(clamp(Math.round(slots ?? 1), 1, 16) * SLOT)}
          >
            <label className={styles.label} htmlFor="slots">
              Slots of 15 minutes
            </label>
            <div className={styles.slotField}>
              <NumberField.Group className={styles.stepper}>
                <NumberField.Decrement aria-label="One slot less">
                  <IconMinus aria-hidden="true" size={18} stroke={3} />
                </NumberField.Decrement>
                <NumberField.Input className={styles.stepperInput} />
                <NumberField.Increment aria-label="One slot more">
                  <IconPlus aria-hidden="true" size={18} stroke={3} />
                </NumberField.Increment>
              </NumberField.Group>
              <span className={styles.slotRow} aria-hidden="true">
                {Array.from({ length: 16 }, (_, index) => (
                  <span key={index} data-on={index < minutes / SLOT || undefined} />
                ))}
              </span>
              <span className={styles.slotLength}>{hoursAndMinutes(minutes)} h</span>
            </div>
          </NumberField.Root>
        )}
        renderCategory={(category) => (
          <>
            <Shape category={category} />
            {CATEGORY_NAMES[category]}
          </>
        )}
      />
      <Toasts styles={{ ...styles, toasts: `${styles.toasts} ${fonts}` }} />
      <Announcer tide={tide} />
    </div>
  )
}

/** The timer, with the slots of its task as holes, and the selected task with its actions. */
const Machine = ({
  tide,
  panel,
  edit,
  place,
  isPlacing,
}: {
  readonly tide: Tide
  readonly panel: RefObject<HTMLElement | null>
  readonly edit: (task: Task) => void
  readonly place: (task: Task) => void
  readonly isPlacing: boolean
}) => {
  const { timerTask, selected } = tide
  if (timerTask === undefined || selected === undefined) {
    return (
      <aside className={styles.machine} aria-label="Timer">
        <p className={styles.empty}>Nothing to run. Type add, then a task.</p>
      </aside>
    )
  }
  const slots = Math.ceil(timerTask.minutes / SLOT)
  const punched = punchedSlots(timerTask)
  const isRunning = tide.focus?.taskId === timerTask.id && tide.focus.running
  return (
    <aside
      ref={panel}
      className={styles.machine}
      aria-label="Timer and task"
      data-placing-on={isPlacing || undefined}
    >
      <section className={styles.timerPanel} aria-labelledby="timer-title">
        <h2 id="timer-title">
          <span className={styles.status}>{timerStatus(tide, timerTask)}</span>
          <span className={styles.timerName}>{timerTask.title}</span>
        </h2>
        <p className={styles.timer} role="timer" aria-label="Time left">
          {countdown(remaining(timerTask))}
        </p>
        <div className={styles.strip} aria-hidden="true">
          {Array.from({ length: slots }, (_, index) => (
            <span
              key={index}
              className={styles.hole}
              data-state={
                index < punched ? "punched" : isRunning && index === punched ? "next" : undefined
              }
            />
          ))}
        </div>
        <p className={styles.count}>
          {punched} of {slots} slots punched
        </p>
        <div className={styles.timerButtons}>
          {timerActions(tide, timerTask).map(({ key, label, Icon, run }) => (
            <button
              key={key}
              type="button"
              data-action={key}
              className={key === "run" ? styles.primary : styles.quiet}
              onClick={run}
            >
              <Icon aria-hidden="true" size={18} stroke={2.5} />
              {label}
            </button>
          ))}
        </div>
      </section>
      <section className={styles.selected} aria-labelledby="selected-title">
        <h2 id="selected-title" tabIndex={-1} data-same={selected.id === timerTask.id || undefined}>
          {selected.title}
        </h2>
        <p className={styles.facts}>
          <Shape category={selected.category} />
          {CATEGORY_NAMES[selected.category]}
          <span>
            {selected.start === null ? "in the queue" : span(selected.start, selected.minutes)}
          </span>
        </p>
        <div className={styles.actions}>
          {selected.id !== timerTask.id && !selected.done && remaining(selected) > 0 ? (
            <button type="button" onClick={() => tide.start(selected)}>
              <IconPlayerPlay aria-hidden="true" size={18} stroke={2.25} />
              <span>Run this</span>
            </button>
          ) : null}
          {taskActions(tide, selected, {
            edit,
            place,
            shelveLabel: "To queue",
            placeLabel: "Place",
            afterRemove: "#selected-title, #queue-title",
          }).map(({ key, label, Icon, run }) => (
            <button key={key} type="button" data-action={key} onClick={run}>
              <Icon aria-hidden="true" size={18} stroke={2.25} />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </section>
    </aside>
  )
}
