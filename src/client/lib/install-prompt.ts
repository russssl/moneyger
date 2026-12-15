type InstallEvent = Event & { prompt: () => Promise<{ outcome: "accepted" | "dismissed" }> }

let saved: InstallEvent | undefined
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())

// The browser offers installing once, early, so it is kept until the settings page asks for it
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault()
  saved = event as InstallEvent
  notify()
})
window.addEventListener("appinstalled", () => {
  saved = undefined
  notify()
})

export const subscribeToInstall = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export const installPrompt = () => saved
export const isInstalled = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true
export const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent)
