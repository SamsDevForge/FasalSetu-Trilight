"""Relational pilot schema. One Node row represents one uninterrupted placement."""

import secrets
from contextlib import contextmanager

from sqlalchemy import (
    JSON,
    Boolean,
    Column,
    Float,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    create_engine,
    event,
)
from sqlalchemy.orm import DeclarativeBase, Session


def uid():
    return secrets.token_hex(16)


class Base(DeclarativeBase):
    id = Column(String, primary_key=True, default=uid)


def ref(table):
    return Column(String, ForeignKey(table + ".id"), nullable=False, index=True)


class User(Base):
    __tablename__ = "accounts"
    login = Column(String, unique=True, nullable=False)
    password = Column(String, nullable=False)
    staff = Column(Boolean, default=False, nullable=False)


class Login(Base):
    __tablename__ = "sessions"
    user = ref("accounts")
    expires = Column(Float, nullable=False)


class Farm(Base):
    __tablename__ = "farms"
    name = Column(String, nullable=False)
    locality = Column(String, nullable=False)
    lat = Column(Float)
    lon = Column(Float)


class Member(Base):
    __tablename__ = "memberships"
    __table_args__ = (UniqueConstraint("user", "farm"),)
    user = ref("accounts")
    farm = ref("farms")
    role = Column(String, nullable=False)


class Invite(Base):
    __tablename__ = "invitations"
    farm = ref("farms")
    role = Column(String, nullable=False)
    expires = Column(Float, nullable=False)


class Plot(Base):
    __tablename__ = "sectors"
    __table_args__ = (UniqueConstraint("farm", "name"),)
    farm = ref("farms")
    name = Column(String, nullable=False)
    location = Column(String, nullable=False)


class Audit(Base):
    __tablename__ = "installation_log"
    farm = ref("farms")
    actor = ref("accounts")
    at = Column(Float, nullable=False)
    note = Column(String, nullable=False)


class Node(Base):
    __tablename__ = "nodes"
    plot = ref("sectors")
    serial = Column(String, nullable=False)
    active_serial = Column(String, unique=True)
    kind = Column(String, nullable=False)
    location = Column(String, nullable=False)
    credential = Column(String, unique=True)
    verified = Column(Boolean, default=False)
    latest = Column(JSON)
    received = Column(Float)
    sampled = Column(Float)
    current_command = Column(String)


class Boot(Base):
    __tablename__ = "boot_cursors"
    __table_args__ = (UniqueConstraint("node", "boot"),)
    node = ref("nodes")
    boot = Column(String, nullable=False)
    sequence = Column(Integer, nullable=False)


class History(Base):
    __tablename__ = "history"
    node = ref("nodes")
    received = Column(Float, index=True, nullable=False)
    reading = Column(JSON, nullable=False)
    event = Column(Boolean, nullable=False)


class Command(Base):
    __tablename__ = "commands"
    node = ref("nodes")
    actor = ref("accounts")
    mode = Column(String, nullable=False)
    created = Column(Float, nullable=False)
    expires = Column(Float)
    boot = Column(String)
    sent = Column(Float)
    acknowledged = Column(Float)
    cancelled = Column(Float)


class TestResult(Base):
    __tablename__ = "soil_tests"
    plot = ref("sectors")
    actor = ref("accounts")
    date = Column(String, nullable=False)
    result = Column(JSON, nullable=False)


class Cycle(Base):
    __tablename__ = "cycles"
    plot = ref("sectors")
    active_plot = Column(String, unique=True)
    crop = Column(String, nullable=False)
    variety = Column(String)
    planted = Column(String, nullable=False)
    method = Column(String, nullable=False)
    stage = Column(String)


class Entry(Base):
    __tablename__ = "observations"
    cycle = ref("cycles")
    actor = ref("accounts")
    date = Column(String, nullable=False)
    at = Column(Float, nullable=False)
    kind = Column(String, nullable=False)
    note = Column(String, nullable=False)


class Task(Base):
    __tablename__ = "daily_tasks"
    __table_args__ = (UniqueConstraint("cycle", "date", "task"),)
    cycle = ref("cycles")
    actor = ref("accounts")
    date = Column(String, nullable=False)
    task = Column(String, nullable=False)


def database(url):
    if url.startswith("postgres://") or url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url.split("://", 1)[1]
    engine = create_engine(url, pool_pre_ping=True)
    if engine.dialect.name == "sqlite":

        @event.listens_for(engine, "connect")
        def setup(conn, _):
            conn.execute("PRAGMA foreign_keys=ON")
            conn.execute("PRAGMA busy_timeout=10000")
            conn.execute("PRAGMA journal_mode=WAL")

    return engine


@contextmanager
def transaction(engine, write=True):
    with Session(engine) as db, db.begin():
        if write and engine.dialect.name == "sqlite":
            db.connection().exec_driver_sql("BEGIN IMMEDIATE")
        yield db
