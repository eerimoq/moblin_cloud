import type { LiveLayer } from "../data/places";
import { t } from "../i18n";
import Icon, { type IconName } from "./Icon";

export default function LiveToggles(props: { live: LiveLayer; onPick: (live: LiveLayer) => void }) {
  const live = () => props.live === "all" || props.live === "only";
  const others = () => props.live === "all" || props.live === "hidden";
  const pick = (live: boolean, others: boolean) =>
    props.onPick(live ? (others ? "all" : "only") : others ? "hidden" : "none");
  const toggle = (name: string, icon: IconName, on: boolean, flip: () => void, red: boolean) => (
    <button
      type="button"
      title={name}
      aria-label={name}
      aria-pressed={on ? "true" : "false"}
      class={[
        "flex size-[30px] items-center justify-center text-muted transition-colors hover:bg-ghost-hover aria-pressed:bg-ghost-hover aria-pressed:text-ink",
        { "aria-pressed:text-live!": red },
      ]}
      onClick={flip}
    >
      <Icon name={icon} class="size-4" />
    </button>
  );

  return (
    <div
      role="group"
      class="absolute bottom-[25.4px] left-2.5 flex flex-col divide-y divide-line overflow-hidden rounded border-2 border-black/20 bg-clip-padding bg-card"
    >
      {toggle(t("Live places"), "play", live(), () => pick(!live(), others()), true)}
      {toggle(t("Other places"), "location", others(), () => pick(live(), !others()), false)}
    </div>
  );
}
