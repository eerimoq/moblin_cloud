import { Section } from "../sceneEditor/Form";
import { t } from "../../i18n";

export function MobcamLowestLatency() {
  return (
    <Section header={t("Lowest latency")}>
      <div class="flex flex-col gap-4 px-4 py-2 text-[17px]">
        <span>{t("Set Settings → Camera → Video stabilization to Off.")}</span>
        <span>
          {t(
            "Set Settings → Debug → Builtin audio and video delay to 0. Only do this when using a single camera, not with picture-in-picture (PiP).",
          )}
        </span>
      </div>
    </Section>
  );
}
