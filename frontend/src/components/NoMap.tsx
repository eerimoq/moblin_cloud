import { t } from "../i18n";

export default function NoMap() {
  return (
    <p class="grid size-full place-items-center p-4 text-center text-[15px] text-[#333]">
      {t("This browser can't show the map.")}
    </p>
  );
}
