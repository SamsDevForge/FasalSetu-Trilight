"""Plot records, independent of equipment and of model availability."""

import os
import time
from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Literal

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import Field, model_validator
from sqlalchemy import select

from .access import DB, Actor, Input, Name, plot_for, require
from .db import Cycle, Entry, Farm, Node, Task, TestResult, uid
from .nodes import fresh

router = APIRouter(prefix="/api")
STAGES = {
    "Tomato": ["Establishment", "Leaf growth", "Flowering", "Fruiting", "Harvest"],
    "Onion": ["Establishment", "Leaf growth", "Bulb growth", "Maturity", "Harvest"],
}


def today():
    return datetime.now(timezone(timedelta(hours=5, minutes=30))).date().isoformat()


class Measurement(Input):
    value: (
        Literal["low", "medium", "high"]
        | Annotated[float, Field(strict=True, ge=0, allow_inf_nan=False)]
    )
    unit: Name | None = None

    @model_validator(mode="after")
    def unit_matches(self):
        if isinstance(self.value, str) == bool(self.unit):
            raise ValueError("Only numeric results need units")
        return self


class Soil(Input):
    date: date
    method: Literal["Strip", "Kit", "Lab"]
    results: dict[Literal["N", "P", "K", "ph"], Measurement] = Field(min_length=1)


@router.post("/plots/{pid}/tests")
def soil(pid: str, body: Soil, db: DB, user: Actor):
    plot_for(db, user, pid)
    require(str(body.date) <= today(), "Check test date", 422)
    ph = body.results.get("ph")
    if ph and isinstance(ph.value, float):
        require(ph.unit == "pH" and ph.value <= 14, "Check pH scale", 422)
    record = TestResult(
        id=uid(),
        plot=pid,
        actor=user.id,
        date=str(body.date),
        result=body.model_dump(mode="json"),
    )
    db.add(record)
    return {"id": record.id}


class Planting(Input):
    crop: Literal["Tomato", "Onion"]
    planted: date
    variety: str = Field("", max_length=96)
    method: Literal["Sown", "Transplanted"]


@router.post("/plots/{pid}/cycles")
def plant(pid: str, body: Planting, db: DB, user: Actor):
    plot_for(db, user, pid)
    require(str(body.planted) <= today(), "Choose the actual planting date", 422)
    cycle = Cycle(id=uid(), plot=pid, active_plot=pid, **body.model_dump(mode="json"))
    db.add(cycle)
    return {"id": cycle.id}


class Record(Input):
    kind: Literal["Scouting", "Rain", "Irrigation", "Harvest", "Stage", "Finish"]
    date: date
    note: str = Field(min_length=1, max_length=500)


def cycle_for(db, user, cid):
    cycle = db.get(Cycle, cid, with_for_update=True)
    require(cycle and cycle.active_plot, "Cycle unavailable", 404)
    plot_for(db, user, cycle.plot)
    return cycle


@router.post("/cycles/{cid}/log")
def log(cid: str, body: Record, db: DB, user: Actor):
    cycle = cycle_for(db, user, cid)
    require(
        cycle.planted <= str(body.date) <= today() and body.note.strip(),
        "Check date and note",
        422,
    )
    if body.kind == "Stage":
        require(
            body.note in STAGES[cycle.crop] and str(body.date) == today(),
            "Check crop stage",
            422,
        )
        cycle.stage = body.note
    if body.kind == "Finish":
        cycle.active_plot = None
    db.add(
        Entry(cycle=cid, actor=user.id, at=time.time(), **body.model_dump(mode="json"))
    )
    return {"ok": True}


class Check(Input):
    task: Name
    done: bool
    date: date


@router.post("/cycles/{cid}/tasks")
def toggle(cid: str, body: Check, db: DB, user: Actor):
    cycle = cycle_for(db, user, cid)
    require(
        str(body.date) == today()
        and body.task in ["Walk", "Record", cycle.stage or "Confirm"],
        "Refresh today’s checklist",
        409,
    )
    row = db.scalar(
        select(Task).where(
            Task.cycle == cid, Task.date == today(), Task.task == body.task
        )
    )
    if body.done and not row:
        db.add(Task(cycle=cid, task=body.task, date=today(), actor=user.id))
    if not body.done and row:
        db.delete(row)
    return {"ok": True}


def records(db, ids):
    tests = db.scalars(
        select(TestResult)
        .where(TestResult.plot.in_(ids))
        .order_by(TestResult.date.desc())
    ).all()
    cycles = db.scalars(
        select(Cycle).where(Cycle.plot.in_(ids)).order_by(Cycle.planted.desc())
    ).all()
    cids = [c.id for c in cycles]
    entries = db.scalars(
        select(Entry)
        .where(Entry.cycle.in_(cids))
        .order_by(Entry.date.desc(), Entry.at.desc())
    ).all()
    tasks = db.scalars(
        select(Task).where(Task.cycle.in_(cids), Task.date == today())
    ).all()
    return {
        "tests": [dict(id=t.id, plot=t.plot, **t.result) for t in tests],
        "cycles": [
            dict(
                id=c.id,
                plot=c.plot,
                active=bool(c.active_plot),
                crop=c.crop,
                variety=c.variety,
                planted=c.planted,
                method=c.method,
                stage=c.stage,
                stages=STAGES[c.crop],
                log=[
                    dict(id=e.id, date=e.date, kind=e.kind, note=e.note)
                    for e in entries
                    if e.cycle == c.id
                ],
                done=[t.task for t in tasks if t.cycle == c.id],
            )
            for c in cycles
        ],
        "today": today(),
        "model": bool(
            os.getenv("CROP_MODEL_API_URL") and os.getenv("CROP_MODEL_NPK_UNIT")
        ),
    }


class Prediction(Input):
    source: Literal["test", "node"]
    id: str
    month: int = Field(ge=1, le=12)


@router.post("/plots/{pid}/predict")
def predict(pid: str, body: Prediction, db: DB, user: Actor):
    p = plot_for(db, user, pid, False)
    url = os.getenv("CROP_MODEL_API_URL")
    unit = os.getenv("CROP_MODEL_NPK_UNIT")
    require(url and unit, "Model contract not configured", 503)
    if body.source == "test":
        test = db.get(TestResult, body.id)
        require(test and test.plot == pid, "Test unavailable", 404)
        values = test.result["results"]
        inputs = {
            k: v["value"]
            for k, v in values.items()
            if v["unit"] == ("pH" if k == "ph" else unit)
        }
    else:
        n = db.get(Node, body.id)
        require(
            n
            and n.plot == pid
            and n.active_serial
            and n.verified
            and fresh(n, time.time()),
            "Fresh verified node required",
            409,
        )
        require(
            unit == os.getenv("PROBE_NPK_UNIT"),
            "Probe units unavailable or incompatible",
            422,
        )
        inputs = dict(
            zip(
                ["N", "P", "K", "ph"],
                [
                    n.latest.get(k)
                    for k in ("nitrogen", "phosphorus", "potassium", "ph")
                ],
            )
        )
    require(
        len(inputs) == 4 and all(isinstance(v, (int, float)) for v in inputs.values()),
        "One complete numeric NPK and pH result in model units is needed",
        422,
    )
    try:
        response = httpx.post(
            url,
            json=dict(
                inputs, city=db.get(Farm, p.farm).locality, planting_month=body.month
            ),
            timeout=6,
        )
        response.raise_for_status()
        data = response.json()
        result = data.get("prediction", data.get("crop"))
        require(isinstance(result, (str, int)), "Unsupported prediction response", 502)
        return {"prediction": result}
    except (httpx.HTTPError, ValueError, AttributeError):
        raise HTTPException(502, "Model unavailable. You can still record a planting.")
