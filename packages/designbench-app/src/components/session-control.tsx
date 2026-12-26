/** @jsxImportSource react */
import { IconBrandGithub, IconLogout } from "@tabler/icons-react"
import { useState } from "react"

import { useSession } from "../db/hooks.ts"
import { useDb } from "../db/provider.tsx"
import { Avatar } from "./ui/avatar.tsx"
import { Button } from "./ui/button.tsx"
import { useContextOpen } from "./ui/context.ts"
import { Popover } from "./ui/popover.tsx"
import { useToasts } from "./ui/toast.tsx"

/** The sign-in answer of Better Auth: the GitHub address to send the browser to. */
interface SignInAnswer {
  readonly url?: string
}

/**
 * Starts the sign-in with GitHub, which comes back to the page and the view it was started from.
 * `working` is true from the press until the browser leaves for GitHub.
 */
export const useSignIn = (): { readonly signIn: () => void; readonly working: boolean } => {
  const [working, setWorking] = useState(false)
  const toasts = useToasts()
  const start = async () => {
    setWorking(true)
    const response = await fetch("/api/auth/sign-in/social", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        provider: "github",
        callbackURL: `${window.location.pathname}${window.location.search}`,
      }),
    }).catch(() => undefined)
    const answer = (await response?.json().catch(() => ({}))) as SignInAnswer | undefined
    if (answer?.url === undefined) {
      setWorking(false)
      toasts.add({
        title: "Sign-in did not start",
        description: "Try again in a moment.",
      })
      return
    }
    window.location.href = answer.url
  }
  return { signIn: () => void start(), working }
}

/**
 * Who is signed in, and the way in. Reading is open to everyone; the maintainer and the
 * repository's collaborators with the lowest write permission (`push`, or `maintain` on an
 * organization's repository, unless the Worker names one) sign in with GitHub to evaluate.
 */
export function SessionControl() {
  const session = useSession()
  const { queryClient } = useDb()
  const [leaving, setLeaving] = useState(false)
  const { signIn, working: arriving } = useSignIn()
  const working = leaving || arriving
  // A right-click on the button opens the same panel at the pointer.
  const context = useContextOpen()

  const signOut = async () => {
    setLeaving(true)
    await fetch("/api/auth/sign-out", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    }).catch(() => undefined)
    await queryClient.invalidateQueries({ queryKey: ["designbench", "session"] })
    setLeaving(false)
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
  // Signing in is the one thing a signed-out visitor can do here, so the button does it directly,
  // with no panel to open first; the panel stays for what needs explaining.
  if (!signedIn && session.configured)
    return (
      <Button variant="ghost" size="sm" disabled={working} onClick={signIn}>
        <IconBrandGithub aria-hidden size={18} />
        <span className="hidden sm:inline">Sign in</span>
        <span className="sr-only sm:hidden">Sign in with GitHub</span>
      </Button>
    )
  return (
    <Popover
      {...context.popup}
      align="end"
      title={signedIn ? name : "Evaluate with GitHub"}
      trigger={
        <Button
          variant="ghost"
          size="sm"
          aria-label={signedIn ? `Account, ${name}` : "Sign in"}
          {...context.target}>
          {signedIn ? (
            <Avatar image={session.user?.image ?? null} size={20} />
          ) : (
            <IconBrandGithub aria-hidden size={18} />
          )}
          <span className="hidden sm:inline">{signedIn ? name : "Sign in"}</span>
        </Button>
      }>
      <div className="flex items-center gap-3">
        <span className={signedIn ? "contents" : "hidden"}>
          <Avatar image={session.user?.image ?? null} size={40} />
        </span>
        <p className="t-body text-ink-2">
          {signedIn
            ? role
            : "GitHub sign-in is not set up on this deployment, so nobody can evaluate yet."}
        </p>
      </div>
      <div className="mt-4 flex items-center gap-2">
        <Button
          size="sm"
          variant={signedIn ? "quiet" : "primary"}
          disabled={working || (!signedIn && !session.configured)}
          onClick={() => {
            if (signedIn) void signOut()
            else signIn()
          }}>
          {signedIn ? (
            <IconLogout aria-hidden size={16} />
          ) : (
            <IconBrandGithub aria-hidden size={16} />
          )}
          {signedIn ? "Sign out" : "Sign in with GitHub"}
        </Button>
      </div>
    </Popover>
  )
}
