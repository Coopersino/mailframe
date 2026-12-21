export const ENVIRONMENTS = [
  { id: 'samsung-gmail', device: 'Samsung Galaxy A52', os: 'Android', manifest: 'data/latest.json' },
  { id: 'iphone-gmail', device: 'iPhone 12', os: 'iOS', manifest: 'data/iphone.json' },
];

export function environmentFor(capture) {
  const environment = ENVIRONMENTS.find((entry) => entry.os === capture.device.os);
  if (!environment) throw new Error('Неизвестное окружение снимка.');
  return environment;
}
