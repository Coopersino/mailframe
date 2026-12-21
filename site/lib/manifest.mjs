export const SCHEMA_VERSION = 1;

function text(value, field) {
  if (typeof value !== 'string' || !value.trim() || value.length > 250) throw new Error('Некорректное поле: ' + field);
}

export function validateManifest(manifest) {
  if (!manifest || manifest.schemaVersion !== SCHEMA_VERSION) throw new Error('Неизвестный формат результата.');
  if (manifest.status === 'empty' && manifest.capture === null) return manifest;
  if (manifest.status !== 'ready' || !manifest.capture) throw new Error('Некорректный статус результата.');
  const capture = manifest.capture;
  text(capture.id, 'id');
  text(capture.testId, 'testId');
  text(capture.jobId, 'jobId');
  if (![null, 'light', 'dark'].includes(capture.theme)) throw new Error('Неизвестная тема должна быть указана как null.');
  if (capture.source !== 'adb' || capture.mode !== 'manual-open') throw new Error('Неизвестный способ получения снимка.');
  if (capture.extent !== undefined && !['viewport', 'full-message'].includes(capture.extent)) throw new Error('Неизвестный объём захвата.');
  if (capture.extent === 'full-message') {
    const scroll = capture.scrollCapture;
    if (!scroll || scroll.engine !== 'samsung-smart-capture' || scroll.startVerified !== true || scroll.endVerified !== true || !Number.isInteger(scroll.steps) || scroll.steps < 1 || scroll.steps > 64 || !['PNG', 'JPEG'].includes(scroll.originalFormat)) throw new Error('Полнота длинного снимка не подтверждена.');
  }
  if (!/^\d{4}-\d\d-\d\dT.*Z$/.test(capture.capturedAt) || !Number.isFinite(Date.parse(capture.capturedAt))) throw new Error('Нет корректного времени снимка.');
  if (capture.client?.name !== 'Gmail' || capture.client?.packageName !== 'com.google.android.gm') throw new Error('MVP поддерживает приложение Gmail.');
  text(capture.client.version, 'версия Gmail');
  for (const field of ['manufacturer', 'model', 'displayName', 'osVersion']) text(capture.device?.[field], field);
  if (capture.device.os !== 'Android') throw new Error('Нужен снимок Android.');
  if (capture.device.oneUiVersion !== null) text(capture.device.oneUiVersion, 'One UI');
  if (!/^captures\/[a-zA-Z0-9_-]+\.png$/.test(capture.image?.path)) throw new Error('Некорректный путь изображения.');
  for (const field of ['width', 'height']) if (!Number.isInteger(capture.image[field]) || capture.image[field] < 1 || capture.image[field] > (field === 'height' ? 65535 : 16384)) throw new Error('Некорректный размер PNG.');
  if (capture.image.width * capture.image.height > 64000000) throw new Error('Слишком большое изображение.');
  return manifest;
}
