import { IconCheck } from "@tabler/icons-react"
import type { CSSProperties } from "react"

import { hueStyle, type TileRun } from "./model"
import s from "./mosaic.module.css"

/** A block's tiles on their own, wrapping four to a row like the grid: for the tray, card and strip. */
export function Tiles({
  run,
  hue,
  size = "m",
  columns = 4,
  done = false,
}: {
  readonly run: TileRun
  readonly hue: number
  readonly size?: "s" | "m"
  readonly columns?: number
  readonly done?: boolean
}) {
  const style = {
    ...hueStyle(hue),
    "--cols": Math.max(1, Math.min(columns, run.total)),
  } as CSSProperties
  return (
    <span className={s.cluster} data-size={size} style={style} aria-hidden="true">
      {run.kinds.map((kind, index) => (
        <span
          key={index}
          className={s.tile}
          data-kind={kind}
          style={
            {
              "--i": index,
              "--level": kind === "progress" ? run.level : 0,
            } as CSSProperties
          }
        >
          <span className={s.fill} />
        </span>
      ))}
      {done ? (
        <span className={s.clusterTick}>
          <IconCheck size={12} stroke={3.5} />
        </span>
      ) : null}
    </span>
  )
}
