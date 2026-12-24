import { useSyncExternalStore } from "react"

const HIDE_INVALID = "designbench:hide-invalid"

const listeners = new Set<() => void>()

/**
 * Whether invalid rounds are hidden, from what a browser stored: on until the visitor turns the
 * switch off, so a missing, unreadable or unknown value hides them and a saved `0` shows them.
 */
export const hideInvalidFrom = (storage: Pick<Storage, "getItem"> | undefined): boolean => {
  try {
    return storage?.getItem(HIDE_INVALID) !== "0"
  } catch {
    return true
  }
}

const read = (): boolean =>
  hideInvalidFrom(typeof localStorage === "undefined" ? undefined : localStorage)

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key === HIDE_INVALID) listener()
  }
  window.addEventListener("storage", onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener("storage", onStorage)
  }
}

/** Saves whether invalid rounds are hidden; every page, and every open tab, follows at once. */
export const setHideInvalid = (hide: boolean): void => {
  try {
    localStorage.setItem(HIDE_INVALID, hide ? "1" : "0")
  } catch {
    // Storage may be blocked; the setting then lasts for this page only.
  }
  for (const listener of listeners) listener()
}

/**
 * Whether invalid rounds are left out everywhere: the landing page, the rounds list, the comparison
 * and the round pickers. It is a saved preference of this browser, set from the header, and on
 * until the visitor turns it off.
 */
export const useHideInvalid = (): boolean => useSyncExternalStore(subscribe, read, () => true)
