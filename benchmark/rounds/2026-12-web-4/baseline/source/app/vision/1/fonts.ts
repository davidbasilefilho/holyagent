import localFont from "next/font/local"

/** Figtree: a calm, open voice for Shoreline, with light proportional numerals for the tide. */
export const figtree = localFont({
  src: [
    {
      path: "../../../node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2",
      weight: "300 900",
      style: "normal",
    },
    {
      path: "../../../node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-italic.woff2",
      weight: "300 900",
      style: "italic",
    },
  ],
  variable: "--font-shoreline",
  display: "swap",
})
