import { Show } from "solid-js";
import {
  ButtonRow,
  LinkRow,
  PlainRow,
  ReorderableList,
  Section,
  TextRow,
  ToggleRow,
} from "../sceneEditor/Form";
import { moved, type ChatFormProps } from "./ChatSettings";
import { sameId } from "../../data/moblinSettings";
import {
  chatFilterMessage,
  chatFilterWords,
  newChatFilter,
  type ChatFilter,
} from "../../data/moblinChatSettings";
import { t } from "../../i18n";

const any = (value: string) => (value === "" ? t("-- Any --") : value);

type FilterToggle =
  | "enabled"
  | "showOnScreen"
  | "showInActivityFeed"
  | "textToSpeech"
  | "chatBot"
  | "poll"
  | "print";

function FilterPage(props: ChatFormProps & { id: string }) {
  const filter = () => props.chat.usernamesToIgnore.find((filter) => sameId(filter.id, props.id));
  const edit = (change: (filter: ChatFilter) => void) =>
    props.edit((draft) => {
      const filter = draft.usernamesToIgnore.find((filter) => sameId(filter.id, props.id));
      if (filter) {
        change(filter);
      }
    });
  const toggle = (label: string, field: FilterToggle) => (
    <ToggleRow
      label={label}
      on={filter()?.[field] ?? false}
      onToggle={(on) =>
        edit((draft) => {
          draft[field] = on;
        })
      }
    />
  );
  return (
    <Show when={filter()}>
      {(filter) => (
        <>
          <Section>{toggle(t("Enabled"), "enabled")}</Section>
          <Section
            header={t("Condition")}
            footer={t(
              'The condition is true when both "Username" and "Message starts with" matches the received chat message.',
            )}
          >
            <TextRow
              stack={props.stack}
              label={t("Username")}
              value={filter().value}
              onSubmit={(value) =>
                edit((draft) => {
                  draft.value = value;
                })
              }
            />
            <TextRow
              stack={props.stack}
              label={t("Message starts with")}
              value={chatFilterMessage(filter())}
              onSubmit={(value) =>
                edit((draft) => {
                  draft.messageWords = chatFilterWords(value);
                })
              }
            />
          </Section>
          <Show when={filter().value === "" && filter().messageWords.length === 0}>
            <Section>
              <PlainRow>
                {t("⚠️ This filter matches all messages, check if this is the desired behaviour.")}
              </PlainRow>
            </Section>
          </Show>
          <Section
            header={t("Actions")}
            footer={t("The actions to perform when the condition is true.")}
          >
            {toggle(t("Show in chat"), "showOnScreen")}
            {toggle(t("Show in activity feed"), "showInActivityFeed")}
            {toggle(t("Text to speech"), "textToSpeech")}
            {toggle(t("Chat bot"), "chatBot")}
            {toggle(t("Poll"), "poll")}
            {toggle(t("Print"), "print")}
          </Section>
        </>
      )}
    </Show>
  );
}

export function FiltersSettings(props: ChatFormProps) {
  return (
    <Section footer={t("The first filter that matches is used.")}>
      <ReorderableList
        items={props.chat.usernamesToIgnore}
        render={(filter) => (
          <LinkRow
            label={t("Username")}
            value={any(filter.value)}
            onClick={() =>
              props.stack.push({
                title: t("Filter"),
                render: () => <FilterPage {...props} id={filter.id} />,
              })
            }
          />
        )}
        onMove={(from, to) =>
          props.edit((draft) => {
            moved(draft.usernamesToIgnore, from, to);
          })
        }
        onDelete={(filter) =>
          props.edit((draft) => {
            draft.usernamesToIgnore = draft.usernamesToIgnore.filter(
              (candidate) => !sameId(candidate.id, filter.id),
            );
          })
        }
      />
      <ButtonRow
        label={t("Add")}
        onClick={() =>
          props.edit((draft) => {
            draft.usernamesToIgnore.push(newChatFilter());
          })
        }
      />
    </Section>
  );
}
