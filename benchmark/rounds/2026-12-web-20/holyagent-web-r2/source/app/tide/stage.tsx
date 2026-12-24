"use client"

import { Tooltip } from "@base-ui/react/tooltip"
import {
  createContext,
  type ReactNode,
  type RefObject,
  use,
  useRef,
  useSyncExternalStore,
} from "react"

const StageContext = createContext<RefObject<HTMLDivElement | null> | null>(null)

/** The element that dialogs, menus and tooltips open in, so they keep the vision's own type. */
export const usePortalRoot = () => {
  const root = use(StageContext)
  if (root === null) throw new Error("usePortalRoot needs a Stage around it")
  return root
}

const never = () => () => undefined

/** Whether the page runs in the browser: only there is the day of the person reading it known. */
const useInBrowser = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  )

/**
 * The root of a vision. The export is made ahead of time, when nobody knows the reader's date, so
 * it holds the page's name alone, and the day itself is drawn once the browser has the clock.
 */
export const Stage = ({
  className,
  name,
  children,
}: {
  readonly className: string
  readonly name: string
  readonly children: ReactNode
}) => {
  const root = useRef<HTMLDivElement>(null)
  const ready = useInBrowser()
  return (
    <StageContext value={root}>
      <Tooltip.Provider delay={350}>
        <div ref={root} className={className} data-stage="">
          {ready ? (
            children
          ) : (
            <main className="visually-hidden">
              <h1>{name}</h1>
              <p>Tide is opening your day.</p>
            </main>
          )}
        </div>
      </Tooltip.Provider>
    </StageContext>
  )
}

/** A label that shows beside an icon button when it is pointed at or focused. */
export const Tip = ({
  label,
  className,
  children,
}: {
  readonly label: string
  readonly className: string | undefined
  readonly children: React.ReactElement
}) => {
  const root = usePortalRoot()
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal container={root}>
        <Tooltip.Positioner sideOffset={8} style={{ zIndex: 60 }}>
          <Tooltip.Popup className={className}>{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/** What a screen reader is told when something changed; it is never shown. */
export const Announcer = ({ text }: { readonly text: string }) => (
  <output className="visually-hidden">{text}</output>
)
