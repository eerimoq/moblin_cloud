import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { defineConfig } from "vite";
import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";

// On a custom domain (public/CNAME present) the site lives at the root.
// Until then GitHub Pages serves it from https://eerimoq.github.io/moblin_cloud/.
const domain = existsSync("public/CNAME") ? readFileSync("public/CNAME", "utf8").trim() : null;
const base = domain ? "/" : "/moblin_cloud/";
const siteUrl = domain ? `https://${domain}/` : "https://eerimoq.github.io/moblin_cloud/";
const {
  LANDING_PAGE: landingPage,
  INSTANCE_NAME: instanceName,
  MAP_TILES_URL: mapTilesUrl,
  MAP_TILES_ATTRIBUTION: mapTilesAttribution,
  BACKEND_PROXY: backendProxy,
} = process.env;

const pageEntries = [
  "index.html",
  "page/index.html",
  "dashboard/index.html",
  "account/index.html",
  "connect/index.html",
  "ai/index.html",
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
      name: "site-url",
      transformIndexHtml: {
        order: "pre",
        handler: (html) => html.replaceAll("%SITE_URL%", siteUrl),
      },
    },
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
      name: "proxied-sign-in",
      configureServer(server) {
        if (!backendProxy) {
          return;
        }
        let pending: { verifier: string; origin: string } | null = null;
        server.middlewares.use((req, res, next) => {
          const host = req.headers.host ?? "localhost";
          const url = new URL(req.url ?? "/", `http://${host}`);
          const redirect = (location: string) => {
            res.writeHead(302, { location });
            res.end();
          };
          const login = url.pathname.match(/^\/api\/auth\/(twitch|kick)\/login$/);
          if (login && url.search === "") {
            const verifier = randomBytes(32).toString("base64url");
            const challenge = createHash("sha256").update(verifier).digest("base64url");
            pending = { verifier, origin: `http://${host}` };
            redirect(
              `${backendProxy}/auth/${login[1]}/login?port=${url.port || 80}&challenge=${challenge}`,
            );
            return;
          }
          if (url.pathname !== "/" || !pending) {
            next();
            return;
          }
          const { verifier, origin } = pending;
          const code = url.searchParams.get("code");
          const failure = ["signInFailed", "signInRefused", "signInBanned"].find((name) =>
            url.searchParams.has(name),
          );
          if (failure) {
            pending = null;
            redirect(`${origin}/#${failure}`);
          } else if (code) {
            pending = null;
            fetch(`${backendProxy}/auth/session`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ code, verifier }),
            })
              .then((response) => (response.ok ? response.json() : Promise.reject()))
              .then(({ session }: { session: string }) => redirect(`${origin}/#session=${session}`))
              .catch(() => redirect(`${origin}/#signInFailed`));
          } else {
            next();
          }
        });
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
    // Talk to a local backend (`just dev-backend`), or BACKEND_PROXY, during development.
    proxy: {
      "/api": {
        target: backendProxy || "http://127.0.0.1:8080",
        changeOrigin: Boolean(backendProxy),
        ws: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
      "^/\\.well-known/oauth-(protected-resource/api/mcp|authorization-server/api)$": {
        target: backendProxy || "http://127.0.0.1:8080",
        changeOrigin: Boolean(backendProxy),
        rewrite: (path) => path.replace("/api", ""),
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
