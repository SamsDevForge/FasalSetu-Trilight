import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  MapPin,
  ChevronRight,
  Droplets,
  Radio,
  TriangleAlert,
  Sprout,
  CheckCircle2,
} from 'lucide-react';
import { useFarmData } from '../context/FarmDataContext';
import { request, when } from '../lib/api';
import DigitalFarmTwin from '../components/DigitalFarmTwin';
import RemoteIrrigation from '../components/RemoteIrrigation';
import SystemStatus from './SystemStatus';

const units = {
  moisture: ['Soil moisture', '%'],
  soil_temperature: ['Soil temperature', ' °C'],
  ph: ['Soil pH', ''],
  nitrogen: ['Nitrogen', ''],
  phosphorus: ['Phosphorus', ''],
  potassium: ['Potassium', ''],
  air_temperature: ['Air temperature', ' °C'],
  humidity: ['Humidity', '%'],
  pressure: ['Pressure', ' hPa'],
  flow_lpm: ['Flow', ' L/min'],
};
function Details({ n }) {
  const { live, setNode } = useFarmData();
  const [rows, save] = useState(null);
  const panel = useRef(null);
  useEffect(() => {
    panel.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  const d = n.latest;
  return (
    <section ref={panel} className="panel stack focus-node">
      <div className="between">
        <h2>{n.location}</h2>
        <button onClick={() => setNode('')}>Close</button>
      </div>
      <p className={n.fresh ? 'good' : 'warn'}>
        {n.state}
        {d ? ' · ' + when(n.received) + ' IST' : ''}
      </p>
      {n.findings.length > 0 && (
        <div className="notice">
          <strong>Rule-based checks</strong>
          {n.findings.map((item) => (
            <p key={item}>{item}</p>
          ))}
        </div>
      )}
      {n.kind === 'controller' && <RemoteIrrigation node={n} />}
      {d && (
        <>
          <h3>{n.fresh ? 'Sensor readings' : 'Last known values · old'}</h3>
          <dl className="facts">
            {Object.entries(units).map(([key, [name, unit]]) => (
              <div key={key}>
                <dt>{name}</dt>
                <dd>{d[key] == null ? 'Not measured' : d[key] + unit}</dd>
              </div>
            ))}
            <dt>Rain sensor</dt>
            <dd>
              {d.rain_detected == null
                ? 'Not measured'
                : d.rain_detected
                  ? 'Rain detected'
                  : 'Clear'}
            </dd>
          </dl>
          <small>
            N, P and K are separate probe readings. Verify units with the
            installer.
          </small>
        </>
      )}
      <details
        onToggle={async (e) => {
          if (e.currentTarget.open)
            try {
              save(await request('/nodes/' + n.id + '/history'));
            } catch {
              save([]);
            }
        }}
      >
        <summary>Device details and history</summary>
        <p>
          Serial {n.serial} · {n.kind}
        </p>
        {d && <pre>{JSON.stringify(d, null, 2)}</pre>}
        <h3>Soil moisture history</h3>
        <small>Every 5 minutes and on changes · IST</small>
        {rows?.map((r, i) => (
          <div key={r.received}>
            <p>
              {when(r.received)} ·{' '}
              {r.reading.moisture == null
                ? 'Not measured'
                : r.reading.moisture + '%'}
            </p>
            {r.reading.moisture != null && (
              <meter min="0" max="100" value={r.reading.moisture} />
            )}
            {rows[i + 1] &&
              r.received - rows[i + 1].received > live.sample + live.stale && (
                <p className="warn">Reporting gap</p>
              )}
          </div>
        ))}
        {rows && !rows.length && <p>No history available</p>}
      </details>
    </section>
  );
}
export default function Home() {
  const {
    nodes,
    areas,
    area,
    chooseArea,
    farm,
    latest,
    selected,
    setNode,
    records,
  } = useFarmData();
  const groups = areas
    .map((a) => ({
      ...a,
      devices: nodes.filter((n) => n.plot === a.id),
      issues: nodes.filter((n) => n.plot === a.id && n.findings.length),
    }))
    .sort((a, b) => b.issues.length - a.issues.length);
  const alerts = groups.filter((a) => a.issues.length);
  const current = groups.find((a) => a.id === area);
  const crop = records?.cycles.find((c) => c.active && c.plot === area);
  const Status = alerts.length
    ? TriangleAlert
    : nodes.length
      ? CheckCircle2
      : Sprout;
  return (
    <>
      <div className="between wrap">
        <div>
          <div className="eyebrow line">
            <MapPin size={15} />
            {farm.locality} · Farm overview
          </div>
          <h1>{farm.name}</h1>
        </div>
        <Link to="/crop" className="action">
          <Sprout size={18} /> Crop Plan
        </Link>
      </div>
      <section className={'bulletin ' + (alerts.length ? 'attention' : '')}>
        <Status size={25} />
        <div>
          <h2>
            {alerts.length
              ? 'Check ' + alerts.map((a) => a.name).join(' · ')
              : nodes.length
                ? 'No current rule warnings'
                : 'No devices installed'}
          </h2>
          {alerts.length ? (
            alerts.map((a) => (
              <button key={a.id} onClick={() => chooseArea(a.id)}>
                <b>
                  {a.name} · {a.issues[0].location}
                </b>{' '}
                — {a.issues[0].findings[0]}
                {a.issues.length > 1
                  ? ' + ' + (a.issues.length - 1) + ' more'
                  : ''}
              </button>
            ))
          ) : (
            <p>
              {nodes.length
                ? 'Walk the plots to confirm field conditions.'
                : 'You can still save soil tests and track a planting.'}
            </p>
          )}
        </div>
      </section>
      <label className="area">
        Choose an area
        <select value={area} onChange={(e) => chooseArea(e.target.value)}>
          <option value="">Whole farm · {areas.length} areas</option>
          {groups.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ·{' '}
              {a.issues.length
                ? a.issues.length + ' to check'
                : a.devices.length
                  ? a.devices.length + ' reporting'
                  : 'No devices'}
            </option>
          ))}
        </select>
      </label>
      <div className="split">
        <div className="stack">
          {selected && <Details key={selected.id} n={selected} />}
          <section className="stack panel">
            <div className="between">
              <h2>{current?.name || 'Your areas'}</h2>
              {current && (
                <button onClick={() => chooseArea('')}>All areas</button>
              )}
            </div>
            {current ? (
              <>
                <p>
                  {current.location}
                  {crop ? ' · ' + crop.crop : ''}
                </p>
                {!current.devices.length && <p>No devices installed here.</p>}
                {[...current.devices]
                  .sort((a, b) => b.findings.length - a.findings.length)
                  .map((n) => (
                    <button
                      key={n.id}
                      className={
                        'row ' + (selected?.id === n.id ? 'chosen' : '')
                      }
                      onClick={() => setNode(n.id)}
                    >
                      {n.kind === 'controller' ? <Droplets /> : <Radio />}
                      <span>
                        <b>{n.location}</b> · {n.kind}
                        <small className={n.findings.length ? 'warn' : 'good'}>
                          {n.state} {n.received ? '· ' + when(n.received) : ''}
                        </small>
                        {n.latest && (
                          <small>
                            {!n.fresh ? 'Last known · ' : ''}
                            {n.latest.moisture == null
                              ? 'Moisture not measured'
                              : n.latest.moisture + '% soil moisture'}
                          </small>
                        )}
                        {n.findings.length > 0 && (
                          <small className="warn">{n.findings[0]}</small>
                        )}
                      </span>
                      <ChevronRight />
                    </button>
                  ))}
              </>
            ) : (
              groups.map((a) => (
                <button
                  key={a.id}
                  className="row"
                  onClick={() => chooseArea(a.id)}
                >
                  <MapPin />
                  <span>
                    <b>{a.name}</b>
                    <small>{a.location}</small>
                    <small className={a.issues.length ? 'warn' : ''}>
                      {a.devices.length
                        ? a.devices.filter((n) => n.fresh).length +
                          ' of ' +
                          a.devices.length +
                          ' reporting'
                        : 'No devices'}
                      {a.issues.length
                        ? ' · ' + a.issues.length + ' to check'
                        : ''}
                    </small>
                  </span>
                  <ChevronRight />
                </button>
              ))
            )}
            {!groups.length && <p>Ask the installer to map your plots.</p>}
          </section>
        </div>
        <div className="stack">
          <section className="panel stack twin">
            <div className="between">
              <h2>Farm view</h2>
              <small>{latest ? selected.location : 'Illustration'}</small>
            </div>
            <DigitalFarmTwin
              latest={latest}
              insights={crop ? { crop_health: { crop: crop.crop } } : null}
              connected={!!latest}
            />
            <small>
              {latest
                ? 'Showing one node · water animation requires measured flow.'
                : 'Choose a reporting node to see its measurements here.'}
            </small>
          </section>
          <SystemStatus compact />
        </div>
      </div>
    </>
  );
}
