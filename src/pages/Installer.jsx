import { useState, useEffect } from 'react';
import { useFarmData } from '../context/FarmDataContext';
import { request, when } from '../lib/api';

function Action({
  path,
  children,
  label,
  after,
  confirmText,
  convert = (x) => x,
}) {
  const { post } = useFarmData();
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (confirmText && !window.confirm(confirmText)) return;
    const form = e.currentTarget;
    setBusy(true);
    const data = await post(
      '/install/' + path,
      convert(Object.fromEntries(new FormData(form))),
    );
    setBusy(false);
    if (data) {
      form.reset();
      after?.(data);
    }
  }
  return (
    <form onSubmit={submit} className="stack">
      {children}
      <button disabled={busy} className="primary">
        {label}
      </button>
    </form>
  );
}

function Text({ name, label }) {
  return (
    <label>
      {label}
      <input name={name} maxLength="96" required />
    </label>
  );
}

export default function Installer() {
  const { farm, areas, nodes, version, chooseFarm, setError } = useFarmData();
  const [secret, reveal] = useState(null);
  const [log, setLog] = useState(null);
  const id = farm?.id;
  useEffect(() => {
    if (!id) return;
    let ignore = false;
    request('/install/' + id + '/log')
      .then((data) => {
        if (!ignore) setLog(data);
      })
      .catch((e) => setError(e.message));
    return () => {
      ignore = true;
    };
  }, [id, version, setError]);
  return (
    <>
      <div>
        <span className="eyebrow">Staff only · installation</span>
        <h1>{farm?.name || 'Set up a farm'}</h1>
      </div>
      <details className="panel" open={!farm}>
        <summary>1 · Create a farm</summary>
        <Action
          path="farms"
          label="Create farm"
          after={(r) => chooseFarm(r.id)}
          convert={(x) => ({ ...x, lat: x.lat || null, lon: x.lon || null })}
        >
          <Text name="name" label="Farm name" />
          <Text name="locality" label="Village or town" />
          <small>
            Optional locality centre for Open-Meteo. Use the nearest town for
            privacy.
          </small>
          <div className="columns">
            <label>
              Latitude
              <input type="number" step="any" name="lat" />
            </label>
            <label>
              Longitude
              <input type="number" step="any" name="lon" />
            </label>
          </div>
        </Action>
      </details>
      {secret && (
        <section className="panel stack notice secret" role="status">
          <b>
            {secret.key
              ? 'Device ID ' + secret.device_id + ' · device key'
              : 'Single-use handover code · expires in 24 hours'}
          </b>
          <code>{secret.key || secret.invite}</code>
          <p>
            {secret.key
              ? 'Store this key on the device. Only staff should see it.'
              : 'Give this code privately to the grower to use on the sign-in screen.'}{' '}
            Shown once.
          </p>
          <button onClick={() => reveal(null)}>I have saved it</button>
        </section>
      )}
      {id && (
        <>
          <div className="columns">
            <section className="panel stack">
              <h2>2 · Map the areas</h2>
              {areas.map((p) => (
                <p key={p.id}>
                  <b>{p.name}</b> · {p.location}
                </p>
              ))}
              <Action path={id + '/plots'} label="Add area">
                <Text name="name" label="Area name" />
                <Text name="location" label="Landmark or boundaries" />
              </Action>
            </section>
            <section className="panel stack">
              <h2>3 · Assign equipment</h2>
              {areas.length ? (
                <Action
                  path="nodes"
                  label="Issue device key"
                  after={reveal}
                  convert={(x) => ({ ...x, replaces: x.replaces || null })}
                >
                  <label>
                    New or replacement
                    <select name="replaces">
                      <option value="">New device</option>
                      {nodes.map((n) => (
                        <option key={n.id} value={n.id}>
                          Retire {n.serial} and replace or move
                        </option>
                      ))}
                    </select>
                  </label>
                  <small>
                    To move a unit, reuse its serial. The old key is revoked and
                    history stays here. Isolate pumps locally before moving
                    them.
                  </small>
                  <label>
                    Assign to
                    <select name="plot">
                      {areas.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Type
                    <select name="kind">
                      <option value="sensor">Sensor</option>
                      <option value="controller">Irrigation controller</option>
                    </select>
                  </label>
                  <Text name="serial" label="Physical serial" />
                  <Text name="location" label="Placement name" />
                  <Text name="note" label="Installation note" />
                </Action>
              ) : (
                <p>Map an area to begin.</p>
              )}
            </section>
          </div>
          <section className="panel stack">
            <h2>4 · Check placement and readings</h2>
            {nodes.map((n) => (
              <div className="stack inset" key={n.id}>
                <b>
                  {areas.find((a) => a.id === n.plot)?.name} · {n.location} ·{' '}
                  {n.serial}
                </b>
                <p className={n.fresh ? 'good' : 'warn'}>
                  {n.state} · {when(n.received)} ·{' '}
                  {n.verified ? 'Placement verified' : 'Needs verification'}
                </p>
                <details>
                  <summary>Latest packet</summary>
                  <pre>{JSON.stringify(n.latest, null, 2)}</pre>
                </details>
                <div className="columns">
                  {!n.verified && n.fresh && (
                    <Action
                      path={'nodes/' + n.id + '/verify'}
                      label="Confirm placement and packet"
                    >
                      <Text name="note" label="On-site check" />
                    </Action>
                  )}
                  <details>
                    <summary>Remove equipment</summary>
                    <Action
                      path={'nodes/' + n.id + '/revoke'}
                      confirmText="Is the unit isolated on site? This revokes its key."
                      label="Revoke device key"
                    >
                      <Text name="note" label="Reason" />
                    </Action>
                  </details>
                </div>
              </div>
            ))}
            {!nodes.length && <p>No devices assigned.</p>}
          </section>
          <div className="columns">
            <section className="panel stack">
              <h2>5 · Hand over access</h2>
              <Action
                path={id + '/invite'}
                label="Create handover code"
                after={reveal}
              >
                <label>
                  Permission
                  <select name="role">
                    <option value="grower">
                      Grower · records and pump controls
                    </option>
                    <option value="viewer">View only</option>
                  </select>
                </label>
                {!nodes.length && (
                  <label className="line">
                    <input
                      type="checkbox"
                      name="records_only"
                      required
                      value="true"
                    />
                    This farm has no hardware yet
                  </label>
                )}
              </Action>
              {log?.members.map((m) => (
                <div className="between" key={m.id}>
                  {m.name} · {m.role}
                  <Action
                    path={'members/' + m.id + '/remove'}
                    label="Remove access"
                    confirmText="Remove this membership?"
                  />
                </div>
              ))}
            </section>
            <section className="panel stack">
              <h2>Installation log</h2>
              <Action path={id + '/notes'} label="Add note">
                <Text name="note" label="Field note" />
              </Action>
              {log?.log.map((e) => (
                <div key={e.id}>
                  <small>
                    {when(e.at)} · {e.actor}
                  </small>
                  <p>{e.note}</p>
                </div>
              ))}
            </section>
          </div>
        </>
      )}
    </>
  );
}
