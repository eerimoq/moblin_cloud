"""The audio settings' requests through the device control route, against the fake Moblin."""

import copy

from ..utils.context import Context
from ..utils.fake_twitch import user_id_of
from .scene_editor import SceneEditorTestCase

REFUSED = "Moblin refused the change. Reload the audio settings and try again."


class AudioSettingsTestCase(SceneEditorTestCase):
    login = "audiosettings"

    def setup(self):
        super().setup()
        self.original = copy.deepcopy(self.audio())

    def audio(self) -> dict:
        return self.control({"getAudio": {}})["audio"]

    def update(self, **changes) -> dict:
        return self.control({"updateAudio": {"audio": {**self.audio(), **changes}}})

    def channels(self, **changes) -> dict:
        return {**self.audio()["audioOutputToInputChannelsMap"], **changes}

    def teardown(self):
        self.moblin.set_live(False)
        self.control({"updateAudio": {"audio": self.original}})
        self.moblin.set_live(True)


class AudioSettingsChanges(AudioSettingsTestCase):
    """Read and change the audio settings, with Moblin's refusals answered 409."""

    def run(self):
        audio = self.audio()
        self.assert_equal(
            [audio["gainDb"], audio["bluetoothOutputOnly"], audio["audioOutputToInputChannelsMap"]],
            [0.0, True, {"channel1": 0, "channel2": 1}],
        )
        self.update(gainDb=6.0, preferStereoMic=True)
        audio = self.audio()
        self.assert_equal([audio["gainDb"], audio["preferStereoMic"]], [6.0, True])
        self.assert_backend_error(409, lambda: self.update(mixerChannels="Stereo"), REFUSED)
        self.assert_backend_error(409, lambda: self.update(mixerSampleRate=44100))
        self.assert_backend_error(409, lambda: self.update(gainDb=25.0), REFUSED)
        self.assert_backend_error(409, lambda: self.update(gainDb=-1.0))
        self.assert_backend_error(
            409, lambda: self.update(audioOutputToInputChannelsMap=self.channels(channel1=1))
        )
        self.update(gainDb=7.0)
        self.control({"patchAudio": {"patch": {"bluetoothOutputOnly": False}}})
        self.assert_backend_error(409, lambda: self.control({"patchAudio": {"patch": {"gainDb": "loud"}}}))
        self.assert_backend_error(
            409,
            lambda: self.control(
                {"patchAudio": {"patch": {"audioOutputToInputChannelsMap": {"channel1": 1}}}}
            ),
        )
        self.moblin.set_live(False)
        self.assert_backend_error(
            409, lambda: self.update(audioOutputToInputChannelsMap=self.channels(channel2=-2))
        )
        self.control({"patchAudio": {"patch": {"audioOutputToInputChannelsMap": {"channel2": -1}}}})
        self.assert_backend_error(409, lambda: self.update(mixerSampleRate=22050))
        self.update(mixerChannels="Stereo", mixerSampleRate=44100)
        self.update(audioOutputToInputChannelsMap=self.channels(channel1=1))
        audio = self.audio()
        self.assert_equal(
            [
                audio["audioOutputToInputChannelsMap"],
                audio["gainDb"],
                audio["bluetoothOutputOnly"],
                audio["mixerChannels"],
                audio["mixerSampleRate"],
            ],
            [{"channel1": 1, "channel2": -1}, 7.0, False, "Stereo", 44100],
        )


class AudioSettingsView(AudioSettingsTestCase):
    """An assistant who only views reads the audio settings but can't change them."""

    def run(self):
        assistant = self.sign_in("audio_mod")
        self.dashboard.add_assistant("twitch", "audio_mod")
        self.dashboard.set_assistant_remote_control("twitch", user_id_of("audio_mod"), "view")

        def as_assistant(control: dict) -> dict:
            return assistant.control_device(self.page_id, self.device, control)

        audio = as_assistant({"getAudio": {}})["audio"]
        self.assert_equal(audio, self.audio())
        self.assert_backend_error(403, lambda: as_assistant({"updateAudio": {"audio": audio}}))
        self.assert_backend_error(403, lambda: as_assistant({"patchAudio": {"patch": {"gainDb": 3}}}))

    def teardown(self):
        self.dashboard.remove_assistant("twitch", user_id_of("audio_mod"))
        super().teardown()


def tests(context: Context):
    return [
        AudioSettingsChanges(context),
        AudioSettingsView(context),
    ]
