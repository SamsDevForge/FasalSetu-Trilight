import { useFarmData } from '../context/FarmDataContext';
import { health, assistantReply } from '../lib/field';
export default function SystemStatus({ compact = false }) {
  const { nodes, offline, weather } = useFarmData();
  const result = health(
    nodes,
    !offline,
    weather === null ? null : !!weather.days,
    Boolean(assistantReply('check', [], null)),
  );
  return (
    <section className="panel stack">
      {!compact && <h1>Whole farm checks</h1>}
      <div className="columns">
        <div>
          <h3>Farm Health</h3>
          <strong className="score">
            {result.farm == null ? 'No score' : result.farm + '%'}
          </strong>
          <p>
            {result.total
              ? result.passed +
                ' of ' +
                result.total +
                ' fresh, verified moisture readings at or above the 35% pilot threshold.'
              : 'Waiting for fresh moisture readings from verified nodes.'}
          </p>
          <small>
            Moisture screen only. Missing measurements and nutrients are
            excluded.
          </small>
        </div>
        <div>
          <h3>System Health</h3>
          <strong className="score">{result.system}%</strong>
          {result.checks.map(([name, ok]) => (
            <div key={name} className="between">
              <small>{name}</small>
              <small className={ok ? 'good' : 'warn'}>
                {ok == null ? 'Unchecked' : ok ? 'OK' : 'Check'}
              </small>
            </div>
          ))}
          <small>Share of checks passing. Assistant runs on local rules.</small>
        </div>
      </div>
    </section>
  );
}
