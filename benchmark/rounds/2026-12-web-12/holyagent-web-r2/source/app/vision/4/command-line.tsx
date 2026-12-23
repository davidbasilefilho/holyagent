"use client"

import { Autocomplete } from "@base-ui/react/autocomplete"
import { Button } from "@base-ui/react/button"
import type { RefObject } from "react"

import type { Task } from "../../tide/data"
import { COMMANDS, suggest } from "./commands"

import s from "./vision.module.css"

const describe = (suggestion: string) => COMMANDS.find(({ verb }) => verb === suggestion.trim())

/** The line that drives the whole day: it suggests commands, then the tasks they can take. */
export const CommandLine = ({
  line,
  setLine,
  run,
  tasks,
  inputRef,
  skin,
}: {
  readonly line: string
  readonly setLine: (line: string) => void
  readonly run: () => void
  readonly tasks: ReadonlyArray<Task>
  readonly inputRef: RefObject<HTMLInputElement | null>
  readonly skin: string
}) => (
  <form
    className={s.line}
    onSubmit={(event) => {
      event.preventDefault()
      run()
    }}
  >
    <Autocomplete.Root
      items={suggest(line, tasks)}
      filter={null}
      value={line}
      onValueChange={(value) => setLine(value)}
      openOnInputClick
    >
      <span className={s.prompt} aria-hidden="true">
        &gt;
      </span>
      <Autocomplete.Input
        ref={inputRef}
        className={s.input}
        aria-label="Command"
        aria-description="Press slash anywhere to come here. Try: add buy stamps 15m, start budget, stop."
        placeholder="add buy stamps 15m"
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
      />
      <Autocomplete.Portal>
        <Autocomplete.Positioner className={`${s.over} ${skin}`} sideOffset={3} align="start">
          <Autocomplete.Popup className={s.offers}>
            <Autocomplete.List>
              {(suggestion: string) => {
                const command = describe(suggestion)
                return (
                  <Autocomplete.Item key={suggestion} value={suggestion} className={s.offer}>
                    <b>{suggestion}</b>
                    {command !== undefined && (
                      <>
                        <span>{command.rest}</span>
                        <em>{command.what}</em>
                      </>
                    )}
                  </Autocomplete.Item>
                )
              }}
            </Autocomplete.List>
          </Autocomplete.Popup>
        </Autocomplete.Positioner>
      </Autocomplete.Portal>
    </Autocomplete.Root>
    <Button type="submit" className={s.go}>
      Run
    </Button>
  </form>
)
