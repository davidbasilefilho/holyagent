import { CRASHING, INVISIBLE, NOISY, PLACEHOLDERS, SAME } from "../config.ts"

// Five looks, so the five visions render differently: colours, corners and the way regions flow.
const LOOKS = [
  { bg: "#101820", fg: "#f2f2f2", accent: "#fbbf24", radius: "4px", direction: "row" },
  { bg: "#fdf6e3", fg: "#073642", accent: "#cb4b16", radius: "16px", direction: "column" },
  { bg: "#0b3d2e", fg: "#e8fff3", accent: "#7ee8a6", radius: "0", direction: "row-reverse" },
  { bg: "#2b1b3f", fg: "#fbeaff", accent: "#ff7ad9", radius: "24px", direction: "column-reverse" },
  { bg: "#ffffff", fg: "#111111", accent: "#2563eb", radius: "8px", direction: "row" },
]

const TASKS = ["Write the design notes", "Review the pull request", "Plan the week", "Stretch"]

const vision = Number(new URLSearchParams(window.location.search).get("vision") ?? "1")
if (CRASHING.includes(vision)) throw new Error(`vision ${vision} cannot start`)
if (NOISY) console.error(`vision ${vision} failed to load its data`)

const look = (SAME ? LOOKS[0] : LOOKS[vision - 1]) ?? LOOKS[0]
if (look !== undefined)
  for (const [name, value] of Object.entries(look))
    document.documentElement.style.setProperty(`--${name}`, value)
// A window that paints one colour: the text and the accent take the background's.
if (INVISIBLE.includes(vision))
  for (const name of ["--fg", "--accent"])
    document.documentElement.style.setProperty(name, look?.bg ?? "#000")

const state = { selected: 0, held: false, slot: 9, running: false, review: false, seconds: 0 }

const render = () => {
  const root = document.getElementById("root")
  if (root === null) return
  if (PLACEHOLDERS.includes(vision)) {
    root.innerHTML = `<main data-starter-placeholder=""><h1>Vision ${vision}</h1><p>This vision has not been designed yet.</p></main>`
    return
  }
  if (state.review) {
    root.innerHTML = `<main><section><h1>Weekly review</h1><p>Planned 31 h, focused 24 h, 18 tasks done across the week.</p></section></main>`
    return
  }
  const status = state.running ? `Focus running: ${state.seconds} s on the task` : "Focus stopped"
  const moving = state.held ? `Moving to ${state.slot}:00` : "Nothing picked up"
  root.innerHTML = `<main>
    <section><h1>Tide · Vision ${SAME ? 1 : vision}</h1><ul role="listbox" aria-label="Unscheduled tasks">${TASKS.map(
      (task, index) =>
        `<li data-tide="task" role="option" aria-selected="${index === state.selected}">${task}</li>`,
    ).join("")}</ul></section>
    <section data-tide="timeline"><h1>Today</h1><p class="slot">${state.slot}:00</p><p>${moving}</p><p>${status}</p></section>
  </main>`
}

window.addEventListener("keydown", (event) => {
  if (event.key === "ArrowDown") state.selected = Math.min(state.selected + 1, TASKS.length - 1)
  else if (event.key === "ArrowUp") state.selected = Math.max(state.selected - 1, 0)
  else if (event.key === "Enter") state.held = !state.held
  else if (event.key === "ArrowRight" && state.held) state.slot += 1
  else if (event.key === "ArrowLeft" && state.held) state.slot -= 1
  else if (event.key === " ") state.running = !state.running
  else if (event.key === "w") state.review = !state.review
  else return
  event.preventDefault()
  render()
})

setInterval(() => {
  if (!state.running) return
  state.seconds += 1
  render()
}, 1000)

render()
