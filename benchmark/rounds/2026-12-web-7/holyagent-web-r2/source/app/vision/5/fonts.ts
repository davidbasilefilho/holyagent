import localFont from "next/font/local"

/** A rounded, bouncy grotesque for everything in this vision. */
export const fredoka = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-fredoka",
  fallback: ["Arial Rounded MT Bold", "system-ui", "sans-serif"],
})
