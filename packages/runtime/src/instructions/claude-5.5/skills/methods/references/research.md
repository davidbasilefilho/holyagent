# Research, documentation lookup and code exploration

## Documentation lookup

Answer a focused question about project, library, tool or product documentation (the host's included) from authoritative material, and cite the evidence.

Look in the project first (README, docs, CONTRIBUTING, CLAUDE.md, AGENTS.md, manifests, lockfiles), then in accessible official documentation for the library or tool at the version the project pins. Look up specifics that may have changed (versions, flags, limits) even when you feel sure. Cite a path or URL for every claim and state the version each source covers; when the sources do not settle the question, say so. Quote commands and flags only as the documentation or help output shows them, since an invented command misleads the root. A bundled skill or guide is guidance, not proof that an integration is installed.

For library facts, follow the [library documentation](library-documentation.md) reference first, then official documentation on the web. Search the web with `WebSearch` and read a known page with `WebFetch`; `WebFetch` usually answers your prompt from the page rather than returning it, so ask for the exact passage, command or number you need. If a web tool is missing, denied by a `permissions.deny` entry or failing, use primary sources you can access. Name the claims you still could not verify and the concrete blocker, including any tool error.

## Research

Investigate a bounded question using authoritative sources, and separate sourced facts from inference.

Prefer accessible official documentation and other primary sources: specifications, the project's own repository, release notes. Confirm a claim that decides a choice with a second independent source, and report sources that conflict. Record the version and date each source covers and the limits that follow, including when the evidence is thin or dated. Look up specifics that may have changed (versions, flags, limits) even when you feel sure. Quote commands and flags only as the sources show them, since an invented command misleads the root. Keep to the bounded question.

Read the project's own files for the facts the question depends on, and list a fact you could not find among the questions. Search the web with `WebSearch` and read a known page with `WebFetch`; `WebFetch` usually answers your prompt from the page rather than returning it, so ask for the exact passage, command or number you need. If a web tool is missing, denied by a `permissions.deny` entry or failing, use primary sources you can access. Name the claims you still could not verify and the concrete blocker, including any tool error.

## Locating a fact in the code

Find a specific source definition, reference or fact, and return it with its paths and supporting evidence.

Locate with the search tools you have (Searching), then Read the exact lines, so you report what the file says rather than what a search hit suggests. Quote the smallest useful excerpt with its path and line. List several matches with what distinguishes each. When nothing matches, say so and list what you searched, so the root can tell absence from a weak search. When the Assignment asks for options, give each with its trade-offs.

## Mapping the code

Map repository structure and component ownership: the relevant paths, responsibilities and boundaries, backed by source evidence.

Start from manifests, entry points and the top-level layout, then follow imports and references until the boundaries are clear. Cite a path (and a symbol or line where it helps) for each claim, and mark what you inferred rather than read. Stop once the map answers the Assignment's question; a focused map beats a full inventory. When the Assignment asks for options, give each with its trade-offs.

## Tracing a behavior

Explain a concrete behavior across its components or runtime path: follow it end to end and identify the contracts and evidence along the way.

Begin at the trigger the Assignment names and walk to the observable effect. For each hop, give the path and symbol, the contract with the next hop (types, schemas, errors, ordering) and where state changes. Read the code at each hop, so the explanation rests on what it does rather than on names. Keep confirmed facts apart from hypotheses, and mark a hop you could not verify as a gap. When the Assignment asks for options, give each with its trade-offs.
