import { t } from "../i18n";

export const verifiedDisc = { cx: "12", cy: "12", r: "12" };

export const verifiedCheck = "M7 12.4l3.4 3.4L17 8.8";

export function VerifiedBadge(props: { class?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      role="img"
      aria-label={t("Verified")}
      class={["shrink-0 text-verified", props.class ?? "size-4"]}
    >
      <title>{t("Verified")}</title>
      <circle {...verifiedDisc} fill="currentColor" />
      <path
        d={verifiedCheck}
        fill="none"
        stroke="white"
        stroke-width="2.6"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  );
}
