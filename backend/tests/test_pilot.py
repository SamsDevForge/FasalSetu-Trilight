import os
import time

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from backend import crops
from backend.db import (
    Command,
    Cycle,
    History,
    Login,
    Node,
    database,
    transaction,
    uid,
)
from backend.manage import backup, create_staff, restore
from backend.pilot import app

password = "a local test account"
headers = {"X-FarmSense": "1"}
packet = {
    "boot_id": "a",
    "sequence": 0,
    "device_id": "P1",
    "uptime_ms": 222,
    "moisture": 0,
    "rain_detected": False,
    "control_mode": "off",
    "irrigation_active": False,
}


def post(c, path, status=200, **data):
    r = c.post("/api/" + path, json=data)
    assert r.status_code == status, r.text
    return r.json()


def send(c, node, code=200, **data):
    r = c.post(
        "/telemetry",
        json={**packet, **data},
        headers={"Authorization": "Bearer " + node["key"]},
    )
    assert r.status_code == code, r.text
    return r.json()


@pytest.fixture
def rig(tmp_path):
    url = os.getenv("TRILIGHT_TEST_URL")
    previous = app.state.engine
    if url:
        from sqlalchemy import text

        base = database(url)
        schema = "test_" + uid()
        with base.begin() as con:
            con.execute(text("CREATE SCHEMA " + schema))
        app.state.engine = base.execution_options(schema_translate_map={None: schema})
    else:
        app.state.engine = database("sqlite:///" + str(tmp_path / "test.sqlite3"))
    try:
        create_staff(app.state.engine, "staff", password)
        with TestClient(app, headers=headers) as c:
            post(c, "login", login="staff", password=password)
            f = post(c, "install/farms", name="Test farm", locality="Pune")["id"]
            p = post(c, "install/" + f + "/plots", name="East", location="By gate")[
                "id"
            ]
            yield c, f, p
    finally:
        if url:
            with base.begin() as con:
                con.execute(text("DROP SCHEMA " + schema + " CASCADE"))
            base.dispose()
        app.state.engine = previous


def enroll(c, f, role="grower"):
    code = post(c, "install/" + f + "/invite", records_only=True, role=role)["invite"]
    person = TestClient(app, headers=headers)
    post(person, "login", login=role, password=password, invite=code)
    post(person, "login", 403, login=role, password=password, invite=code)
    return person


def assign(c, p, serial="P1", **changes):
    return post(
        c,
        "install/nodes",
        plot=p,
        location="Gate",
        kind="controller",
        serial=serial,
        note="check",
        **changes,
    )


def verify(c, n):
    post(c, "install/nodes/" + n["id"] + "/verify", note="checked")


def test_isolation_and_replacement(rig):
    c, f, p = rig
    assert c.get("/api/me").json()["staff"]
    other = post(c, "install/farms", name="Private", locality="Pune")["id"]
    q = post(c, "install/" + other + "/plots", name="Bed", location="South")["id"]
    n = assign(c, q)
    post(c, "install/" + other + "/invite", 409, role="grower")
    g = enroll(c, f)
    viewer = enroll(c, f, "viewer")
    assert len(g.get("/api/me").json()["farms"]) == 1
    for path in [
        "farms/" + other + "/live",
        "farms/" + other + "/records",
        "nodes/" + n["id"] + "/history",
        "install/" + f + "/log",
    ]:
        assert g.get("/api/" + path).status_code == 403
    post(g, "nodes/" + n["id"] + "/command", 403, mode="off")
    post(g, "install/farms", 403, name="No", locality="X")
    post(
        g,
        "plots/" + q + "/cycles",
        403,
        crop="Tomato",
        planted="2025-01-02",
        method="Sown",
    )
    assign(c, p, "p1", status=409)
    send(c, n)
    moved = assign(c, p, replaces=n["id"])
    send(c, n, 401)
    send(c, moved, 403, device_id="P2")
    assert g.get("/api/nodes/" + moved["id"] + "/history").json() == []
    post(viewer, "nodes/" + moved["id"] + "/command", 403, mode="off")
    post(c, "install/nodes/" + moved["id"] + "/revoke", note="removed")
    send(c, moved, 401)
    post(g, "logout")
    assert g.get("/api/me").status_code == 401


def test_multiple_controllers_and_stale_probe(rig, monkeypatch):
    c, f, p = rig
    q = post(c, "install/" + f + "/plots", name="Orchard", location="West")["id"]
    sensor = post(
        c,
        "install/nodes",
        plot=q,
        location="Tree",
        kind="sensor",
        serial="Q1",
        note="Placement",
    )
    a, b = assign(c, p, "AA"), assign(c, p, "BB")
    for n, moisture in [(a, 1), (b, 50), (sensor, 95)]:
        send(
            c,
            n,
            device_id=n["device_id"],
            moisture=moisture,
            ph=6.5,
            nitrogen=0,
            phosphorus=4,
            potassium=5,
        )
        verify(c, n)
    rows = c.get("/api/farms/" + f + "/live").json()["nodes"]
    assert {n["serial"]: n["latest"]["moisture"] for n in rows} == {
        "AA": 1,
        "BB": 50,
        "Q1": 95,
    }
    assert len([n for n in rows if n["plot"] == p]) == 2
    post(c, "nodes/" + sensor["id"] + "/command", 409, mode="off")
    post(c, "nodes/" + a["id"] + "/command", 202, mode="remote_on")
    assert send(c, b, device_id="BB", sequence=1)["command"]["mode"] == "off"
    assert send(c, a, device_id="AA", sequence=1)["command"]["mode"] == "remote_on"
    monkeypatch.setenv("CROP_MODEL_API_URL", "https://example.invalid")
    monkeypatch.setenv("CROP_MODEL_NPK_UNIT", "mg/kg")
    monkeypatch.setenv("PROBE_NPK_UNIT", "mg/kg")
    now = time.time()
    monkeypatch.setattr(time, "time", lambda: now + 25)
    post(c, "plots/" + q + "/predict", 409, source="node", id=sensor["id"], month=6)
    assert send(c, a, device_id="AA", sequence=2)["command"]["mode"] == "off"


def test_delivery_and_timeouts(rig, monkeypatch):
    c, f, p = rig
    n = assign(c, p)
    path = "nodes/" + n["id"] + "/command"
    post(c, path, 409, mode="remote_on")
    assert send(c, n)["command"]["mode"] == "off"
    verify(c, n)
    send(c, n, sequence=1)
    assert len(c.get("/api/nodes/" + n["id"] + "/history").json()) == 1
    post(c, path, 202, mode="remote_on")

    def live():
        return c.get("/api/farms/" + f + "/live").json()["nodes"][0]

    assert not live()["command"]["sent"]
    cmd = send(c, n, sequence=2)["command"]
    assert cmd["mode"] == "remote_on" and live()["command"]["sent"]
    assert not live()["command"]["acknowledged"]
    send(
        c,
        n,
        sequence=3,
        applied_command_id=cmd["command_id"],
        control_mode="remote_on",
        irrigation_active=True,
        flow_lpm=0,
    )
    row = live()
    assert row["command"]["acknowledged"] and row["latest"]["flow_lpm"] == 0
    assert row["latest"]["moisture"] == 0
    now = time.time()
    monkeypatch.setattr(time, "time", lambda: now + 30)
    assert send(c, n, sequence=3)["duplicate"]
    assert live()["received"] == row["received"]
    post(c, path, 409, mode="remote_on")
    post(c, path, 202, mode="off")
    assert live()["command"]["sent"] is None and live()["latest"]["irrigation_active"]
    assert send(c, n, sequence=4)["command"]["mode"] == "off"
    send(c, n, 409, sequence=2)
    post(c, path, 202, mode="remote_on")
    assert send(c, n, boot_id="b")["command"]["mode"] == "off"
    send(c, n, 409, sequence=5)
    send(c, n, boot_id="b", sequence=1, rain_detected=True)
    post(c, path, 409, mode="remote_on")


def test_records_model_and_backup(rig, monkeypatch, tmp_path):
    c, f, p = rig
    g = enroll(c, f)
    path = "plots/" + p + "/"
    t = crops.today()
    cid = post(g, path + "cycles", crop="Onion", planted=t, method="Transplanted")["id"]
    post(g, "cycles/" + cid + "/log", kind="Stage", date=t, note="Leaf growth")
    post(g, "cycles/" + cid + "/log", kind="Rain", date=t, note="2 mm")
    post(g, "cycles/" + cid + "/tasks", task="Walk", date=t, done=True)
    monkeypatch.setenv("CROP_MODEL_API_URL", "https://example.invalid/")
    monkeypatch.setenv("CROP_MODEL_NPK_UNIT", "mg/kg")
    result = post(
        g, path + "tests", date=t, method="Strip", results={"N": {"value": "low"}}
    )
    post(g, path + "predict", 422, source="test", id=result["id"], month=3)
    values = {k: dict(value=0, unit="mg/kg") for k in "NPK"}
    values["ph"] = dict(value=6.5, unit="pH")
    values["N"]["unit"] = "kg/ha"
    wrong = post(g, path + "tests", date=t, method="Kit", results=values)
    post(g, path + "predict", 422, source="test", id=wrong["id"], month=3)
    values["N"]["unit"] = "mg/kg"
    lab = post(g, path + "tests", date=t, method="Lab", results=values)
    calls = []

    def predict(url, json, timeout):
        calls.append(json)
        return crops.httpx.Response(
            200, json={"prediction": "Onion"}, request=crops.httpx.Request("POST", url)
        )

    monkeypatch.setattr(crops.httpx, "post", predict)
    post(g, path + "predict", source="test", id=lab["id"], month=3)
    assert calls == [dict(N=0, P=0, K=0, ph=6.5, city="Pune", planting_month=3)]
    other = TestClient(app, headers=headers)
    post(other, "login", login="grower", password=password)
    rec = other.get("/api/farms/" + f + "/records").json()
    assert (
        len(rec["tests"]) == 3
        and rec["cycles"][0]["done"] == ["Walk"]
        and len(rec["cycles"][0]["log"]) == 2
    )
    n = assign(c, p)
    send(c, n)
    verify(c, n)
    post(c, "nodes/" + n["id"] + "/command", 202, mode="remote_on")
    file = tmp_path / "snapshot.backup"
    backup(app.state.engine, file)
    restored = database("sqlite:///" + str(tmp_path / "restored.sqlite3"))
    restore(restored, file)
    with transaction(restored) as db:
        assert db.get(Cycle, cid).stage == "Leaf growth"
        assert db.get(Node, n["id"]).credential is None
        assert db.scalar(select(func.count()).select_from(History)) == 1
        assert not db.scalar(select(Command)) and not db.scalar(select(Login))
    with pytest.raises(ValueError):
        restore(restored, file)
    restored.dispose()
