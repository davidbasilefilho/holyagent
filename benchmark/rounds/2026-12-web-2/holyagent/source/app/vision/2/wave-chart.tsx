"use client"

/** The wave chart of the weekly review: planned and focused time per day as smooth areas. */

import { useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react"

import type { ReviewDay } from "../../_tide/data"
import { formatDuration } from "../../_tide/time"
import styles from "./week.module.css"

const WIDTH = 560
const HEIGHT = 250
const LEFT = 40
const RIGHT = 20
const TOP = 18
const BOTTOM = 34

interface Point {
  readonly x: number
  readonly y: number
}

/** A smooth curve through the points that never overshoots them (monotone cubic). */
function wavePath(points: readonly Point[]): string {
  const first = points[0]
  if (first === undefined) return ""
  const count = points.length
  const slope: number[] = []
  for (let i = 0; i < count - 1; i += 1) {
    const a = points[i]
    const b = points[i + 1]
    if (a === undefined || b === undefined) continue
    slope.push((b.y - a.y) / (b.x - a.x))
  }
  const tangent: number[] = Array.from({ length: count }, () => 0)
  tangent[0] = slope[0] ?? 0
  tangent[count - 1] = slope[count - 2] ?? 0
  for (let i = 1; i < count - 1; i += 1) {
    const before = slope[i - 1] ?? 0
    const after = slope[i] ?? 0
    tangent[i] = before * after <= 0 ? 0 : (before + after) / 2
  }
  for (let i = 0; i < count - 1; i += 1) {
    const m = slope[i] ?? 0
    if (m === 0) {
      tangent[i] = 0
      tangent[i + 1] = 0
      continue
    }
    const a = (tangent[i] ?? 0) / m
    const b = (tangent[i + 1] ?? 0) / m
    const sum = a * a + b * b
    if (sum > 9) {
      const scale = 3 / Math.sqrt(sum)
      tangent[i] = scale * a * m
      tangent[i + 1] = scale * b * m
    }
  }
  let d = `M${first.x.toFixed(2)} ${first.y.toFixed(2)}`
  for (let i = 0; i < count - 1; i += 1) {
    const a = points[i]
    const b = points[i + 1]
    if (a === undefined || b === undefined) continue
    const third = (b.x - a.x) / 3
    d += `C${(a.x + third).toFixed(2)} ${(a.y + (tangent[i] ?? 0) * third).toFixed(2)} ${(b.x - third).toFixed(2)} ${(b.y - (tangent[i + 1] ?? 0) * third).toFixed(2)} ${b.x.toFixed(2)} ${b.y.toFixed(2)}`
  }
  return d
}

interface WaveChartProps {
  readonly week: readonly ReviewDay[]
}

export function WaveChart({ week }: WaveChartProps) {
  const [hover, setHover] = useState<number | null>(null)
  const peak = Math.max(...week.map((day) => Math.max(day.plannedMin, day.focusedMin)))
  const top = Math.ceil(peak / 120) * 120
  const innerW = WIDTH - LEFT - RIGHT
  const innerH = HEIGHT - TOP - BOTTOM
  const baseY = TOP + innerH
  const xOf = (index: number) => LEFT + (week.length === 1 ? innerW / 2 : (index / (week.length - 1)) * innerW)
  const yOf = (minutes: number) => TOP + innerH - (minutes / top) * innerH
  const planned = week.map((day, index) => ({ x: xOf(index), y: yOf(day.plannedMin) }))
  const focused = week.map((day, index) => ({ x: xOf(index), y: yOf(day.focusedMin) }))
  const plannedLine = wavePath(planned)
  const focusedLine = wavePath(focused)
  const area = (line: string, points: readonly Point[]) => {
    const last = points[points.length - 1]
    const first = points[0]
    if (last === undefined || first === undefined) return ""
    return `${line}L${last.x.toFixed(2)} ${baseY}L${first.x.toFixed(2)} ${baseY}Z`
  }
  const ticks: number[] = []
  for (let minutes = 0; minutes <= top; minutes += 120) ticks.push(minutes)

  const moveTo = (event: ReactPointerEvent<SVGRectElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    // The hit area reaches 10 units past the plot on each side.
    const x = ((event.clientX - box.left) / box.width) * (innerW + 20) - 10
    setHover(Math.max(0, Math.min(week.length - 1, Math.round((x / innerW) * (week.length - 1)))))
  }
  const hovered = hover === null ? undefined : week[hover]

  return (
    <figure className={styles.chart}>
      <figcaption className={styles.chartCaption}>
        <span className={styles.chartTitle}>Planned and focused hours by day</span>
        <span className={styles.legend}>
          <span className={styles.legendItem}>
            <svg width="26" height="10" viewBox="0 0 26 10" aria-hidden="true">
              <path d="M1 5h24" className={styles.legendPlanned} />
            </svg>
            Planned
          </span>
          <span className={styles.legendItem}>
            <svg width="26" height="10" viewBox="0 0 26 10" aria-hidden="true">
              <path d="M1 5h24" className={styles.legendFocused} />
            </svg>
            Focused
          </span>
        </span>
      </figcaption>
      <div className={styles.chartBox}>
        <svg
          className={styles.chartSvg}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={`Planned and focused hours for each day of the week. ${week
            .map(
              (day) =>
                `${day.dayLong}: ${formatDuration(day.focusedMin)} focused of ${formatDuration(day.plannedMin)} planned`,
            )
            .join(". ")}.`}
        >
          <defs>
            <linearGradient id="mp-wave-focus" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#5ee3f5" stopOpacity="0.5" />
              <stop offset="100%" stopColor="#5ee3f5" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id="mp-wave-plan" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#a9c3cf" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#a9c3cf" stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((minutes) => (
            <g key={minutes}>
              <line className={styles.grid} x1={LEFT} x2={WIDTH - RIGHT} y1={yOf(minutes)} y2={yOf(minutes)} />
              <text className={styles.axis} x={LEFT - 10} y={yOf(minutes)} textAnchor="end">
                {minutes / 60}h
              </text>
            </g>
          ))}
          {week.map((day, index) => (
            <text
              key={day.day}
              className={styles.axis}
              data-hot={hover === index ? "" : undefined}
              x={xOf(index)}
              y={HEIGHT - 10}
              textAnchor="middle"
            >
              {day.day}
            </text>
          ))}
          <path className={styles.areaPlanned} d={area(plannedLine, planned)} fill="url(#mp-wave-plan)" />
          <path className={styles.areaFocused} d={area(focusedLine, focused)} fill="url(#mp-wave-focus)" />
          <path className={styles.linePlanned} d={plannedLine} />
          <path className={styles.lineFocused} d={focusedLine} pathLength={1} />
          {hover === null ? null : (
            <line
              className={styles.crosshair}
              x1={xOf(hover)}
              x2={xOf(hover)}
              y1={TOP}
              y2={baseY}
            />
          )}
          {focused.map((point, index) => (
            <circle
              key={week[index]?.day ?? index}
              className={styles.dot}
              data-hot={hover === index ? "" : undefined}
              cx={point.x}
              cy={point.y}
              r={hover === index ? 6 : 4.5}
            />
          ))}
          <rect
            className={styles.chartHit}
            x={LEFT - 10}
            y={TOP}
            width={innerW + 20}
            height={innerH + BOTTOM}
            fill="transparent"
            onPointerMove={moveTo}
            onPointerDown={moveTo}
            onPointerLeave={() => setHover(null)}
          />
        </svg>
        {hovered === undefined || hover === null ? null : (
          <div
            className={styles.tooltip}
            style={{ "--at": `${(xOf(hover) / WIDTH) * 100}%` } as CSSProperties}
            aria-hidden="true"
          >
            <span className={styles.tooltipDay}>{hovered.dayLong}</span>
            <span className={styles.tooltipRow}>
              <span className={styles.swatchFocused} />
              Focused {formatDuration(hovered.focusedMin)}
            </span>
            <span className={styles.tooltipRow}>
              <span className={styles.swatchPlanned} />
              Planned {formatDuration(hovered.plannedMin)}
            </span>
          </div>
        )}
      </div>
      <table className={styles.srOnly}>
        <caption>Planned and focused time by day</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Planned</th>
            <th scope="col">Focused</th>
          </tr>
        </thead>
        <tbody>
          {week.map((day) => (
            <tr key={day.day}>
              <th scope="row">{day.dayLong}</th>
              <td>{formatDuration(day.plannedMin)}</td>
              <td>{formatDuration(day.focusedMin)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}
