"""Týdenní statistiky.

Každý "stat modul" dostane dny jednoho týdne a vrátí kus výsledku pod svým ``id``.
Nová statistika = nový ``StatModule`` v ``DEFAULT_STAT_MODULES``. Klíče ve výstupu
píšeme ``snake_case``, do JSON jdou jako ``camelCase``.

Počítáme dvě množiny jídel: ``meals`` (vše včetně polévek) a ``mains`` (bez polévek) –
u hlavních jídel jsou čísla vypovídající, polévky je jen zkreslují.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Callable, Sequence

from pydantic.alias_generators import to_camel

from ..model import AnalyzedDay, AnalyzedMenu, AnalyzedMeal, Origin, WeekStats
from ..util.week import group_by_week
from .tags import ALL_TAGS, MEATLESS_KEY


@dataclass(frozen=True)
class StatContext:
    days: list[AnalyzedDay]
    meals: list[AnalyzedMeal]
    mains: list[AnalyzedMeal]


@dataclass(frozen=True)
class StatModule:
    id: str
    compute: Callable[[StatContext], Any]


def _pct(n: int, total: int) -> int:
    # Zaokrouhlení "půlka nahoru" (Python round() by dělal bankéřské).
    return math.floor(n / total * 100 + 0.5) if total else 0


def _verdict(m: AnalyzedMeal) -> str:
    return m.origin.verdict if m.origin else Origin.UNSURE


def _origin_block(meals: list[AnalyzedMeal]) -> dict[str, Any]:
    keys = (Origin.OWN, Origin.SEMI, Origin.UNSURE)
    counts = {k: sum(1 for m in meals if _verdict(m) == k) for k in keys}
    return {
        "total": len(meals),
        "counts": counts,
        "percent": {k: _pct(counts[k], len(meals)) for k in keys},
    }


def _totals(ctx: StatContext) -> dict[str, int]:
    return {"days": len(ctx.days), "meals": len(ctx.meals), "mains": len(ctx.mains)}


def _origin(ctx: StatContext) -> dict[str, Any]:
    explicit = sum(1 for m in ctx.meals if m.origin and m.origin.basis == "explicit")
    return {
        "all": _origin_block(ctx.meals),
        "mains": _origin_block(ctx.mains),
        # Kolik jídel má od jídelny značku [V]/[P] – cílem je, aby to bylo 100 %.
        "explicit_marked": {"count": explicit, "percent": _pct(explicit, len(ctx.meals))},
    }


def _tags(ctx: StatContext) -> dict[str, Any]:
    counts = {t.key: 0 for t in ALL_TAGS}
    for m in ctx.mains:
        for t in m.tags:
            counts[t] = counts.get(t, 0) + 1
    return {"counts": counts, "percent": {k: _pct(v, len(ctx.mains)) for k, v in counts.items()}}


def _days(ctx: StatContext) -> dict[str, int]:
    def days_with(tag: str) -> int:
        return sum(1 for d in ctx.days if any(not m.is_soup and tag in m.tags for m in d.meals))

    meatless = sum(
        1
        for d in ctx.days
        if (mains := [m for m in d.meals if not m.is_soup]) and any(MEATLESS_KEY in m.tags for m in mains)
    )
    return {
        "with_meatless_option": meatless,
        "with_fish": days_with("ryba"),
        "with_legumes": days_with("lusteniny"),
        "with_eggs": days_with("vejce"),
        "with_sweet": days_with("sladke"),
    }


DEFAULT_STAT_MODULES: list[StatModule] = [
    StatModule("totals", _totals),
    StatModule("origin", _origin),
    StatModule("tags", _tags),
    StatModule("days", _days),
]


def _camelize(value: Any) -> Any:
    """Rekurzivně převede klíče slovníků ze snake_case na camelCase."""
    if isinstance(value, dict):
        return {to_camel(k) if isinstance(k, str) else k: _camelize(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_camelize(v) for v in value]
    return value


def compute_weekly_stats(analyzed: AnalyzedMenu, modules: Sequence[StatModule] | None = None) -> list[WeekStats]:
    modules = DEFAULT_STAT_MODULES if modules is None else modules
    result: list[WeekStats] = []
    for info, days in group_by_week(analyzed.days):
        meals = [m for d in days for m in d.meals]
        ctx = StatContext(days=days, meals=meals, mains=[m for m in meals if not m.is_soup])
        result.append(
            WeekStats(
                key=info.key,
                week=info.week,
                year=info.year,
                from_=info.from_,
                to=info.to,
                stats={mod.id: _camelize(mod.compute(ctx)) for mod in modules},
            )
        )
    return result
