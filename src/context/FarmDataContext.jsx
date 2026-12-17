/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useState } from 'react';
import { request } from '../lib/api';
import { assess } from '../lib/field';
const Context = createContext(null);
export function useFarmData() {
  return useContext(Context);
}

export function FarmDataProvider({ children }) {
  const [user, setUser] = useState();
  const [farmId, setFarm] = useState('');
  const [error, setError] = useState('');
  const [version, update] = useState(0);
  const farm = user?.farms.find((f) => f.id === farmId) || user?.farms[0];
  const id = farm?.id;
  const [snapshot, setSnapshot] = useState(null);
  const [records, setRecords] = useState(null);
  const [weather, setWeather] = useState(null);
  const [tick, setTick] = useState(() => Date.now());
  const [offline, setOffline] = useState(false);
  const [area, setArea] = useState('');
  const [node, setNode] = useState('');
  function reset() {
    setUser(null);
    setSnapshot(null);
    setRecords(null);
    setWeather(null);
    setArea('');
    setNode('');
    setFarm('');
  }
  async function identify() {
    try {
      setUser(await request('/me'));
      setError('');
    } catch (e) {
      if (e.status !== 401) setError(e.message);
      reset();
    }
  }
  useEffect(() => {
    let active = true;
    request('/me')
      .then((data) => {
        if (active) setUser(data);
      })
      .catch((e) => {
        if (!active) return;
        if (e.status !== 401) setError(e.message);
        setUser(null);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!id) return;
    let stopped = false,
      timer,
      attempts = 0,
      busy = false;
    const controller = new AbortController();
    const read = async () => {
      if (busy || stopped) return;
      clearTimeout(timer);
      if (document.hidden) {
        timer = setTimeout(read, 60000);
        return;
      }
      busy = true;
      try {
        const start = Date.now();
        const data = await request(
          '/farms/' + id + '/live',
          null,
          AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        );
        if (stopped) return;
        setSnapshot({ ...data, id, start });
        setTick(Date.now());
        setOffline(false);
        attempts = 0;
      } catch (e) {
        if (stopped) return;
        if ([401, 403, 404].includes(e.status)) {
          reset();
          return;
        }
        setOffline(true);
        attempts++;
      } finally {
        busy = false;
        if (!stopped)
          timer = setTimeout(read, Math.min(60000, 5000 * 2 ** attempts));
      }
    };
    void read();
    document.addEventListener('visibilitychange', read);
    return () => {
      stopped = true;
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', read);
    };
  }, [id, version]);
  const live = snapshot?.id === id ? snapshot : null;
  const day = live?.today;
  useEffect(() => {
    if (!id || !day) return;
    let stop = false;
    async function refresh() {
      if (document.hidden) return;
      try {
        const r = await request('/farms/' + id + '/records');
        if (!stop) setRecords({ ...r, id });
      } catch (e) {
        if (!stop) setError(e.message);
      }
    }
    void refresh();
    const timer = setInterval(refresh, 60000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [id, version, day]);
  useEffect(() => {
    if (!id) return;
    let stop = false;
    async function forecast() {
      if (document.hidden) return;
      const w = await request('/farms/' + id + '/weather').catch(() => ({
        message: 'Forecast unavailable',
      }));
      if (!stop) setWeather({ ...w, id });
    }
    void forecast();
    const timer = setInterval(forecast, 900000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [id]);
  useEffect(() => {
    const timer = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  async function post(path, body = {}) {
    setError('');
    try {
      const r = await request(path, body);
      if (path === '/login' || path.startsWith('/install/farms'))
        await identify();
      if (path === '/logout') reset();
      update((v) => v + 1);
      return r;
    } catch (e) {
      setError(e.message);
      if (e.status === 401) reset();
      return null;
    }
  }
  const now = live
    ? live.now + Math.max(0, tick - live.start) / 1000
    : tick / 1000;
  const areas = live?.areas || [];
  const nodes = live?.nodes.map((n) => assess(n, now, live.stale)) || [];
  const selected = nodes.find(
    (n) => n.id === node && (!area || area === n.plot),
  );
  const latest =
    selected?.fresh && selected.verified
      ? {
          ...selected.latest,
          available: true,
          source: 'hardware',
          timestamp: new Date(selected.received * 1000).toISOString(),
        }
      : null;
  const local =
    weather?.id === id && weather && (!weather.at || now - weather.at < 1800)
      ? weather
      : null;
  return (
    <Context.Provider
      value={{
        user,
        farm,
        chooseFarm: (f) => {
          setFarm(f);
          setArea('');
          setNode('');
          setError('');
        },
        now,
        live,
        areas,
        nodes,
        selected,
        latest,
        weather: local,
        summary: {},
        records: records?.id === id ? records : null,
        offline,
        error,
        setError,
        area,
        chooseArea: (a) => {
          setArea(a);
          setNode('');
        },
        setNode,
        post,
        version,
        write: farm?.role !== 'viewer',
      }}
    >
      {children}
    </Context.Provider>
  );
}
