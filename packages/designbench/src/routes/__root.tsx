/** @jsxImportSource react */
import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router"
import type { ReactNode } from "react"

import { OriginLink } from "../components/origin-link.tsx"
import { SessionControl } from "../components/session-control.tsx"
import { PageSkeleton } from "../components/skeleton.tsx"
import { Toasts } from "../components/ui/toast.tsx"
import { HintProvider } from "../components/ui/tooltip.tsx"
import { useBenchmark } from "../db/hooks.ts"
import { DbProvider } from "../db/provider.tsx"

import appCss from "../styles.css?url"

/** The root of the site: the document shell, the local database and the header every page shares. */
export const Route = createRootRoute({
  // The pages read a database that only exists in the browser, so the server renders the shell and
  // the browser renders the pages from its own cache.
  ssr: false,
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "color-scheme", content: "light dark" },
      { title: "Designbench" },
      {
        name: "description",
        content:
          "The rounds of the HolyAgent design benchmark: judge reports, gates, captures and the comparison of versions.",
      },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      // The site has no icon file; an empty data icon keeps the browser from asking for /favicon.ico.
      { rel: "icon", href: "data:," },
    ],
  }),
  shellComponent: Shell,
  component: App,
})

function Shell({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}

const NAV =
  "inline-flex h-11 items-center rounded-lg px-3 text-sm font-medium text-ink-2 hover:bg-surface-2 hover:text-ink aria-[current=page]:text-ink aria-[current=page]:underline aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-8"

/** The header: the name, the three places of the site and who is signed in. */
function Header() {
  const { rounds } = useBenchmark()
  const latest = [...rounds]
    .filter((round) => round.invalid === null)
    .toSorted((a, b) => b.startedAt.localeCompare(a.startedAt))[0]
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-2 sm:px-6">
        <OriginLink
          to="/"
          className="inline-flex h-11 items-center text-base font-semibold tracking-tight">
          Designbench
        </OriginLink>
        <nav
          aria-label="Main"
          className="order-3 -mx-3 flex w-full gap-1 overflow-x-auto sm:order-none sm:mx-0 sm:w-auto sm:flex-1">
          <OriginLink to="/" activeOptions={{ exact: true }} className={NAV}>
            Rounds
          </OriginLink>
          <OriginLink to="/compare" className={NAV}>
            Compare
          </OriginLink>
          <OriginLink
            to="/evaluate/$round"
            params={{ round: latest?.id ?? "latest" }}
            className={NAV}>
            Evaluate
          </OriginLink>
        </nav>
        <SessionControl />
      </div>
    </header>
  )
}

function App() {
  return (
    <HintProvider>
      <Toasts>
        <a
          href="#main"
          className="sr-only z-[70] rounded-lg bg-accent px-4 py-2 text-accent-ink focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
          Skip to the content
        </a>
        <DbProvider skeleton={<PageSkeleton />}>
          <Header />
          <main id="main" className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
            <Outlet />
          </main>
        </DbProvider>
      </Toasts>
    </HintProvider>
  )
}
