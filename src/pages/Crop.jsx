import { useState } from 'react';
import { useFarmData } from '../context/FarmDataContext';
import { when } from '../lib/api';
import { CROP_LABELS } from '../lib/farmUtils';
import Weather from './Weather';

const guide = {
  Tomato: {
    Establishment: [
      'Mark any wilted or missing plants.',
      'A count now gives you a baseline for the next walk.',
    ],
    'Leaf growth': [
      'Look at tender leaves for chewing.',
      'Early feeding marks are easier to compare if you record the row.',
    ],
    Flowering: [
      'Mark where the first flower clusters appear.',
      'Revisit these plants to check fruit set.',
    ],
    Fruiting: [
      'Look for round holes in tomatoes.',
      'This can be a sign of fruit borer. Record the damage for local advice.',
    ],
    Harvest: [
      'Record damaged and sound fruit separately.',
      'Compare losses across pickings.',
    ],
  },
  Onion: {
    Establishment: [
      'Mark gaps in the onion rows.',
      'Check the same spots for new growth on the next walk.',
    ],
    'Leaf growth': [
      'Look for silvery patches or drying tips.',
      'These can occur with thrips. Record which rows need inspection.',
    ],
    'Bulb growth': [
      'Compare bulb swelling along each row.',
      'Mark uneven patches so you can follow up in the same place.',
    ],
    Maturity: [
      'Record where tops have fallen over.',
      'This helps compare maturity across the plot.',
    ],
    Harvest: [
      'Record damaged and intact bulbs separately.',
      'Track losses by harvest date.',
    ],
  },
};
function DailyCheck({ path, task, label, today, done }) {
  const { post, write } = useFarmData();
  const [checked, setChecked] = useState(done);
  const [saving, setSaving] = useState(false);
  async function toggle(e) {
    const value = e.target.checked;
    setChecked(value);
    setSaving(true);
    if (!(await post(path + '/tasks', { task, date: today, done: value })))
      setChecked(done);
    setSaving(false);
  }
  return (
    <label className="line check">
      <input
        type="checkbox"
        checked={checked}
        disabled={!write || saving}
        onChange={toggle}
      />
      {label}
      {saving && <small>Saving…</small>}
    </label>
  );
}
function DayPlan({ cycle: c, today }) {
  const { post, write } = useFarmData();
  const [check, why] = guide[c.crop][c.stage] || [
    'Confirm the stage you see in the field.',
    'Age alone cannot confirm how far the crop has grown.',
  ];
  const next = c.stages[c.stages.indexOf(c.stage) + 1];
  const path = '/cycles/' + c.id;
  function record(kind, note, date = today) {
    return post(path + '/log', { kind, note, date });
  }
  return (
    <section className="panel stack">
      <span className="eyebrow">
        Day {1 + (Date.parse(today) - Date.parse(c.planted)) / 86400000} ·{' '}
        {c.method} {c.planted}
      </span>
      <h2>
        {c.crop} {c.variety} · {c.stage || 'Stage unconfirmed'}
      </h2>
      {write && (
        <form
          className="line wrap"
          onSubmit={(e) => {
            e.preventDefault();
            record('Stage', e.currentTarget.elements.stage.value);
          }}
        >
          <select
            name="stage"
            aria-label="Growth stage"
            defaultValue={c.stage || ''}
            required
          >
            <option value="">What stage do you see?</option>
            {c.stages.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <button>Confirm stage</button>
        </form>
      )}
      <div className="notice">
        <strong>Today · {check}</strong>
        <p>{why}</p>
      </div>
      <p>
        <b>Next · </b>
        {next
          ? next + ' — ' + guide[c.crop][next][0]
          : 'Finish the cycle after the final harvest.'}
      </p>
      <small>
        Scouting prompts · local review pending. See{' '}
        <a
          href={
            'https://agritech.tnau.ac.in/crop_protection/' +
            c.crop.toLowerCase() +
            '/' +
            c.crop.toLowerCase() +
            '_1.html'
          }
        >
          TNAU field signs
        </a>
        . Confirm concerns with a local adviser.
      </small>
      <h3>Daily checklist · {today}</h3>
      {Object.entries({
        Walk: 'Walk the plot and check wet and dry spots',
        [c.stage || 'Confirm']: check,
        Record: 'Write down what changed',
      }).map(([task, label]) => (
        <DailyCheck
          key={today + task + c.done.includes(task)}
          task={task}
          label={label}
          path={path}
          today={today}
          done={c.done.includes(task)}
        />
      ))}
      <h3>Field log · grower observations</h3>
      {write && (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = e.currentTarget;
            const { kind, note, date } = Object.fromEntries(new FormData(f));
            if (await record(kind, note, date)) f.reset();
          }}
        >
          <div className="columns">
            <label>
              Activity
              <select name="kind">
                {['Scouting', 'Rain', 'Irrigation', 'Harvest'].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              Observation date
              <input
                required
                type="date"
                name="date"
                defaultValue={today}
                min={c.planted}
                max={today}
              />
            </label>
          </div>
          <label>
            What did you see or do?
            <textarea name="note" required maxLength="500" />
          </label>
          <button>Add to log</button>
        </form>
      )}
      <Log cycle={c} />
      {write && (
        <button
          onClick={() =>
            window.confirm('Finish this crop cycle and keep its records?') &&
            record('Finish', 'Cycle closed')
          }
        >
          Finish cycle
        </button>
      )}
    </section>
  );
}
function Log({ cycle }) {
  return cycle.log.map((l) => (
    <div className="entry" key={l.id}>
      <small>
        {l.date} · {l.kind}
      </small>
      <p>{l.note}</p>
    </div>
  ));
}
function Result({ name }) {
  const [type, set] = useState('');
  return (
    <div className="line wrap">
      <label>
        {name === 'ph' ? 'pH' : name}
        <select value={type} onChange={(e) => set(e.target.value)} name={name}>
          <option value="">Not measured</option>
          {['low', 'medium', 'high', 'numeric'].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      {type === 'numeric' && (
        <>
          <label>
            Value
            <input
              type="number"
              name={name + 'Value'}
              min="0"
              max={name === 'ph' ? 14 : undefined}
              required
              step="any"
            />
          </label>
          <label>
            Unit
            <input
              name={name + 'Unit'}
              readOnly={name === 'ph'}
              defaultValue={name === 'ph' ? 'pH' : ''}
              required
              placeholder="As reported"
            />
          </label>
        </>
      )}
    </div>
  );
}
function SoilTests({ plot, tests, today }) {
  const { post, write } = useFarmData();
  const [revision, reset] = useState(0);
  const fields = ['N', 'P', 'K', 'ph'];
  async function save(e) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));
    const results = {};
    for (const k of fields)
      if (values[k])
        results[k] =
          values[k] === 'numeric'
            ? { value: Number(values[k + 'Value']), unit: values[k + 'Unit'] }
            : { value: values[k] };
    if (
      await post('/plots/' + plot + '/tests', {
        date: values.date,
        method: values.method,
        results,
      })
    )
      reset((r) => r + 1);
  }
  return (
    <section className="panel stack">
      <h2>Soil tests</h2>
      {write && (
        <details>
          <summary>Record a soil test</summary>
          <form key={revision} onSubmit={save} className="stack">
            <div className="columns">
              <label>
                Test date
                <input
                  required
                  name="date"
                  type="date"
                  defaultValue={today}
                  max={today}
                />
              </label>
              <label>
                Method
                <select name="method">
                  <option>Strip</option>
                  <option>Kit</option>
                  <option>Lab</option>
                </select>
              </label>
            </div>
            <small>
              Use the category or number on your test. Leave missing results
              blank.
            </small>
            {fields.map((k) => (
              <Result key={k} name={k} />
            ))}
            <button className="primary">Save test</button>
          </form>
        </details>
      )}
      {!tests.length && <p>No soil test recorded here.</p>}
      {tests.map((t) => (
        <div className="entry" key={t.id}>
          <small>
            {t.date} · {t.method}
          </small>
          <p>
            {fields
              .map(
                (k) =>
                  k +
                  ' ' +
                  (t.results[k]
                    ? t.results[k].value + ' ' + (t.results[k].unit || '')
                    : '—'),
              )
              .join(' · ')}
          </p>
        </div>
      ))}
    </section>
  );
}
function Model({ plot, tests, devices }) {
  const { records, post } = useFarmData();
  const [result, set] = useState(null);
  const sources = [
    ...tests
      .filter((t) =>
        ['N', 'P', 'K', 'ph'].every(
          (k) => typeof t.results[k]?.value === 'number',
        ),
      )
      .map((t) => ({
        source: 'test',
        id: t.id,
        label:
          t.method +
          ' · ' +
          t.date +
          ' · ' +
          t.results.N.value +
          ' ' +
          t.results.N.unit,
      })),
    ...devices
      .filter(
        (n) =>
          n.fresh &&
          n.verified &&
          ['nitrogen', 'phosphorus', 'potassium', 'ph'].every(
            (k) => n.latest[k] != null,
          ),
      )
      .map((n) => ({ source: 'node', id: n.id, label: n.location })),
  ];
  return (
    <section className="panel stack">
      <h3>Optional crop recommendation</h3>
      {!records.model ? (
        <p>Model unavailable. You can still record a crop.</p>
      ) : sources.length ? (
        <form
          className="stack"
          onChange={() => set(null)}
          onSubmit={async (e) => {
            e.preventDefault();
            set(null);
            const { id, month } = Object.fromEntries(
              new FormData(e.currentTarget),
            );
            const source = sources.find((s) => s.id === id);
            if (!source) return;
            const r = await post('/plots/' + plot + '/predict', {
              source: source.source,
              id,
              month: Number(month),
            });
            if (r)
              set({
                text: CROP_LABELS[r.prediction] ?? r.prediction,
                label: source.label,
              });
          }}
        >
          <label>
            Numeric source
            <select name="id">
              {sources.map((s) => (
                <option value={s.id} key={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Planting month
            <input
              name="month"
              required
              min="1"
              max="12"
              type="number"
              defaultValue={Number(records.today.slice(5, 7))}
            />
          </label>
          <button>Run crop model</button>
          {result && (
            <p>
              Last model result · {result.label} · {result.text}
            </p>
          )}
        </form>
      ) : (
        <p>Needs numeric N, P, K and pH from one compatible source.</p>
      )}
    </section>
  );
}
export default function Crop() {
  const { areas, area, chooseArea, records, post, write, nodes } =
    useFarmData();
  const plot = area || areas[0]?.id;
  if (!plot) return <p>Ask staff to map a plot to start your plan.</p>;
  if (!records) return <p>Opening crop records…</p>;
  const { today } = records;
  const cycles = records.cycles.filter((c) => c.plot === plot);
  const active = cycles.find((c) => c.active);
  const tests = records.tests.filter((t) => t.plot === plot);
  const devices = nodes.filter((n) => n.plot === plot);
  return (
    <>
      <h1>Crop Plan</h1>
      <label className="area">
        Plot
        <select value={plot} onChange={(e) => chooseArea(e.target.value)}>
          {areas.map((a) => (
            <option value={a.id} key={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      <div className="split" key={plot}>
        <div className="stack">
          {active ? (
            <DayPlan cycle={active} today={today} />
          ) : write ? (
            <form
              className="panel stack"
              onSubmit={(e) => {
                e.preventDefault();
                post(
                  '/plots/' + plot + '/cycles',
                  Object.fromEntries(new FormData(e.currentTarget)),
                );
              }}
            >
              <h2>What have you planted?</h2>
              <p>A soil test and sensors are optional.</p>
              <label>
                Crop
                <select name="crop">
                  <option>Tomato</option>
                  <option>Onion</option>
                </select>
              </label>
              <label>
                Variety (optional)
                <input name="variety" />
              </label>
              <div className="columns">
                <label>
                  Method
                  <select name="method">
                    <option>Sown</option>
                    <option>Transplanted</option>
                  </select>
                </label>
                <label>
                  Actual planting date
                  <input name="planted" type="date" required max={today} />
                </label>
              </div>
              <button className="primary">Save planting</button>
            </form>
          ) : (
            <p>No active planting here.</p>
          )}
          {cycles
            .filter((c) => !c.active)
            .map((c) => (
              <details key={c.id} className="panel">
                <summary>
                  {c.crop} {c.variety} · {c.planted} · archived
                </summary>
                <Log cycle={c} />
              </details>
            ))}
          <SoilTests plot={plot} tests={tests} today={today} />
        </div>
        <div className="stack">
          <Weather compact />
          <section className="panel stack">
            <h3>Fresh sensors · this plot</h3>
            {devices.some((n) => n.verified && n.fresh) ? (
              devices
                .filter((n) => n.fresh && n.verified)
                .map((n) => (
                  <p key={n.id}>
                    {n.location} ·{' '}
                    {n.latest.moisture == null
                      ? 'Moisture not measured'
                      : n.latest.moisture + '% moisture'}{' '}
                    · {when(n.received)}
                  </p>
                ))
            ) : (
              <p>No fresh, verified readings.</p>
            )}
          </section>
          <Model plot={plot} tests={tests} devices={devices} />
        </div>
      </div>
    </>
  );
}
