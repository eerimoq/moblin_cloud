import { For, Show } from "solid-js";
import Footer from "../components/Footer";
import { Band, cardClass, CloudHeader, Hero } from "../components/PageParts";
import { versions } from "../data/versions";
import { language, t } from "../i18n";

const formatDate = (date: string) =>
  new Date(date).toLocaleDateString(language, {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });

export default function Versions() {
  return (
    <>
      <CloudHeader />
      <main>
        <Hero eyebrow={t("Versions")} title={t("Version history")}>
          <p class="max-w-[640px] text-lg text-ink-2 text-pretty sm:text-[21px]">
            {t("What changed in each version of Moblin Cloud.")}
          </p>
        </Hero>
        <Band>
          <For each={versions}>
            {(version) => (
              <div class={cardClass}>
                <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h2 class="text-[23px] font-semibold">
                    {t("Version {version}", { version: version.version })}
                  </h2>
                  <time datetime={version.date} class="text-[15px] text-muted">
                    {formatDate(version.date)}
                  </time>
                </div>
                <ul class="flex max-w-[720px] list-disc flex-col gap-2 pl-5 text-ink-2 text-pretty marker:text-leaf">
                  <For each={version.changes}>
                    {(change) => (
                      <li>
                        {change.text}
                        <Show when={change.idea}>
                          <span class="whitespace-nowrap text-muted"> 💡 {change.idea}</span>
                        </Show>
                      </li>
                    )}
                  </For>
                </ul>
              </div>
            )}
          </For>
        </Band>
      </main>
      <Footer />
    </>
  );
}
