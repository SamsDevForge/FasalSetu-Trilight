# TRILIGHT API and operations

Run the commands in the [project guide](../README.md) from the repository root. The active application is `backend.pilot:app`, also exported from `backend.app:app`. The one-controller store in `backend/legacy.py` supplies shared request types and baseline regression tests. Its shared-key endpoints and the historical JS handlers in `legacy/` are not mounted. Do not deploy those handlers.

## HTTP contract

Use the local [OpenAPI explorer](http://127.0.0.1:8000/docs) for fields. Browser writes carry `X-FarmSense: 1` and JSON, with an HTTP-only, same-site session cookie. Serve the UI and API on one origin, routing /api, /telemetry and /health to FastAPI. The frontend must never receive database credentials or shared operator keys.

| Access | Operations |
| --- | --- |
| Installer | Staff account created by CLI, access to all farms. /api/install manages sites, landmarks, placement, verification, revocation, notes, membership and log. |
| Grower | /api/me lists memberships. /api/farms/{id}/live, records and weather are scoped by farm. /api/plots/{id} accepts soil tests and cycles. /api/cycles/{id} stores tasks and field observations. /api/nodes/{id}/command controls only a permitted controller. |
| Viewer | Read farm data, history and request a compatible crop prediction. No installation, record edits or pump commands. |
| Device | POST /telemetry with its own bearer key and matching serial. No user API access. |

For a sensor placement, send a JSON packet like this one. Replace the ID and generate a new boot ID each restart. A controller also sends its relay output and control mode. Use a monotonically increasing sequence per boot.

```json
{"device_id":"PLOT-A-01","boot_id":"trial-01","sequence":1,"uptime_ms":2000,"moisture":0,"ph":null}
```

A controller starts with an idle Off response. A new command is queued until offered in a telemetry response. A matching ID and mode in a later packet acknowledges it. The reported relay output and optional flow rate remain separate. A timed start is bound to the current boot, expires on the server, and cannot resume across a stale gap. Auto mode can continue locally during network loss. Always isolate the equipment on site before revocation or reassignment. Revoking a credential cannot physically stop a pump.

Replace or move within a farm by selecting the old unit, target area and serial. Across farms, revoke first, then assign the serial on the receiving farm. Each placement has its own key, retained history and command lineage. Lost keys require revocation and new placement. Credentials and handover codes are stored as digests. Passwords use salted scrypt. Sessions expire after 24 hours.

## Storage and scale

One latest JSON packet per placement, a sequence cursor per boot and row locks on PostgreSQL protect ordering. A duplicate never advances freshness. Routine history is sampled every 300 seconds. Reconnects, boots, moisture rule crossings, relay, flow presence, rain, fault and command changes are retained separately from routine sampling. Server receipt timestamps are UTC epoch seconds. The dashboard ages them against server time even during a failed refresh. After 20 seconds the last values remain visible and lose live eligibility.

100 nodes at two seconds produce 4,320,000 packets per day. Steady five-minute sampling would yield about 28,800 routine rows per day before changes. Measure event rates and PostgreSQL write volume during staging. Set retention and storage alerts for the selected host. A persistent API worker handles ingestion. Use a dedicated process pool for /telemetry at higher volume with the same database, separate from the dashboard workers. Browser telemetry uses only the snapshot endpoint, every five seconds foreground, with backoff up to a minute and pauses while hidden. Crop records refresh separately after writes and every minute.

## Backup and recovery

Run under a trusted operator account. Store snapshots outside the repository with restricted access and encryption. They contain user records, password hashes and farm history. Use a new destination file. Never import the old SQLite controller command slot.

```sh
python -m backend.manage backup /protected/pilot.backup
```

Stop writes on the destination. Point DATABASE_URL to an empty, isolated staging database, verify the target, and run the restore command.

```sh
python -m backend.manage restore /protected/pilot.backup
```

The logical backup excludes active commands, sessions and invites. Restored placements are archived with keys removed. Check account roles, farm counts, soil tests, field logs and history before recommissioning each unit with a new key. The restore refuses nonempty databases and incomplete files. Keep the original offline until the recovery check is complete. Schema creation is for new installations only. Future schema changes require versioned migrations and a restore rehearsal.

For the crop service, set the verified contract's NPK unit and optional probe unit explicitly. Inputs are N, P, K, ph, city, planting_month. No categorical conversions or inferred pH are used. The service should return prediction or crop as a label or supported class ID. Validate the class map before enabling. Forecast requests use [Open-Meteo](https://open-meteo.com/) only for farms with coordinates. Confirm service terms for the intended rollout.
