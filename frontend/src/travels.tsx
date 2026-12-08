/* @refresh reload */
import { lazy, Loading } from "solid-js";
import { render } from "@solidjs/web";
import "./index.css";

const SharedTravels = lazy(() => import("./pages/SharedTravels"));

render(
  () => (
    <Loading>
      <SharedTravels />
    </Loading>
  ),
  document.getElementById("root")!,
);
