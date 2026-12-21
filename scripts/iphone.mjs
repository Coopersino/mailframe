import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { captureIphone, makeIosBridge } from './lib/ios.mjs';

try {
  const { values } = parseArgs({ options: { probe: { type: 'boolean' }, wifi: { type: 'boolean' }, udid: { type: 'string' }, 'gmail-open': { type: 'boolean' }, full: { type: 'boolean' } } });
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), bridge = await makeIosBridge(root);
  if (values.probe) {
    console.log(JSON.stringify(await bridge('probe', { udid: values.udid, wifi: values.wifi }), null, 2));
  } else {
    const result = await captureIphone({ root, bridge, udid: values.udid, wifi: values.wifi, gmailOpen: values['gmail-open'], full: values.full });
    console.log('PNG iPhone сохранён: artifacts/' + result.capture.image.path);
    console.log('Измерено: iOS ' + result.capture.device.osVersion + ', Gmail ' + result.capture.client.version + ', ' + result.capture.image.width + ' × ' + result.capture.image.height);
    console.log('Один экран. Manifest: artifacts/iphone.json. Сборка: npm run build -- --capture artifacts/latest.json --capture artifacts/iphone.json');
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
