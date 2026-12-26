// A five-page static app that stands in for an agent's work. The three constants let a test make
// a vision a placeholder, log a console error or break accessibility.
const PLACEHOLDERS = []
const NOISY = false
const INACCESSIBLE = false
const SAME = false

const COLORS = ["#ffe9e0", "#e0f2ff", "#e7ffe0", "#fff7d6", "#f1e0ff"]
const app = document.getElementById("app")

const render = () => {
  const match = /^\/vision\/(\d+)\/?$/.exec(location.pathname)
  const number = match === null ? 0 : Number(match[1])
  if (number < 1 || number > 5) {
    app.textContent = "Fixture index"
    return
  }
  const shade = SAME ? COLORS[0] : COLORS[number - 1]
  document.body.style.background = shade
  if (PLACEHOLDERS.includes(number)) {
    app.innerHTML = '<div data-starter-placeholder="">placeholder</div>'
    return
  }
  const kind = SAME ? 1 : number
  app.innerHTML =
    `<h1>Vision ${kind}</h1>` +
    `<p>Design number ${kind} shows today's tide for the harbour, with its own look and feel.</p>` +
    `<button type="button" id="toggle">Switch units</button>` +
    `<p id="units" aria-live="polite">metric</p>` +
    (INACCESSIBLE ? '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">' : "")
  document.getElementById("toggle").addEventListener("click", () => {
    const units = document.getElementById("units")
    units.textContent = units.textContent === "metric" ? "imperial" : "metric"
  })
  if (NOISY) console.error(`vision ${number} failed to load its data`)
}

render()
