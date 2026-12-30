"""Where a provider address may point. Stops a saved address being used to probe the network."""

import ipaddress
import socket
import time
from typing import Dict, List, Tuple
from urllib.parse import urlsplit

from .base import ProviderError

_CACHE: Dict[str, Tuple[float, List[str]]] = {}


def _resolve(host: str) -> List[str]:
    now = time.monotonic()
    hit = _CACHE.get(host)
    if hit and now - hit[0] < 30:
        return hit[1]
    try:
        found = sorted({info[4][0].split("%")[0] for info in socket.getaddrinfo(host, None)})
    except OSError:
        found = []
    _CACHE[host] = (now, found)
    return found


def normalise(url: str) -> str:
    url = (url or "").strip().rstrip("/")
    if url and "://" not in url:
        first = url.split("/")[0].split(":")[0].lower()
        local = first == "localhost" or first.replace(".", "").isdigit() or first.startswith("[")
        url = ("http://" if local else "https://") + url
    return url


def host_of(url: str) -> str:
    parts = urlsplit(url or "")
    try:
        port = parts.port
    except ValueError:
        port = None
    return f"{(parts.hostname or '').lower()}:{port or (443 if parts.scheme == 'https' else 80)}"


def classify(url: str, trusted: str = "") -> str:
    """Return "computer", "network" or "cloud", or raise if the address is not allowed.

    `trusted` is the provider's own built-in address, which needs no lookup.
    """
    def bad(message: str, hint: str = "") -> ProviderError:
        return ProviderError("bad_endpoint", message, hint, detail=host_of(url))

    parts = urlsplit(url or "")
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise bad("This address is not a web address.", "It should look like http://localhost:11434")
    if parts.username or parts.password:
        raise bad("Remove the user name and password from the address.", "Enter a key in the key field instead.")
    try:
        parts.port
    except ValueError as exc:
        raise bad("The port in this address is not valid.") from exc
    if trusted and host_of(url) == host_of(trusted) and parts.scheme == urlsplit(trusted).scheme:
        host = parts.hostname.lower()
        return "computer" if host in ("localhost", "127.0.0.1", "::1") else "cloud"

    addresses = _resolve(parts.hostname)
    if not addresses:
        raise ProviderError("unreachable", f"No computer was found at {parts.hostname}.",
                            "Check the spelling and your connection.")
    kinds = set()
    for raw in addresses:
        ip = ipaddress.ip_address(raw)
        ip = getattr(ip, "ipv4_mapped", None) or ip
        if ip.is_unspecified:
            raise bad("0.0.0.0 is not an address you can connect to.", "Use localhost instead.")
        if ip.is_link_local or ip.is_multicast:
            raise bad("This address is reserved and cannot be a model server.")
        kinds.add("computer" if ip.is_loopback else "network" if ip.is_private else "cloud")
    kind = "cloud" if "cloud" in kinds else "network" if "network" in kinds else "computer"
    if kind == "cloud" and parts.scheme != "https":
        raise bad("This address is on the internet but is not encrypted.",
                  "Use an https:// address so your lectures and key cannot be read on the way.")
    return kind
