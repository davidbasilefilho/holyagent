/** @jsxImportSource react */
import { IconBrandGithub, IconLogout, IconShieldCheck } from "@tabler/icons-react"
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
 * Who is signed in, and the way to sign in. Anyone can read; only the configured maintainer can
 * evaluate, so this is where that is said, in the same place whether sign-in is set up or not.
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
  return (
    <Popover
      title={
        signedIn
          ? `Signed in as ${session.user?.login ?? session.user?.name}`
          : "Evaluating is for the maintainer"
      }
      trigger={
        <Button variant="ghost" size="sm" aria-label={signedIn ? "Account" : "Sign in"}>
          <IconBrandGithub aria-hidden size={18} />
          <span className="hidden sm:inline">
            {signedIn ? (session.user?.login ?? session.user?.name) : "Sign in"}
          </span>
        </Button>
      }>
      <p>
        {signedIn
          ? session.canEvaluate
            ? "You can score criteria and attach notes."
            : `Only ${session.allowedLogin} can evaluate, so this account reads only.`
          : session.configured
            ? `Everyone can read the rounds. Only ${session.allowedLogin} can evaluate, and signs in with GitHub.`
            : "GitHub sign-in is not set up on this deployment, so nobody can evaluate yet. Reading stays open."}
      </p>
      <div className="mt-3 flex items-center gap-2">
        <Button
          size="sm"
          variant={signedIn ? "outline" : "solid"}
          disabled={working || (!signedIn && !session.configured)}
          onClick={() => {
            void (signedIn ? signOut() : signIn())
          }}>
          {signedIn ? (
            <IconLogout aria-hidden size={16} />
          ) : (
            <IconShieldCheck aria-hidden size={16} />
          )}
          {signedIn ? "Sign out" : "Sign in with GitHub"}
        </Button>
      </div>
      <p role="status" className="mt-2 text-fail">
        {failed ? "Sign-in did not start. Try again in a moment." : ""}
      </p>
    </Popover>
  )
}
