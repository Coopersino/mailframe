import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { adbPath, makeAdb } from './lib/adb.mjs';
import { captureSamsung } from './lib/capture.mjs';

try {
  const { values } = parseArgs({ options: { serial: { type: 'string' } } });
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const manifest = await captureSamsung({ root, serial: values.serial, adb: makeAdb(await adbPath(root)) });
  console.log('Снимок Gmail сохранён: artifacts/' + manifest.capture.image.path);
  console.log('Параметры: ' + manifest.capture.device.model + ', Android ' + manifest.capture.device.osVersion);
  console.log('Результат: artifacts/latest.json. Для просмотра: npm run build -- --capture artifacts/latest.json');
} catch (error) { console.error(error.message); process.exitCode = 1; }
