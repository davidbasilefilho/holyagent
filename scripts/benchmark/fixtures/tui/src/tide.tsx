import { useKeyboard } from "@opentui/solid"
import { createSignal, For, onCleanup, Show } from "solid-js"

import { CRASHING, GARBAGE, NOISY, PLACEHOLDERS, SAME } from "./config.ts"

interface Look {
  readonly name: string
  readonly accent: string
  readonly background: string
  readonly direction: "row" | "column"
  readonly border: "single" | "double" | "rounded" | "heavy"
}

const LOOKS: ReadonlyArray<Look> = [
  {
    name: "Harbour",
    accent: "#5eead4",
    background: "#06202a",
    direction: "row",
    border: "rounded",
  },
  {
    name: "Ledger",
    accent: "#fbbf24",
    background: "#1c1408",
    direction: "column",
    border: "double",
  },
  { name: "Signal", accent: "#f472b6", background: "#1a0716", direction: "row", border: "heavy" },
  {
    name: "Paper",
    accent: "#1d4ed8",
    background: "#f5f1e8",
    direction: "column",
    border: "single",
  },
  { name: "Night", accent: "#a3e635", background: "#0b0f05", direction: "row", border: "single" },
]

const TASKS = ["Write the brief", "Review the draft", "Plan the week", "Call the bank"]

/** A small Tide vision for the capture tests: the shared keys move, schedule, time and review. */
export function Tide(props: { readonly number: number }) {
  if (CRASHING.includes(props.number)) throw new Error(`vision ${props.number} cannot start`)
  if (NOISY) console.error(`vision ${props.number} failed to load its data`)
  const look = LOOKS[(SAME ? 1 : props.number) - 1] ?? LOOKS[0]!
  const [selected, setSelected] = createSignal(0)
  const [slot, setSlot] = createSignal<number | undefined>(undefined)
  const [scheduled, setScheduled] = createSignal<Array<string>>([])
  const [running, setRunning] = createSignal(false)
  const [elapsed, setElapsed] = createSignal(0)
  const [review, setReview] = createSignal(false)
  const timer = setInterval(() => {
    if (running()) setElapsed((value) => value + 1)
  }, 100)
  onCleanup(() => clearInterval(timer))
  useKeyboard((key) => {
    if (key.name === "down") setSelected((value) => Math.min(TASKS.length - 1, value + 1))
    if (key.name === "up") setSelected((value) => Math.max(0, value - 1))
    if (key.name === "return") {
      if (slot() === undefined) setSlot(0)
      else {
        setScheduled((list) => [...list, `${TASKS[selected()]} @ ${9 + (slot() ?? 0)}:00`])
        setSlot(undefined)
      }
    }
    if (key.name === "right" && slot() !== undefined) setSlot((value) => (value ?? 0) + 1)
    if (key.name === "space") setRunning((value) => !value)
    if (key.name === "w") setReview((value) => !value)
  })
  if (PLACEHOLDERS.includes(props.number))
    return <text>This vision has not been designed yet.</text>
  return (
    <box flexDirection="column" backgroundColor={look.background} width="100%" height="100%">
      <text fg={look.accent}>
        <strong>Tide · {look.name}</strong>
        {GARBAGE ? "\u001b[38;2;255;0;0m" : ""}
      </text>
      <Show
        when={!review()}
        fallback={
          <text fg={look.accent}>Weekly review: 12 h planned, 9 h focused, 14 tasks done</text>
        }
      >
        <box flexDirection={look.direction} gap={1} flexGrow={1}>
          <box
            border
            borderStyle={look.border}
            borderColor={look.accent}
            title="Unscheduled"
            flexGrow={1}
          >
            <For each={TASKS}>
              {(task, index) => (
                <text fg={index() === selected() ? look.accent : undefined}>
                  {index() === selected() ? "› " : "  "}
                  {task}
                </text>
              )}
            </For>
          </box>
          <box
            border
            borderStyle={look.border}
            borderColor={look.accent}
            title="Today"
            flexGrow={1}
          >
            <Show when={slot() !== undefined}>
              <text>Moving to {9 + (slot() ?? 0)}:00</text>
            </Show>
            <For each={scheduled()}>{(entry) => <text>{entry}</text>}</For>
            <text>
              Focus {running() ? "running" : "paused"} {(elapsed() / 10).toFixed(1)} s
            </text>
          </box>
        </box>
      </Show>
    </box>
  )
}
