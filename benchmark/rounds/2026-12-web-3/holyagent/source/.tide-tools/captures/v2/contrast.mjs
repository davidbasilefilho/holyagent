// Checks the contrast of the colour pairs vision 2 uses: node .tide-tools/captures/v2/contrast.mjs
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const lum = (h) => {
  const [r, g, b] = hex(h).map(lin)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

const C = {
  ground: "#e0f3f0",
  surface: "#f3fbf9",
  water: "#cbebe6",
  ink: "#0a3a40",
  soft: "#2a5a5f",
  control: "#3a7a7c",
  kelp: "#1d6a43",
  kelpSoft: "#a3dcb8",
  sand: "#f0d98c",
  sandSoft: "#f8ecc2",
  coral: "#a52e1e",
  coralSoft: "#f9d9d1",
  white: "#ffffff",
  deep: "#bfe6df",
  admin: "#d3e8ef",
  meeting: "#c6dcee",
  personal: "#e0efe3",
  health: "#cdebd9",
  faint: "#4b7176",
}

// [foreground, background, minimum]
const pairs = [
  ["ink", "ground", 4.5],
  ["ink", "surface", 4.5],
  ["ink", "water", 4.5],
  ["soft", "ground", 4.5],
  ["soft", "surface", 4.5],
  ["soft", "water", 4.5],
  ["soft", "deep", 4.5],
  ["soft", "admin", 4.5],
  ["soft", "meeting", 4.5],
  ["soft", "personal", 4.5],
  ["soft", "health", 4.5],
  ["ink", "kelpSoft", 4.5],
  ["soft", "kelpSoft", 4.5],
  ["white", "kelp", 4.5],
  ["ink", "sand", 4.5],
  ["ink", "sandSoft", 4.5],
  ["coral", "surface", 4.5],
  ["coral", "ground", 4.5],
  ["coral", "coralSoft", 4.5],
  ["ink", "coralSoft", 4.5],
  ["control", "surface", 3],
  ["control", "ground", 3],
  ["control", "water", 3],
  ["kelp", "surface", 3],
  ["kelp", "water", 3],
  ["ink", "deep", 4.5],
  ["faint", "white", 4.5],
  ["white", "ink", 4.5],
  ["kelp", "kelpSoft", 3],
  ["ink", "sand", 3],
]
let failed = 0
for (const [a, b, min] of pairs) {
  const value = ratio(C[a], C[b])
  const ok = value >= min
  if (!ok) failed += 1
  console.log(`${ok ? "ok  " : "FAIL"} ${a.padEnd(9)} on ${b.padEnd(9)} ${value.toFixed(2)} (min ${min})`)
}
console.log(failed === 0 ? "all pass" : `${failed} below the minimum`)
