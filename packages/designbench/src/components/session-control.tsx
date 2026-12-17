/** @jsxImportSource react */
import { IconBrandGithub, IconLogout, IconUserCircle } from "@tabler/icons-react"
import { useState } from "react"

import { useSession } from "../db/hooks.ts"
import { useDb } from "../db/provider.tsx"
import { Button } from "./ui/button.tsx"
import { Popover } from "./ui/popover.tsx"

/** The sign-in answer of Better Auth: the GitHub address to send the browser to. */
interface SignInAnswer {
  readonly url?: string
}

/**
 * Who is signed in, and the way in. Reading is open to everyone; the maintainer and the
 * repository's collaborators with the lowest write permission (`push`, or `maintain` on an
 * organization's repository, unless the Worker names one) sign in with GitHub to evaluate.
 */
export function SessionControl() {
  const session = useSession()
  const { queryClient } = useDb()
  const [working, setWorking] = useState(false)
  const [failed, setFailed] = useState(false)

  const signIn = async () => {
    setWorking(true)
    setFailed(false)
    const response = await fetch("/api/auth/sign-in/social", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ provider: "github", callbackURL: window.location.pathname }),
    }).catch(() => undefined)
    const answer = (await response?.json().catch(() => ({}))) as SignInAnswer | undefined
    if (answer?.url === undefined) {
      setWorking(false)
      setFailed(true)
      return
    }
    window.location.href = answer.url
  }

  const signOut = async () => {
    setWorking(true)
    await fetch("/api/auth/sign-out", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    }).catch(() => undefined)
    await queryClient.invalidateQueries({ queryKey: ["designbench", "session"] })
    setWorking(false)
  }

  const signedIn = session.user !== null
  const name = session.user?.login ?? session.user?.name ?? ""
  const repository = session.repository === "" ? "the repository" : session.repository
  const role =
    session.role === "maintainer"
      ? "You maintain the benchmark and can evaluate."
      : session.role === "collaborator"
        ? `You can evaluate as a collaborator on ${repository}.`
        : "This account reads only."
  return (
    <Popover
      align="end"
      title={signedIn ? name : "Evaluate with GitHub"}
      trigger={
        <Button variant="ghost" size="sm" aria-label={signedIn ? `Account, ${name}` : "Sign in"}>
          {signedIn ? (
            <IconUserCircle aria-hidden size={18} />
          ) : (
            <IconBrandGithub aria-hidden size={18} />
          )}
          <span className="hidden sm:inline">{signedIn ? name : "Sign in"}</span>
        </Button>
      }>
      <p className="t-body text-ink-2">
        {signedIn
          ? role
          : session.configured
            ? `Reading is open to everyone. Collaborators on ${repository} sign in to score and annotate.`
            : "GitHub sign-in is not set up on this deployment, so nobody can evaluate yet."}
      </p>
      <div className="mt-4 flex items-center gap-2">
        <Button
          size="sm"
          variant={signedIn ? "quiet" : "primary"}
          disabled={working || (!signedIn && !session.configured)}
          onClick={() => {
            void (signedIn ? signOut() : signIn())
          }}>
          {signedIn ? (
            <IconLogout aria-hidden size={16} />
          ) : (
            <IconBrandGithub aria-hidden size={16} />
          )}
          {signedIn ? "Sign out" : "Sign in with GitHub"}
        </Button>
      </div>
      <p role="status" className="mt-2 t-body text-fail empty:hidden">
        {failed ? "Sign-in did not start. Try again in a moment." : ""}
      </p>
    </Popover>
  )
}
