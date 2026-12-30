#!/usr/bin/env python3
"""Pretends to be Google's sign in (OAuth with PKCE) and its user info endpoint, for signing in as
made-up users.

Any login signs in. Its Google user id is a number of 21 digits made from the login, like a real one,
and its name is the login with a last name, so a test can tell it from the login.
"""

import argparse
import base64
import hashlib
import html
import json
import logging
import re
import threading
from http.server import BaseHTTPRequestHandler
from http.server import ThreadingHTTPServer
from urllib.parse import parse_qs
from urllib.parse import urlencode
from urllib.parse import urlsplit

LOGGER = logging.getLogger(__name__)
LOGIN_RE = re.compile(r"^[a-z0-9_-]{1,25}$")
USERS = [
    ("admin", "an admin"),
    ("premium", "one to make premium on the admin page"),
    ("normal", "neither admin nor premium"),
]

PAGE = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Fake Google</title>
<style>
body {{ font-family: system-ui, sans-serif; background: #f0f4f9; color: #1f1f1f; display: grid; place-items: center; min-height: 100vh; margin: 0; }}
main {{ background: white; padding: 32px; border-radius: 28px; width: min(420px, calc(100vw - 32px)); box-sizing: border-box; }}
h1 {{ margin-top: 0; }}
form {{ margin: 0; }}
.users {{ display: flex; flex-direction: column; gap: 6px; }}
.users button {{ display: flex; justify-content: space-between; gap: 16px; width: 100%; text-align: left; font: inherit; padding: 12px 16px; border-radius: 8px; border: 0; background: #f0f4f9; color: inherit; cursor: pointer; }}
.users button:hover {{ background: #d3e3fd; }}
.users button b {{ font-weight: 600; }}
.users small {{ color: #444746; }}
.other {{ display: flex; gap: 8px; margin-top: 20px; }}
input {{ flex: 1; min-width: 0; font: inherit; padding: 10px; border-radius: 6px; border: 1px solid #747775; color: inherit; }}
.other button {{ font: inherit; padding: 10px 16px; border-radius: 20px; border: 0; background: #0b57d0; color: white; cursor: pointer; }}
p {{ color: #444746; font-size: 14px; }}
a {{ color: #0b57d0; }}
</style>
</head>
<body>
<main>
<h1>Fake Google</h1>
<p>Click the made-up user to sign in as.</p>
<form method="get" action="/o/oauth2/v2/auth">
{hidden}
<div class="users">{users}</div>
<div class="other">
<input name="login" placeholder="Any other login" pattern="[A-Za-z0-9_\\-]{{1,25}}" required>
<button type="submit">Sign in</button>
</div>
</form>
<p>The same login on the fake Twitch and Kick is another user until linked. <a href="{cancel}">Cancel</a></p>
</main>
</body>
</html>
"""


def user_id_of(login: str) -> str:
    return str(int.from_bytes(hashlib.sha256(f"google:{login}".encode()).digest()[:16]) % 10**20 + 10**20)


def name_of(login: str) -> str:
    return f"{login} Lastname"


def user_of(login: str) -> dict:
    return {
        "sub": user_id_of(login),
        "name": name_of(login),
        "given_name": login,
        "family_name": "Lastname",
        "picture": f"https://lh3.googleusercontent.com/a/{login}",
    }


def challenge_of(verifier: str) -> str:
    return base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()


class FakeGoogle:
    def __init__(self, port: int = 0):
        self.signed_in: set[str] = set()
        self.url = ""
        self._port = port
        self._server: ThreadingHTTPServer | None = None
        self._challenges: dict[str, str] = {}
        self._lock = threading.Lock()

    def __enter__(self):
        self.start()
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        self.stop()

    def start(self):
        self._server = ThreadingHTTPServer(("0.0.0.0", self._port), self._handler())
        self.url = f"http://localhost:{self._server.server_address[1]}"
        LOGGER.debug("Fake Google at %s", self.url)
        threading.Thread(target=self._server.serve_forever, args=(0.05,), daemon=True).start()

    def stop(self):
        if self._server is not None:
            self._server.shutdown()
            self._server.server_close()
            self._server = None

    def _handler(self):
        fake = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, format, *args):  # pylint: disable=redefined-builtin
                LOGGER.debug(format, *args)

            def do_GET(self):  # pylint: disable=invalid-name
                parts = urlsplit(self.path)
                query = {key: values[0] for key, values in parse_qs(parts.query).items()}
                if parts.path == "/o/oauth2/v2/auth":
                    self.authorize(query)
                elif parts.path == "/v1/userinfo":
                    self.user_info()
                else:
                    self.json({"error": "not_found"}, 404)

            def do_POST(self):  # pylint: disable=invalid-name
                length = int(self.headers.get("content-length", "0"))
                form = {key: values[0] for key, values in parse_qs(self.rfile.read(length).decode()).items()}
                code = form.get("code", "")
                if urlsplit(self.path).path != "/token" or not LOGIN_RE.match(code):
                    self.json({"error": "invalid_request"}, 400)
                    return
                with fake._lock:  # pylint: disable=protected-access
                    challenge = fake._challenges.pop(code, None)  # pylint: disable=protected-access
                if challenge is None or challenge_of(form.get("code_verifier", "")) != challenge:
                    self.json({"error": "invalid_grant"}, 400)
                    return
                fake.signed_in.add(code)
                self.json(
                    {
                        "access_token": code,
                        "token_type": "Bearer",
                        "expires_in": 3599,
                        "scope": "openid https://www.googleapis.com/auth/userinfo.profile",
                    }
                )

            def user_info(self):
                token = self.headers.get("authorization", "").removeprefix("Bearer ")
                if not LOGIN_RE.match(token):
                    self.json({"error": "invalid_request"}, 401)
                    return
                self.json(user_of(token))

            def authorize(self, query: dict[str, str]):
                redirect_uri = query.get("redirect_uri")
                state = query.get("state", "")
                challenge = query.get("code_challenge", "")
                if (
                    redirect_uri is None
                    or query.get("scope") != "openid profile"
                    or query.get("code_challenge_method") != "S256"
                    or not challenge
                ):
                    self.json({"error": "invalid_request"}, 400)
                    return
                if "cancel" in query:
                    self.redirect(redirect_uri, {"error": "access_denied", "state": state})
                    return
                login = query.get("login", "").lower()
                if LOGIN_RE.match(login):
                    with fake._lock:  # pylint: disable=protected-access
                        fake._challenges[login] = challenge  # pylint: disable=protected-access
                    self.redirect(redirect_uri, {"code": login, "state": state})
                    return
                hidden = "".join(
                    f'<input type="hidden" name="{html.escape(key)}" value="{html.escape(value)}">'
                    for key, value in query.items()
                    if key not in ["login", "cancel"]
                )
                users = USERS + [
                    (login, "signed in before")
                    for login in sorted(fake.signed_in)
                    if login not in [user for user, _ in USERS]
                ]
                buttons = "".join(
                    f'<button type="submit" formnovalidate name="login" value="{login}"><b>{login}</b><small>{about}</small></button>'
                    for login, about in users
                )
                page = PAGE.format(
                    hidden=hidden,
                    users=buttons,
                    cancel=html.escape(f"/o/oauth2/v2/auth?{urlencode({**query, 'cancel': '1'})}"),
                )
                self.respond(200, "text/html; charset=utf-8", page.encode())

            def redirect(self, url: str, params: dict[str, str]):
                self.send_response(302)
                self.send_header("location", f"{url}?{urlencode(params)}")
                self.send_header("content-length", "0")
                self.end_headers()

            def json(self, body: dict, status: int = 200):
                self.respond(status, "application/json", json.dumps(body).encode())

            def respond(self, status: int, content_type: str, body: bytes):
                self.send_response(status)
                self.send_header("content-type", content_type)
                self.send_header("content-length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        return Handler


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8083)
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    with FakeGoogle(args.port):
        threading.Event().wait()


if __name__ == "__main__":
    main()
