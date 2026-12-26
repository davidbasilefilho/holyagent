import localFont from "next/font/local"

/** Newsreader, with optical sizes and true italics: the one face of the daybook. */
export const newsreader = localFont({
  src: [
    {
      path: "../../../node_modules/@fontsource-variable/newsreader/files/newsreader-latin-opsz-normal.woff2",
      style: "normal",
      weight: "200 800",
    },
    {
      path: "../../../node_modules/@fontsource-variable/newsreader/files/newsreader-latin-opsz-italic.woff2",
      style: "italic",
      weight: "200 800",
    },
  ],
  variable: "--font-daybook",
  display: "swap",
  fallback: ["Georgia", "Times New Roman", "serif"],
})
