import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: false,
      manifest: {
        name: "Parlons — Language tutor", short_name: "Parlons",
        theme_color: "#181818", background_color: "#181818", display: "standalone",
        icons: [{ src: "icon.svg", sizes: "any", type: "image/svg+xml" }],
      },
      workbox: { globIgnores: ["**/*.wasm", "**/lib-*.js", "**/worker-*.js", "**/llm-worker-*.js"], runtimeCaching: [{ urlPattern: /\/assets\/(lib|worker|llm-worker)-.*\.js$|\.wasm$/, handler: "CacheFirst", options: { cacheName: "engine" } }, { urlPattern: /^https:\/\/cdn\.jsdelivr\.net\//, handler: "CacheFirst", options: { cacheName: "engine-cdn" } }] },
    }),
  ],
  worker: { format: "es" },
  build: { target: "es2022" },
});
