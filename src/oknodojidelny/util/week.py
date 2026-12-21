"""ISO týdny (pondělí–neděle). Počítá se čistě z data, takže nezávisí na časové zóně."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
from typing import Iterable, TypeVar

T = TypeVar("T")


@dataclass(frozen=True)
class WeekInfo:
    key: str  # "2026-W52"
    year: int  # ISO rok (u přelomu roku se liší od kalendářního)
    week: int
    from_: str  # pondělí
    to: str  # neděle


def iso_week_of(iso: str) -> WeekInfo:
    d = date.fromisoformat(iso)
    year, week, weekday = d.isocalendar()
    monday = d - timedelta(days=weekday - 1)
    sunday = monday + timedelta(days=6)
    return WeekInfo(
        key=f"{year}-W{week:02d}",
        year=year,
        week=week,
        from_=monday.isoformat(),
        to=sunday.isoformat(),
    )


def group_by_week(days: Iterable[T]) -> list[tuple[WeekInfo, list[T]]]:
    """Seskupí dny (objekty s atributem ``date``) podle ISO týdne; zachová pořadí."""
    weeks: dict[str, tuple[WeekInfo, list[T]]] = {}
    for day in days:
        info = iso_week_of(day.date)  # type: ignore[attr-defined]
        weeks.setdefault(info.key, (info, []))[1].append(day)
    return list(weeks.values())
