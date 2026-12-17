# NxTYield · NIAT TRILIGHT

A local-first FarmSense pilot for growers and installers. React and Three.js show which area needs attention. FastAPI keeps the device, location, receipt time and grower records together. The Arduino handles the local irrigation loop.

The first commit imports [NxTYield_Final at 63064ce](https://github.com/SamsDevForge/NxTYield_Final/tree/63064ceca6e3cc7e3328eb75fe0351d3c8f7c19d) with the matching 3D review build's source patch. It includes the static preview, Retry 3D, context recovery and responsive framing. The original landing page is a product illustration. Later prototype builds are excluded.

## Run on a laptop

Use Python 3.12 and Node 22. In a terminal at the repository root, create and activate a Python virtual environment, then run the following.

```sh
python -m pip install -r backend/requirements-dev.txt
python -m backend.manage staff installer
python -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

The staff command prompts for a password once. Keep the same working directory and database URL across commands. In a second terminal run the frontend.

```sh
npm ci
npm run dev -- --host 127.0.0.1
```

Open [Installer](http://127.0.0.1:5173/install) and sign in. The Vite development server proxies the dashboard API to FastAPI. The default database is a new local `trilight.sqlite3`. Set `DATABASE_URL` to a dedicated PostgreSQL database **before** creating staff to use PostgreSQL. See [.env.example](.env.example) for environment variables. The Python processes read exported variables.

1. Create a farm and map its named areas using landmarks. An optional town centre enables the local forecast.
2. For a records-only trial, confirm that no equipment is present and issue a handover code. For hardware, assign each serial once, set the firmware's ID and private key, confirm placement against a current packet, then issue the code.
3. Have the grower open [Dashboard](http://127.0.0.1:5173/dashboard) in a separate browser profile, choose **I have a handover code** and enter a login and password. A code expires in 24 hours and can be claimed once. An existing user can claim another farm with their existing credentials.
4. Start with the whole farm. Choose an area to see its devices, then a placement for values, checks, history and controller actions. Use [Crop Plan](http://127.0.0.1:5173/crop) to record tests, plantings, stage changes and daily work. Staff can remove access on the installer page.

## What the pilot measures

- **Farm Health** counts fresh, verified moisture readings meeting the firmware's example 35% lower threshold. The denominator is visible. This is a narrow screening rule requiring field calibration. NPK, pH and missing data do not influence it.
- **System Health** counts passing operational checks. The local assistant explains rule flags and has no device privileges. The forecast uses a rounded locality and a 15-minute server cache. Without coordinates, weather stays unavailable.
- **Crop Plan** supports tomato and onion, a single active cycle per plot and archived cycles. Days start at 1 on the actual sowing or transplant date in India. Growers confirm stages. The scouting prompts reference TNAU's [tomato](https://www.agritech.tnau.ac.in/crop_protection/tomato/tomato_1.html) and [onion](https://agritech.tnau.ac.in/crop_protection/onion/onion_1.html) field signs. Local agronomist review is pending. No treatment rates or automatic watering are prescribed.
- **Water delivery** needs a measured flow signal. The optional pulse input is disabled by default. No physical watering result has been verified. See the [hardware checklist](hardware/README.md#trilight-flow-check).
- **Model** training files are absent. The external predictor stays disabled until its URL and input units are confirmed. Numeric inputs come from one compatible plot test or one fresh verified probe. The model never supplies a pump action.

## Checks and rollout

```sh
python -m pytest backend/tests -q
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The browser suite uses a temporary database, fake credentials and loopback servers on ports 5174 and 8001. For a separate empty PostgreSQL test database set `TRILIGHT_TEST_URL` and run `python -m pytest backend/tests/test_pilot.py -q`, then `python -m backend.tests.load`. Both use disposable schemas. The load script schedules 100 synthetic nodes every two seconds for six rounds through ASGI. It excludes field networking, browser traffic and prolonged load.

See [operations and recovery](backend/README.md) for isolation, backup and handover. Keep local, staging and pilot credentials separate. Budget for the measured storage, traffic and uptime before choosing a free host. No hosting or deployment is configured.

### Before a grower pilot

- Use the [bench record](PILOT.md) to capture measured behaviour, installation issues and repeatability. Compile both stock and flow-equipped firmware. Validate the chosen sensor, flow calibration, relay polarity, disconnect behaviour and physical Stop independently.
- Review the crop content and rule thresholds with local growers and an agronomist. Ask growers to find the affected area unaided. Record success, time and confusing wording before expanding crops or languages.
- Restore a backup to separate staging and repeat permission tests. Configure HTTPS, secure cookies, login throttling, monitoring and retention before internet access. Run a sustained load test with realistic network delays and concurrent viewers.
- Begin with one supervised site, then a small grower group. Expand only after reviewing incident logs and meeting the TRR evidence gates. No TRL or grant approval is implied.

[Phone screenshot from the simulated installer account](docs/phone.png)
