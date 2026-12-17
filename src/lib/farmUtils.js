export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const CROP_LABELS = {
  0: 'Apple',
  1: 'Banana',
  2: 'Blackgram',
  3: 'Chickpea',
  4: 'Coconut',
  5: 'Coffee',
  6: 'Cotton',
  7: 'Grapes',
  8: 'Jute',
  9: 'Kidney Beans',
  10: 'Lentil',
  11: 'Maize',
  12: 'Mango',
  13: 'Moth Beans',
  14: 'Mung Bean',
  15: 'Muskmelon',
  16: 'Orange',
  17: 'Papaya',
  18: 'Pigeon Peas',
  19: 'Pomegranate',
  20: 'Rice',
  21: 'Watermelon',
};

export function toNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function hasSensorData(sensor) {
  return Boolean(sensor && sensor.available !== false && sensor.source && !['none', 'example', 'demo'].includes(sensor.source));
}

export function hasSensorPacket(sensor) {
  return Boolean(sensor && sensor.source && sensor.source !== 'none');
}

export function formatValue(value, options = {}) {
  const number = toNumber(value);
  if (number === null) return 'Unavailable';
  const decimals = options.decimals ?? (Number.isInteger(number) ? 0 : 1);
  return `${number.toFixed(decimals).replace(/\.0$/, '')}${options.unit ? ` ${options.unit}` : ''}`;
}

export function compactValue(value, decimals = 0) {
  const number = toNumber(value);
  if (number === null) return '--';
  return number.toFixed(decimals).replace(/\.0$/, '');
}

export function formatTime(iso) {
  if (!iso) return 'Waiting for data';
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function formatShortTime(iso) {
  if (!iso) return '--';
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
