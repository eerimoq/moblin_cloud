import copy
import re
import uuid
from typing import Any
from urllib.parse import urlsplit

DEFAULTS: dict[str, dict[str, Any]] = {
    "rtmpServer": {"enabled": False, "port": 1935},
    "srtlaServer": {"enabled": False, "srtPort": 4000, "srtlaPort": 5000},
    "srtClient": {},
    "ristServer": {"enabled": False, "port": 6500},
    "rtspClient": {},
    "whipServer": {"enabled": False, "port": 8310},
    "whepClient": {},
}
STREAM_DEFAULTS: dict[str, dict[str, Any]] = {
    "rtmpServer": {"streamKey": "", "latency": 2000},
    "srtlaServer": {"streamId": "", "srtPort": None},
    "srtClient": {"url": "", "enabled": False},
    "ristServer": {"virtualDestinationPort": 2, "latency": 2000},
    "rtspClient": {"url": "", "enabled": False, "latency": 2000, "transport": "rtpRtspTcp"},
    "whipServer": {"streamKey": "", "latency": 100, "syncTimestamps": True},
    "whepClient": {"url": "", "enabled": False, "latency": 100, "syncTimestamps": True},
}
SECRETS = {
    "rtmpServer": "streamKey",
    "srtlaServer": "streamId",
    "srtClient": "url",
    "rtspClient": "url",
    "whipServer": "streamKey",
    "whepClient": "url",
}
UNIQUE = {
    "rtmpServer": "streamKey",
    "srtlaServer": "streamId",
    "ristServer": "virtualDestinationPort",
    "whipServer": "streamKey",
}
SCHEMES = {"srtClient": ["srt"], "rtspClient": ["rtsp"], "whepClient": ["http", "https"]}
TRANSPORTS = ["rtpRtspTcp", "rtpUdp"]


def find_stream(streams: list[dict], stream_id: str) -> dict | None:
    return next((stream for stream in streams if stream["id"].upper() == stream_id.upper()), None)


def clean_url(url: str) -> str:
    scheme, separator, rest = url.replace(" ", "").partition(":")
    return scheme.lower() + separator + rest


def shown(ingests: dict, secrets: bool) -> dict:
    ingests = copy.deepcopy(ingests)
    if not secrets:
        for kind, key in SECRETS.items():
            for stream in ingests[kind]["streams"]:
                scheme, separator, _ = stream[key].partition("://")
                stream[key] = scheme + separator if key == "url" and separator else ""
    return ingests


def is_like(value: Any, default: Any) -> bool:
    if default is None:
        return value is None or is_like(value, 0)
    return isinstance(value, type(default)) and isinstance(value, bool) == isinstance(default, bool)


def is_known_item(item: Any, known: dict[str, Any]) -> bool:
    return isinstance(item, dict) and all(
        key in known and is_like(value, known[key]) for key, value in item.items()
    )


def is_known_ingest(ingest: Any, kind: str) -> bool:
    return is_known_item(ingest, {"streams": [], **DEFAULTS[kind]}) and all(
        is_known_item(stream, {"id": "", "name": "", **STREAM_DEFAULTS[kind]})
        and stream.get("transport", "rtpUdp") in TRANSPORTS
        for stream in ingest.get("streams", [])
    )


def is_known(ingests: dict) -> bool:
    return (
        set(ingests) <= {*DEFAULTS, "mobcamClient", "softwareVideoDecoding"}
        and is_like(ingests.get("softwareVideoDecoding", False), False)
        and all(is_known_ingest(ingests.get(kind, {}), kind) for kind in DEFAULTS)
    )


def unique_name(names: list[str]) -> str:
    name = "My stream"
    number = 1
    while name in names:
        name = f"My stream {number}"
        number += 1
    return name


def updated(old: dict, new: dict, secrets: bool) -> dict | None:
    result: dict[str, Any] = {
        "mobcamClient": new.get("mobcamClient"),
        "softwareVideoDecoding": new.get("softwareVideoDecoding", False),
    }
    for kind, defaults in DEFAULTS.items():
        ingest = new.get(kind, {})
        streams: list[dict] = []
        for given in ingest.get("streams", []):
            stream = {"name": "My stream", **STREAM_DEFAULTS[kind], **given}
            stream.setdefault("id", str(uuid.uuid4()).upper())
            old_stream = find_stream(old[kind]["streams"], stream["id"])
            secret = SECRETS.get(kind)
            if secret is not None and not secrets:
                stream[secret] = "" if old_stream is None else old_stream[secret]
            if secret is not None and (old_stream is None or old_stream[secret] != stream[secret]):
                stream[secret] = clean_url(stream[secret]) if secret == "url" else stream[secret].strip()
            if old_stream is None:
                if secret in ["streamKey", "streamId"]:
                    stream[secret] = stream[secret] or uuid.uuid4().hex
                names = [other.get("name", "") for other in ingest["streams"]]
                stream["name"] = stream["name"] or unique_name(names + [other["name"] for other in streams])
            streams.append(stream)
        result[kind] = {**defaults, **ingest, "streams": streams}
    return result if is_valid(old, result) else None


def is_unique_change(old: list, new: list) -> bool:
    return old == new or len(set(new)) == len(new)


def is_valid_url(url: str, schemes: list[str]) -> bool:
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        return False
    if parts.scheme not in schemes or not parts.hostname or re.search(r"\s", url):
        return False
    return port is not None or parts.scheme != "srt"


def is_valid_stream(kind: str, old: dict | None, stream: dict) -> bool:
    def changed(key: str) -> bool:
        return key in stream and (old is None or old[key] != stream[key])

    if changed("latency") and not 5 <= stream["latency"] <= 10000:
        return False
    if changed("url") and not is_valid_url(stream["url"], SCHEMES[kind]):
        return False
    if changed("streamId") and not re.fullmatch(r"[a-zA-Z0-9]*", stream["streamId"]):
        return False
    port = stream.get("virtualDestinationPort", 2)
    return 0 < port <= 65535 and port % 2 == 0


def is_valid_streams(kind: str, old: list[dict], new: list[dict]) -> bool:
    ids = [stream["id"].upper() for stream in new]
    names = [stream["name"] for stream in new]
    if len(set(ids)) != len(ids):
        return False
    if kind in UNIQUE:
        key = UNIQUE[kind]
        if not is_unique_change([stream[key] for stream in old], [stream[key] for stream in new]):
            return False
    for stream in new:
        old_stream = find_stream(old, stream["id"])
        renamed = old_stream is None or old_stream["name"] != stream["name"]
        if renamed and (stream["name"] == "" or names.count(stream["name"]) > 1):
            return False
        if not is_valid_stream(kind, old_stream, stream):
            return False
    return True


def udp_ports(ingests: dict) -> list[int]:
    server = ingests["srtlaServer"]
    return [
        server["srtPort"],
        server["srtlaPort"],
        server["srtlaPort"] + 1,
        ingests["ristServer"]["port"],
        *[stream["srtPort"] for stream in server["streams"] if stream["srtPort"] is not None],
    ]


def is_valid(old: dict, new: dict) -> bool:
    ports = udp_ports(new)
    tcp_ports = [new["rtmpServer"]["port"], new["whipServer"]["port"]]
    return (
        all(0 < port <= 65535 for port in ports + tcp_ports)
        and is_unique_change(udp_ports(old), ports)
        and new["mobcamClient"] is None
        and all(is_valid_streams(kind, old[kind]["streams"], new[kind]["streams"]) for kind in DEFAULTS)
    )
