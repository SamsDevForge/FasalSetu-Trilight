export async function request(path, body, signal) {
  const response = await fetch('/api' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'X-FarmSense': '1' },
    body: body ? JSON.stringify(body) : undefined,
    signal: signal || AbortSignal.timeout(12000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    const error = new Error(data?.detail || 'Cannot reach the farm service');
    error.status = response.status;
    throw error;
  }
  return data;
}
export const when = (t) =>
  t == null
    ? 'Never'
    : new Date(t * 1000).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        second: '2-digit',
      });
