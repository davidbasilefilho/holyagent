import babel from "@rolldown/plugin-babel"
import tailwindcss from "@tailwindcss/vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import react, { reactCompilerPreset } from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import type { PluginOption } from "vite"

// Nitro's types pull in Vite's client types, which widen `process.env` for the whole repository's
// type check. The specifier is a variable so that only this build file loads the module, never
// the type checker.
const nitroModule = "nitro/vite"
const { nitro } = (await import(nitroModule)) as {
  nitro: (options?: Record<string, unknown>) => PluginOption
}

export default defineConfig({
  plugins: [
    tailwindcss(),
    tanstackStart(),
    nitro({
      preset: "cloudflare_module",
      plugins: ["./src/server/startup.ts"],
      // Live updates: Nitro forwards WebSocket upgrades to its `$DurableObject` when the binding
      // below is declared, and `src/server/live.ts` broadcasts each stored change through it.
      features: { websocket: true },
      // The built designs run in a frame without an origin of their own (sandboxed without
      // allow-same-origin), and opening one directly sandboxes it the same way, so a design's
      // scripts never run with this site's origin. Its fonts and data files are then
      // cross-origin requests, which these public, credential-free files allow.
      routeRules: {
        "/sites/**": {
          headers: {
            "content-security-policy":
              "sandbox allow-scripts allow-forms allow-modals allow-popups",
            "access-control-allow-origin": "*",
          },
        },
      },
      cloudflare: {
        wrangler: {
          name: "designbench",
          compatibility_flags: ["nodejs_compat"],
          vars: {
            DESIGNBENCH_ALLOWED_LOGIN: "davidbasilefilho",
            DESIGNBENCH_BASE_URL: "https://designbench.holyagent.workers.dev",
          },
          // The one Durable Object every open page keeps a hibernating WebSocket to. SQLite-backed,
          // the storage class every Workers plan offers.
          durable_objects: {
            bindings: [{ name: "$DurableObject", class_name: "$DurableObject" }],
          },
          migrations: [{ tag: "live-v1", new_sqlite_classes: ["$DurableObject"] }],
          // The deploy script replaces the id with the real database's before it deploys.
          d1_databases: [
            {
              binding: "DB",
              database_name: "designbench",
              database_id: "00000000-0000-0000-0000-000000000000",
            },
          ],
        },
      },
    }),
    react(),
    babel({ presets: [reactCompilerPreset()] }),
  ],
})
