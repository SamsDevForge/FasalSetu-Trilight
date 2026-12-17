export async function signIn(page) {
  const r = await page.request.post('/api/login', {
    headers: { 'X-FarmSense': '1' },
    data: { login: 'installer', password: 'test password only' },
  });
  if (!r.ok()) throw Error(await r.text());
}
