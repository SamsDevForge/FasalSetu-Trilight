import { useState } from 'react';
import { useFarmData } from '../context/FarmDataContext';
import { assistantReply } from '../lib/field';
export default function ChatAssistant() {
  const { nodes, areas, weather } = useFarmData();
  const [q, ask] = useState('What should I check?');
  return (
    <section className="panel stack">
      <h1>Field assistant</h1>
      <p>Local rules · no diagnosis or pump controls</p>
      <div className="line wrap">
        {['What should I check?', 'Will it rain?', 'How do I record NPK?'].map(
          (s) => (
            <button
              className={q === s ? 'primary' : ''}
              key={s}
              onClick={() => ask(s)}
            >
              {s}
            </button>
          ),
        )}
      </div>
      <p style={{ whiteSpace: 'pre-line' }}>
        {assistantReply(
          q,
          nodes.map((n) => ({
            ...n,
            location:
              areas.find((a) => a.id === n.plot)?.name + ' · ' + n.location,
          })),
          weather,
        )}
      </p>
    </section>
  );
}
