// A real Bun build of the app with OpenTUI's Solid transform, as the starter's; fails when `src/`
// is gone.
import solidPlugin from "@opentui/solid/bun-plugin"

const result = await Bun.build({
  entrypoints: ["./src/main.tsx"],
  target: "bun",
  outdir: "./dist",
  external: ["@opentui/core-*"],
  plugins: [solidPlugin],
})
if (!result.success) {
  for (const log of result.logs) console.error(log)
  process.exit(1)
}
