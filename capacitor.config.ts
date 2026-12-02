import type { CapacitorConfig } from "@capacitor/cli";
const config: CapacitorConfig = {
  appId: "app.parlons.tutor",
  appName: "Parlons",
  webDir: "dist",
  // Lets the app call LAN / localhost LLM servers over plain http from the native shell.
  server: { androidScheme: "https", cleartext: true, appStartPath: "/index.html?native=1" },
  android: { allowMixedContent: true }, // https app origin -> http LAN servers (Ollama etc.)
  plugins: { SplashScreen: { launchAutoHide: true, backgroundColor: "#0f172a" }, StatusBar: { style: "DARK", backgroundColor: "#0f172a" } },
};
export default config;
