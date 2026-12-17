import { createRoot } from "react-dom/client"

import { parseVision } from "../shared/vision.ts"

import "./styles.css"
import { VISIONS } from "./visions.ts"

// The main process opens the window on `index.html?vision=<n>`.
const number = parseVision([new URLSearchParams(window.location.search).get("vision") ?? "1"])
const Vision = VISIONS[number]
const root = document.getElementById("root")
if (Vision === undefined || root === null) throw new Error("no vision to show")

createRoot(root).render(<Vision />)
