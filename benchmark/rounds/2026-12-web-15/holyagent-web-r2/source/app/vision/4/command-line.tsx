import { Autocomplete } from "@base-ui/react/autocomplete"
import { IconArrowBackUp, IconCornerDownLeft } from "@tabler/icons-react"
import { type RefObject, useEffect, useState } from "react"

import { cx } from "../../tide/format"
import { focusSoon } from "../../tide/hooks"
import type { Notice, Planner, PlannerState } from "../../tide/planner"
import { run, suggest, type View } from "./commands"

import base from "../../tide/base.module.css"
import styles from "./punch.module.css"

/** The line that drives the day: typed on the left, answered on the right. */
export const CommandLine = ({
  planner,
  state,
  input,
  value,
  onValueChange,
  onShow,
}: {
  readonly planner: Planner
  readonly state: PlannerState
  readonly input: RefObject<HTMLInputElement | null>
  readonly value: string
  readonly onValueChange: (value: string) => void
  readonly onShow: (view: View) => void
}) => {
  const [answer, setAnswer] = useState<Notice>({
    text: "Ready. Type a command or point at a task.",
  })
  const [open, setOpen] = useState(false)
  const [highlighted, setHighlighted] = useState(false)
  useEffect(() => planner.onNotice(setAnswer), [planner])
  const lines = suggest(value, state.tasks)

  const submit = () => {
    if (value.trim() === "") return
    const problem = run(value, planner, planner.getState(), onShow)
    if (problem === null) onValueChange("")
    else setAnswer({ text: problem })
    setOpen(false)
  }

  return (
    <section className={styles.line} aria-label="Command line">
      <form
        className={styles.prompt}
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <label htmlFor="p-command">Command</label>
        <Autocomplete.Root
          items={lines}
          mode="none"
          value={value}
          onValueChange={onValueChange}
          open={open && lines.length > 0}
          onOpenChange={setOpen}
          onItemHighlighted={(item) => setHighlighted(item !== undefined)}
        >
          <Autocomplete.Input
            ref={input}
            id="p-command"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="add call mum 30m at 16:00"
            onKeyDown={(event) => {
              // Enter picks a highlighted suggestion, and otherwise runs the line as typed.
              if (event.key !== "Enter" || (open && highlighted)) return
              event.preventDefault()
              submit()
            }}
          />
          <Autocomplete.Portal>
            <Autocomplete.Positioner className={base.layer} align="start" sideOffset={3}>
              <Autocomplete.Popup className={cx(base.popup, styles.popup)}>
                <Autocomplete.List>
                  {(item: string) => (
                    <Autocomplete.Item
                      key={item}
                      value={item}
                      className={cx(base.option, styles.option)}
                      onClick={() => input.current?.focus()}
                    >
                      {item}
                    </Autocomplete.Item>
                  )}
                </Autocomplete.List>
              </Autocomplete.Popup>
            </Autocomplete.Positioner>
          </Autocomplete.Portal>
        </Autocomplete.Root>
        <button type="submit" className={styles.enter}>
          <IconCornerDownLeft size={20} stroke={2.5} aria-hidden="true" />
          Run
        </button>
      </form>
      <div className={styles.answer}>
        <output key={answer.text}>{answer.text}</output>
        {answer.undo !== undefined && (
          <button
            type="button"
            onClick={() => {
              answer.undo?.()
              focusSoon("[data-task]")
            }}
          >
            <IconArrowBackUp size={18} stroke={2.5} aria-hidden="true" />
            Undo
          </button>
        )}
      </div>
    </section>
  )
}
