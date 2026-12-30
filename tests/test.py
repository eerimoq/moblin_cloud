from .suites import access
from .suites import account
from .suites import apps
from .suites import assistants
from .suites import audio_settings
from .suites import camera_settings
from .suites import chat_settings
from .suites import deliveries
from .suites import devices
from .suites import display_settings
from .suites import effects
from .suites import events
from .suites import google
from .suites import images
from .suites import ingests_settings
from .suites import kick
from .suites import lifecycle
from .suites import location_settings
from .suites import macros_settings
from .suites import media
from .suites import monitor
from .suites import options
from .suites import pages
from .suites import payments
from .suites import paypal
from .suites import persistence
from .suites import places
from .suites import received
from .suites import remote_control
from .suites import robustness
from .suites import scene_editor
from .suites import settings
from .suites import sign_in
from .suites import stream_settings
from .suites import stripe
from .suites import subscribers
from .utils.runner import create_parser
from .utils.runner import run


def create_suites(context):
    return [
        account.tests(context),
        remote_control.tests(context),
        scene_editor.tests(context),
        stream_settings.tests(context),
        audio_settings.tests(context),
        display_settings.tests(context),
        camera_settings.tests(context),
        location_settings.tests(context),
        ingests_settings.tests(context),
        chat_settings.tests(context),
        macros_settings.tests(context),
        apps.tests(context),
        paypal.tests(context),
        stripe.tests(context),
        payments.tests(context),
        subscribers.tests(context),
        assistants.tests(context),
        persistence.tests(context),
        devices.tests(context),
        effects.tests(context),
        media.tests(context),
        events.tests(context),
        received.tests(context),
        images.tests(context),
        pages.tests(context),
        access.tests(context),
        settings.tests(context),
        deliveries.tests(context),
        robustness.tests(context),
        lifecycle.tests(context),
        kick.tests(context),
        google.tests(context),
        sign_in.tests(context),
        monitor.tests(context),
        places.tests(context),
        options.tests(context),
    ]


def main():
    parser = create_parser("Run the backend system tests.")
    run("test", parser, create_suites)


main()
