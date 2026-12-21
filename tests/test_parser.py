from pathlib import Path

import pytest

from oknodojidelny.parsers.strava_xml import XmlParseError, parse_strava_xml

DEMO_XML = (Path(__file__).parent.parent / "src" / "oknodojidelny" / "data" / "demo-menu.xml").read_text(encoding="utf-8")


def parse(xml: str):
    return parse_strava_xml(xml, canteen_id="1")


def test_demo_xml_10_dni_3_jidla_denne_serazeno_podle_data():
    menu = parse_strava_xml(DEMO_XML, canteen_id="demo")
    assert len(menu.days) == 10
    assert all(len(d.meals) == 3 for d in menu.days)
    dates = [d.date for d in menu.days]
    assert dates == sorted(dates)
    first = menu.days[0].meals[1]
    assert first.type == "Oběd 1"
    assert first.allergens == ["1", "3", "7"]


# Schéma strava.cz nebylo ověřeno proti živé službě → parser musí snést víc variant.
def test_varianta_nazev_a_datum_jako_vnorene_elementy():
    xml = """<jidelnicek>
      <den><datum>21.12.2026</datum>
        <jidlo><druh>Polévka</druh><nazev>Polévka dršťková</nazev><alergeny>1a, 9</alergeny><cena>12,50</cena></jidlo>
      </den>
    </jidelnicek>"""
    (day,) = parse(xml).days
    assert day.date == "2026-12-21"
    meal = day.meals[0]
    assert meal.name == "Polévka dršťková"
    assert meal.allergens == ["1", "9"]
    assert meal.price == 12.5


def test_varianta_druh_chodu_jako_nazev_elementu_s_textem():
    xml = '<menu><den datum="2026-12-22"><polevka>Polévka cibulová (1a)</polevka><obed1>Guláš</obed1></den></menu>'
    (day,) = parse(xml).days
    assert [(m.type, m.name) for m in day.meals] == [("Polevka", "Polévka cibulová (1a)"), ("Obed1", "Guláš")]


def test_varianta_vice_elementu_jidlo_s_textem_ve_stejnem_dni():
    xml = '<m><den datum="2026-12-22"><jidlo>A</jidlo><jidlo>B</jidlo></den></m>'
    (day,) = parse(xml).days
    assert [m.name for m in day.meals] == ["A", "B"]


def test_varianta_plochy_seznam_datum_u_kazdeho_jidla():
    xml = '<j><jidlo datum="2026-12-22" nazev="A"/><jidlo datum="2026-12-21" nazev="B"/><jidlo datum="2026-12-22" nazev="C"/></j>'
    days = parse(xml).days
    assert [(d.date, [m.name for m in d.meals]) for d in days] == [("2026-12-21", ["B"]), ("2026-12-22", ["A", "C"])]


def test_druh_chodu_ze_skupiny():
    xml = '<m><den datum="2026-12-22"><chod druh="Polévky"><jidlo nazev="A"/></chod></den></m>'
    assert parse(xml).days[0].meals[0].type == "Polévky"


def test_xml_bez_jidelnicku_da_prazdny_vysledek():
    assert parse("<jidelnicek/>").days == []


def test_nevalidni_xml_vyhodi_srozumitelnou_chybu():
    with pytest.raises(XmlParseError, match="XML"):
        parse("<a><b></a>")


def test_html_chybova_stranka_neni_jidelnicek():
    with pytest.raises(XmlParseError):
        parse("<html><body><br>Přihlášení</body></html>")


def test_specialni_znaky_v_nazvu_zustanou_text():
    xml = '<j><den datum="2026-12-21"><jidlo nazev="Řízek &lt;b&gt;tučný&lt;/b&gt; &amp; brambory"/></den></j>'
    assert parse(xml).days[0].meals[0].name == "Řízek <b>tučný</b> & brambory"


def test_deklarace_kodovani_a_bom_nevadi():
    xml = '\ufeff<?xml version="1.0" encoding="windows-1250"?><j><den datum="2026-12-21"><jidlo nazev="Řízek"/></den></j>'
    assert parse(xml).days[0].meals[0].name == "Řízek"


def test_entity_bomba_je_odmitnuta():
    bomb = '<?xml version="1.0"?><!DOCTYPE l [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;">]><j><den datum="2026-12-21"><jidlo nazev="&b;"/></den></j>'
    with pytest.raises(XmlParseError):
        parse(bomb)
