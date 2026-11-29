/* @refresh reload */
import { render } from "@solidjs/web";
import "./index.css";
import Versions from "./pages/Versions";

render(() => <Versions />, document.getElementById("root")!);
