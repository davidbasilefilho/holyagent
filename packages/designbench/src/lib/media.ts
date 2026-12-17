import { useSyncExternalStore } from "react"

/**
 * Whether a media query matches, kept current as the window changes. On the server, and before the
 * page hydrates, it is `false`, so wide-screen layouts start from the narrow one.
 */
export const useMedia = (query: string): boolean =>
  useSyncExternalStore(
    (listener) => {
      const list = window.matchMedia(query)
      list.addEventListener("change", listener)
      return () => list.removeEventListener("change", listener)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
