/* @refresh reload */
import { lazy, Loading } from "solid-js";
import { render } from "@solidjs/web";
import "./index.css";
import { t } from "./i18n";
import NotFound from "./pages/NotFound";

const Page = lazy(() => import("./pages/Page"));
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const MapPage = lazy(() => import("./pages/Map"));

const path = location.pathname.slice(import.meta.env.BASE_URL.length);
const streamer = path.match(/^(twitch|kick)\/([^/]+)(\/map)?\/?$/);
const dashboard =
  /^(dashboard\/(twitch|kick)\/[^/]+|device\/[^/]+(\/[^/]+)?|monitor\/[^/]+)\/?$/.test(path);

if (streamer) {
  document.title = "Moblin";
} else if (dashboard) {
  document.title = t("Moblin Cloud – Moblin");
}

render(
  () => (
    <Loading>
      {streamer?.[3] ? (
        <MapPage
          platform={streamer[1] as "twitch" | "kick"}
          login={decodeURIComponent(streamer[2])}
        />
      ) : streamer ? (
        <Page platform={streamer[1] as "twitch" | "kick"} login={decodeURIComponent(streamer[2])} />
      ) : dashboard ? (
        <DashboardPage />
      ) : (
        <NotFound />
      )}
    </Loading>
  ),
  document.getElementById("root")!,
);
