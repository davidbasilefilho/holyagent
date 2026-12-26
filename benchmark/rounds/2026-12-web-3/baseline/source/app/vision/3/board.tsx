"use client"

import { IconGripVertical, IconPlus } from "@tabler/icons-react"
import { type RefObject, useId } from "react"

import { formatDuration, TAG_LABEL, type Task, unscheduledTasks } from "../../../lib/tide"
import { useQuest } from "./context"
import { KindGlyph } from "./glyphs"
import { cardName } from "./model"
import s from "./quest.module.css"
import { QuestMenu } from "./quest-menu"

export function Board({ headingRef }: { readonly headingRef: RefObject<HTMLHeadingElement | null> }) {
  const { state, create } = useQuest()
  const headingId = useId()
  const waiting = unscheduledTasks(state)
  const open = waiting.filter((task) => !task.done)
  const xp = open.reduce((sum, task) => sum + task.duration, 0)

  return (
    <section className={s.board} aria-labelledby={headingId}>
      <div className={s.sectionHead}>
        <h2 id={headingId} ref={headingRef} tabIndex={-1} className={s.h2}>
          Quest board
        </h2>
        <p className={s.sectionNote}>
          {open.length === 0
            ? "Every quest is on the track."
            : `${open.length} ${open.length === 1 ? "quest" : "quests"} waiting, worth ${xp} XP.`}
        </p>
        <button type="button" className={`${s.btn} ${s.btnSun}`} onClick={create}>
          <IconPlus aria-hidden="true" size={18} stroke={3} />
          New quest
        </button>
      </div>

      {waiting.length === 0 ? (
        <p className={s.empty}>
          The board is clear. Add a new quest, or send one back from the track with its menu.
        </p>
      ) : (
        <ul className={s.cards}>
          {waiting.map((task) => (
            <QuestCard key={task.id} task={task} />
          ))}
        </ul>
      )}
    </section>
  )
}

function QuestCard({ task }: { readonly task: Task }) {
  const quest = useQuest()
  const pop = quest.pop?.id === task.id ? quest.pop : null
  const lifted = quest.placement.placement?.taskId === task.id

  return (
    <li className={s.cardWrap} data-kind={task.tag} data-done={task.done || undefined} data-lifted={lifted || undefined}>
      <article className={s.card} data-flash={pop ? "" : undefined}>
        <button
          type="button"
          className={s.grip}
          {...quest.placement.handleProps(task.id)}
          aria-label={cardName(task)}
          aria-describedby={quest.instructionsId}
        >
          <IconGripVertical aria-hidden="true" size={22} stroke={2.5} />
        </button>
        <div className={s.cardBody}>
          <p className={s.cardKind}>
            <KindGlyph tag={task.tag} size={14} />
            {TAG_LABEL[task.tag]}
            {task.done ? <span className={s.cardDone}>Done</span> : null}
          </p>
          <h3 className={s.cardTitle}>{task.title}</h3>
          {task.notes ? <p className={s.cardNotes}>{task.notes}</p> : null}
          <p className={s.cardStats}>
            <span className={s.cardXp}>{task.duration} XP</span>
            <span className={s.cardDuration}>{formatDuration(task.duration)}</span>
          </p>
        </div>
      </article>
      <QuestMenu task={task} triggerClassName={s.cardMenu} />
      {pop ? (
        <span key={pop.n} className={s.pop} onAnimationEnd={() => quest.clearPop(pop.n)} aria-hidden="true">
          +{pop.xp} XP
        </span>
      ) : null}
    </li>
  )
}
