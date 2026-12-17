import { useFarmData } from '../context/FarmDataContext';
import { when } from '../lib/api';
export default function RemoteIrrigation({ node: n }) {
  const { post, now, write, offline } = useFarmData();
  const c = n.command,
    d = n.latest;
  const expired = c?.cancelled || (c?.expires && now >= c.expires);
  const known = n.fresh && d;
  const send = (mode) => {
    if (
      mode === 'off' ||
      window.confirm(
        'Send ' +
          (mode === 'auto' ? 'automatic mode' : 'a 60 second start') +
          ' to ' +
          n.location +
          '? Check the pump on site.',
      )
    )
      post('/nodes/' + n.id + '/command', { mode, duration_seconds: 60 });
  };
  const blocked =
    offline ||
    !known ||
    !n.verified ||
    d.moisture == null ||
    d.rain_detected !== false;
  return (
    <section className="stack">
      <h3>Irrigation · {n.location}</h3>
      <dl className="facts">
        <dt>Command</dt>
        <dd>
          {c
            ? { off: 'Stop', auto: 'Auto', remote_on: 'Start' }[c.mode] +
              ' · ' +
              (expired ? 'Ended' : c.sent ? 'Sent ' + when(c.sent) : 'Queued')
            : 'None'}
        </dd>
        <dt>Device acknowledgement</dt>
        <dd>
          {c?.acknowledged ? when(c.acknowledged) : c ? 'Unconfirmed' : '—'}
        </dd>
        <dt>Relay output</dt>
        <dd>
          {known && d.irrigation_active != null
            ? d.irrigation_active
              ? 'On'
              : 'Off'
            : 'Unknown'}
        </dd>
        <dt>Measured flow</dt>
        <dd>
          {known && d.flow_lpm != null ? d.flow_lpm + ' L/min' : 'Unverified'}
        </dd>
      </dl>
      {c?.mode === 'off' &&
        (!known ||
          !c.acknowledged ||
          d.irrigation_active ||
          d.flow_lpm > 0) && (
          <strong className="warn">
            Stop unconfirmed. Check the pump on site.
          </strong>
        )}
      {write && (
        <div className="line wrap">
          <button className="stop" onClick={() => send('off')}>
            Send Stop
          </button>
          <button disabled={blocked} onClick={() => send('remote_on')}>
            Start 60 s
          </button>
          <button disabled={blocked} onClick={() => send('auto')}>
            Auto
          </button>
        </div>
      )}
      {blocked && (
        <small>
          Start needs verified placement, fresh moisture and a clear rain
          sensor.
        </small>
      )}
    </section>
  );
}
