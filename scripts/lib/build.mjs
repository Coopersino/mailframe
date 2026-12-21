import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { validateManifest } from '../../site/lib/manifest.mjs';
import { inspectPng } from './png.mjs';
import { environmentFor } from '../../site/lib/environments.mjs';

export async function buildSite({ root, outputDir = resolve(root, 'dist'), capturePath, capturePaths = [], repository }) {
  if ([root, resolve(root, 'site'), resolve(root, 'scripts'), resolve(root, '.git')].includes(resolve(outputDir))) throw new Error('Небезопасный каталог сборки.');
  const results = [], environments = new Set(), images = new Set();
  for (const inputPath of [...(capturePath ? [capturePath] : []), ...capturePaths]) {
    const input = validateManifest(JSON.parse(await readFile(inputPath, 'utf8')));
    if (input.status !== 'ready') throw new Error('Для публикации нужен готовый снимок.');
    const c = input.capture;
    const environment = environmentFor(c);
    if (environments.has(environment.id) || images.has(c.image.path)) throw new Error('Повторное окружение или путь изображения в сборке.');
    environments.add(environment.id); images.add(c.image.path);
    const png = await readFile(resolve(dirname(inputPath), c.image.path));
    const size = inspectPng(png);
    if (size.width !== c.image.width || size.height !== c.image.height) throw new Error('Разрешение PNG не соответствует метаданным.');
    // Explicit projection: do not publish local serials, credentials or extra private fields.
    const manifest = { schemaVersion: 1, status: 'ready', capture: { id: c.id, testId: c.testId, jobId: c.jobId, theme: c.theme, source: c.source, mode: c.mode, capturedAt: c.capturedAt,
      client: { name: c.client.name, packageName: c.client.packageName, version: c.client.version },
      device: { manufacturer: c.device.manufacturer, model: c.device.model, displayName: c.device.displayName, os: c.device.os, osVersion: c.device.osVersion, oneUiVersion: c.device.oneUiVersion },
      image: { path: c.image.path, width: size.width, height: size.height } } };
    if (c.extent) manifest.capture.extent = c.extent;
    if (c.source === 'pymobiledevice3') manifest.capture.appVerification = c.appVerification;
    if (c.extent === 'full-message') { const s = c.scrollCapture; manifest.capture.scrollCapture = { engine: s.engine, steps: s.steps, startVerified: s.startVerified, endVerified: s.endVerified, originalFormat: s.originalFormat }; }
    results.push({ manifest, png, environment });
  }
  await rm(outputDir, { recursive: true, force: true });
  await cp(resolve(root, 'site'), outputDir, { recursive: true, dereference: false });
  for (const { manifest, png, environment } of results) {
    await mkdir(resolve(outputDir, 'captures'), { recursive: true });
    await writeFile(resolve(outputDir, manifest.capture.image.path), png);
    await writeFile(resolve(outputDir, environment.manifest), JSON.stringify(manifest, null, 2) + '\n');
  }
  if (repository) {
    if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repository)) throw new Error('Неверное имя GitHub-репозитория.');
    await writeFile(resolve(outputDir, 'config.json'), JSON.stringify({ repository }) + '\n');
  }
  return { outputDir, hasCapture: results.length > 0 };
}
