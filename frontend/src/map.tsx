/* @refresh reload */
import { lazy, Loading } from "solid-js";
import { render } from "@solidjs/web";
import "./index.css";

const SharedMap = lazy(() => import("./pages/SharedMap"));

render(
  () => (
    <Loading>
      <SharedMap />
    </Loading>
  ),
  document.getElementById("root")!,
);
