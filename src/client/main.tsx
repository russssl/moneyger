import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "@fontsource/ibm-plex-sans/400.css"
import "@fontsource/ibm-plex-sans/500.css"
import "@fontsource/ibm-plex-sans/600.css"
import "@fontsource/ibm-plex-mono/400.css"
import "@fontsource/ibm-plex-mono/500.css"
import "@fontsource/ibm-plex-mono/600.css"
import "@/client/styles/globals.css"
import "@/client/lib/install-prompt"
import App from "./App"

// It only ever touches /assets/, which the dev server doesn't have
if ("serviceWorker" in navigator) {
  void navigator.serviceWorker.register("/sw.js")
}

const root = document.getElementById("root")
if (!root) throw new Error("Root element not found")

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
