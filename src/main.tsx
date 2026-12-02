import { Capacitor } from "@capacitor/core";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";
import { requestPersistence } from "./storage";
void requestPersistence();
const root = document.getElementById("root")!;
createRoot(root, {
  onUncaughtError(error) {
    console.error(error);
    const notice = document.createElement("div");
    notice.className = "recovery";
    notice.textContent = "Parlons hit an unexpected error. Reload the app to try again. Your settings and downloaded models are kept.";
    const reload = document.createElement("button");
    reload.textContent = "Reload Parlons";
    reload.onclick = () => location.reload();
    notice.append(reload);
    root.replaceChildren(notice);
  },
}).render(<App />);

if (navigator.serviceWorker) {
  if (Capacitor.isNativePlatform()) {
    // Packaged assets follow APK updates, not the web app's precached index.
    void navigator.serviceWorker.getRegistration().then((registration) => registration?.unregister()).catch(() => {});
  } else if (import.meta.env.PROD) {
    void navigator.serviceWorker.register("/sw.js").catch(console.warn);
  }
}
