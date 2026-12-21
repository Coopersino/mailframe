import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { adbPath, makeAdb, parseDevices } from './lib/adb.mjs';

try {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const devices = parseDevices(await makeAdb(await adbPath(root))(['devices', '-l']));
  if (!devices.length) console.log('Телефон не обнаружен. Подключите Samsung по USB, включите отладку и подтвердите доступ.');
  else for (const device of devices) console.log(device.serial + ' · ' + device.state + ' · ' + (device.model ?? 'модель неизвестна'));
} catch (error) { console.error(error.message); process.exitCode = 1; }
