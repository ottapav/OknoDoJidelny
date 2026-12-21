import asyncio

import httpx
import pytest

from oknodojidelny.sources.strava import MenuLoadError, decode_body, load_strava_menu, valid_canteen_id

XML = '<?xml version="1.0" encoding="utf-8"?><jidelnicek><den datum="2026-12-21"><jidlo druh="Oběd 1" nazev="Guláš"/></den></jidelnicek>'


def run_with(handler, canteen_id="893"):
    """Spustí načtení s falešným serverem; vrací (výsledek, seznam požadovaných URL)."""
    urls: list[str] = []

    def wrapped(request: httpx.Request) -> httpx.Response:
        urls.append(str(request.url))
        return handler(request)

    async def go():
        async with httpx.AsyncClient(transport=httpx.MockTransport(wrapped)) as client:
            return await load_strava_menu(canteen_id, client=client)

    return asyncio.run(go()), urls


def xml_response(body=XML, status=200, content_type="application/xml"):
    return httpx.Response(status, content=body.encode("utf-8"), headers={"content-type": content_type})


def test_valid_canteen_id_prijme_jen_cislice_vcetne_uvodnich_nul():
    assert valid_canteen_id("893")
    assert valid_canteen_id("0893")
    assert not valid_canteen_id("")
    assert not valid_canteen_id("12a")
    assert not valid_canteen_id("../etc")
    assert not valid_canteen_id("1 2")


def test_zkusi_strava_5_a_kdyz_selze_spadne_na_strava_4():
    def handler(request):
        return xml_response("nenalezeno", 404) if "strava5" in str(request.url) else xml_response()

    loaded, urls = run_with(handler)
    assert loaded.endpoint_version == 4
    assert len(urls) == 2
    assert "/strava5/Jidelnicky/XML?zarizeni=893" in urls[0]
    assert loaded.menu.days[0].meals[0].name == "Guláš"


def test_pouzije_strava_5_pokud_odpovi():
    loaded, urls = run_with(lambda request: xml_response())
    assert loaded.endpoint_version == 5
    assert len(urls) == 1


def test_kdyz_nic_nefunguje_chyba_obsahuje_podrobnosti_za_obe_verze():
    with pytest.raises(MenuLoadError) as err:
        run_with(lambda request: xml_response("<html>Přihlášení</html>", content_type="text/html"))
    assert "nepodařilo načíst" in str(err.value)
    assert len(err.value.details) == 2
    assert all(d.startswith("Strava ") for d in err.value.details)


def test_xml_bez_jidelnicku_neni_uspech():
    with pytest.raises(MenuLoadError) as err:
        run_with(lambda request: xml_response("<jidelnicek/>"))
    assert any("bez jídelníčku" in d for d in err.value.details)


def test_sitova_chyba_se_zapise_do_podrobnosti():
    def handler(request):
        raise httpx.ConnectError("boom")

    with pytest.raises(MenuLoadError) as err:
        run_with(handler)
    assert len(err.value.details) == 2


def test_neplatne_cislo_jidelny_se_vubec_nestahuje():
    called = []

    def handler(request):
        called.append(1)
        return xml_response()

    with pytest.raises(MenuLoadError, match="Neplatné číslo"):
        run_with(handler, canteen_id="../x")
    assert called == []


def test_dekodovani_windows_1250_podle_hlavicky_i_xml_deklarace():
    # "Řízek" ve windows-1250
    body = bytes([0xD8, 0xED, 0x7A, 0x65, 0x6B])
    assert decode_body(body, "text/xml; charset=windows-1250") == "Řízek"

    declared = b'<?xml version="1.0" encoding="windows-1250"?><a>' + body + b"</a>"
    assert "Řízek" in decode_body(declared, "text/xml")


def test_neznama_znakova_sada_nespadne():
    assert decode_body("ahoj".encode(), "text/xml; charset=nesmysl") == "ahoj"
