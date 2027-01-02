"""Pretends to be the parts of an S3 compatible storage the backend uses, with one bucket.

Requests signed with another access key are refused, but signatures are not checked. A list has at most
two objects per page. A test makes the storage fail every request with down.
"""

import logging
import threading
from http.server import BaseHTTPRequestHandler
from http.server import ThreadingHTTPServer
from urllib.parse import parse_qs
from urllib.parse import unquote
from urllib.parse import urlsplit
from xml.sax.saxutils import escape

LOGGER = logging.getLogger(__name__)
BUCKET = "banners-bucket"
REGION = "eu-north-1"
ACCESS_KEY_ID = "fake-access-key"
SECRET_ACCESS_KEY = "fake-secret-key"


class FakeS3:
    def __init__(self, port: int = 0):
        self.url = ""
        self.objects: dict[str, bytes] = {}
        self.down = False
        self._port = port
        self._server: ThreadingHTTPServer | None = None
        self.lock = threading.Lock()

    def reset(self):
        self.down = False
        with self.lock:
            self.objects = {}

    def keys(self) -> list[str]:
        with self.lock:
            return sorted(self.objects)

    def options(self, prefix: str, access_key_id: str = ACCESS_KEY_ID) -> list[str]:
        return [
            "--storage",
            f"s3://{BUCKET}/{prefix}",
            "--s3-endpoint",
            self.url,
            "--s3-region",
            REGION,
            "--s3-access-key-id",
            access_key_id,
            "--s3-secret-access-key",
            SECRET_ACCESS_KEY,
        ]

    def start(self):
        self._server = ThreadingHTTPServer(("0.0.0.0", self._port), self._handler())
        self.url = f"http://localhost:{self._server.server_address[1]}"
        LOGGER.debug("Fake S3 at %s", self.url)
        threading.Thread(target=self._server.serve_forever, args=(0.05,), daemon=True).start()

    def stop(self):
        if self._server is not None:
            self._server.shutdown()
            self._server.server_close()
            self._server = None

    def list(self, query: dict[str, str]) -> str:
        prefix = query.get("prefix", "")
        after = query.get("continuation-token", "")
        keys = [
            key
            for key in self.keys()
            if key.startswith(prefix) and key > after and "/" not in key.removeprefix(prefix)
        ]
        page = keys[:2]
        body = "".join(f"<Contents><Key>{escape(key)}</Key></Contents>" for key in page)
        if len(keys) > len(page):
            body += "<IsTruncated>true</IsTruncated>"
            body += f"<NextContinuationToken>{escape(page[-1])}</NextContinuationToken>"
        else:
            body += "<IsTruncated>false</IsTruncated>"
        return f'<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">{body}</ListBucketResult>'

    def _handler(self):
        fake = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, format, *args):  # pylint: disable=redefined-builtin
                LOGGER.debug(format, *args)

            def do_GET(self):  # pylint: disable=invalid-name
                self.handle_request()

            def do_PUT(self):  # pylint: disable=invalid-name
                self.handle_request()

            def do_DELETE(self):  # pylint: disable=invalid-name
                self.handle_request()

            def handle_request(self):
                body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
                parts = urlsplit(self.path)
                query = {key: values[0] for key, values in parse_qs(parts.query).items()}
                bucket, _, key = unquote(parts.path).removeprefix("/").partition("/")
                credential = query.get("X-Amz-Credential", "").split("/")
                if fake.down:
                    self.refuse(503, "ServiceUnavailable")
                elif credential[0] != ACCESS_KEY_ID or credential[2:4] != [REGION, "s3"]:
                    self.refuse(403, "InvalidAccessKeyId")
                elif bucket != BUCKET:
                    self.refuse(404, "NoSuchBucket")
                elif self.command == "PUT":
                    with fake.lock:
                        fake.objects[key] = body
                    self.answer(200)
                elif self.command == "DELETE":
                    with fake.lock:
                        fake.objects.pop(key, None)
                    self.answer(204)
                elif key == "":
                    self.answer(200, fake.list(query).encode())
                else:
                    with fake.lock:
                        data = fake.objects.get(key)
                    if data is None:
                        self.refuse(404, "NoSuchKey")
                    else:
                        self.answer(200, data)

            def refuse(self, status: int, code: str):
                self.answer(status, f"<Error><Code>{code}</Code></Error>".encode())

            def answer(self, status: int, data: bytes = b""):
                self.send_response(status)
                if status != 204:
                    self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

        return Handler
