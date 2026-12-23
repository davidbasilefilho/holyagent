/** The day the site was built, for the first paint. Import it on the server only: a page passes it on. */
export const BUILT_ON = new Date().toISOString().slice(0, 10)
