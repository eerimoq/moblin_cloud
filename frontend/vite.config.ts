import { existsSync } from "node:fs";
import { defineConfig } from "vite";
import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";

// On a custom domain (public/CNAME present) the site lives at the root.
// Until then GitHub Pages serves it from https://eerimoq.github.io/moblin_cloud/.
const base = existsSync("public/CNAME") ? "/" : "/moblin_cloud/";
const {
  LANDING_PAGE: landingPage,
  INSTANCE_NAME: instanceName,
  MAP_TILES_URL: mapTilesUrl,
  MAP_TILES_ATTRIBUTION: mapTilesAttribution,
} = process.env;

const pageEntries = [
  "index.html",
  "page/index.html",
  "dashboard/index.html",
  "account/index.html",
  "connect/index.html",
  "admin/index.html",
  "terms/index.html",
  "versions/index.html",
  "travels/index.html",
  "travels/embed/index.html",
  "404.html",
];
const pageDirectories = pageEntries
  .filter((entry) => entry.includes("/"))
  .map((entry) => entry.split("/")[0])
  .join("|");

export default defineConfig({
  base,
  plugins: [
    solid(),
    tailwindcss(),
    {
      name: "preload-fonts",
      transformIndexHtml: {
        order: "post",
        handler: (_, { bundle }) =>
          Object.keys(bundle ?? {})
            .filter((name) => /\/(fredoka|nunito-sans)-latin-\d+-normal-[^/]+\.woff2$/.test(name))
            .map((name) => ({
              tag: "link",
              attrs: {
                rel: "preload",
                href: base + name,
                as: "font",
                type: "font/woff2",
                crossorigin: "",
              },
              injectTo: "head",
            })),
      },
    },
    {
      name: "twitch-pages",
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url === `${base}config.js` && (landingPage || instanceName || mapTilesUrl)) {
            const config = {
              backendUrl: "/api",
              landingPage,
              instanceName,
              mapTilesUrl,
              mapTilesAttribution,
            };
            res.writeHead(200, { "content-type": "text/javascript" });
            res.end(`window.config = ${JSON.stringify(config)};`);
            return;
          }
          const host = new URL(`http://${req.headers.host ?? "localhost"}`);
          if (
            req.url?.startsWith("/api/auth/") &&
            req.url !== "/api/auth/platforms" &&
            host.hostname !== "localhost"
          ) {
            res.writeHead(302, { location: `http://localhost:${host.port}${req.url}` });
            res.end();
            return;
          }
          if (
            req.url &&
            new RegExp(
              `^${base}((dashboard/twitch|twitch|kick)/[^/?.]+|(twitch|kick)/[^/?.]+/travels|device/[^/?]+(/[^/?]+)?|monitor/[^/?]+|(?!(${pageDirectories})([/?]|$))\\w{3,25}(/(tip|travels))?)/?(\\?.*)?$`,
            ).test(req.url)
          ) {
            req.url = `${base}404.html`;
          }
          next();
        });
      },
    },
  ],
  server: {
    host: true,
    // Talk to a local backend (`just dev-backend`) during development.
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8080",
        ws: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
  build: {
    rollupOptions: {
      // One HTML entry per page. Sub pages live in their own directory so
      // GitHub Pages serves them at clean URLs like /account/.
      input: pageEntries,
    },
  },
});
