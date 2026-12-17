"""Hardware transport and commissioning. Never infer water delivery from the relay."""

import secrets
import time
from typing import Annotated, Literal

from fastapi import APIRouter, Header
from pydantic import Field
from sqlalchemy import select

from .access import DB, Actor, Input, Name, Staff, digest, node_for, plot_for, require
from .db import Audit, Boot, Command, History, Node, uid
from .legacy import Identifier, IrrigationRequest, Reading, Telemetry, iso

router = APIRouter()
STALE = 20
SAMPLE = 300


class Packet(Telemetry):
    sequence: int = Field(ge=0, le=2147483647, strict=True)
    rain_detected: bool | None = Field(None, strict=True)
    irrigation_active: bool | None = Field(None, strict=True)
    control_mode: Literal["off", "auto", "remote_on"] | None = None
    control_reason: str | None = Field(None, max_length=80)
    ph: Reading | None = Field(None, ge=0, le=14)
    flow_lpm: Reading | None = Field(None, ge=0)


class Placement(Input):
    plot: str
    location: Name
    serial: Identifier
    kind: Literal["sensor", "controller"]
    replaces: str | None = None
    note: Name


def log(db, user, farm, note):
    db.add(Audit(farm=farm, actor=user.id, at=time.time(), note=note))


def fresh(n, now):
    return n.received is not None and 0 <= now - n.received < STALE


def current(db, n):
    return db.get(Command, n.current_command) if n.current_command else None


def retire(db, user, n, reason):
    p = plot_for(db, user, n.plot)
    cmd = current(db, n)
    if n.kind == "controller":
        require(
            not (
                cmd
                and cmd.mode != "off"
                and not cmd.cancelled
                and (not cmd.expires or cmd.expires > time.time())
            ),
            "Send Stop before removing this controller",
            409,
        )
        require(
            not (n.latest or {}).get("irrigation_active"),
            "Check the relay and stop locally first",
            409,
        )
    n.active_serial = n.credential = None
    n.verified = False
    log(db, user, p.farm, f"Retired {n.serial} from {p.name} / {n.location} · {reason}")
    db.flush()


@router.post("/api/install/nodes")
def place(body: Placement, db: DB, user: Staff):
    p = plot_for(db, user, body.plot)
    if body.replaces:
        retire(db, user, node_for(db, user, body.replaces), body.note)
    serial = body.serial.upper()
    require(
        not db.scalar(select(Node).where(Node.active_serial == serial)),
        "Serial already assigned",
        409,
    )
    key = secrets.token_urlsafe(32)
    node = Node(
        id=uid(),
        plot=p.id,
        serial=serial,
        active_serial=serial,
        kind=body.kind,
        location=body.location,
        credential=digest(key),
    )
    db.add(node)
    log(
        db,
        user,
        p.farm,
        f"Assigned {serial} ({body.kind}) to {p.name} / {body.location} · {body.note}",
    )
    return {"id": node.id, "device_id": serial, "key": key}


class Note(Input):
    note: Name


@router.post("/api/install/nodes/{nid}/{action}")
def inspect(
    nid: str, action: Literal["verify", "revoke"], body: Note, db: DB, user: Staff
):
    n = node_for(db, user, nid)
    if action == "revoke":
        retire(db, user, n, body.note)
    else:
        require(fresh(n, time.time()), "Wait for a fresh packet", 409)
        require(
            n.kind == "controller"
            or any(
                n.latest.get(k) is not None
                for k in (
                    "moisture",
                    "air_temperature",
                    "soil_temperature",
                    "humidity",
                    "ph",
                    "nitrogen",
                    "potassium",
                    "phosphorus",
                    "rain_detected",
                    "pressure",
                    "flow_lpm",
                )
            ),
            "No measurements in this packet",
            409,
        )
        n.verified = True
        log(
            db,
            user,
            plot_for(db, user, n.plot).farm,
            f"Checked {n.serial} at {n.location} · {body.note}",
        )
    return {"ok": True}


def safe(n, now):
    return (
        n.verified
        and fresh(n, now)
        and n.latest.get("rain_detected") is False
        and n.latest.get("moisture") is not None
    )


def offer(n, c, now):
    if not c:
        return {"command_id": "idle-" + n.id, "mode": "off", "remaining_seconds": 0}
    if c.mode == "remote_on" and (
        not safe(n, now) or c.boot != n.latest["boot_id"] or c.expires - now < 1
    ):
        c.cancelled = c.cancelled or now
    mode = "off" if c.cancelled else c.mode
    if not c.cancelled:
        c.sent = c.sent or now
    return {
        "command_id": c.id,
        "mode": mode,
        "remaining_seconds": int(c.expires - now) if mode == "remote_on" else 0,
        "expired": bool(c.cancelled),
        "target_boot_id": c.boot,
    }


def changes(data):
    return (
        data.get("control_mode"),
        data.get("irrigation_active"),
        data.get("applied_command_id"),
        data.get("rain_detected"),
        data.get("control_reason"),
        data.get("sensor_errors"),
        None if data.get("flow_lpm") is None else data["flow_lpm"] > 0,
        None if data.get("moisture") is None else data["moisture"] < 35,
    )


@router.post("/telemetry")
def ingest(packet: Packet, db: DB, authorization: Annotated[str, Header()] = ""):
    require(authorization.startswith("Bearer "), "Device key required", 401)
    n = db.scalar(
        select(Node)
        .where(Node.credential == digest(authorization[7:]))
        .with_for_update()
    )
    require(n, "Device key unavailable", 401)
    require(packet.device_id.upper() == n.active_serial)
    if n.kind == "controller":
        require(
            packet.control_mode and packet.irrigation_active is not None,
            "Controller state required",
            422,
        )
    now = time.time()
    previous = n.latest or {}
    cursor = db.scalar(
        select(Boot).where(Boot.node == n.id, Boot.boot == packet.boot_id)
    )
    if cursor:
        require(
            previous.get("boot_id") == packet.boot_id
            and packet.sequence >= cursor.sequence,
            "Old boot or sequence",
            409,
        )
    duplicate = bool(cursor and packet.sequence == cursor.sequence)
    c = current(db, n)
    if c and c.mode == "remote_on" and not fresh(n, now):
        # A reconnect must not revive a timed start across a reporting gap.
        c.cancelled = c.cancelled or now
    if not duplicate:
        if not cursor:
            cursor = Boot(node=n.id, boot=packet.boot_id)
            db.add(cursor)
        cursor.sequence = packet.sequence
        data = packet.model_dump()
        event = (
            not fresh(n, now)
            or previous.get("boot_id") != packet.boot_id
            or changes(previous) != changes(data)
        )
        if (
            c
            and c.sent
            and not c.cancelled
            and not c.acknowledged
            and packet.applied_command_id == c.id
            and packet.control_mode == c.mode
            and (not c.expires or (now < c.expires and c.boot == packet.boot_id))
        ):
            c.acknowledged = now
            event = True
        if event or n.sampled is None or now - n.sampled >= SAMPLE:
            db.add(History(node=n.id, received=now, reading=data, event=event))
            n.sampled = now
        n.latest = data
        n.received = now
    return {
        "accepted": True,
        "duplicate": duplicate,
        "server_time": iso(now),
        "command": offer(n, c, now) if n.kind == "controller" else None,
    }


@router.post("/api/nodes/{nid}/command", status_code=202)
def command(nid: str, body: IrrigationRequest, db: DB, user: Actor):
    n = node_for(db, user, nid)
    require(n.kind == "controller", "Select an irrigation controller", 409)
    now = time.time()
    if body.mode != "off":
        require(
            safe(n, now),
            "Check installation, recent moisture and rain before starting",
            409,
        )
    c = current(db, n)
    if c and not c.cancelled:
        c.cancelled = now
    timed = body.mode == "remote_on"
    n.current_command = uid()
    db.add(
        Command(
            id=n.current_command,
            node=n.id,
            actor=user.id,
            mode=body.mode,
            created=now,
            expires=now + body.duration_seconds if timed else None,
            boot=n.latest["boot_id"] if timed else None,
        )
    )
    return {"queued": n.current_command}


@router.get("/api/nodes/{nid}/history")
def history(nid: str, db: DB, user: Actor):
    node_for(db, user, nid, False)
    rows = db.scalars(
        select(History)
        .where(History.node == nid)
        .order_by(History.received.desc())
        .limit(80)
    )
    return [
        {"received": r.received, "event": r.event, "reading": r.reading} for r in rows
    ]
