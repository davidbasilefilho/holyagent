import localFont from "next/font/local"

/** A rounded, slightly quirky grotesque, heavy for headings and the timer, regular to read. */
export const fredoka = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-standard-normal.woff2",
  weight: "300 700",
  variable: "--font-fredoka",
  declarations: [{ prop: "font-stretch", value: "75% 125%" }],
})
