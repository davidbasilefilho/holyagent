/**
 * The day the export was built. The pages are rendered then, so the first render in a browser must
 * use the same day; `useToday` replaces it with the reader's own.
 */
export const BUILT_ON = new Date().toDateString()
