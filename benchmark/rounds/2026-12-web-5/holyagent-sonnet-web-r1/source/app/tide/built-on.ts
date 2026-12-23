/** The day the site is built, `2026-1-31`: what a page shows until the browser gives its own day. */
export const builtOn = () => {
  const now = new Date()
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`
}
