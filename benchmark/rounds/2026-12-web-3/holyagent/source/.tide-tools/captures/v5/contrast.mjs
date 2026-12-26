// Contrast check for the Pebble palette: node .tide-tools/captures/v5/contrast.mjs
const lum = (hex) => {
  const n = parseInt(hex.slice(1), 16)
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    v /= 255
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
const cr = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return ((x + 0.05) / (y + 0.05)).toFixed(2)
}

const palette = {
  ground: "#CFC9F9",
  groove: "#E9E6FD",
  paper: "#F6F4FF",
  sand: "#C3BCF2",
  ink: "#2B1241",
  ink2: "#4B3571",
}
const cats = {
  peach: ["#FFC9A9", "#FF9F72", "#8F3A10"],
  mint: ["#B5EBD2", "#6FD3A5", "#16694A"],
  butter: ["#FFE98F", "#F5CB3C", "#6E5600"],
  sky: ["#B3DEF8", "#6DB8EE", "#1E5E94"],
  rose: ["#F9BFDC", "#EE86BA", "#A12C67"],
}
const { ground, groove, paper, sand, ink, ink2 } = palette
for (const [name, bg] of Object.entries({ ground, groove, paper, sand })) {
  console.log(`ink on ${name}: ${cr(ink, bg)}   ink2 on ${name}: ${cr(ink2, bg)}`)
}
for (const [name, [fill, deep, edge]] of Object.entries(cats)) {
  console.log(
    `${name}: ink/fill ${cr(ink, fill)}  ink/deep ${cr(ink, deep)}  ink2/fill ${cr(ink2, fill)}  ` +
      `edge/ground ${cr(edge, ground)}  edge/groove ${cr(edge, groove)}  edge/sand ${cr(edge, sand)}  ` +
      `edge/paper ${cr(edge, paper)}  edge/fill ${cr(edge, fill)}  edge/deep ${cr(edge, deep)}`,
  )
}
console.log(`paper on ink: ${cr(paper, ink)}  ink2 on paper: ${cr(ink2, paper)}`)

// The danger color (inline errors, the overlap warning) on the surfaces it appears on, and on the
// blocked preview, which is danger at 16% over the groove.
const danger = "#A1123F"
const mix = (a, b, t) =>
  "#" +
  [16, 8, 0]
    .map((shift) => {
      const av = (parseInt(a.slice(1), 16) >> shift) & 255
      const bv = (parseInt(b.slice(1), 16) >> shift) & 255
      return Math.round(av * t + bv * (1 - t))
        .toString(16)
        .padStart(2, "0")
    })
    .join("")
const blocked = mix(danger, groove, 0.16)
console.log(
  `danger on ground ${cr(danger, ground)}  groove ${cr(danger, groove)}  paper ${cr(danger, paper)}  ` +
    `sand ${cr(danger, sand)}  blocked preview ${cr(danger, blocked)}`,
)
