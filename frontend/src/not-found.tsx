/* @refresh reload */
import { lazy, Loading } from "solid-js";
import { render } from "@solidjs/web";
import "./index.css";
import { t } from "./i18n";
import NotFound from "./pages/NotFound";

const Page = lazy(() => import("./pages/Page"));
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const TravelsPage = lazy(() => import("./pages/Travels"));
const StreamerPage = lazy(() => import("./pages/Streamer"));

const path = location.pathname.slice(import.meta.env.BASE_URL.length);
const streamer = path.match(/^(twitch|kick)\/([^/]+)(\/travels)?\/?$/);
const dashboard =
  /^(dashboard\/(twitch|kick)\/[^/]+|device\/[^/]+(\/[^/]+)?|monitor\/[^/]+)\/?$/.test(path);

const named =
  streamer || dashboard ? null : path.match(/^([A-Za-z0-9_]{3,25})(?:\/(tip|travels))?\/?$/);

if (streamer || named) {
  document.title = "Moblin";
} else if (dashboard) {
  document.title = t("Moblin Cloud – Moblin");
}

render(
  () => (
    <Loading>
      {streamer?.[3] || named?.[2] === "travels" ? (
        <TravelsPage />
      ) : streamer ? (
        <Page platform={streamer[1] as "twitch" | "kick"} login={decodeURIComponent(streamer[2])} />
      ) : named?.[2] ? (
        <Page login={named[1]} />
      ) : named ? (
        <StreamerPage login={named[1]} />
      ) : dashboard ? (
        <DashboardPage />
      ) : (
        <NotFound />
      )}
    </Loading>
  ),
  document.getElementById("root")!,
);
