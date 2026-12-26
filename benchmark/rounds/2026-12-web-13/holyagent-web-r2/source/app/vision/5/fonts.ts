import localFont from "next/font/local"

/** The rounded, slightly quirky grotesque of the whole vision, heavy where it speaks up. */
export const pebbly = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-standard-normal.woff2",
  weight: "300 700",
  variable: "--font-pebbly",
  declarations: [{ prop: "font-stretch", value: "75% 125%" }],
  fallback: ["Arial Rounded MT Bold", "system-ui", "sans-serif"],
})
