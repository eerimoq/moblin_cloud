import { createSignal, For, Show } from "solid-js";
import {
  ButtonRow,
  ErrorText,
  LinkRow,
  PickerRow,
  ReorderableList,
  Secret,
  Section,
  TextRow,
  ToggleRow,
} from "../sceneEditor/Form";
import { validUrl } from "../sceneEditor/settings/widgets/shared";
import { TextFormatPage } from "../sceneEditor/settings/widgets/Text";
import { CreatePage } from "../sceneEditor/wizards/Sheet";
import { ChatToggle, moved, type ChatFormProps } from "./ChatSettings";
import { sameId } from "../../data/moblinSettings";
import { cleanUrl } from "../../data/streamUrls";
import {
  chatBotAliasError,
  chatBotCommands,
  chatBotCooldowns,
  chatBotReplacementError,
  newChatBotAlias,
  newChatBotCustomCommand,
  type ChatBotAlias,
  type ChatBotCommand,
  type ChatBotCustomCommand,
  type ChatBotPermissions,
  type ChatBotSnapshotMode,
  type ChatBotSnapshotSource,
} from "../../data/moblinChatSettings";
import { t } from "../../i18n";

type PermissionToggle =
  | "moderatorsEnabled"
  | "subscribersEnabled"
  | "othersEnabled"
  | "sendChatMessages";

function FooterLines(props: { lines: string[] }) {
  return (
    <span class="flex flex-col">
      <For each={props.lines}>{(line) => <span>{line === "" ? " " : line}</span>}</For>
    </span>
  );
}

function PermissionsSections(
  props: ChatFormProps & {
    permissions: ChatBotPermissions;
    editPermissions: (change: (permissions: ChatBotPermissions) => void) => void;
  },
) {
  const toggle = (label: string, field: PermissionToggle) => (
    <ToggleRow
      label={label}
      on={props.permissions[field]}
      onToggle={(on) =>
        props.editPermissions((draft) => {
          draft[field] = on;
        })
      }
    />
  );
  return (
    <>
      <Section header={t("Permissions")}>
        {toggle(t("Moderators"), "moderatorsEnabled")}
        {toggle(t("Subscribers"), "subscribersEnabled")}
        <PickerRow
          stack={props.stack}
          label={t("Minimum subscriber tier")}
          items={[3, 2, 1].map((tier) => ({ id: String(tier), name: String(tier) }))}
          selected={String(props.permissions.minimumSubscriberTier)}
          onPick={(id) =>
            props.editPermissions((draft) => {
              draft.minimumSubscriberTier = Number(id);
            })
          }
        />
        {toggle(t("Others"), "othersEnabled")}
      </Section>
      <Section footer={t("Does not apply to you and your moderators.")}>
        <PickerRow
          stack={props.stack}
          label={t("Cooldown")}
          items={[
            { id: "", name: t("-- None --") },
            ...chatBotCooldowns.map((cooldown) => ({
              id: String(cooldown),
              name: t("{seconds}s", { seconds: cooldown }),
            })),
          ]}
          selected={props.permissions.cooldown === null ? "" : String(props.permissions.cooldown)}
          onPick={(id) =>
            props.editPermissions((draft) => {
              draft.cooldown = id === "" ? null : Number(id);
            })
          }
        />
      </Section>
      <Section
        footer={t(
          "Typically sends a chat message if the user is not allowed to execute the command. Some commands responds on success as well.",
        )}
      >
        {toggle(t("Send chat responses"), "sendChatMessages")}
      </Section>
    </>
  );
}

function AiSection(props: ChatFormProps) {
  const ai = () => props.chat.botCommandAi;
  return (
    <Section header={t("OpenAI compatible service")}>
      <Secret allowed={props.remote.secrets} label={t("Base URL")}>
        <TextRow
          stack={props.stack}
          label={t("Base URL")}
          value={ai().baseUrl}
          validate={validUrl}
          onSubmit={(value) =>
            props.edit((draft) => {
              draft.botCommandAi.baseUrl = value;
            })
          }
        />
      </Secret>
      <Secret allowed={props.remote.secrets} label={t("API key")}>
        <TextRow
          stack={props.stack}
          label={t("API key")}
          value={ai().apiKey}
          masked
          onSubmit={(value) =>
            props.edit((draft) => {
              draft.botCommandAi.apiKey = value;
            })
          }
        />
      </Secret>
      <TextRow
        stack={props.stack}
        label={t("Model")}
        value={ai().model}
        onSubmit={(value) =>
          props.edit((draft) => {
            draft.botCommandAi.model = value;
          })
        }
      />
      <TextRow
        stack={props.stack}
        label={t("Personality")}
        value={ai().role}
        multiline
        placeholder={t("You give fast and short answers.")}
        onSubmit={(value) =>
          props.edit((draft) => {
            draft.botCommandAi.role = value;
          })
        }
      />
    </Section>
  );
}

function SnapshotSection(props: ChatFormProps) {
  const snapshot = () => props.chat.botCommandSnapshot;
  const sources: { id: ChatBotSnapshotSource; name: string }[] = [
    { id: "This device", name: t("This device") },
    { id: "Web remote control", name: t("Web remote control") },
  ];
  const modes: { id: ChatBotSnapshotMode; name: string }[] = [
    { id: "fallbackWhenNotLive", name: t("When not live") },
    { id: "always", name: t("Always") },
  ];
  return (
    <Section
      footer={t(
        "Take the snapshot on this device, or fetch it from another device's web remote control.",
      )}
    >
      <PickerRow
        stack={props.stack}
        label={t("Source")}
        items={sources}
        selected={snapshot().source}
        onPick={(id) =>
          props.edit((draft) => {
            draft.botCommandSnapshot.source = id as ChatBotSnapshotSource;
          })
        }
      />
      <Show when={snapshot().source === "Web remote control"}>
        <PickerRow
          stack={props.stack}
          label={t("Use remote source")}
          items={modes}
          selected={snapshot().webRemoteControlMode}
          onPick={(id) =>
            props.edit((draft) => {
              draft.botCommandSnapshot.webRemoteControlMode = id as ChatBotSnapshotMode;
            })
          }
        />
        <TextRow
          stack={props.stack}
          label={t("URL")}
          value={snapshot().webRemoteControlUrl}
          placeholder="http://192.168.1.10:80"
          validate={validUrl}
          onSubmit={(value) =>
            props.edit((draft) => {
              draft.botCommandSnapshot.webRemoteControlUrl = cleanUrl(value);
            })
          }
        />
      </Show>
    </Section>
  );
}

function CommandPage(props: ChatFormProps & { command: ChatBotCommand }) {
  return (
    <>
      <Show when={props.command.key === "ai"}>
        <AiSection {...props} />
      </Show>
      <Show when={props.command.key === "snapshot"}>
        <SnapshotSection {...props} />
      </Show>
      <PermissionsSections
        {...props}
        permissions={props.chat.botCommandPermissions[props.command.key]}
        editPermissions={(change) =>
          props.edit((draft) => {
            change(draft.botCommandPermissions[props.command.key]);
          })
        }
      />
    </>
  );
}

function CommandsPage(props: ChatFormProps) {
  return (
    <For each={chatBotCommands()}>
      {(command) => (
        <Section footer={<FooterLines lines={command.footers} />}>
          <LinkRow
            label={command.title}
            onClick={() =>
              props.stack.push({
                title: command.title,
                render: () => <CommandPage {...props} command={command} />,
              })
            }
          />
        </Section>
      )}
    </For>
  );
}

function CustomCommandPage(props: ChatFormProps & { id: string }) {
  const command = () => props.chat.customCommands.find((command) => sameId(command.id, props.id));
  const edit = (change: (command: ChatBotCustomCommand) => void) =>
    props.edit((draft) => {
      const command = draft.customCommands.find((command) => sameId(command.id, props.id));
      if (command) {
        change(command);
      }
    });
  return (
    <Show when={command()}>
      {(command) => (
        <>
          <Section footer={t("Send the text to chat when a user sends !moblin custom <name>.")}>
            <TextRow
              stack={props.stack}
              label={t("Name")}
              value={command().name}
              validate={(value) => (value === "" ? t("The name must not be empty.") : null)}
              onSubmit={(value) =>
                edit((draft) => {
                  draft.name = value;
                })
              }
            />
            <LinkRow
              label={t("Text")}
              value={command().formatString}
              onClick={() =>
                props.stack.push({
                  title: t("Text"),
                  render: () => (
                    <TextFormatPage
                      options={props.options}
                      stack={props.stack}
                      widget={false}
                      value={command().formatString}
                      onCommit={(text) =>
                        edit((draft) => {
                          draft.formatString = text;
                        })
                      }
                    />
                  ),
                })
              }
            />
          </Section>
          <PermissionsSections
            {...props}
            permissions={command().permissions}
            editPermissions={(change) => edit((draft) => change(draft.permissions))}
          />
        </>
      )}
    </Show>
  );
}

function CustomCommandsPage(props: ChatFormProps) {
  const create = () => {
    const [name, setName] = createSignal("");
    const [text, setText] = createSignal("");
    const [createAlias, setCreateAlias] = createSignal(false);
    const alias = () => `!${name().trim().toLowerCase()}`;
    const aliasError = () =>
      createAlias() && name().trim() !== "" ? chatBotAliasError(alias()) : null;
    props.stack.push({
      title: t("Create command"),
      render: () => (
        <CreatePage
          fields={[
            {
              header: t("Name"),
              placeholder: "myCommand",
              value: name,
              onInput: setName,
              footer: () => t("Send the text to chat when a user sends !moblin custom <name>."),
            },
          ]}
          disabled={name().trim() === "" || aliasError() !== null}
          onCreate={() => {
            props.edit((draft) => {
              draft.customCommands.push({
                ...newChatBotCustomCommand(),
                name: name().trim(),
                formatString: text(),
              });
              if (createAlias()) {
                draft.aliases.push({
                  ...newChatBotAlias(),
                  alias: alias(),
                  replacement: `!moblin custom ${name().trim()}`,
                });
              }
            });
            props.stack.pop();
          }}
        >
          <Section>
            <LinkRow
              label={t("Text")}
              value={text()}
              onClick={() =>
                props.stack.push({
                  title: t("Text"),
                  render: () => (
                    <TextFormatPage
                      options={props.options}
                      stack={props.stack}
                      widget={false}
                      value={text()}
                      onCommit={setText}
                    />
                  ),
                })
              }
            />
          </Section>
          <Section
            footer={
              <Show
                when={aliasError()}
                fallback={t("Users can send !<name> instead of !moblin custom <name>.")}
              >
                {(error) => <ErrorText text={error()} />}
              </Show>
            }
          >
            <ToggleRow label={t("Create alias")} on={createAlias()} onToggle={setCreateAlias} />
          </Section>
        </CreatePage>
      ),
    });
  };
  return (
    <Section
      footer={
        <FooterLines
          lines={[
            t("!moblin custom <name>"),
            t("Send the text of the command with given name to chat."),
          ]}
        />
      }
    >
      <ReorderableList
        items={props.chat.customCommands}
        render={(command) => (
          <LinkRow
            label={command.name}
            value={command.formatString}
            onClick={() =>
              props.stack.push({
                title: t("Command"),
                render: () => <CustomCommandPage {...props} id={command.id} />,
              })
            }
          />
        )}
        onMove={(from, to) =>
          props.edit((draft) => {
            moved(draft.customCommands, from, to);
          })
        }
        onDelete={(command) =>
          props.edit((draft) => {
            draft.customCommands = draft.customCommands.filter(
              (candidate) => !sameId(candidate.id, command.id),
            );
          })
        }
      />
      <ButtonRow label={t("Create")} onClick={create} />
    </Section>
  );
}

function AliasPage(props: ChatFormProps & { id: string }) {
  const alias = () => props.chat.aliases.find((alias) => sameId(alias.id, props.id));
  const edit = (change: (alias: ChatBotAlias) => void) =>
    props.edit((draft) => {
      const alias = draft.aliases.find((alias) => sameId(alias.id, props.id));
      if (alias) {
        change(alias);
      }
    });
  return (
    <Show when={alias()}>
      {(alias) => (
        <Section>
          <TextRow
            stack={props.stack}
            label={t("Alias")}
            value={alias().alias}
            validate={chatBotAliasError}
            onSubmit={(value) =>
              edit((draft) => {
                draft.alias = value;
              })
            }
          />
          <TextRow
            stack={props.stack}
            label={t("Replacement")}
            value={alias().replacement}
            validate={chatBotReplacementError}
            onSubmit={(value) =>
              edit((draft) => {
                draft.replacement = value;
              })
            }
          />
        </Section>
      )}
    </Show>
  );
}

function AliasesPage(props: ChatFormProps) {
  const create = () => {
    const [alias, setAlias] = createSignal("");
    const [replacement, setReplacement] = createSignal("");
    props.stack.push({
      title: t("Create alias"),
      render: () => (
        <CreatePage
          fields={[
            {
              header: t("Alias"),
              placeholder: "!myalias",
              value: alias,
              onInput: setAlias,
              error: () => (alias().trim() === "" ? null : chatBotAliasError(alias().trim())),
            },
            {
              header: t("Replacement"),
              placeholder: "!moblin",
              value: replacement,
              onInput: setReplacement,
              error: () =>
                replacement().trim() === "" ? null : chatBotReplacementError(replacement().trim()),
            },
          ]}
          disabled={
            chatBotAliasError(alias().trim()) !== null ||
            chatBotReplacementError(replacement().trim()) !== null
          }
          onCreate={() => {
            props.edit((draft) => {
              draft.aliases.push({
                ...newChatBotAlias(),
                alias: alias().trim(),
                replacement: replacement().trim(),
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
        items={props.chat.aliases}
        render={(alias) => (
          <LinkRow
            label={alias.alias}
            value={alias.replacement}
            onClick={() =>
              props.stack.push({
                title: t("Alias"),
                render: () => <AliasPage {...props} id={alias.id} />,
              })
            }
          />
        )}
        onMove={(from, to) =>
          props.edit((draft) => {
            moved(draft.aliases, from, to);
          })
        }
        onDelete={(alias) =>
          props.edit((draft) => {
            draft.aliases = draft.aliases.filter((candidate) => !sameId(candidate.id, alias.id));
          })
        }
      />
      <ButtonRow label={t("Create")} onClick={create} />
    </Section>
  );
}

export function BotSettings(props: ChatFormProps) {
  return (
    <>
      <Section>
        <LinkRow
          label={t("Commands")}
          onClick={() =>
            props.stack.push({ title: t("Commands"), render: () => <CommandsPage {...props} /> })
          }
        />
        <LinkRow
          label={t("Custom commands")}
          onClick={() =>
            props.stack.push({
              title: t("Custom commands"),
              render: () => <CustomCommandsPage {...props} />,
            })
          }
        />
        <LinkRow
          label={t("Aliases")}
          onClick={() =>
            props.stack.push({ title: t("Aliases"), render: () => <AliasesPage {...props} /> })
          }
        />
      </Section>
      <Section>
        <ChatToggle
          form={props}
          label={t("Send low battery message")}
          field="botSendLowBatteryWarning"
        />
      </Section>
    </>
  );
}
