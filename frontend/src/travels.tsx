/* @refresh reload */
import { lazy, Loading } from "solid-js";
import { render } from "@solidjs/web";
import "./index.css";

const Travels = lazy(() => import("./pages/Travels"));

render(
  () => (
    <Loading>
      <Travels />
    </Loading>
  ),
  document.getElementById("root")!,
);
