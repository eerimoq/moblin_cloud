"""Pretends to be an S3 compatible storage with one public bucket, which the backend keeps files
like the place pictures Moblin sends in.

It keeps what is put with a signed address in objects, answers anyone who reads one and forgets
what is deleted. It does not check the signature itself.
"""

import logging
import threading
from http.server import BaseHTTPRequestHandler
from http.server import ThreadingHTTPServer
from urllib.parse import parse_qs
from urllib.parse import urlsplit

LOGGER = logging.getLogger(__name__)
BUCKET = "files"


class FakeS3:
    def __init__(self, port: int = 0):
        self.objects: dict[str, bytes] = {}
        self.url = ""
        self.public_url = ""
        self._port = port
        self._server: ThreadingHTTPServer | None = None

    def start(self):
        self._server = ThreadingHTTPServer(("0.0.0.0", self._port), self._handler())
        self.url = f"http://localhost:{self._server.server_address[1]}"
        self.public_url = f"{self.url}/{BUCKET}"
        LOGGER.debug("Fake S3 at %s", self.url)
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

            def key(self, signed: bool) -> str | None:
                parts = urlsplit(self.path)
                if not parts.path.startswith(f"/{BUCKET}/"):
                    self.answer(404)
                    return None
                if signed and "X-Amz-Signature" not in parse_qs(parts.query):
                    self.answer(403)
                    return None
                return parts.path.removeprefix(f"/{BUCKET}/")

            def do_PUT(self):  # pylint: disable=invalid-name
                body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
                key = self.key(True)
                if key is not None:
                    fake.objects[key] = body
                    self.answer(200)

            def do_DELETE(self):  # pylint: disable=invalid-name
                key = self.key(True)
                if key is not None:
                    fake.objects.pop(key, None)
                    self.answer(204)

            def do_GET(self):  # pylint: disable=invalid-name
                key = self.key(False)
                if key is None:
                    return
                if key in fake.objects:
                    self.answer(200, fake.objects[key])
                else:
                    self.answer(404)

            def answer(self, status: int, body: bytes = b""):
                self.send_response(status)
                if body:
                    self.send_header("Content-Type", "application/octet-stream")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        return Handler
