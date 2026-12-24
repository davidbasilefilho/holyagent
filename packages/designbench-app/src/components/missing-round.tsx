/** @jsxImportSource react */
import { IconArrowLeft } from "@tabler/icons-react"

import { cn } from "../lib/cn.ts"
import { OriginLink } from "./origin-link.tsx"
import { Page, PageHead } from "./page.tsx"
import { buttonClass } from "./ui/button.tsx"

/** The page of an address that names a round the benchmark does not have, with the way back. */
export function MissingRound({ id }: { readonly id: string }) {
  return (
    <Page className="flex flex-col gap-6">
      <PageHead title={`No round called ${id}`} lead="It is not among the recorded rounds." />
      <OriginLink to="/rounds" className={cn(buttonClass("quiet"), "w-fit")}>
        <IconArrowLeft aria-hidden size={18} />
        All rounds
      </OriginLink>
    </Page>
  )
}
