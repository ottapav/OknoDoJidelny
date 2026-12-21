"""FastAPI aplikace.

Vše podstatné se vkládá přes ``create_app(...)``, takže jde v testech podstrčit falešný
zdroj dat. Spuštění::

    uvicorn --factory oknodojidelny.app:create_app

API:

- ``GET /api/canteens?q=...``   hledání jídelny (název nebo číslo)
- ``GET /api/menu/{id}``        načtení + vyhodnocení jídelníčku
- ``GET /api/demo``             totéž nad ukázkovými daty (bez sítě)
- ``GET /api/health``
- ``GET /docs``                 interaktivní dokumentace (OpenAPI)

Frontend (``static/``) se servíruje z kořene.
"""
from __future__ import annotations

import asyncio
import time
from pathlib import Path
from typing import Any, Awaitable, Callable

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.requests import Request

from . import __version__
from .analysis.pipeline import analyze_menu
from .analysis.stats import compute_weekly_stats
from .analysis.tags import ALL_TAGS
from .model import CanteensResponse, Menu, MenuResponse
from .parsers.strava_xml import parse_strava_xml
from .sources.canteens import CanteenDirectory, FileDirectory
from .sources.strava import LoadedMenu, MenuLoadError, load_strava_menu, valid_canteen_id

PACKAGE_DIR = Path(__file__).resolve().parent
STATIC_DIR = PACKAGE_DIR / "static"
DEMO_FILE = PACKAGE_DIR / "data" / "demo-menu.xml"

LoadMenu = Callable[[str], Awaitable[LoadedMenu]]


class ApiError(Exception):
    def __init__(self, status: int, message: str, details: list[str] | None = None) -> None:
        super().__init__(message)
        self.status = status
        self.message = message
        self.details = details or []


class TtlCache:
    """Jednoduchá TTL cache s jedním zámkem na klíč (souběžné požadavky stahují jen jednou)."""

    def __init__(self, ttl_s: float, clock: Callable[[], float] = time.monotonic) -> None:
        self._ttl = ttl_s
        self._clock = clock
        self._items: dict[str, tuple[float, Any]] = {}
        self._locks: dict[str, asyncio.Lock] = {}

    async def get(self, key: str, producer: Callable[[], Awaitable[Any]]) -> Any:
        async with self._locks.setdefault(key, asyncio.Lock()):
            hit = self._items.get(key)
            if hit and self._clock() - hit[0] < self._ttl:
                return hit[1]
            value = await producer()  # chyba se necachuje
            self._items[key] = (self._clock(), value)
            return value


def evaluate_menu(menu: Menu, *, demo: bool = False, endpoint_version: int | None = None) -> MenuResponse:
    """Vyhodnocení = analýza jídel + týdenní statistiky."""
    analyzed = analyze_menu(menu)
    return MenuResponse(
        **analyzed.model_dump(),
        weeks=compute_weekly_stats(analyzed),
        tags=ALL_TAGS,
        demo=demo,
        endpoint_version=endpoint_version,
    )


def create_app(
    *,
    directory: CanteenDirectory | None = None,
    load_menu: LoadMenu | None = None,
    cache_ttl_s: float = 600.0,
) -> FastAPI:
    directory = directory or FileDirectory()
    load_menu = load_menu or load_strava_menu
    cache = TtlCache(cache_ttl_s)

    app = FastAPI(
        title="Okno do jídelny",
        version=__version__,
        description="Jídelníček ze strava.cz s odhadem původu jídel (vařené × polotovar) a týdenními statistikami.",
    )

    # --- chyby: frontend čeká { "error": "...", "details": [...] } ---

    @app.exception_handler(ApiError)
    async def _api_error(_: Request, exc: ApiError) -> JSONResponse:
        return JSONResponse({"error": exc.message, "details": exc.details}, status_code=exc.status)

    @app.exception_handler(StarletteHTTPException)
    async def _http_error(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        return JSONResponse({"error": str(exc.detail), "details": []}, status_code=exc.status_code)

    @app.exception_handler(RequestValidationError)
    async def _validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        return JSONResponse({"error": "Neplatný požadavek.", "details": [str(e["msg"]) for e in exc.errors()]}, status_code=422)

    # --- API ---

    # Health check: konvenční /health i /api/health, GET i HEAD (HEAD používají monitorovací služby).
    # V dokumentaci (OpenAPI) je jen GET /api/health; HEAD a alias /health jsou skryté,
    # protože route s více metodami by dostala duplicitní operation ID.
    @app.api_route("/health", methods=["GET", "HEAD"], include_in_schema=False)
    @app.head("/api/health", include_in_schema=False)
    @app.get("/api/health", tags=["system"])
    async def health() -> dict[str, bool]:
        return {"ok": True}

    @app.get("/api/canteens", response_model=CanteensResponse, tags=["jídelny"])
    async def canteens(q: str = "") -> CanteensResponse:
        return CanteensResponse(canteens=await directory.search(q))

    @app.get("/api/demo", response_model=MenuResponse, tags=["jídelníček"])
    async def demo() -> MenuResponse:
        menu = parse_strava_xml(DEMO_FILE.read_text(encoding="utf-8"), canteen_id="demo", source="demo")
        menu.canteen_name = menu.canteen_name or "Demo jídelna"
        return evaluate_menu(menu, demo=True)

    @app.get("/api/menu/{canteen_id}", response_model=MenuResponse, tags=["jídelníček"])
    async def menu(canteen_id: str) -> MenuResponse:
        cid = canteen_id.strip()
        if not valid_canteen_id(cid):
            raise ApiError(400, "Neplatné číslo jídelny.")
        try:
            loaded: LoadedMenu = await cache.get(cid, lambda: load_menu(cid))
        except MenuLoadError as err:
            raise ApiError(502, str(err), err.details) from err
        return evaluate_menu(loaded.menu, endpoint_version=loaded.endpoint_version)

    @app.api_route("/api/{rest:path}", methods=["GET"], include_in_schema=False)
    async def unknown_api(rest: str) -> None:
        raise ApiError(404, "Neznámý endpoint")

    # --- frontend (musí být poslední, mount na "/" zachytí vše ostatní) ---
    app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="static")
    return app
