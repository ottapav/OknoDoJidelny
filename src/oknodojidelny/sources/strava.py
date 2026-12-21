"""Zdroj dat: strava.cz.

Veřejný XML jídelníček je dostupný podle čísla jídelny ("zařízení"). Podle komunitní
knihovny pyjidelnicek existují dvě verze systému:

- Strava 5: ``https://www.strava.cz/strava5/Jidelnicky/XML?zarizeni=<id>``
- Strava 4: ``https://www.strava.cz/foxisapi/foxisapi.dll/istravne.istravne.process?xmljidelnickyA&zarizeni=<id>``

Jídelna používá jednu z nich, proto zkoušíme obě a bereme první, která vrátí XML.
Jídelna musí mít veřejný jídelníček zapnutý – jinak XML nevrátí.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Callable

import httpx

from ..model import Menu
from ..parsers.strava_xml import XmlParseError, parse_strava_xml

FETCH_TIMEOUT_S = 12.0
USER_AGENT = "OknoDoJidelny/0.2 (+https://github.com/ottapav/OknoDoJidelny)"


@dataclass(frozen=True)
class Endpoint:
    version: int
    url: Callable[[str], str]


STRAVA_ENDPOINTS: list[Endpoint] = [
    Endpoint(5, lambda cid: f"https://www.strava.cz/strava5/Jidelnicky/XML?zarizeni={cid}"),
    Endpoint(
        4,
        lambda cid: f"https://www.strava.cz/foxisapi/foxisapi.dll/istravne.istravne.process?xmljidelnickyA&zarizeni={cid}",
    ),
]


@dataclass(frozen=True)
class LoadedMenu:
    menu: Menu
    raw_xml: str
    endpoint_version: int


class MenuLoadError(Exception):
    """Jídelníček se nepodařilo načíst; ``details`` obsahuje důvody za jednotlivé verze systému."""

    def __init__(self, message: str, details: list[str] | None = None) -> None:
        super().__init__(message)
        self.details = details or []


def valid_canteen_id(value: object) -> bool:
    """Číslo jídelny jsou jen číslice (ponecháme případné úvodní nuly, např. "0893")."""
    return re.fullmatch(r"\d{1,8}", str(value if value is not None else "").strip()) is not None


def decode_body(content: bytes, content_type: str = "") -> str:
    """Dekóduje tělo odpovědi podle hlavičky Content-Type nebo XML deklarace (UTF-8 / windows-1250)."""
    head = content[:200].decode("latin-1")
    from_header = re.search(r"charset=([\w-]+)", content_type, re.IGNORECASE)
    from_decl = re.search(r"<\?xml[^>]*encoding=[\"']([\w-]+)[\"']", head, re.IGNORECASE)
    charset = (from_header or from_decl).group(1) if (from_header or from_decl) else "utf-8"
    try:
        return content.decode(charset)
    except (LookupError, UnicodeDecodeError):
        return content.decode("utf-8", errors="replace")


async def _fetch_xml(client: httpx.AsyncClient, url: str) -> str:
    response = await client.get(url, headers={"accept": "application/xml,text/xml,*/*"})
    if response.status_code >= 400:
        raise MenuLoadError(f"HTTP {response.status_code}")
    text = decode_body(response.content, response.headers.get("content-type", ""))
    if not re.match(r"\s*<", text):
        raise MenuLoadError("odpověď není XML")
    return text


async def load_strava_menu(canteen_id: str | int, *, client: httpx.AsyncClient | None = None) -> LoadedMenu:
    """Stáhne a naparsuje jídelníček jídelny.

    :param client: pro testy lze podstrčit vlastní klient (např. s ``httpx.MockTransport``).
    :raises MenuLoadError: číslo je neplatné nebo se jídelníček nepodařilo načíst.
    """
    cid = str(canteen_id).strip()
    if not valid_canteen_id(cid):
        raise MenuLoadError("Neplatné číslo jídelny (očekávám jen číslice).")

    owns_client = client is None
    client = client or httpx.AsyncClient(
        timeout=FETCH_TIMEOUT_S, follow_redirects=True, headers={"user-agent": USER_AGENT}
    )
    errors: list[str] = []
    try:
        for endpoint in STRAVA_ENDPOINTS:
            try:
                raw = await _fetch_xml(client, endpoint.url(cid))
                menu = parse_strava_xml(raw, canteen_id=cid, source="strava.cz")
            except (MenuLoadError, XmlParseError, httpx.HTTPError) as err:
                errors.append(f"Strava {endpoint.version}: {err or type(err).__name__}")
                continue
            if menu.days:
                return LoadedMenu(menu=menu, raw_xml=raw, endpoint_version=endpoint.version)
            errors.append(f"Strava {endpoint.version}: XML bez jídelníčku")
    finally:
        if owns_client:
            await client.aclose()

    raise MenuLoadError(
        f"Jídelníček jídelny {cid} se nepodařilo načíst. "
        "Jídelna možná nemá veřejný jídelníček zapnutý, nebo číslo neexistuje.",
        errors,
    )
