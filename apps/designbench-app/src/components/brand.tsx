/** @jsxImportSource react */

/**
 * The mark of the site: two bars of a bench, one per condition, side by side on one baseline. It is
 * decorative; the name beside it carries the meaning.
 */
export function BrandMark({ className }: { readonly className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={className} fill="none">
      <rect x="3" y="7" width="7" height="13" rx="1.5" className="fill-holyagent" />
      <rect x="14" y="4" width="7" height="16" rx="1.5" className="fill-baseline" />
      <rect x="1.5" y="20" width="21" height="1.5" rx="0.75" className="fill-ink" />
    </svg>
  )
}
