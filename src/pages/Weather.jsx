import { useFarmData } from '../context/FarmDataContext';
import { when } from '../lib/api';
export default function Weather({ compact = false }) {
  const { weather, farm } = useFarmData();
  return (
    <section className="panel stack">
      <h2>Local forecast · {farm.locality}</h2>
      {weather?.days ? (
        <>
          {weather.days.slice(0, compact ? 1 : 5).map((d) => (
            <div key={d.date} className="between wrap">
              <strong>{d.date}</strong>
              <span>
                {d.min ?? '—'} – {d.max ?? '—'} °C
              </span>
              <span>
                {d.rain == null
                  ? 'Rain chance unavailable'
                  : d.rain + '% chance of rain'}
              </span>
            </div>
          ))}
          <small>
            Forecast from <a href="https://open-meteo.com/">Open-Meteo</a> ·
            fetched {when(weather.at)} IST
          </small>
        </>
      ) : (
        <p>{weather?.message || 'Waiting for a current forecast'}</p>
      )}
    </section>
  );
}
