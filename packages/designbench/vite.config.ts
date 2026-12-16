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
      cloudflare: {
        wrangler: {
          name: "designbench",
          compatibility_flags: ["nodejs_compat"],
          vars: {
            DESIGNBENCH_ALLOWED_LOGIN: "davidbasilefilho",
            DESIGNBENCH_BASE_URL: "https://designbench.holyagent.workers.dev",
          },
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
