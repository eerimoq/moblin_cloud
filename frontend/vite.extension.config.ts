import { defineConfig, type Plugin } from "vite";
import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";

const {
  BACKEND_URL: backendUrl = "https://cloud-api.moblin.app",
  FRONTEND_URL: frontendUrl = "https://cloud.moblin.app",
  MAP_TILES_URL: mapTilesUrl,
  MAP_TILES_ATTRIBUTION: mapTilesAttribution,
} = process.env;

const config = (backendUrl: string) =>
  `window.config = ${JSON.stringify({ backendUrl, frontendUrl, mapTilesUrl, mapTilesAttribution })};\n`;

const configFile: Plugin = {
  name: "extension-config",
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url?.split("?")[0] === "/extension/config.js") {
        res.writeHead(200, { "content-type": "text/javascript" });
        res.end(config("/api"));
        return;
      }
      next();
    });
  },
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "extension/config.js", source: config(backendUrl) });
  },
};

export default defineConfig({
  base: "./",
  publicDir: false,
  plugins: [solid(), tailwindcss(), configFile],
  server: {
    host: true,
    port: 5174,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8080",
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
  build: {
    outDir: "extension/dist",
    emptyOutDir: true,
    rollupOptions: { input: "extension/panel.html" },
  },
});
