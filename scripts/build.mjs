import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { buildSite } from './lib/build.mjs';

try {
  const { values } = parseArgs({ options: { capture: { type: 'string' } } });
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const result = await buildSite({ root, capturePath: values.capture && resolve(values.capture), repository: process.env.GITHUB_REPOSITORY });
  console.log('Готово: dist/ · ' + (result.hasCapture ? 'со снимком' : 'ожидание первого снимка'));
} catch (error) { console.error(error.message); process.exitCode = 1; }
