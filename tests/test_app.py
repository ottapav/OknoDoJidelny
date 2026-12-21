import pytest
from fastapi.testclient import TestClient

from oknodojidelny.app import TtlCache, create_app
from oknodojidelny.parsers.strava_xml import parse_strava_xml
from oknodojidelny.sources.strava import LoadedMenu, MenuLoadError

XML = (
    '<j><den datum="2026-12-21"><jidlo druh="Oběd 1" nazev="Smažený sýr, hranolky (1a,3,7)"/>'
    '<jidlo druh="Polévka" nazev="Polévka zeleninová"/></den></j>'
)


@pytest.fixture
def client_and_calls():
    calls: list[str] = []

    async def load_menu(canteen_id: str) -> LoadedMenu:
        calls.append(canteen_id)
        if canteen_id == "404":
            raise MenuLoadError("Jídelník nenalezen", ["Strava 5: HTTP 404"])
        return LoadedMenu(menu=parse_strava_xml(XML, canteen_id=canteen_id), raw_xml=XML, endpoint_version=5)

    with TestClient(create_app(load_menu=load_menu)) as client:
        yield client, calls


@pytest.fixture
def client(client_and_calls):
    return client_and_calls[0]


def test_staticky_frontend_se_servíruje(client):
    index = client.get("/")
    assert index.status_code == 200
    assert "Okno do jídelny" in index.text
    assert client.get("/js/main.js").status_code == 200
    assert client.get("/styles.css").headers["content-type"].startswith("text/css")


@pytest.mark.parametrize("path", ["/../pyproject.toml", "/..%2fpyproject.toml", "/%2e%2e/__init__.py", "/..%5c__init__.py"])
def test_path_traversal_je_zablokovany(client, path):
    response = client.get(path)
    assert response.status_code in (400, 403, 404)
    assert "okno-do-jidelny" not in response.text
    assert "__version__" not in response.text


def test_canteens_hleda_podle_nazvu_i_cisla_a_nabidne_rucne_zadane_cislo(client):
    by_name = client.get("/api/canteens", params={"q": "dobre"}).json()
    assert any(c["id"] == "872" for c in by_name["canteens"])
    manual = client.get("/api/canteens", params={"q": "99999"}).json()
    assert manual["canteens"][0]["id"] == "99999"
    assert len(client.get("/api/canteens").json()["canteens"]) >= 7


def test_menu_vraci_analyzu_a_statistiky_v_camel_case(client):
    response = client.get("/api/menu/123")
    assert response.status_code == 200
    body = response.json()
    main, soup = body["days"][0]["meals"]
    assert main["displayName"] == "Smažený sýr, hranolky"
    assert main["origin"]["verdict"] == "polotovar"
    assert soup["isSoup"] is True
    week = body["weeks"][0]
    assert week["stats"]["totals"]["mains"] == 1
    assert (week["from"], week["to"]) == ("2026-12-21", "2026-12-27")
    assert body["canteenId"] == "123"
    assert body["endpointVersion"] == 5
    assert any(t["key"] == "bezmase" for t in body["tags"])


def test_odpoved_se_cachuje(client_and_calls):
    client, calls = client_and_calls
    client.get("/api/menu/555")
    client.get("/api/menu/555")
    assert calls.count("555") == 1


def test_neplatne_id_je_400_chyba_zdroje_je_502_s_detaily(client):
    bad_id = client.get("/api/menu/abc")
    assert bad_id.status_code == 400
    assert bad_id.json()["error"] == "Neplatné číslo jídelny."

    failed = client.get("/api/menu/404")
    assert failed.status_code == 502
    assert failed.json() == {"error": "Jídelník nenalezen", "details": ["Strava 5: HTTP 404"]}


def test_chyba_zdroje_se_necachuje(client_and_calls):
    client, calls = client_and_calls
    client.get("/api/menu/404")
    client.get("/api/menu/404")
    assert calls.count("404") == 2


def test_demo_funguje_bez_site(client):
    body = client.get("/api/demo").json()
    assert body["demo"] is True
    assert len(body["weeks"]) == 2
    assert body["canteenName"] == "Demo jídelna"


def test_jine_metody_nez_get_jsou_odmitnuty(client):
    assert client.post("/api/demo").status_code == 405


def test_neznamy_api_endpoint_je_404_json(client):
    response = client.get("/api/neexistuje")
    assert response.status_code == 404
    assert response.json()["error"] == "Neznámý endpoint"


@pytest.mark.parametrize("path", ["/health", "/api/health"])
def test_health_get(client, path):
    response = client.get(path)
    assert response.status_code == 200
    assert response.json() == {"ok": True}


@pytest.mark.parametrize("path", ["/health", "/api/health"])
def test_health_head(client, path):
    # HEAD používají monitorovací služby (např. UptimeRobot)
    response = client.head(path)
    assert response.status_code == 200
    assert response.content == b""


def test_openapi_dokumentace_existuje(client):
    assert client.get("/openapi.json").json()["info"]["title"] == "Okno do jídelny"


def test_ttl_cache_vyprsi():
    import asyncio

    now = [0.0]
    cache = TtlCache(10, clock=lambda: now[0])
    produced = []

    async def producer():
        produced.append(1)
        return len(produced)

    async def go():
        a = await cache.get("k", producer)
        b = await cache.get("k", producer)
        now[0] = 11.0
        c = await cache.get("k", producer)
        return a, b, c

    assert asyncio.run(go()) == (1, 1, 2)
