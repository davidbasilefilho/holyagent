/**
 * Names a vision's typefaces on the document root, as `--display` and the like. Dialogs, notices
 * and tooltips are drawn outside the vision's own markup and need them there.
 */
export function TypeVariables({ faces }: { readonly faces: Readonly<Record<string, string>> }) {
  const rules = Object.entries(faces).map(([name, family]) => `--${name}:${family};`)
  return <style>{`:root{${rules.join("")}}`}</style>
}
