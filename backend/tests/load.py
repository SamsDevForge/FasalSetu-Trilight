"""Synthetic ASGI + PostgreSQL smoke run. Uses a disposable schema and no real devices."""

import asyncio
import os
import statistics
import time

import httpx
from sqlalchemy import func, select, text

from backend.access import digest
from backend.db import Base, Farm, History, Node, Plot, database, transaction, uid
from backend.pilot import app


async def simulate(count=100, rounds=6):
    base = database(os.environ["TRILIGHT_TEST_URL"])
    schema = "load_" + uid()
    with base.begin() as conn:
        conn.execute(text("CREATE SCHEMA " + schema))
    app.state.engine = base.execution_options(schema_translate_map={None: schema})
    try:
        Base.metadata.create_all(app.state.engine)
        with transaction(app.state.engine) as db:
            db.add(Farm(id="f", name="Load test", locality="lab"))
            db.flush()
            db.add(Plot(id="p", farm="f", name="Area", location="test"))
            db.flush()
            for i in range(count):
                db.add(
                    Node(
                        serial=str(i),
                        active_serial=str(i),
                        credential=digest("load-" + str(i)),
                        plot="p",
                        kind="sensor",
                        location=str(i),
                    )
                )
        latencies = []
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            start = time.monotonic()

            async def report(i, seq):
                due = start + seq * 2 + i * 2 / count
                await asyncio.sleep(max(0, due - time.monotonic()))
                r = await client.post(
                    "/telemetry",
                    json=dict(
                        device_id=str(i),
                        sequence=seq,
                        boot_id="load",
                        uptime_ms=2000 * seq,
                        moisture=45,
                    ),
                    headers={"Authorization": "Bearer load-" + str(i)},
                )
                r.raise_for_status()
                latencies.append((time.monotonic() - due) * 1000)

            await asyncio.gather(
                *(report(i, seq) for seq in range(rounds) for i in range(count))
            )
            duration = time.monotonic() - start
        with transaction(app.state.engine) as db:
            saved = db.scalar(select(func.count()).select_from(History))
            assert saved == count
            assert all(
                n.latest["sequence"] == rounds - 1 for n in db.scalars(select(Node))
            )
        print(
            f"{len(latencies)} accepted in {duration:.2f}s, p95 from scheduled time {statistics.quantiles(latencies, n=100)[94]:.1f} ms, {saved} history rows"
        )
    finally:
        with base.begin() as conn:
            conn.execute(text("DROP SCHEMA " + schema + " CASCADE"))
        base.dispose()


if __name__ == "__main__":
    asyncio.run(simulate())
