"""TRILIGHT FastAPI entry point. Does not mount the shared-key v1 application."""

import os
import secrets
import time
from contextlib import asynccontextmanager
from functools import lru_cache
from typing import Annotated

import httpx
from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import Field
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError

from . import crops, nodes
from .access import (
    DB,
    Account,
    Actor,
    Input,
    Name,
    Role,
    Staff,
    digest,
    farm_for,
    password_hash,
    require,
)
from .db import (
    Audit,
    Base,
    Command,
    Farm,
    Invite,
    Login,
    Member,
    Node,
    Plot,
    User,
    database,
    uid,
)

URL = os.getenv("DATABASE_URL", "sqlite:///./trilight.sqlite3")


@asynccontextmanager
async def lifespan(app):
    Base.metadata.create_all(app.state.engine)
    yield
    app.state.engine.dispose()


app = FastAPI(title="NxTYield TRILIGHT", lifespan=lifespan)
app.state.engine = database(URL)
app.include_router(nodes.router)
app.include_router(crops.router)


@app.exception_handler(IntegrityError)
async def conflict(request, exc):
    return JSONResponse(
        {"detail": "Already registered. Check the name, serial or active planting."},
        409,
    )


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    field = " / ".join(str(s) for s in exc.errors()[0]["loc"][1:])
    return JSONResponse(
        {"detail": "Check " + (field or "the submitted information")}, 422
    )


@app.middleware("http")
async def protect(request: Request, call_next):
    if (
        request.method != "GET"
        and request.url.path.startswith("/api/")
        and request.headers.get("x-farmsense") != "1"
    ):
        return JSONResponse({"detail": "Dashboard request required"}, 403)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/health")
def health(db: DB):
    db.execute(select(1))
    return {"status": "ok"}


@app.post("/api/login")
def login(body: Account, response: Response, db: DB):
    name = body.login.casefold()
    user = db.scalar(select(User).where(User.login == name))
    if user:
        require(
            secrets.compare_digest(
                user.password, password_hash(body.password, user.password.split(":")[0])
            ),
            "Check login and password",
            401,
        )
    else:
        require(body.invite, "Check login and password", 401)
    if body.invite:
        invite = db.get(Invite, digest(body.invite.strip()), with_for_update=True)
        require(
            invite and invite.expires > time.time(),
            "Invalid or expired handover code",
            403,
        )
        if not user:
            user = User(id=uid(), login=name, password=password_hash(body.password))
            db.add(user)
            db.flush()
        db.add(Member(user=user.id, farm=invite.farm, role=invite.role))
        nodes.log(db, user, invite.farm, "Accepted " + invite.role + " access")
        db.delete(invite)
    key = secrets.token_urlsafe(32)
    db.execute(delete(Login).where(Login.expires <= time.time()))
    db.add(Login(id=digest(key), user=user.id, expires=time.time() + 86400))
    response.set_cookie(
        "trilight",
        key,
        max_age=86400,
        httponly=True,
        samesite="strict",
        secure=os.getenv("SECURE_COOKIES") == "1",
    )
    return {"ok": True}


@app.post("/api/logout")
def logout(request: Request, response: Response, db: DB):
    db.execute(
        delete(Login).where(Login.id == digest(request.cookies.get("trilight", "")))
    )
    response.delete_cookie("trilight")
    return {"ok": True}


@app.get("/api/me")
def me(db: DB, user: Actor):
    roles = dict(
        db.execute(select(Member.farm, Member.role).where(Member.user == user.id)).all()
    )
    farms = select(Farm).order_by(Farm.name)
    if not user.staff:
        farms = farms.where(Farm.id.in_(roles.keys()))
    return {
        "staff": user.staff,
        "login": user.login,
        "farms": [
            dict(
                id=f.id,
                name=f.name,
                locality=f.locality,
                role="staff" if user.staff else roles[f.id],
            )
            for f in db.scalars(farms)
        ],
    }


class Site(Input):
    name: Name
    locality: Name
    lat: Annotated[float, Field(ge=-90, le=90)] | None = None
    lon: Annotated[float, Field(ge=-180, le=180)] | None = None


@app.post("/api/install/farms")
def create(body: Site, db: DB, user: Staff):
    require(
        (body.lat is None) == (body.lon is None),
        "Enter both coordinates or neither",
        422,
    )
    f = Farm(id=uid(), **body.model_dump())
    db.add(f)
    db.flush()
    nodes.log(db, user, f.id, "Created " + f.name)
    return {"id": f.id}


class Area(Input):
    name: Name
    location: Name


@app.post("/api/install/{fid}/plots")
def add_plot(fid: str, body: Area, db: DB, user: Staff):
    farm_for(db, user, fid)
    plot = Plot(id=uid(), farm=fid, **body.model_dump())
    db.add(plot)
    nodes.log(db, user, fid, f"Mapped {plot.name} · {plot.location}")
    return {"id": plot.id}


@app.post("/api/install/{fid}/notes")
def add_note(fid: str, body: nodes.Note, db: DB, user: Staff):
    farm_for(db, user, fid)
    nodes.log(db, user, fid, body.note)
    return {"ok": True}


class Handover(Input):
    role: Role
    records_only: bool = False


@app.post("/api/install/{fid}/invite")
def invite(fid: str, body: Handover, db: DB, user: Staff):
    farm_for(db, user, fid)
    plots = db.scalars(select(Plot.id).where(Plot.farm == fid)).all()
    require(plots, "Map an area first", 409)
    devices = db.scalars(
        select(Node).where(Node.plot.in_(plots), Node.active_serial.is_not(None))
    ).all()
    require(
        (devices or body.records_only)
        and all(n.verified and nodes.fresh(n, time.time()) for n in devices),
        "Verify each placement and wait for fresh readings, or confirm a farm without hardware",
        409,
    )
    token = secrets.token_urlsafe(24)
    db.add(
        Invite(id=digest(token), farm=fid, role=body.role, expires=time.time() + 86400)
    )
    nodes.log(db, user, fid, "Issued 24-hour handover code · " + body.role)
    return {"invite": token}


@app.post("/api/install/members/{mid}/remove")
def remove(mid: str, db: DB, user: Staff):
    member = db.get(Member, mid)
    require(member, "Access already removed", 404)
    nodes.log(
        db, user, member.farm, "Removed access for " + db.get(User, member.user).login
    )
    db.delete(member)
    return {"ok": True}


def plots(db, fid):
    return db.scalars(select(Plot).where(Plot.farm == fid).order_by(Plot.name)).all()


@app.get("/api/farms/{fid}/live")
def snapshot(fid: str, db: DB, user: Actor):
    farm_for(db, user, fid)
    areas = plots(db, fid)
    rows = db.execute(
        select(Node, Command)
        .outerjoin(Command, Command.id == Node.current_command)
        .where(Node.plot.in_([p.id for p in areas]), Node.active_serial.is_not(None))
        .order_by(Node.location)
    )
    result = []
    for n, c in rows:
        result.append(
            dict(
                id=n.id,
                serial=n.serial,
                kind=n.kind,
                location=n.location,
                plot=n.plot,
                verified=n.verified,
                received=n.received,
                latest=n.latest,
                command=None
                if not c
                else dict(
                    id=c.id,
                    created=c.created,
                    mode=c.mode,
                    sent=c.sent,
                    acknowledged=c.acknowledged,
                    expires=c.expires,
                    cancelled=c.cancelled,
                ),
            )
        )
    return {
        "nodes": result,
        "areas": [dict(id=p.id, name=p.name, location=p.location) for p in areas],
        "now": time.time(),
        "stale": nodes.STALE,
        "today": crops.today(),
        "sample": nodes.SAMPLE,
    }


@app.get("/api/farms/{fid}/records")
def records(fid: str, db: DB, user: Actor):
    farm_for(db, user, fid)
    return crops.records(db, [p.id for p in plots(db, fid)])


@app.get("/api/install/{fid}/log")
def audit(fid: str, db: DB, user: Staff):
    rows = db.execute(
        select(Audit, User.login)
        .join(User, Audit.actor == User.id)
        .where(Audit.farm == fid)
        .order_by(Audit.at.desc())
    )
    members = db.execute(
        select(Member, User.login)
        .join(User, Member.user == User.id)
        .where(Member.farm == fid)
    )
    return {
        "log": [dict(id=a.id, note=a.note, at=a.at, actor=name) for a, name in rows],
        "members": [dict(id=m.id, role=m.role, name=name) for m, name in members],
    }


@lru_cache(maxsize=512)
def forecast(lat, lon, window):
    try:
        r = httpx.get(
            "https://api.open-meteo.com/v1/forecast",
            params={
                "latitude": lat,
                "longitude": lon,
                "timezone": "Asia/Kolkata",
                "forecast_days": 5,
                "daily": "temperature_2m_min,temperature_2m_max,precipitation_probability_max",
            },
            timeout=5,
        )
        r.raise_for_status()
        d = r.json()["daily"]
        return {
            "at": time.time(),
            "days": [
                dict(date=day, min=lo, max=hi, rain=rain)
                for day, lo, hi, rain in zip(
                    d["time"],
                    d["temperature_2m_min"],
                    d["temperature_2m_max"],
                    d["precipitation_probability_max"],
                    strict=True,
                )
            ],
        }
    except (httpx.HTTPError, KeyError, TypeError, ValueError):
        return None


@app.get("/api/farms/{fid}/weather")
def weather(fid: str, db: DB, user: Actor):
    f = farm_for(db, user, fid, False)
    if f.lat is None:
        return {"message": "Ask the installer to add locality coordinates."}
    coords = (round(f.lat, 2), round(f.lon, 2))
    db.commit()
    return forecast(*coords, int(time.time() // 900)) or {
        "message": "Local forecast unavailable."
    }
