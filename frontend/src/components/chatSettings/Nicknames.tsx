import { createSignal, Show } from "solid-js";
import { ButtonRow, ReorderableList, Section, TextRow, setter, PageRow } from "../sceneEditor/Form";
import { CreatePage } from "../sceneEditor/wizards/Sheet";
import type { ChatFormProps } from "./ChatSettings";
import { sameId, editById } from "../../data/moblinSettings";
import { newChatNickname, type ChatNickname } from "../../data/moblinChatSettings";
import { isValidNonEmpty } from "../../data/streamUrls";
import { moved, removeWhere } from "../../store";
import { t } from "../../i18n";

function NicknamePage(props: ChatFormProps & { id: string }) {
  const nickname = () =>
    props.chat.nicknames.nicknames.find((nickname) => sameId(nickname.id, props.id));
  const edit = (change: (nickname: ChatNickname) => void) =>
    props.edit((draft) => editById(draft.nicknames.nicknames, props.id, change));
  return (
    <Show when={nickname()}>
      {(nickname) => (
        <Section>
          <TextRow
            stack={props.stack}
            label={t("User")}
            value={nickname().user}
            validate={isValidNonEmpty}
            onSubmit={setter(edit, "user")}
          />
          <TextRow
            stack={props.stack}
            label={t("Nickname")}
            value={nickname().nickname}
            validate={isValidNonEmpty}
            onSubmit={setter(edit, "nickname")}
          />
        </Section>
      )}
    </Show>
  );
}

export function NicknamesSettings(props: ChatFormProps) {
  const create = () => {
    const [user, setUser] = createSignal("");
    const [nickname, setNickname] = createSignal("");
    props.stack.push({
      title: t("Create nickname"),
      render: () => (
        <CreatePage
          fields={[
            { header: t("User"), value: user, onInput: setUser },
            { header: t("Nickname"), value: nickname, onInput: setNickname },
          ]}
          disabled={user().trim() === "" || nickname().trim() === ""}
          onCreate={() => {
            props.edit((draft) => {
              draft.nicknames.nicknames.push({
                ...newChatNickname(),
                user: user().trim(),
                nickname: nickname().trim(),
              });
            });
            props.stack.pop();
          }}
        />
      ),
    });
  };
  return (
    <Section>
      <ReorderableList
        items={props.chat.nicknames.nicknames}
        render={(nickname) => (
          <PageRow
            stack={props.stack}
            label={nickname.user}
            value={nickname.nickname}
            title={t("Nickname")}
            render={() => <NicknamePage {...props} id={nickname.id} />}
          />
        )}
        onMove={(from, to) =>
          props.edit((draft) => {
            moved(draft.nicknames.nicknames, from, to);
          })
        }
        onDelete={(nickname) =>
          props.edit((draft) => {
            removeWhere(draft.nicknames.nicknames, (candidate) =>
              sameId(candidate.id, nickname.id),
            );
          })
        }
      />
      <ButtonRow label={t("Create")} onClick={create} />
    </Section>
  );
}
