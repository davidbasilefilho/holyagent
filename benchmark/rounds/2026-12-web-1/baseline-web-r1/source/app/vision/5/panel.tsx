import type { ReactNode } from "react"

import s from "./pocket.module.css"

/**
 * One handheld screen: a bezel with its silk-screened label, the LCD itself, and a deck of hardware buttons
 * under it. On phones only the active panel shows; from 1024 px the three sit side by side.
 */
export function Panel({
  id,
  active,
  label,
  deck,
  children,
}: {
  readonly id: string
  readonly active: boolean
  readonly label: string
  readonly deck?: ReactNode
  readonly children: ReactNode
}) {
  return (
    <section
      className={s.panel}
      data-panel={id}
      data-active={active || undefined}
      aria-labelledby={`pocket-${id}-heading`}
    >
      <p className={s.bezelLabel} aria-hidden="true">
        <span className={s.bezelRule} />
        <span>{label}</span>
        <span className={s.bezelRule} />
      </p>
      <div className={s.screen}>{children}</div>
      {deck !== undefined && <div className={s.deck}>{deck}</div>}
    </section>
  )
}

/** The inverted status bar at the top of a screen, holding the screen's heading. */
export function StatusBar({
  id,
  title,
  children,
}: {
  readonly id: string
  readonly title: ReactNode
  readonly children?: ReactNode
}) {
  return (
    <div className={s.statusBar}>
      <h2 id={`pocket-${id}-heading`} className={s.screenTitle} tabIndex={-1}>
        {title}
      </h2>
      {children !== undefined && <div className={s.statusMeta}>{children}</div>}
    </div>
  )
}
