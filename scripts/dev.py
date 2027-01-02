import argparse
import contextlib
import datetime
import logging
import os
import signal
import sqlite3
import subprocess
import sys
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from types import FrameType
from urllib.parse import parse_qs
from urllib.parse import urlsplit

import requests
from tests.utils import fake_moblin
from tests.utils.fake_google import FakeGoogle
from tests.utils.fake_google import name_of as google_name_of
from tests.utils.fake_kick import FakeKick
from tests.utils.fake_moblin import FakeMoblin
from tests.utils.fake_twitch import FakeTwitch
from tests.utils.frontend import Dashboard
from tests.utils.frontend import Frontend

REPO_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = REPO_DIR / "backend"
BACKEND_URL = "http://localhost:8080"
BACKENDS = {"local": None, "production": "https://cloud-api.moblin.app"}
DATABASE = os.environ.get("DATABASE", "./database.sqlite")
STORAGE = os.environ.get("STORAGE", str(Path(DATABASE).with_suffix(".storage")))


def _interrupt(signum: int, _frame: FrameType | None):
    raise KeyboardInterrupt(signal.Signals(signum).name)


class Processes:
    def __init__(self):
        self._processes: list[subprocess.Popen] = []

    def __enter__(self):
        for signum in [signal.SIGTERM, signal.SIGHUP]:
            signal.signal(signum, _interrupt)
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        self.stop()

    def start(self, command: list[str], cwd: Path, env: dict[str, str] | None = None):
        self._processes.append(
            subprocess.Popen(command, cwd=cwd, env=env, stdin=subprocess.DEVNULL, start_new_session=True)
        )

    def check_running(self):
        for process in self._processes:
            if process.poll() is not None:
                sys.exit(f"{process.args!r} exited with {process.returncode}.")

    def wait(self):
        pid, status = os.wait()
        for process in self._processes:
            if process.pid == pid:
                process.returncode = os.waitstatus_to_exitcode(status)
        self.check_running()

    def stop(self):
        for signum in [signal.SIGINT, signal.SIGTERM, signal.SIGHUP]:
            signal.signal(signum, signal.SIG_IGN)
        for process in self._processes:
            self._kill(process, signal.SIGTERM)
        deadline = time.monotonic() + 5
        for process in self._processes:
            while self._is_running(process) and time.monotonic() < deadline:
                time.sleep(0.1)
            self._kill(process, signal.SIGKILL)
            process.wait()
        self._processes = []

    @staticmethod
    def _is_running(process: subprocess.Popen) -> bool:
        process.poll()
        try:
            os.killpg(process.pid, 0)
        except (ProcessLookupError, PermissionError):
            return False
        return True

    @staticmethod
    def _kill(process: subprocess.Popen, signum: int):
        try:
            os.killpg(process.pid, signum)
        except (ProcessLookupError, PermissionError):
            pass


def parse_platforms(platforms: str) -> list[str]:
    return [platform for platform in platforms.split(",") if platform]


def start_backend(
    stack: contextlib.ExitStack, processes: Processes, platforms: list[str], args: list[str]
) -> FakeTwitch | None:
    fake_twitch = None
    sign_in_urls = []
    if "twitch" in platforms:
        fake_twitch = stack.enter_context(FakeTwitch(8081))
        for login in ["admin", "premium"]:
            fake_twitch.go_live(login)
        for streamer in STREAMERS:
            if streamer.viewers is not None:
                fake_twitch.go_live(
                    streamer.login, f"Walking around {streamer.places[0][0]}", streamer.viewers
                )
        sign_in_urls += ["--twitch-sign-in-url", "http://localhost:8081", "--live-interval", "2000"]
    if "kick" in platforms:
        stack.enter_context(FakeKick(8082))
        sign_in_urls += ["--kick-sign-in-url", "http://localhost:8082"]
    if "google" in platforms:
        stack.enter_context(FakeGoogle(8083))
        sign_in_urls += ["--google-sign-in-url", "http://localhost:8083"]
    subprocess.run(["cargo", "build"], cwd=BACKEND_DIR, check=True)
    processes.start(
        [
            "cargo",
            "run",
            "-q",
            "--",
            "--listen",
            "0.0.0.0:8080",
            *sign_in_urls,
            "--admins",
            "twitch:847161455,kick:33069881,google:173808637697672006545",
            "--backend-url",
            "http://localhost:5173/api",
            "--frontend-url",
            "http://localhost:5173",
            *args,
        ],
        BACKEND_DIR,
        {**os.environ, "DATABASE": DATABASE, "STORAGE": STORAGE},
    )
    return fake_twitch


def start_frontend(processes: Processes, backend: str):
    env = dict(os.environ)
    env.pop("BACKEND_PROXY", None)
    if proxy := BACKENDS[backend]:
        env["BACKEND_PROXY"] = proxy
    processes.start(["npm", "run", "dev"], REPO_DIR / "frontend", env)


def admin_key(platform: str) -> str:
    with sqlite3.connect(BACKEND_DIR / DATABASE) as connection:
        row = connection.execute(
            "select moblin_key from accounts join identities on identities.account = accounts.id "
            "where platform = ? and (login = 'admin' or name = ?)",
            (platform, google_name_of("admin")),
        ).fetchone()
    if row is None or not row[0]:
        sys.exit(
            "No Moblin Cloud key for the admin user. Sign in as admin at http://localhost:5173/dashboard/ first."
        )
    return row[0]


def start_fake_moblin(
    platform: str, control: str | None = None, device_id: str = "FAKE-MOBLIN"
) -> FakeMoblin:
    fake_moblin.LOGGER.setLevel(logging.DEBUG)
    fake = FakeMoblin(control, BACKEND_URL, admin_key(platform), device_id)
    fake.start()
    return fake


def wait_for_backend(processes: Processes):
    while True:
        processes.check_running()
        try:
            if requests.get(f"{BACKEND_URL}/icons/plain", timeout=2).ok:
                return
        except requests.ConnectionError:
            pass
        time.sleep(0.2)


@dataclass
class Streamer:
    login: str
    viewers: int | None
    places: list[tuple[str, float, float]]
    country: str = "sweden"


STREAMERS = [
    Streamer("anna", 1200, [("Nordstaden", 57.7089, 11.9700)]),
    Streamer("bjorn", 340, [("Centralstationen", 57.7090, 11.9733)]),
    Streamer("cecilia", 85, [("Kungsportsplatsen", 57.7045, 11.9700)]),
    Streamer("david", 12, [("Avenyn", 57.6990, 11.9790)]),
    Streamer(
        "ellen",
        None,
        [("Haga", 57.6990, 11.9555), ("Liseberg", 57.6953, 11.9920), ("Slottsskogen", 57.6845, 11.9420)],
    ),
    Streamer("frida", 640, [("Gamla stan", 59.3250, 18.0710)]),
    Streamer(
        "gustav",
        None,
        [("Södermalm", 59.3150, 18.0700), ("Djurgården", 59.3260, 18.1150), ("Vasastan", 59.3450, 18.0500)],
    ),
    Streamer("hanna", 220, [("Stortorget", 55.6050, 13.0038)]),
    Streamer("isak", 95, [("Stortorget", 55.6050, 13.0038)]),
    Streamer("jonas", 410, [("Karl Johans gate", 59.9139, 10.7522)], "norway"),
]


def sign_in(backend_url: str, login: str, platform: str = "twitch") -> Dashboard:
    frontend = Frontend(backend_url)
    callback_url, browser = frontend.start_sign_in(login, platform)
    dashboard_url = frontend.finish_sign_in(
        callback_url.replace("localhost:5173/api", "localhost:8080"), browser
    )
    session = parse_qs(urlsplit(dashboard_url).fragment).get("session", [None])[0]
    if session is None:
        raise Exception(f"Signing in as {login} ended at {dashboard_url}.")
    return Dashboard(backend_url, session)


def account_id_of(admin: Dashboard, login: str) -> str:
    return next(
        account["id"]
        for account in admin.search_accounts(login)
        if any(identity["login"] == login for identity in account["identities"])
    )


def add_streamer(backend_url: str, admin: Dashboard, streamer: Streamer):
    dashboard = sign_in(backend_url, streamer.login)
    account_id = account_id_of(admin, streamer.login)
    admin.set_premium(account_id, True)
    admin.set_verified(account_id, True)
    page_id = dashboard.page_id()
    known = {place["name"]: place for place in dashboard.own_places(page_id)}
    today = datetime.date.today()
    for index, (name, latitude, longitude) in enumerate(streamer.places):
        day = (today - datetime.timedelta(days=30 * index)).isoformat()
        place = {
            "name": name,
            "latitude": latitude,
            "longitude": longitude,
            "date": day,
            "tags": [streamer.country],
        }
        found = known.get(name)
        if found is None:
            dashboard.add_place(page_id, place)
        elif found.get("date") != day or found.get("tags") != place["tags"]:
            dashboard.update_place(page_id, found["id"], place)


def add_streamers(backend_url: str):
    admin = sign_in(backend_url, "admin")
    live = set()
    for streamer in STREAMERS:
        try:
            add_streamer(backend_url, admin, streamer)
        except Exception as error:
            logging.warning("Could not add the made-up streamer %s: %s", streamer.login, error)
        else:
            if streamer.viewers is not None:
                live.add(streamer.login)
    wait_for_live(backend_url, live)


def wait_for_live(backend_url: str, logins: set[str]):
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        streams = requests.get(f"{backend_url}/places/live", timeout=10).json().get("streams", [])
        if logins <= {stream["login"] for stream in streams}:
            return
        time.sleep(0.5)
    logging.warning("The made-up streamers are not all live yet.")


def run_all(args: argparse.Namespace, _rest: list[str]):
    platforms = parse_platforms(args.platforms)
    with Processes() as processes, contextlib.ExitStack() as stack:
        fake_twitch = start_backend(stack, processes, platforms, [])
        wait_for_backend(processes)
        if platforms:
            sign_in(BACKEND_URL, "admin", platforms[0])
            stack.callback(start_fake_moblin(platforms[0]).stop)
        if fake_twitch is not None:
            add_streamers(BACKEND_URL)
        start_frontend(processes, "local")
        processes.wait()


def run_backend(args: argparse.Namespace, rest: list[str]):
    with Processes() as processes, contextlib.ExitStack() as stack:
        fake_twitch = start_backend(stack, processes, parse_platforms(args.platforms), rest)
        if fake_twitch is not None:
            wait_for_backend(processes)
            add_streamers(BACKEND_URL)
        processes.wait()


def run_frontend(args: argparse.Namespace, _rest: list[str]):
    with Processes() as processes:
        start_frontend(processes, args.backend)
        processes.wait()


def run_fake_moblin(args: argparse.Namespace, _rest: list[str]):
    start_fake_moblin(args.platform, args.control, args.device_id)
    threading.Event().wait()


def main():
    parser = argparse.ArgumentParser(description="Runs Moblin Cloud locally against the fakes.")
    subparsers = parser.add_subparsers(required=True)

    subparser = subparsers.add_parser("all", help="The backend, the frontend and the fake Moblin.")
    subparser.add_argument(
        "platforms", nargs="?", default="twitch,kick,google", help="The fake sign in platforms."
    )
    subparser.set_defaults(func=run_all)

    subparser = subparsers.add_parser("backend", help="The backend. Unknown arguments go to it.")
    subparser.add_argument("--platforms", default="twitch,kick,google", help="The fake sign in platforms.")
    subparser.set_defaults(func=run_backend, passes_rest=True)

    subparser = subparsers.add_parser("frontend", help="The frontend's dev server.")
    subparser.add_argument(
        "backend", nargs="?", default="local", choices=BACKENDS, help="The backend /api goes to."
    )
    subparser.set_defaults(func=run_frontend)

    subparser = subparsers.add_parser("fake-moblin", help="The fake Moblin as the admin user's Moblin.")
    subparser.add_argument("--platform", default="twitch", help="The platform the admin user signed in with.")
    subparser.add_argument("--control", help="Where the remote control streamer connects at first.")
    subparser.add_argument(
        "--device-id", default="FAKE-MOBLIN", help="The id the fake Moblin identifies itself with."
    )
    subparser.set_defaults(func=run_fake_moblin)

    args, rest = parser.parse_known_args()
    if rest and not getattr(args, "passes_rest", False):
        parser.error(f"unrecognized arguments: {' '.join(rest)}")
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    try:
        args.func(args, rest)
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
