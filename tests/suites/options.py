import requests

from ..utils.config import FRONTEND_URL
from ..utils.context import Context
from ..utils.fake_google import user_id_of as google_user_id_of
from ..utils.fake_kick import user_id_of as kick_user_id_of
from ..utils.fake_twitch import user_id_of
from ..utils.test_case import TestCase
from .paypal import post_webhook

PAYMENTS = [
    "--paypal-url",
    "--paypal-client-id",
    "--paypal-client-secret",
    "--paypal-partner-id",
    "--paypal-webhook-id",
    "--stripe-url",
    "--stripe-secret-key",
    "--stripe-publishable-key",
]
FAKE_SIGN_IN = ["--twitch-sign-in-url", "--kick-sign-in-url", "--google-sign-in-url"]


class OptionsTestCase(TestCase):
    """The backend started with other options than in the other tests, and with theirs again afterwards."""

    def teardown(self):
        self.backend.restart()

    def login(self, platform: str) -> requests.Response:
        return requests.get(f"{self.backend.url}/auth/{platform}/login", allow_redirects=False, timeout=30)


class OptionsWithoutPayments(OptionsTestCase):
    """Take no payments without PayPal's and Stripe's credentials, and take them for the same streamers again with them."""

    def run(self):
        streamer = self.sign_in("optionspayments")
        merchant_id = self.context.page_with_paypal(streamer)["merchantId"]
        streamer.change_settings(tips={"amounts": [100]})
        viewer = self.frontend.viewer(streamer.page_id())
        self.backend.restart(without=PAYMENTS)
        self.assert_equal(self.frontend.config()["payments"], {"paypal": False, "stripe": False})
        streamer = self.sign_in("optionspayments")
        for call in [streamer.connect_paypal, streamer.check_paypal, streamer.connect_stripe]:
            self.assert_backend_error(503, call, "payments are unavailable")
        self.assert_is_none(viewer.tips())
        self.assert_backend_error(
            503, lambda: viewer.order_tip(100), "Tips are unavailable right now. Try again later."
        )
        self.assert_equal(
            post_webhook(self.backend.url, "MERCHANT.PARTNER-CONSENT.REVOKED", merchant_id, "good"), 503
        )
        self.backend.restart()
        self.assert_equal(self.frontend.config()["payments"], {"paypal": True, "stripe": True})
        self.assert_equal(streamer.account()["settings"]["merchantId"], merchant_id)
        self.assert_true(viewer.order_tip(100))


class OptionsWithoutSignIn(OptionsTestCase):
    """Offer no sign in without a platform's credentials, keeping who is signed in, and send streamers to Twitch, Kick and Google themselves with them."""

    def run(self):
        streamer = self.sign_in("optionssignin")
        self.backend.restart(without=FAKE_SIGN_IN)
        self.assert_equal(self.frontend.config()["signIn"], {"twitch": False, "kick": False, "google": False})
        for platform in ["twitch", "kick", "google"]:
            self.assert_equal(self.login(platform).status_code, 503, platform)
        self.assert_equal(streamer.account()["twitch"]["login"], "optionssignin")
        self.backend.restart(
            without=FAKE_SIGN_IN,
            extra=[
                "--twitch-client-id=twitchclient",
                "--twitch-client-secret=secret",
                "--kick-client-id=kickclient",
                "--kick-client-secret=secret",
                "--google-client-id=googleclient",
                "--google-client-secret=secret",
            ],
        )
        self.assert_equal(self.frontend.config()["signIn"], {"twitch": True, "kick": True, "google": True})
        for platform, url, client in [
            ("twitch", "https://id.twitch.tv/", "twitchclient"),
            ("kick", "https://id.kick.com/", "kickclient"),
            ("google", "https://accounts.google.com/", "googleclient"),
        ]:
            response = self.login(platform)
            location = response.headers.get("location", "")
            self.assert_equal(response.status_code, 303, platform)
            self.assert_true(location.startswith(url), location)
            self.assert_in(f"client_id={client}", location)


class OptionsWithoutSessionSecret(OptionsTestCase):
    """Sign everyone out when a backend without a session secret restarts, keeping their accounts."""

    def run(self):
        self.backend.restart(without=["--session-secret"])
        streamer = self.sign_in("optionssecret")
        page_id = streamer.page_id()
        self.backend.restart(without=["--session-secret"])
        self.assert_backend_error(401, streamer.account, "not signed in")
        self.assert_equal(self.sign_in("optionssecret").page_id(), page_id)


class OptionsAdmins(OptionsTestCase):
    """Have no admins unless told, take them as Twitch, Kick and Google user ids, and refuse to start with one of another platform."""

    def run(self):
        twitch = self.sign_in("admin")
        kick = self.frontend.fake_sign_in("optionskickadmin", "kick")
        google = self.frontend.fake_sign_in("optionsgoogleadmin", "google")
        self.assert_backend_error(403, kick.admin_stats, "not an admin")
        self.backend.restart(without=["--admins"])
        self.assert_false(twitch.account()["admin"])
        self.assert_backend_error(403, twitch.admin_stats, "not an admin")
        admins = ",".join(
            [
                f"twitch:{user_id_of('admin')}",
                f"kick:{kick_user_id_of('optionskickadmin')}",
                f"google:{google_user_id_of('optionsgoogleadmin')}",
            ]
        )
        self.backend.restart(without=["--admins"], extra=["--admins", admins])
        for admin in [twitch, kick, google]:
            self.assert_true(admin.account()["admin"])
            self.assert_true(admin.admin_stats()["accounts"]["total"] >= 2)
        self.assert_backend_error(403, self.sign_in("optionsnotadmin").admin_stats, "not an admin")
        refused = self.backend.run(without=["--admins"], extra=["--admins", "youtube:123"])
        self.assert_not_equal(refused.returncode, 0)
        self.assert_in("expected a Twitch user ID, twitch:<ID>, kick:<ID> or google:<ID>", refused.stderr)


class OptionsTwitchExtension(OptionsTestCase):
    """Find a streamer's page by their Twitch user ID, and let the Twitch extension's pages read it from a browser only when its client ID is given."""

    def allowed(self, path: str, origin: str) -> str | None:
        response = requests.get(f"{self.backend.url}{path}", headers={"origin": origin}, timeout=10)
        response.raise_for_status()
        return response.headers.get("access-control-allow-origin")

    def run(self):
        streamer = self.sign_in("optionsextension")
        page_id = streamer.page_id()
        place = streamer.add_place(
            page_id, {"latitude": 60.39, "longitude": 5.32, "name": "Bergen", "date": "2025-06-01"}
        )
        extension = "https://extensionclient.ext-twitch.tv"
        path = f"/pages/twitch-id/{user_id_of('optionsextension')}"
        response = requests.get(f"{self.backend.url}{path}", timeout=10)
        self.assert_equal(response.json(), {"id": page_id})
        for unknown in ["optionsextension", "1"]:
            response = requests.get(f"{self.backend.url}/pages/twitch-id/{unknown}", timeout=10)
            self.assert_equal(response.status_code, 404)
        self.assert_equal(self.allowed(path, extension), FRONTEND_URL)
        self.backend.restart(extra=["--twitch-extension-client-id", "ExtensionClient"])
        for origin in [extension, FRONTEND_URL]:
            for allowed in [path, f"/pages/{page_id}", f"/pages/{page_id}/places"]:
                self.assert_equal(self.allowed(allowed, origin), origin)
        for origin in ["https://other.ext-twitch.tv", "https://evil.example"]:
            self.assert_is_none(self.allowed(path, origin))
        response = requests.get(f"{self.backend.url}/pages/{page_id}/places", timeout=10)
        self.assert_equal([found["id"] for found in response.json()["places"]], [place["id"]])
        refused = self.backend.run(extra=["--twitch-extension-client-id", "evil.example/"])
        self.assert_not_equal(refused.returncode, 0)
        self.assert_in("a Twitch extension client ID is letters and digits", refused.stderr)


def tests(context: Context):
    return [
        OptionsWithoutPayments(context),
        OptionsWithoutSignIn(context),
        OptionsWithoutSessionSecret(context),
        OptionsAdmins(context),
        OptionsTwitchExtension(context),
    ]
