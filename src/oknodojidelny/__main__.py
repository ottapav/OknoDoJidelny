"""Lokální spuštění: ``python -m oknodojidelny`` (nebo příkaz ``okno-do-jidelny``).

Port a adresu lze změnit proměnnými prostředí ``PORT`` a ``HOST``.
"""
from __future__ import annotations

import os

import uvicorn

from .app import create_app


def main() -> None:
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "8000"))
    print(f"Okno do jídelny běží na http://{host}:{port}")
    uvicorn.run(create_app(), host=host, port=port)


if __name__ == "__main__":
    main()
