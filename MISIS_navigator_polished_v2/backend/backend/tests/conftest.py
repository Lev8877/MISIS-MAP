import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).parent.parent))
from main import create_app


@pytest.fixture
def application(tmp_path):

    return create_app("sqlite+aiosqlite:///" + (tmp_path / "test.sqlite3").as_posix())


@pytest.fixture
def client(application):
    with TestClient(application, raise_server_exceptions=False) as instance:
        yield instance
