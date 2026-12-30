import type { JSX } from "@solidjs/web";
import { For } from "solid-js";
import type { Access } from "../data/account";
import { type AppPermissions, withRemoteControl } from "../data/apps";
import { t } from "../i18n";

const levels: { access: Access; label: string; text: string }[] = [
  {
    access: "none",
    label: t("No access"),
    text: t("The AI can't see or control Moblin."),
  },
  {
    access: "view",
    label: t("View only"),
    text: t(
      "See what Moblin is doing and its scenes, widgets, streams, macros, ingests and chat, audio, display, camera and location settings, and send chat messages.",
    ),
  },
  {
    access: "control",
    label: t("View and control"),
    text: t(
      "Also switch scenes, mute, record and end the stream, and change and delete scenes, widgets, streams, macros, ingests and chat, audio, display, camera and location settings. Start polls, predictions, raids, ads and announcements, and limit the chat, on Twitch and Kick.",
    ),
  },
];

const levelOf = (access: Access) => levels.find((level) => level.access === access)!;

export const accessText = (access: Access) => levelOf(access).text;

const boxClass = "flex items-start gap-3 rounded-2xl border border-line bg-well px-4 py-3";

function Choice(props: {
  label: string;
  text: string;
  checked: boolean;
  disabled?: boolean;
  onChange?: (on: boolean) => void;
}): JSX.Element {
  return (
    <label class={[boxClass, { "opacity-60": props.disabled && !props.checked }]}>
      <input
        type="checkbox"
        checked={props.checked}
        disabled={props.disabled}
        onChange={(event) => props.onChange?.(event.currentTarget.checked)}
        class="mt-1 size-5 shrink-0 accent-moss"
      />
      <span class="flex flex-col">
        <span class="font-semibold">{props.label}</span>
        <span class="text-[15px] text-ink-2">{props.text}</span>
      </span>
    </label>
  );
}

export default function AppPermissionsField(props: {
  permissions: AppPermissions;
  onChange: (permissions: AppPermissions) => void;
}) {
  return (
    <fieldset class="flex flex-col gap-3">
      <legend class="mb-3 text-lg font-semibold">{t("What the AI may do")}</legend>
      <Choice
        label={t("Read")}
        text={t("See your pages, tips, page settings and published places.")}
        checked
        disabled
      />
      <label class={[boxClass, "flex-col"]}>
        <span class="font-semibold">{t("Remote control")}</span>
        <select
          value={props.permissions.remoteControl}
          onChange={(event) =>
            props.onChange(
              withRemoteControl(props.permissions, event.currentTarget.value as Access),
            )
          }
          class="h-10 max-w-full rounded-xl border border-line bg-card px-4 text-base text-ink focus:border-leaf focus:outline-none"
        >
          <For each={levels}>{(level) => <option value={level.access}>{level.label}</option>}</For>
        </select>
        <span class="text-[15px] text-ink-2">{levelOf(props.permissions.remoteControl).text}</span>
      </label>
      <Choice
        label={t("Go live")}
        text={t("Start the stream. Ending it is always allowed.")}
        checked={props.permissions.goLive}
        disabled={props.permissions.remoteControl !== "control"}
        onChange={(goLive) => props.onChange({ ...props.permissions, goLive })}
      />
      <Choice
        label={t("Preview")}
        text={t("See the stream preview, one picture at a time. It can show where you are.")}
        checked={props.permissions.preview}
        disabled={props.permissions.remoteControl === "none"}
        onChange={(preview) => props.onChange({ ...props.permissions, preview })}
      />
      <Choice
        label={t("Secrets")}
        text={t(
          "See and change stream URLs, keys, passwords, webhooks and API keys in Moblin's settings.",
        )}
        checked={props.permissions.secrets}
        disabled={props.permissions.remoteControl === "none"}
        onChange={(secrets) => props.onChange({ ...props.permissions, secrets })}
      />
      <Choice
        label={t("Moderate viewers")}
        text={t(
          "Ban, time out and unban viewers on your Twitch and Kick channels, and make them moderators and VIPs.",
        )}
        checked={props.permissions.moderate}
        disabled={props.permissions.remoteControl !== "control"}
        onChange={(moderate) => props.onChange({ ...props.permissions, moderate })}
      />
      <Choice
        label={t("Edit settings")}
        text={t("Change page settings and places, and see unpublished places.")}
        checked={props.permissions.editSettings}
        onChange={(editSettings) => props.onChange({ ...props.permissions, editSettings })}
      />
    </fieldset>
  );
}
