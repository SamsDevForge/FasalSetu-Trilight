"""Local administrative tasks. Run as python -m backend.manage."""

import argparse
import getpass
import json

from sqlalchemy import select

from .access import Account, password_hash
from .db import Base, User, transaction
from .pilot import app


def create_staff(engine, name, password):
    account = Account(login=name, password=password)
    Base.metadata.create_all(engine)
    with transaction(engine) as db:
        db.add(
            User(
                login=account.login.casefold(),
                password=password_hash(account.password),
                staff=True,
            )
        )


def backup(engine, path):
    # Stream one consistent snapshot, omitting reusable device access, sessions and pending commands.
    with engine.connect() as conn, path.open("x", encoding="utf-8") as out:
        if engine.dialect.name == "postgresql":
            conn = conn.execution_options(isolation_level="REPEATABLE READ")
        else:
            conn.exec_driver_sql("BEGIN")
        out.write("trilight-v1\n")
        for table in Base.metadata.sorted_tables:
            if table.name in ("sessions", "invitations"):
                continue
            for record in (
                conn.execution_options(stream_results=True)
                .execute(select(table))
                .mappings()
            ):
                row = dict(record)
                if table.name == "nodes":
                    row.update(
                        credential=None,
                        active_serial=None,
                        verified=False,
                        current_command=None,
                    )
                if table.name == "commands" and not row["cancelled"]:
                    continue
                out.write(json.dumps([table.name, row]) + "\n")
        out.write("end\n")


def restore(engine, path):
    Base.metadata.create_all(engine)
    with transaction(engine) as db, path.open(encoding="utf-8") as src:
        if src.readline().strip() != "trilight-v1":
            raise ValueError("Unknown backup")
        for table in Base.metadata.sorted_tables:
            if db.execute(select(table).limit(1)).first():
                raise ValueError("Use a new empty database")
        for line in src:
            if line.strip() == "end":
                return
            name, row = json.loads(line)
            if name in ("sessions", "invitations") or (
                name == "commands" and not row["cancelled"]
            ):
                raise ValueError("Unsafe backup")
            if name == "nodes":
                row.update(
                    credential=None,
                    active_serial=None,
                    verified=False,
                    current_command=None,
                )
            db.execute(Base.metadata.tables[name].insert().values(**row))
        raise ValueError("Incomplete backup")


if __name__ == "__main__":
    from pathlib import Path

    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["staff", "backup", "restore"])
    parser.add_argument("target")
    args = parser.parse_args()
    if args.action == "staff":
        pwd = getpass.getpass("New staff password (12+ characters): ")
        if len(pwd) < 12 or len(pwd) > 128:
            raise SystemExit("Expected 12–128 characters.")
        create_staff(app.state.engine, args.target, pwd)
    else:
        {"backup": backup, "restore": restore}[args.action](
            app.state.engine, Path(args.target)
        )
