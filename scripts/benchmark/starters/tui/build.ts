// Bundles the app for Bun into `dist/`, with the Solid transform OpenTUI needs. OpenTUI's native
// library comes from one package per platform, resolved when the app starts, so those stay out.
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
