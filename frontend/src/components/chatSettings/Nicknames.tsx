import { createSignal, Show } from "solid-js";
import { ButtonRow, LinkRow, ReorderableList, Section, TextRow } from "../sceneEditor/Form";
import { CreatePage } from "../sceneEditor/wizards/Sheet";
import { moved, type ChatFormProps } from "./ChatSettings";
import { sameId } from "../../data/moblinSettings";
import { newChatNickname, type ChatNickname } from "../../data/moblinChatSettings";
import { isValidNonEmpty } from "../../data/streamUrls";
import { t } from "../../i18n";

function NicknamePage(props: ChatFormProps & { id: string }) {
  const nickname = () =>
    props.chat.nicknames.nicknames.find((nickname) => sameId(nickname.id, props.id));
  const edit = (change: (nickname: ChatNickname) => void) =>
    props.edit((draft) => {
      const nickname = draft.nicknames.nicknames.find((nickname) => sameId(nickname.id, props.id));
      if (nickname) {
        change(nickname);
      }
    });
  return (
    <Show when={nickname()}>
      {(nickname) => (
        <Section>
          <TextRow
            stack={props.stack}
            label={t("User")}
            value={nickname().user}
            validate={isValidNonEmpty}
            onSubmit={(value) =>
              edit((draft) => {
                draft.user = value;
              })
            }
          />
          <TextRow
            stack={props.stack}
            label={t("Nickname")}
            value={nickname().nickname}
            validate={isValidNonEmpty}
            onSubmit={(value) =>
              edit((draft) => {
                draft.nickname = value;
              })
            }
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
          <LinkRow
            label={nickname.user}
            value={nickname.nickname}
            onClick={() =>
              props.stack.push({
                title: t("Nickname"),
                render: () => <NicknamePage {...props} id={nickname.id} />,
              })
            }
          />
        )}
        onMove={(from, to) =>
          props.edit((draft) => {
            moved(draft.nicknames.nicknames, from, to);
          })
        }
        onDelete={(nickname) =>
          props.edit((draft) => {
            draft.nicknames.nicknames = draft.nicknames.nicknames.filter(
              (candidate) => !sameId(candidate.id, nickname.id),
            );
          })
        }
      />
      <ButtonRow label={t("Create")} onClick={create} />
    </Section>
  );
}
