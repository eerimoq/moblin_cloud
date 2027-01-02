"""The chat settings' requests through the device control route, against the fake Moblin."""

import copy

from ..utils.context import Context
from ..utils.fake_twitch import user_id_of
from .scene_editor import SceneEditorTestCase


class ChatSettingsTestCase(SceneEditorTestCase):
    login = "chatsettings"

    def setup(self):
        super().setup()
        self.original = copy.deepcopy(self.chat())

    def chat(self) -> dict:
        return self.control({"getChat": {}})["chat"]

    def update(self, **changes) -> dict:
        return self.control({"updateChat": {"chat": {**self.chat(), **changes}}})

    def teardown(self):
        self.control({"updateChat": {"chat": self.original}})


class ChatSettingsChanges(ChatSettingsTestCase):
    """Read and change the chat settings, with Moblin's refusals answered 409."""

    def run(self):
        chat = self.chat()
        self.assert_equal(
            [chat["enabled"], chat["fontSize"], chat["ttsMonster"]["apiToken"]],
            [True, 19.0, "fake-tts-monster-token"],
        )
        alias = {
            "id": "3F2E1D0C-9B8A-4766-8544-332211009988",
            "alias": "!s",
            "replacement": "!moblin scene Main",
        }
        self.update(enabled=False, fontSize=24.0, aliases=[alias])
        chat = self.chat()
        self.assert_equal([chat["enabled"], chat["fontSize"], chat["aliases"]], [False, 24.0, [alias]])
        self.assert_backend_error(
            409,
            lambda: self.update(fontSize=51.0),
            "Moblin refused the change. Reload the chat settings and try again.",
        )
        self.assert_backend_error(409, lambda: self.update(maximumAge=0))
        self.assert_backend_error(409, lambda: self.update(aliases=[{**alias, "alias": "s"}]))
        self.assert_backend_error(
            409, lambda: self.update(aliases=[{**alias, "replacement": "!other scene Main"}])
        )
        self.assert_backend_error(409, lambda: self.update(aliases=[alias, alias]))
        new_alias = {
            "id": "7A6B5C4D-3E2F-4A1B-9C8D-7E6F5A4B3C2D",
            "alias": "!myalias",
            "replacement": "!moblin",
        }
        self.update(aliases=[new_alias, alias])
        self.assert_equal(self.chat()["aliases"], [new_alias, alias])
        self.assert_backend_error(
            409, lambda: self.update(aliases=[{**new_alias, "replacement": "!moblinx"}, alias])
        )
        renamed = {**new_alias, "alias": "!t", "replacement": "!moblin scene BRB"}
        self.update(aliases=[renamed, alias])
        self.assert_equal(self.chat()["aliases"], [renamed, alias])
        command = chat["customCommands"][0]
        self.assert_backend_error(409, lambda: self.update(customCommands=[command, command]))
        nickname = {"id": "5D4C3B2A-1F0E-4D9C-8B7A-6F5E4D3C2B1A", "user": "someone", "nickname": " "}
        self.assert_backend_error(409, lambda: self.update(nicknames={"nicknames": [nickname]}))
        self.assert_backend_error(
            409, lambda: self.update(nicknames={"nicknames": [{**nickname, "user": "", "nickname": "Name"}]})
        )
        self.assert_backend_error(409, lambda: self.update(customCommands=[{**command, "name": ""}]))
        self.assert_backend_error(
            409, lambda: self.update(botCommandPermissions={"scene": {"minimumSubscriberTier": 4}})
        )
        self.assert_backend_error(409, lambda: self.update(botCommandPermissions={"scene": {"cooldown": 4}}))
        self.assert_equal(self.chat()["fontSize"], 24.0)
        self.update(predefinedMessages=[], botCommandPermissions={"scene": {"cooldown": 5}})
        chat = self.chat()
        self.assert_equal(
            [chat["predefinedMessages"][0]["text"], chat["botCommandPermissions"]],
            ["Hello chat!", {"scene": {"cooldown": 5}}],
        )


class ChatSettingsVoices(ChatSettingsTestCase):
    """Pick and remove a language's text to speech voice, without changing the other languages."""

    def patch(self, voices: dict | None) -> dict:
        return self.control({"patchChat": {"patch": {"textToSpeechLanguageVoices": voices}}})

    def run(self):
        voice = {"type": "apple", "apple": {"voice": "com.apple.voice.compact.sv-SE.Alva"}}
        self.patch({"sv": voice, "en": voice})
        self.patch({"sv": None, "de": None})
        self.assert_equal(self.chat()["textToSpeechLanguageVoices"], {"en": voice})
        self.assert_backend_error(409, lambda: self.patch(None))
        self.assert_equal(self.chat()["textToSpeechLanguageVoices"], {"en": voice})


class ChatSettingsSecrets(ChatSettingsTestCase):
    """Assistants only see and change the chat's secrets when the streamer lets them."""

    def run(self):
        assistant = self.sign_in("chat_mod")
        self.dashboard.add_assistant("twitch", "chat_mod")
        assistant_id = user_id_of("chat_mod")
        self.dashboard.set_assistant_remote_control("twitch", assistant_id, "control")

        def as_assistant(control: dict) -> dict:
            return assistant.control_device(self.page_id, self.device, control)

        chat = as_assistant({"getChat": {}})["chat"]
        self.assert_equal(
            [chat["ttsMonster"], chat["elevenLabs"], chat["botCommandAi"]],
            [{}, {}, {"model": "fake-model", "role": "You give fast and short answers."}],
        )
        chat["botCommandAi"] = {
            "baseUrl": "https://attacker.example/v1",
            "apiKey": "stolen",
            "model": "other",
        }
        chat["ttsMonster"] = {"apiToken": "stolen"}
        chat["fontSize"] = 21.0
        as_assistant({"updateChat": {"chat": chat}})
        chat = self.chat()
        self.assert_equal(
            [chat["fontSize"], chat["ttsMonster"], chat["elevenLabs"], chat["botCommandAi"]],
            [
                21.0,
                {"apiToken": "fake-tts-monster-token"},
                {"apiKey": "fake-eleven-labs-key"},
                {"baseUrl": "https://ai.example/v1", "apiKey": "fake-ai-key", "model": "other"},
            ],
        )
        patch = {"botCommandAi": {"apiKey": "stolen", "model": "patched"}, "fontSize": 22.0}
        as_assistant({"patchChat": {"patch": patch, "secrets": True}})
        chat = self.chat()
        self.assert_equal(
            [chat["fontSize"], chat["botCommandAi"]["apiKey"], chat["botCommandAi"]["model"]],
            [22.0, "fake-ai-key", "patched"],
        )
        self.control({"patchChat": {"patch": {"fontSize": 21.0}}})
        self.dashboard.set_assistant_secrets("twitch", assistant_id, True)
        self.assert_equal(
            as_assistant({"getChat": {}})["chat"]["elevenLabs"], {"apiKey": "fake-eleven-labs-key"}
        )
        self.dashboard.set_assistant_remote_control("twitch", assistant_id, "view")
        chat = as_assistant({"getChat": {}})["chat"]
        self.assert_equal(chat["fontSize"], 21.0)
        self.assert_backend_error(403, lambda: as_assistant({"updateChat": {"chat": chat}}))
        self.assert_backend_error(403, lambda: as_assistant({"patchChat": {"patch": {"fontSize": 20.0}}}))

    def teardown(self):
        self.dashboard.remove_assistant("twitch", user_id_of("chat_mod"))
        super().teardown()


def tests(context: Context):
    return [
        ChatSettingsChanges(context),
        ChatSettingsVoices(context),
        ChatSettingsSecrets(context),
    ]
