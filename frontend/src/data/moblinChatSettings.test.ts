import { describe, expect, test } from "vitest";
import {
  chatBotAliasError,
  chatBotCommandKeys,
  chatBotCommands,
  chatBotReplacementError,
  chatFilterWords,
  defaultChat,
  defaultChatBotPermissions,
  normalizeChat,
} from "./moblinChatSettings";

const filterId = "2B3C4D5E-6F7A-4B8C-9D0E-1F2A3B4C5D6E";

const roundTrip = (value: unknown) => JSON.parse(JSON.stringify(value)) as Record<string, unknown>;

describe("normalizeChat", () => {
  test("fills a bare chat with Moblin's decode defaults", () => {
    expect(normalizeChat({})).toEqual(defaultChat());
  });

  test("only the macro command is off for moderators by default", () => {
    const permissions = normalizeChat({}).botCommandPermissions;
    expect(chatBotCommandKeys.filter((key) => !permissions[key].moderatorsEnabled)).toEqual([
      "macro",
    ]);
  });

  test("list items get the defaults of a decoded item", () => {
    const chat = normalizeChat({
      usernamesToIgnore: [{ id: filterId, value: "nightbot" }],
      nicknames: { nicknames: [{ user: "erik" }] },
      customCommands: [{ name: "socials", permissions: { cooldown: 5 } }],
    });
    expect(chat.usernamesToIgnore).toEqual([
      {
        id: filterId,
        enabled: true,
        value: "nightbot",
        messageWords: [],
        showOnScreen: false,
        showInActivityFeed: false,
        textToSpeech: false,
        chatBot: false,
        poll: false,
        print: false,
      },
    ]);
    expect(chat.nicknames.nicknames).toEqual([
      { id: "E354AB01-A86C-4E8F-ABEF-EAE5F59728B1", user: "erik", nickname: "" },
    ]);
    expect(chat.customCommands[0].permissions).toEqual({
      ...defaultChatBotPermissions(),
      cooldown: 5,
    });
  });

  test("what the pages do not know is kept for the update", () => {
    const chat = normalizeChat({
      predefinedMessages: [{ text: "Hello" }],
      botCommandPermissions: { future: { cooldown: 3 } },
    });
    const encoded = roundTrip(chat);
    expect(encoded.predefinedMessages).toEqual([{ text: "Hello" }]);
    expect((encoded.botCommandPermissions as Record<string, unknown>).future).toEqual({
      cooldown: 3,
    });
  });

  test("aliases keep Moblin's ids and get ids from their position from an older Moblin", () => {
    const aliasId = "6A1B2C3D-4E5F-4A6B-8C7D-9E0F1A2B3C4D";
    const chat = normalizeChat({
      aliases: [
        { id: aliasId, alias: "!a", replacement: "!moblin tts on" },
        { alias: "!b", replacement: "!moblin tts off" },
        { alias: "!c", replacement: "!moblin tts off" },
      ],
    });
    expect(chat.aliases[0].id).toBe(aliasId);
    expect(new Set(chat.aliases.map((alias) => alias.id)).size).toBe(3);
    expect(normalizeChat(roundTrip(chat))).toEqual(chat);
  });
});

describe("chat bot aliases", () => {
  test.each([
    ["", "The alias must not be empty."],
    ["alias", "The alias must start with !."],
    ["!", "The alias is too short."],
    ["!moblinx", "The alias must not start with !moblin."],
    ["!my alias", "The alias must be exactly one word."],
    ["!brb", null],
  ])("alias %j", (alias, error) => {
    expect(chatBotAliasError(alias)).toBe(error);
  });

  test.each([
    ["", "The replacement must not be empty."],
    ["!other scene", "The replacement must start with !moblin."],
    ["!moblin", "The replacement must be more than one word."],
    ["!moblin scene BRB", null],
  ])("replacement %j", (replacement, error) => {
    expect(chatBotReplacementError(replacement)).toBe(error);
  });
});

test("a filter's message is split into words, none when empty", () => {
  expect([chatFilterWords(""), chatFilterWords("!moblin tts")]).toEqual([[], ["!moblin", "tts"]]);
});

test("every bot command is listed once", () => {
  expect(
    chatBotCommands()
      .map((command) => command.key)
      .sort(),
  ).toEqual([...chatBotCommandKeys].sort());
});
