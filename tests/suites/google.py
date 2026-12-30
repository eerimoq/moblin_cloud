import json
from urllib.parse import parse_qs
from urllib.parse import urlsplit

from ..utils.config import FRONTEND_URL
from ..utils.context import Context
from ..utils.fake_google import name_of
from ..utils.fake_google import user_id_of as google_user_id_of
from ..utils.frontend import LINK_CHALLENGE
from ..utils.frontend import Dashboard
from ..utils.test_case import TestCase


class GoogleTestCase(TestCase):
    """Streamers signing in with the fake Google, and Twitch streamers linking a Google account."""

    def google_sign_in(self, login: str) -> Dashboard:
        return self.frontend.fake_sign_in(login, "google")

    def assert_private(self, page_id: str, login: str):
        profile = json.dumps(self.frontend.viewer(page_id).profile())
        for private in ["Lastname", google_user_id_of(login)]:
            self.assert_true(private not in profile, profile)


class GoogleSignIn(GoogleTestCase):
    """Sign in with Google, which gives the streamer a page that shows nothing of their Google account but its photo."""

    def run(self):
        dashboard = self.google_sign_in("googler")
        account = dashboard.account()
        self.assert_equal(
            [account["twitch"], account["kick"], account["google"], account["avatar"]],
            [
                None,
                None,
                {
                    "login": "",
                    "name": name_of("googler"),
                    "avatar": "https://lh3.googleusercontent.com/a/googler",
                },
                "https://lh3.googleusercontent.com/a/googler",
            ],
        )
        self.assert_true(account["handle"].startswith("streamer"), account["handle"])
        self.assert_equal(account["name"], account["handle"])
        page_id = dashboard.page_id()
        self.assert_equal(self.frontend.id_of_name(account["handle"]), page_id)
        self.assert_private(page_id, "googler")
        self.assert_equal(
            self.frontend.viewer(page_id).profile()["avatar"],
            "https://lh3.googleusercontent.com/a/googler",
        )
        self.assert_equal(self.google_sign_in("googler").page_id(), page_id)
        other = self.google_sign_in("othergoogler").account()
        self.assert_not_equal(other["handle"], account["handle"])
        self.assert_backend_error(
            404, lambda: self.frontend.start_viewer_sign_in(page_id, "googlefan", "google")
        )
        self.assert_backend_error(404, lambda: dashboard.add_assistant("google", "bob"), "no such platform")
        self.assert_equal(dashboard.test_tip(), {})
        dashboard.delete_account()
        self.assert_backend_error(401, dashboard.account)


class GoogleLink(GoogleTestCase):
    """Link a Google account to a Twitch streamer's page, sign in with it and unlink it again."""

    def run(self):
        dashboard = self.sign_in("googlelinker")
        page_id = dashboard.page_id()
        account = dashboard.link(self.frontend.link_token("google", "linkedgoogle"))
        self.assert_equal(account["google"]["name"], name_of("linkedgoogle"))
        self.assert_equal([account["handle"], account["name"]], ["googlelinker", "googlelinker"])
        self.assert_private(page_id, "linkedgoogle")
        google = self.google_sign_in("linkedgoogle")
        self.assert_equal(google.page_id(), page_id)
        account = google.unlink("twitch")
        self.assert_equal([account["twitch"], account["handle"]], [None, "googlelinker"])
        self.assert_private(page_id, "linkedgoogle")
        self.assert_backend_error(409, lambda: google.unlink("google"))
        google.link(self.frontend.link_token("twitch", "googlelinker"))
        self.assert_equal(google.unlink("google")["google"], None)
        self.assert_not_equal(self.google_sign_in("linkedgoogle").page_id(), page_id)
        self.assert_backend_error(
            409,
            lambda: dashboard.link(self.frontend.link_token("google", "linkedgoogle")),
            "This Google account already has its own page. Delete it first.",
        )


class GoogleLinkCancelled(GoogleTestCase):
    """Return to the Account page with linkFailed when the streamer cancels on Google."""

    def run(self):
        dashboard = self.sign_in("googlecancel")
        callback_url, browser = self.frontend._start_sign_in(  # pylint: disable=protected-access
            {"link": LINK_CHALLENGE}, "cancelledgoogle", "google"
        )
        state = parse_qs(urlsplit(callback_url).query)["state"][0]
        returned = self.frontend.finish_sign_in(
            f"{self.backend.url}/auth/google/callback?error=access_denied&state={state}", browser
        )
        self.assert_equal(returned, f"{FRONTEND_URL}/account/#linkFailed")
        self.assert_equal(dashboard.account()["google"], None)


def tests(context: Context):
    return [
        GoogleSignIn(context),
        GoogleLink(context),
        GoogleLinkCancelled(context),
    ]
