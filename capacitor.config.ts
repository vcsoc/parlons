import type { CapacitorConfig } from "@capacitor/cli";
const config: CapacitorConfig = {
  appId: "app.parlons.tutor",
  appName: "Parlons",
  webDir: "dist",
  // Lets the app call LAN / localhost LLM servers over plain http from the native shell.
  server: { androidScheme: "https", cleartext: true },
};
export default config;
