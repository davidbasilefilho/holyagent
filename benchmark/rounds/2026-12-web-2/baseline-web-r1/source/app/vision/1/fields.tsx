"use client"

import { Select } from "@base-ui/react/select"
import { IconCheck, IconSelector } from "@tabler/icons-react"
import { GeistSerif } from "geist/font/serif"

import { DURATION_CHOICES, TAGS, type TagId, formatDuration } from "../../../lib/tide"
import styles from "./broadsheet.module.css"

interface Option<V extends string> {
  readonly label: string
  readonly value: V
}

/** A Base UI select dressed in ink: a label, a ruled trigger and a paper list. */
export function InkSelect<V extends string>({
  label,
  value,
  options,
  onChange,
  compact = false,
}: {
  readonly label: string
  readonly value: V
  readonly options: readonly Option<V>[]
  readonly onChange: (value: V) => void
  readonly compact?: boolean
}) {
  return (
    <Select.Root
      items={options}
      value={value}
      onValueChange={(next) => {
        if (next !== null) onChange(next)
      }}
    >
      <div className={styles.field} data-compact={compact ? "" : undefined}>
        <Select.Label className={styles.fieldLabel}>{label}</Select.Label>
        <Select.Trigger className={styles.selectTrigger}>
          <Select.Value />
          <Select.Icon className={styles.selectIcon}>
            <IconSelector size={14} stroke={1.5} aria-hidden="true" />
          </Select.Icon>
        </Select.Trigger>
      </div>
      <Select.Portal>
        <Select.Positioner className={styles.selectPositioner} sideOffset={4} alignItemWithTrigger={false}>
          <Select.Popup className={`${styles.selectPopup} ${GeistSerif.variable}`}>
            <Select.List className={styles.selectList}>
              {options.map((option) => (
                <Select.Item key={option.value} value={option.value} className={styles.selectItem}>
                  <Select.ItemIndicator className={styles.selectItemIndicator}>
                    <IconCheck size={13} stroke={2} aria-hidden="true" />
                  </Select.ItemIndicator>
                  <Select.ItemText>{option.label}</Select.ItemText>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  )
}

export const TAG_OPTIONS: readonly Option<TagId>[] = TAGS.map((tag) => ({ label: tag.label, value: tag.id }))

export function durationOptions(current?: number): Option<string>[] {
  const values: number[] = [...DURATION_CHOICES]
  if (current !== undefined && !values.includes(current)) values.push(current)
  return values
    .toSorted((a, b) => a - b)
    .map((minutes) => ({ label: formatDuration(minutes), value: String(minutes) }))
}
