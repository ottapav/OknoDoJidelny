"""Adresář jídelen pro výběr v UI.

Strava.cz (pokud je mi známo) nemá veřejný endpoint na vyhledání jídelny podle názvu,
proto je adresář pluggable: ``CanteenDirectory`` je cokoli s metodou ``async search(query)``.
Výchozí implementace čte ``data/canteens.json`` (ručně udržovaný seznam) a umí i "číslo
jídelny napřímo". Později lze přidat implementaci, která adresář načítá odjinud,
a zaregistrovat ji v ``app.create_app``.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Protocol, Sequence

from ..model import Canteen
from ..util.text import fold
from .strava import valid_canteen_id

DEFAULT_FILE = Path(__file__).resolve().parent.parent / "data" / "canteens.json"


class CanteenDirectory(Protocol):
    async def search(self, query: str) -> list[Canteen]: ...


class FileDirectory:
    """Adresář z JSON souboru. Soubor se načte jednou a drží se v paměti."""

    def __init__(self, file: Path | str = DEFAULT_FILE) -> None:
        self._file = Path(file)
        self._cache: list[Canteen] | None = None

    def _load(self) -> list[Canteen]:
        if self._cache is None:
            data = json.loads(self._file.read_text(encoding="utf-8"))
            self._cache = [Canteen.model_validate(c) for c in data["canteens"]]
        return self._cache

    async def search(self, query: str) -> list[Canteen]:
        q = fold(query).strip()
        everything = self._load()
        results = (
            list(everything)
            if not q
            else [c for c in everything if q in fold(f"{c.id} {c.name} {c.city or ''}")]
        )
        # Číslo jídelny, které není v seznamu, nabídneme jako přímou volbu.
        typed = (query or "").strip()
        if valid_canteen_id(typed) and not any(c.id == typed for c in everything):
            results.insert(0, Canteen(id=typed, name=f"Jídelna č. {typed}", note="zadáno ručně"))
        return results


class CombinedDirectory:
    """Složí adresář z více zdrojů; výsledky sloučí podle ``id`` (první vyhrává)."""

    def __init__(self, *directories: CanteenDirectory) -> None:
        self._directories: Sequence[CanteenDirectory] = directories

    async def search(self, query: str) -> list[Canteen]:
        seen: dict[str, Canteen] = {}
        for directory in self._directories:
            for canteen in await directory.search(query):
                seen.setdefault(canteen.id, canteen)
        return list(seen.values())
