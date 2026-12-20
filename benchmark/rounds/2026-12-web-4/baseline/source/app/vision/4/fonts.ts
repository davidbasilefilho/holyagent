import localFont from "next/font/local"

/** Nunito: rounded, heavy and friendly, up to weight 1000 for the chunky counts of Mosaic. */
export const nunito = localFont({
  src: [
    {
      path: "../../../node_modules/@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2",
      weight: "200 1000",
      style: "normal",
    },
  ],
  variable: "--font-mosaic",
  display: "swap",
})
