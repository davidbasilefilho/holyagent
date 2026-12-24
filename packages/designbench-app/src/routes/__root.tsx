/** @jsxImportSource react */
import { IconArrowsLeftRight, IconListNumbers } from "@tabler/icons-react"
import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
  useMatches,
  useRouter,
} from "@tanstack/react-router"
import { useEffect } from "react"
import type { ReactNode } from "react"

import { BrandMark } from "../components/brand.tsx"
import { LoadProblem } from "../components/load-problem.tsx"
import { OriginLink } from "../components/origin-link.tsx"
import { SessionControl } from "../components/session-control.tsx"
import { PageSkeleton } from "../components/skeleton.tsx"
import { Toasts } from "../components/ui/toast.tsx"
import { Hint, HintProvider } from "../components/ui/tooltip.tsx"
import { DbProvider } from "../db/provider.tsx"
import { cn } from "../lib/cn.ts"
import { keepCurrent } from "../lib/version.ts"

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
          "HolyAgent's design benchmark: one brief built with and without HolyAgent, judged blind, round after round.",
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

// The current page is a filled pill inside the button's own bounds: nothing is drawn outside it, so
// there is no edge to crowd the header's border or its tooltip.
const NAV =
  "press inline-flex h-10 items-center gap-2 rounded-lg px-2.5 text-[0.875rem] font-semibold text-ink-2 hover:bg-ink/6 hover:text-ink active:bg-ink/10 aria-[current=page]:bg-ink/8 aria-[current=page]:text-ink aria-[current=page]:hover:bg-ink/10 aria-[current=page]:active:bg-ink/12 sm:px-3"

// The tooltip clears the header's bottom edge, which sits 8px below the buttons.
const NAV_TIP_OFFSET = 14

/**
 * The header: the name, the two places of the site, the invalid-round preference and who is signed
 * in.
 */
function Header() {
  // A round is evaluated from its row in Rounds, so the header never picks one.
  const links = [
    { to: "/rounds", label: "Rounds", icon: IconListNumbers },
    { to: "/compare", label: "Compare", icon: IconArrowsLeftRight },
  ] as const
  // A design in full screen has the whole window, the header's place included.
  const covered = useMatches({
    select: (matches) => matches.some((match) => match.routeId === "/evaluate/$round/fullscreen"),
  })
  return (
    <header
      className={cn("sticky top-0 z-40 border-b border-line bg-surface", covered && "hidden")}>
      <div className="mx-auto flex h-14 w-full max-w-[100rem] items-center gap-1 px-2 sm:gap-4 sm:px-5">
        <OriginLink
          to="/"
          aria-label="designbench, home"
          className="press mr-1 inline-flex h-10 items-center gap-2 rounded-lg px-2 text-[0.9375rem] font-semibold tracking-tight hover:bg-ink/6 active:bg-ink/10">
          <BrandMark className="size-6" />
          <span className="hidden min-[420px]:inline">designbench</span>
        </OriginLink>
        <nav aria-label="Main" className="flex flex-1 items-center gap-0.5">
          {links.map(({ to, label, icon: Icon }) => (
            <Hint key={to} label={label} side="bottom" offset={NAV_TIP_OFFSET}>
              <OriginLink to={to} className={NAV} aria-label={label}>
                <Icon aria-hidden size={18} className="sm:hidden" />
                <span className="hidden sm:inline">{label}</span>
              </OriginLink>
            </Hint>
          ))}
        </nav>
        <SessionControl />
      </div>
    </header>
  )
}

function App() {
  const router = useRouter()
  useEffect(() => keepCurrent(router), [router])
  return (
    <HintProvider delay={300}>
      <Toasts>
        <a
          href="#main"
          className="sr-only z-[100] rounded-lg bg-ink px-4 py-2 font-semibold text-bg focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
          Skip to the content
        </a>
        <DbProvider skeleton={<PageSkeleton />}>
          <Header />
          <main id="main">
            <LoadProblem />
            <Outlet />
          </main>
        </DbProvider>
      </Toasts>
    </HintProvider>
  )
}
