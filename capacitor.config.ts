import type { CapacitorConfig } from "@capacitor/cli";
const config: CapacitorConfig = {
  appId: "app.parlons.tutor",
  appName: "Parlons",
  webDir: "dist",
  backgroundColor: "#181818",
  // Lets the app call LAN / localhost LLM servers over plain http from the native shell.
  server: { androidScheme: "https", cleartext: true, appStartPath: "/index.html?native=1" },
  android: { allowMixedContent: true }, // https app origin -> http LAN servers (Ollama etc.)
  plugins: { SplashScreen: { launchAutoHide: true, backgroundColor: "#181818" }, StatusBar: { style: "DARK", backgroundColor: "#181818" } },
};
export default config;
