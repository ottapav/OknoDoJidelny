from pathlib import Path

import pytest

from oknodojidelny.analysis.pipeline import Analyzer, analyze_menu
from oknodojidelny.analysis.stats import compute_weekly_stats
from oknodojidelny.parsers.strava_xml import parse_strava_xml
from oknodojidelny.util.week import group_by_week, iso_week_of

DEMO_XML = (Path(__file__).parent.parent / "src" / "oknodojidelny" / "data" / "demo-menu.xml").read_text(encoding="utf-8")


@pytest.fixture(scope="module")
def demo_menu():
    return parse_strava_xml(DEMO_XML, canteen_id="demo")


@pytest.fixture(scope="module")
def weeks(demo_menu):
    return compute_weekly_stats(analyze_menu(demo_menu))


def test_iso_tydny_vcetne_prelomu_roku():
    assert iso_week_of("2026-12-21").key == "2026-W52"
    assert iso_week_of("2026-12-21").from_ == "2026-12-21"
    assert iso_week_of("2026-12-27").to == "2026-12-27"
    assert iso_week_of("2027-01-01").key == "2026-W53"  # pátek 1. 1. 2027 ještě patří do týdne 53/2026
    assert iso_week_of("2027-01-04").key == "2027-W01"
    assert iso_week_of("2024-12-30").key == "2025-W01"


def test_group_by_week_seskupi_dny():
    class D:
        def __init__(self, date):
            self.date = date

    grouped = group_by_week([D("2026-12-11"), D("2026-12-14"), D("2026-12-15")])
    assert [(info.key, len(days)) for info, days in grouped] == [("2026-W50", 1), ("2026-W51", 2)]


def test_demo_data_tvori_dva_tydny_po_5_dnech(weeks):
    assert len(weeks) == 2
    assert [w.stats["totals"]["days"] for w in weeks] == [5, 5]
    assert [w.stats["totals"]["mains"] for w in weeks] == [10, 10]


def test_procenta_puvodu_davaji_zhruba_100_a_pocty_sedi(weeks):
    for w in weeks:
        block = w.stats["origin"]["mains"]
        counts, percent = block["counts"], block["percent"]
        assert sum(counts.values()) == block["total"]
        assert abs(sum(percent.values()) - 100) <= 2


def test_podil_jidel_s_explicitni_znackou(weeks):
    # 1. týden: řízek [P], čočka [V], boloňské [P] z 15 jídel
    assert weeks[0].stats["origin"]["explicitMarked"] == {"count": 3, "percent": 20}


def test_statistika_dnu_ryba_a_lusteniny(weeks):
    days = weeks[0].stats["days"]
    assert days["withFish"] == 2  # rybí prsty, losos
    assert days["withLegumes"] == 1  # čočka na kyselo (polévka se nepočítá)


def test_klice_ve_vystupu_jsou_camel_case(weeks):
    assert "explicitMarked" in weeks[0].stats["origin"]
    assert "withMeatlessOption" in weeks[0].stats["days"]


def test_pul_nahoru_jako_v_js_verzi():
    from oknodojidelny.analysis.stats import _pct

    assert _pct(1, 8) == 13  # 12.5 -> 13 (round() by dalo 12)
    assert _pct(0, 0) == 0


def test_vlastni_analyzator_lze_pridat_bez_zasahu_do_jadra(demo_menu):
    custom = analyze_menu(
        demo_menu,
        analyzers=[Analyzer("len", lambda ctx: {"name_length": len(ctx.display_name)})],
    )
    meal = custom.days[0].meals[0]
    assert meal.model_extra["name_length"] == len(meal.display_name)
    assert meal.origin is None
