import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve, basename } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { assertGmailForeground } from './adb.mjs';

const exec = promisify(execFile);
const SMART = 'com.samsung.android.app.smartcapture';
const SCROLL_ID = SMART + ':id/tool_button_scroll_container';

export function parseUiNodes(xml) {
  return [...xml.matchAll(/<node\b[^>]*>/g)].map((match) => Object.fromEntries([...match[0].matchAll(/([\w:-]+)="([^"]*)"/g)].map((attr) => [attr[1], attr[2]])));
}

export function buttonCenter(node) {
  const coordinates = /^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$/.exec(node?.bounds ?? '')?.slice(1).map(Number);
  if (!coordinates || coordinates[2] <= coordinates[0] || coordinates[3] <= coordinates[1]) throw new Error('Некорректные границы кнопки прокрутки.');
  return [Math.floor((coordinates[0] + coordinates[2]) / 2), Math.floor((coordinates[1] + coordinates[3]) / 2)];
}

export function scrollState(nodes) {
  const overlay = nodes.some((node) => node['resource-id'] === SMART + ':id/screenshot_layout');
  const button = nodes.find((node) => node['resource-id'] === SCROLL_ID);
  return { overlay, button, canScroll: Boolean(button && button.enabled === 'true'), ended: Boolean(overlay && (!button || button.enabled === 'false')) };
}

export async function imageTool(root, operation, input, args = []) {
  try {
    const { stdout } = await exec(process.env.MAILFRAME_PYTHON || 'python3', [resolve(root, 'scripts/image_tools.py'), operation, input, ...args], { timeout: 20000, maxBuffer: 1024 * 1024 });
    return JSON.parse(stdout);
  } catch (error) {
    if (error.code === 'ENOENT' || String(error.stderr).includes("No module named 'PIL'")) throw new Error('Для полного снимка нужны Python 3 и Pillow. См. requirements-capture.txt и docs/MVP.md.');
    throw new Error('Не удалось обработать штатный снимок Samsung: ' + (error.stderr || error.message));
  }
}

export async function captureFullMessage({ adb, serial, root, id, screen, maxSteps = 30, pause = delay, processImage = imageTool, progress = () => {} }) {
  const shell = (...args) => adb(['-s', serial, 'shell', ...args]);
  const original = await shell('settings', 'get', 'global', 'stay_on_while_plugged_in');
  if (!/^\d+$/.test(original)) throw new Error('Не удалось прочитать настройку сна телефона.');
  await shell('settings', 'put', 'global', 'stay_on_while_plugged_in', String(Number(original) | 2));
  try {
    return await captureNativeMessage({ adb, serial, root, id, screen, maxSteps, pause, processImage, progress });
  } finally {
    await shell('settings', 'put', 'global', 'stay_on_while_plugged_in', original);
  }
}

async function captureNativeMessage({ adb, serial, root, id, screen, maxSteps, pause, processImage, progress }) {
  const shell = (...args) => adb(['-s', serial, 'shell', ...args]);
  const folder = resolve(root, 'artifacts/native', id);
  await mkdir(folder, { recursive: true });
  const remoteUi = '/data/local/tmp/mailframe-' + id + '.xml';
  async function tree(label) {
    try {
      await shell('uiautomator', 'dump', remoteUi);
      const xml = await adb(['-s', serial, 'exec-out', 'cat', remoteUi]);
      await writeFile(resolve(folder, label + '.xml'), xml);
      return parseUiNodes(xml);
    } finally { await shell('rm', '-f', remoteUi); }
  }
  let nodes = await tree('before');
  const conversationOpen = nodes.some((n) => n['resource-id'] === 'com.google.android.gm:id/conversation_webview') ||
    (nodes.some((n) => n['resource-id'] === 'com.google.android.gm:id/conversation_view') && nodes.some((n) => n.class === 'android.webkit.WebView' && n.package === 'com.google.android.gm'));
  if (!conversationOpen) throw new Error('Откройте само письмо Gmail, а не список входящих.');
  // Return to a stable beginning even when the owner had already scrolled the message.
  let previousPath, topVerified = false;
  for (let attempt = 0; attempt < 16; attempt++) {
    await assertGmailForeground(adb, serial);
    await shell('input', 'swipe', String(Math.floor(screen.width / 2)), String(Math.floor(screen.height * .40)), String(Math.floor(screen.width / 2)), String(Math.floor(screen.height * .75)), '450');
    await pause(350);
    const bytes = await adb(['-s', serial, 'exec-out', 'screencap', '-p'], { binary: true });
    const currentPath = resolve(folder, 'rewind-' + attempt + '.png');
    await writeFile(currentPath, bytes);
    if (previousPath && (await processImage(root, 'compare', currentPath, ['--other', previousPath])).difference < .35) { topVerified = true; break; }
    previousPath = currentPath;
  }
  if (!topVerified) throw new Error('Не удалось подтвердить начало письма. Предыдущий результат сохранён.');
  nodes = await tree('top');
  if (!nodes.some((n) => n['resource-id'] === 'com.google.android.gm:id/subject_and_folder_view')) throw new Error('Начало письма не подтверждено заголовком Gmail.');
  const directories = ['/sdcard/DCIM/Screenshots', '/sdcard/Pictures/Screenshots'];
  let directory, before;
  for (const candidate of directories) {
    try { before = new Set((await shell('ls', '-1t', candidate)).split('\n')); directory = candidate; break; } catch {}
  }
  if (!directory) throw new Error('Не найдена папка штатных скриншотов Samsung.');
  await shell('input', 'keyevent', '120');
  nodes = await tree('native-0');
  let state = scrollState(nodes);
  if (!state.canScroll) throw new Error('Samsung не предложил захват прокрутки для этого письма. Полный снимок не подтверждён.');
  let steps = 0, endVerified = false;
  while (steps < maxSteps) {
    const [x, y] = buttonCenter(state.button);
    await shell('input', 'tap', String(x), String(y));
    steps++;
    progress('Прокрутка письма: шаг ' + steps);
    await pause(900);
    nodes = await tree('native-' + steps);
    state = scrollState(nodes);
    if (state.ended) {
      await pause(700);
      state = scrollState(await tree('native-end-check'));
      if (state.ended) { endVerified = true; break; }
    }
    if (!state.overlay || !state.button || !state.canScroll) throw new Error('Штатный захват прервался до подтверждения конца письма.');
  }
  if (!endVerified) throw new Error('Достигнут предел прокрутки. Неполный результат не заменяет предыдущий снимок.');
  if (state.overlay) await shell('input', 'keyevent', '4');
  await pause(700);
  const created = (await shell('ls', '-1t', directory)).split('\n').filter((name) => !before.has(name) && /^Screenshot_[\w().-]+\.(?:png|jpe?g)$/i.test(name));
  if (!created.length || created.length > 3) throw new Error('Не удалось однозначно определить созданный длинный снимок.');
  let largest;
  for (const name of created) {
    const bytes = await adb(['-s', serial, 'exec-out', 'cat', directory + '/' + name], { binary: true });
    const path = resolve(folder, basename(name));
    await writeFile(path, bytes);
    const info = await processImage(root, 'info', path);
    if (!largest || info.height > largest.info.height) largest = { path, info };
  }
  if (largest.info.width !== screen.width || largest.info.height <= screen.height) throw new Error('Штатный результат не является длинным снимком ожидаемого разрешения.');
  const converted = resolve(folder, 'full-message.png');
  await processImage(root, 'png', largest.path, ['--output', converted]);
  await assertGmailForeground(adb, serial);
  return { png: await readFile(converted), scrollCapture: { engine: 'samsung-smart-capture', steps, startVerified: true, endVerified: true, originalFormat: largest.info.format } };
}
