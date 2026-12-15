/**
 * The HTML shell every benchmark page shares: the local viewer, the run pages publish renders and
 * the Worker. It imports nothing, so the Worker bundle stays free of Node and Effect.
 */

const ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}

/** Escapes text for HTML. Every value a manifest, a capture or a round file holds goes through it. */
export const esc = (value: string | number) =>
  String(value).replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c)

const STYLE = `
body{font:14px/1.45 system-ui,sans-serif;margin:0;padding:1.5rem;color:#1b1f23;background:#fafafa}
h1{font-size:1.3rem;margin:0 0 1rem}h2{font-size:1.05rem;margin:1.5rem 0 .5rem}h3{font-size:.95rem;margin:1rem 0 .4rem}
table{border-collapse:collapse;width:100%;background:#fff}th,td{border:1px solid #d0d7de;padding:.35rem .6rem;text-align:left;vertical-align:top}
th{background:#f0f2f4;font-weight:600}a{color:#0550ae}code{background:#eef0f2;padding:0 .25rem}
.pass{color:#116329;font-weight:600}.fail{color:#a40e26;font-weight:600}.skipped{color:#6e7781}
.cell{margin:.25rem 0 .75rem;color:#57606a}.cols{display:grid;grid-template-columns:1fr 1fr;gap:1rem}
.shots{display:grid;grid-template-columns:repeat(3,1fr);gap:.4rem}.shots figure{margin:0}
.shots img{width:100%;border:1px solid #d0d7de;background:#fff}figcaption{font-size:.8rem;color:#57606a}
video{width:100%;background:#000}pre{white-space:pre-wrap;margin:.2rem 0;font-size:.8rem}
form{margin:1rem 0;display:flex;gap:.5rem;align-items:center;flex-wrap:wrap}
.badge{display:inline-block;padding:0 .4rem;border-radius:.6rem;background:#eef0f2;font-size:.8rem}
.invalid{color:#6e7781}.invalid td,.invalid th{background:#f6f8fa}.warn{border:1px solid #d4a72c;background:#fff8c5;padding:.5rem .75rem;margin:.5rem 0}
.num{text-align:right;white-space:nowrap}
`

/** Wraps a body in the page every benchmark view shares; `title` is escaped here. */
export const page = (title: string, body: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${STYLE}</style></head><body>${body}</body></html>`
