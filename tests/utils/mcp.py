import base64
import hashlib
import json as jsonlib
from urllib.parse import parse_qs
from urllib.parse import urlsplit

import requests

from .config import FRONTEND_URL
from .frontend import TIMEOUT
from .frontend import Dashboard

REDIRECT_URI = "http://127.0.0.1:43210/callback"
VERIFIER = "the-verifier-the-app-keeps-and-only-shows-for-the-code"
CHALLENGE = base64.urlsafe_b64encode(hashlib.sha256(VERIFIER.encode()).digest()).rstrip(b"=").decode()


class ToolError(Exception):
    pass


class McpClient:
    """An AI app: finds the sign in from the MCP address alone, like Claude and Mistral do."""

    def __init__(self, url: str):
        self.url = url
        self.token: str | None = None
        self.refresh_token: str | None = None
        self.client_id: str | None = None
        self.metadata: dict = {}

    def post(self, method: str, params: dict | None = None) -> requests.Response:
        headers = {"accept": "application/json, text/event-stream"}
        if self.token is not None:
            headers["authorization"] = f"Bearer {self.token}"
        return requests.post(
            self.url,
            json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}},
            headers=headers,
            timeout=TIMEOUT,
        )

    def request(self, method: str, params: dict | None = None) -> dict:
        response = self.post(method, params)
        response.raise_for_status()
        return response.json()["result"]

    def discover(self):
        response = self.post("tools/list")
        if response.status_code != 401:
            raise Exception(f"Expected 401 without a token, got {response.status_code}.")
        challenge = response.headers["www-authenticate"]
        resource = requests.get(
            challenge.split('resource_metadata="')[1].split('"')[0], timeout=TIMEOUT
        ).json()
        if resource["resource"] != self.url:
            raise Exception(f"The metadata is for {resource['resource']}, not {self.url}.")
        issuer = urlsplit(resource["authorization_servers"][0])
        self.metadata = requests.get(
            f"{issuer.scheme}://{issuer.netloc}/.well-known/oauth-authorization-server"
            f"{issuer.path.rstrip('/')}",
            timeout=TIMEOUT,
        ).json()

    def connect(self, dashboard: Dashboard, permissions: dict | None) -> dict:
        """Registers and signs in, with the streamer answering the page with the permissions, or None
        for Cancel. Returns what the app got on its redirect address."""
        self.discover()
        registered = requests.post(
            self.metadata["registration_endpoint"],
            json={"client_name": "Test AI", "redirect_uris": [REDIRECT_URI]},
            timeout=TIMEOUT,
        )
        registered.raise_for_status()
        self.client_id = registered.json()["client_id"]
        response = requests.get(
            self.metadata["authorization_endpoint"],
            params={
                "client_id": self.client_id,
                "redirect_uri": REDIRECT_URI,
                "response_type": "code",
                "code_challenge": CHALLENGE,
                "code_challenge_method": "S256",
                "state": "the-state",
                "resource": self.url,
            },
            allow_redirects=False,
            timeout=TIMEOUT,
        )
        page, _, request = response.headers["location"].partition("#request=")
        if page != f"{FRONTEND_URL}/connect/":
            raise Exception(f"The sign in ended at {response.headers['location']}.")
        asked = dashboard.post("/account/apps/request", {"request": request})
        if asked != {"name": "Test AI", "address": "127.0.0.1", "local": True}:
            raise Exception(f"The page shows {asked}.")
        redirect = dashboard.post("/account/apps/connect", {"request": request, "permissions": permissions})[
            "redirect"
        ]
        answer = {name: values[0] for name, values in parse_qs(urlsplit(redirect).query).items()}
        if "code" in answer:
            self._take_tokens(
                {
                    "grant_type": "authorization_code",
                    "code": answer["code"],
                    "redirect_uri": REDIRECT_URI,
                    "code_verifier": VERIFIER,
                }
            ).raise_for_status()
        return answer

    def refresh(self) -> requests.Response:
        return self._take_tokens({"grant_type": "refresh_token", "refresh_token": self.refresh_token})

    def _take_tokens(self, form: dict) -> requests.Response:
        response = requests.post(
            self.metadata["token_endpoint"],
            data={**form, "client_id": self.client_id},
            timeout=TIMEOUT,
        )
        if response.ok:
            tokens = response.json()
            self.token = tokens["access_token"]
            self.refresh_token = tokens["refresh_token"]
        return response

    def tools(self) -> list[str]:
        return [tool["name"] for tool in self.request("tools/list")["tools"]]

    def call(self, tool: str, arguments: dict | None = None) -> dict:
        result = self.request("tools/call", {"name": tool, "arguments": arguments or {}})
        text = result["content"][0]["text"]
        if result.get("isError"):
            raise ToolError(text)
        return {} if text == "Succeeded." else jsonlib.loads(text)

    def image(self, tool: str, arguments: dict | None = None) -> tuple[str, bytes]:
        result = self.request("tools/call", {"name": tool, "arguments": arguments or {}})
        content = result["content"][0]
        if result.get("isError"):
            raise ToolError(content["text"])
        return content["mimeType"], base64.b64decode(content["data"])
