"""Disposable Playwright server. No external database or controllers."""

import tempfile
from pathlib import Path

import uvicorn

from backend import nodes
from backend.access import digest
from backend.db import Farm, Node, Plot, database, transaction
from backend.manage import create_staff
from backend.pilot import app

if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        app.state.engine = database("sqlite:///" + str(Path(folder) / "e2e.sqlite3"))
        nodes.STALE = 8
        create_staff(app.state.engine, "installer", "test password only")
        with transaction(app.state.engine) as db:
            db.add(Farm(id="demo", name="Sahyadri Farm", locality="Nashik"))
            db.flush()
            db.add_all(
                [
                    Plot(
                        id="east",
                        name="Mango orchard",
                        location="Near the well",
                        farm="demo",
                    ),
                    Plot(
                        id="west",
                        name="Onion plot",
                        location="By the road",
                        farm="demo",
                    ),
                ]
            )
            db.flush()
            db.add(
                Node(
                    id="pump",
                    serial="P1",
                    active_serial="P1",
                    kind="controller",
                    plot="east",
                    location="Well pump",
                    verified=True,
                    credential=digest("test-device-only"),
                )
            )
        uvicorn.run(app, host="127.0.0.1", port=8001)
