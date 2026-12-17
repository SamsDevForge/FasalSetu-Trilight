# NIAT TRILIGHT · field evidence sheet

Copy once per unit and test session. Leave an unobserved result blank. Keep customer details and real credentials outside Git.

| Identification | Record |
| --- | --- |
| Site code, plot, date and operator | |
| Serial, board revision and firmware commit | |
| Sensor models, location and calibration record | |
| Enclosure, power and installation notes | |
| Independent emergency isolation checked by | |
| Flow reference, tolerance and measured pulses per litre | |

## Sense → Decide → Act

Record timestamps for every transition. Include the command ID, boot ID, sequence, rule and any interlock. Compare measured flow with a reference collection and record discrepancies. Never mark a Stop successful solely from the HTTP response.

| Trial | Inputs and expected rule | Queued / sent | Acknowledged | Relay state and time | Flow, volume and time | Observed result / evidence |
| --- | --- | --- | --- | --- | --- | --- |
| Timed start and expiry | | | | | | |
| Manual Stop while online | | | | | | |
| Disconnected Stop and reconnect | | | | | | |
| Reboot during timed start | | | | | | |
| Rain and missing moisture | | | | | | |
| Auto hysteresis and runtime limit | | | | | | |
| Meter disconnected / no pulses | | | | | | |
| Residual flow after Stop | | | | | | |

## Review gates

- **Build** — Attach the priced BOM, assembly SOP, QA checklist, calibration files and an independent second-unit build record.
- **Test** — Attach field logs, coverage gaps, latency and fault limits, corrective actions, retest results and backup-restore evidence. Record which plot a grower identified first without instructions, how long it took and any wrong turns.
- **Deploy** — Document supervised pilot consent, service ownership, support process, actual customer evidence and applicable certification review.

Record the next fortnightly self-review, mentor questions, owner, due date, TRR decision and outstanding evidence. A software smoke test alone does not establish field qualification.
