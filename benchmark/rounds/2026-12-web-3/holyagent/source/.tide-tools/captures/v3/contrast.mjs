// Contrast check for the Nocturne palette (vision 3). Run: node .tide-tools/captures/v3/contrast.mjs
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const lum = (h) => {
  const [r, g, b] = hex(h).map(lin)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return ((x + 0.05) / (y + 0.05)).toFixed(2)
}
const surfaces = {
  ground: "#191c4b",
  face: "#1f2358",
  raised: "#252a70",
  raisedHi: "#2e3484",
}
const colors = {
  ink: "#eeecf7",
  inkSoft: "#b8bbe6",
  edge: "#8f96e0",
  lavender: "#b9a9f5",
  mint: "#8fe0c3",
  peach: "#f7bb98",
  sky: "#8fcbf6",
  rose: "#f5a5c6",
  amber: "#ffc85c",
  danger: "#ff9a9a",
}
for (const [name, c] of Object.entries(colors)) {
  console.log(
    name.padEnd(9),
    c,
    ...Object.entries(surfaces).map(([s, bg]) => `${s} ${ratio(c, bg)}`),
  )
}
for (const name of ["lavender", "mint", "peach", "sky", "rose", "amber", "ink", "danger"]) {
  console.log("ground text on", name, ratio(surfaces.ground, colors[name]))
}
