import { IconArrowsLeftRight, IconChecklist, IconListNumbers } from "@tabler/icons-react"

/** The places of the site the header links to. */
export const PLACES = [
  { to: "/rounds", label: "Rounds", icon: IconListNumbers },
  { to: "/compare", label: "Compare", icon: IconArrowsLeftRight },
  // Evaluating starts at the choice of a round, never inside the latest one.
  { to: "/evaluate", label: "Evaluate", icon: IconChecklist },
] as const
