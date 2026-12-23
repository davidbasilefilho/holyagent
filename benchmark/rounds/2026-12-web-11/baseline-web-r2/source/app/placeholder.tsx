import { IconLayoutDashboard } from "@tabler/icons-react"

/** The page of a vision that has not been designed yet. */
export function Placeholder({ number }: { readonly number: number }) {
  return (
    <main data-starter-placeholder="">
      <h1>
        <IconLayoutDashboard aria-hidden="true" /> Vision {number}
      </h1>
      <p>This vision has not been designed yet.</p>
    </main>
  )
}
