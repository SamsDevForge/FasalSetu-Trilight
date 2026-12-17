import hashlib
import secrets
import time
from typing import Annotated, Literal

from fastapi import Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import select

from .db import Farm, Login, Member, Node, Plot, User, transaction

Name = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=96)
]
Role = Literal["grower", "viewer"]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Account(Input):
    login: Name
    password: str = Field(min_length=12, max_length=128)
    invite: str | None = Field(None, max_length=128)


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def password_hash(password, salt=None):
    salt = salt or secrets.token_hex(16)
    return (
        salt
        + ":"
        + hashlib.scrypt(
            password.encode(),
            salt=bytes.fromhex(salt),
            n=2**15,
            r=8,
            p=3,
            maxmem=64 * 1024**2,
        ).hex()
    )


def require(test, reason="Access denied", status=403):
    if not test:
        raise HTTPException(status, reason)


def session(request: Request):
    with transaction(request.app.state.engine, request.method != "GET") as db:
        yield db


DB = Annotated[object, Depends(session, scope="function")]


def actor(request: Request, db: DB):
    key = digest(request.cookies.get("trilight", ""))
    user = db.scalar(
        select(User)
        .join(Login, Login.user == User.id)
        .where(Login.id == key, Login.expires > time.time())
    )
    require(user, "Sign in again", 401)
    return user


Actor = Annotated[User, Depends(actor)]


def installer(user: Actor):
    require(user.staff)
    return user


Staff = Annotated[User, Depends(installer)]


def farm_for(db, user, fid, write=False):
    farm = db.get(Farm, fid)
    require(farm, "Farm unavailable", 404)
    if not user.staff:
        member = db.scalar(
            select(Member).where(Member.user == user.id, Member.farm == fid)
        )
        require(member and (not write or member.role == "grower"))
    return farm


def plot_for(db, user, pid, write=True):
    plot = db.get(Plot, pid)
    require(plot, "Area unavailable", 404)
    farm_for(db, user, plot.farm, write)
    return plot


def node_for(db, user, nid, write=True):
    node = db.get(Node, nid, with_for_update=write)
    require(node and node.active_serial, "Node unavailable", 404)
    plot_for(db, user, node.plot, write)
    return node
