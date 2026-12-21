import { validateManifest } from './lib/manifest.mjs';

const $ = (id) => document.getElementById(id);
let imageUrl = null;
let objectUrl = null;
let localPreview = false;
let hasCapture = false;
let refreshing = false;
let viewRevision = 0;

function notice(message, error = false) { $('notice').textContent = message; $('notice').classList.toggle('error', error); }
function formatTime(value) { return new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'medium' }).format(new Date(value)); }

async function showImage(url, revision, expected) {
  const image = new Image();
  image.src = url;
  await image.decode();
  if (expected && (image.naturalWidth !== expected.width || image.naturalHeight !== expected.height)) throw new Error('Размер снимка не соответствует описанию.');
  if (revision !== viewRevision) return null;
  $('capture-image').src = url;
  $('empty').hidden = true;
  $('image-button').hidden = false;
  $('zoom').disabled = false;
  $('download').hidden = false;
  $('download').href = url;
  $('download').download = 'mailframe-samsung-gmail.png';
  $('image-size').textContent = image.naturalWidth + ' × ' + image.naturalHeight + ' px';
  imageUrl = url;
  hasCapture = true;
  return image;
}

async function refresh() {
  if (refreshing) return;
  refreshing = true;
  const revision = ++viewRevision;
  $('refresh').disabled = true;
  try {
    const url = new URL('./data/latest.json', document.baseURI);
    url.searchParams.set('t', String(Date.now()));
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error('Не удалось загрузить результат.');
    const manifest = validateManifest(await response.json());
    if (manifest.status === 'empty') {
      notice(localPreview ? 'Локальный просмотр. На сайте ещё нет опубликованного снимка.' : 'Опубликованных снимков пока нет.');
      return;
    }
    const capture = manifest.capture;
    const urlImage = new URL('./' + capture.image.path, document.baseURI).href;
    const image = await showImage(urlImage, revision, capture.image);
    if (!image) return;
    if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
    localPreview = false;
    $('device').textContent = capture.device.displayName + ' · ' + capture.device.model;
    $('os').textContent = capture.device.os + ' ' + capture.device.osVersion;
    $('one-ui').textContent = capture.device.oneUiVersion ? 'One UI ' + capture.device.oneUiVersion : 'Не удалось определить';
    $('client-version').textContent = 'Версия ' + capture.client.version;
    $('resolution').textContent = capture.image.width + ' × ' + capture.image.height + ' px';
    $('captured-at').textContent = formatTime(capture.capturedAt);
    $('result-status').textContent = capture.extent === 'full-message' ? 'Всё письмо' : 'Видимая область';
    $('result-status').classList.add('ready');
    $('provenance').textContent = capture.extent === 'full-message' ? 'Длинный снимок получен штатным захватом прокрутки Samsung. Начало и конец прокрутки проверены; исходник сохранён локально.' : 'Снимок получен через ADB. Параметры считаны с телефона; письмо открыто вручную.';
    $('capture-note').textContent = capture.extent === 'full-message' ? 'Показано длинное изображение письма с прокруткой. Нажмите «Увеличить» для исходного размера.' : 'Снят только текущий экран. Для всего письма нужен захват с прокруткой.';
    notice('Последний опубликованный снимок · ' + formatTime(capture.capturedAt));
  } catch (error) {
    notice('Не удалось обновить результат.' + (hasCapture ? ' Сохранён предыдущий просмотр.' : ' Попробуйте ещё раз.'), true);
    console.error(error.message);
  } finally { refreshing = false; $('refresh').disabled = false; }
}

function openZoom() { if (!imageUrl) return; $('full-image').src = imageUrl; $('lightbox').showModal(); }
$('refresh').addEventListener('click', refresh);
$('zoom').addEventListener('click', openZoom);
$('image-button').addEventListener('click', openZoom);
$('close-dialog').addEventListener('click', () => $('lightbox').close());
$('lightbox').addEventListener('click', (event) => { if (event.target === $('lightbox')) $('lightbox').close(); });
$('local-file').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  let candidate;
  const revision = ++viewRevision;
  try {
    if (file.size > 20 * 1024 * 1024) throw new Error('Выберите PNG размером до 20 МБ.');
    const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    if ([137,80,78,71,13,10,26,10].some((byte, index) => header[index] !== byte)) throw new Error('Этот файл не является PNG.');
    candidate = URL.createObjectURL(file);
    const image = await showImage(candidate, revision);
    if (!image) { URL.revokeObjectURL(candidate); return; }
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = candidate;
    localPreview = true;
    $('result-status').textContent = 'Локальный PNG';
    $('result-status').classList.remove('ready');
    $('device').textContent = 'Не подтверждено для выбранного файла';
    $('os').textContent = 'Не определено';
    $('one-ui').textContent = 'Не определено';
    $('client-version').textContent = 'Приложение выбранного файла не проверено';
    $('resolution').textContent = image.naturalWidth + ' × ' + image.naturalHeight + ' px';
    $('captured-at').textContent = 'Время захвата неизвестно';
    $('provenance').textContent = 'Выбранный PNG открыт только в этом браузере. Источник изображения и параметры устройства не проверены.';
    $('capture-note').textContent = 'Для локально выбранного файла полнота письма не проверялась.';
    notice('Локальный просмотр · ' + file.name + '. Файл не загружен на сервер.');
  } catch (error) { if (candidate && candidate !== objectUrl) URL.revokeObjectURL(candidate); notice(error.message, true); }
  event.target.value = '';
});

async function loadConfig() {
  try {
    const response = await fetch(new URL('./config.json', document.baseURI));
    if (!response.ok) return;
    const config = await response.json();
    if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(config.repository)) return;
    const repo = 'https://github.com/' + config.repository;
    $('repository').href = repo; $('repository').hidden = false;
    $('capture-action').href = repo + '/actions/workflows/capture.yml'; $('capture-action').hidden = false;
  } catch { /* A local preview also works without GitHub configuration. */ }
}

await Promise.all([refresh(), loadConfig()]);
setInterval(() => { if (!document.hidden && !localPreview && !$('lightbox').open) refresh(); }, 30000);
