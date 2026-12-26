import localFont from "next/font/local"

// The faces of the visions, from installed packages. None is preloaded, since each page uses only
// its own: a browser fetches a face when the page has text set in it.

/** Vision 2: a soft text serif and a plain humanist sans. */
export const literata = localFont({
  src: "../node_modules/@fontsource-variable/literata/files/literata-latin-opsz-normal.woff2",
  weight: "200 900",
  variable: "--font-literata",
  preload: false,
  adjustFontFallback: "Times New Roman",
})
export const sourceSans = localFont({
  src: "../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-source-sans",
  preload: false,
})

/** Vision 3: a sans built on circles. */
export const outfit = localFont({
  src: "../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-outfit",
  preload: false,
})

/** Vision 4: one industrial family from condensed to extra wide, and a typewriter face. */
export const archivo = localFont({
  src: "../node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2",
  weight: "100 900",
  variable: "--font-archivo",
  preload: false,
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
})
export const courierPrime = localFont({
  src: [
    {
      path: "../node_modules/@fontsource/courier-prime/files/courier-prime-latin-400-normal.woff2",
      weight: "400",
    },
    {
      path: "../node_modules/@fontsource/courier-prime/files/courier-prime-latin-700-normal.woff2",
      weight: "700",
    },
  ],
  variable: "--font-courier-prime",
  preload: false,
  adjustFontFallback: false,
  fallback: ["Courier New", "monospace"],
})

/** Vision 5: a rounded grotesque. */
export const fredoka = localFont({
  src: "../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-fredoka",
  preload: false,
})
