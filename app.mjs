import { validateManifest } from './lib/manifest.mjs?v=ab2395d88d8d';
import { ENVIRONMENTS } from './lib/environments.mjs?v=ab2395d88d8d';

const $ = (id) => document.getElementById(id);
const formatTime = (value) => new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'medium' }).format(new Date(value));
const cards = ENVIRONMENTS.map(createCard);
let refreshing = false;

function createCard(environment) {
  const node = $('environment-template').content.firstElementChild.cloneNode(true);
  node.dataset.environment = environment.id;
  const field = (role) => node.querySelector('[data-role="' + role + '"]');
  const state = { environment, node, field, revision: 0, imageUrl: null, objectUrl: null, local: false, ready: false, failed: false };
  field('heading').textContent = environment.device;
  field('platform').textContent = 'Gmail · ' + environment.os;
  field('empty-hint').textContent = 'Откройте тестовое письмо в Gmail на ' + environment.device + '. Здесь появится полученный с него снимок.';
  field('device').textContent = environment.device + ' · данные владельца';
  field('os').textContent = environment.os + ' · версия не измерена';
  field('one-ui-row').hidden = environment.os !== 'Android';
  const fileId = environment.id + '-file';
  field('local-file').id = fileId;
  field('file-label').htmlFor = fileId;
  field('local-file').addEventListener('change', (event) => openLocal(state, event));
  const zoom = () => {
    if (!state.imageUrl) return;
    $('full-image').src = state.imageUrl;
    $('full-image').alt = field('image').alt;
    $('lightbox-title').textContent = environment.device + ' · исходный размер';
    $('lightbox').showModal();
  };
  field('zoom').addEventListener('click', zoom);
  field('image-button').addEventListener('click', zoom);
  $('environments').append(node);
  return state;
}

function notice(state, message, error = false) {
  state.field('notice').textContent = message;
  state.field('notice').classList.toggle('error', error);
}

async function showImage(state, url, revision, expected) {
  const image = new Image(); image.src = url;
  await image.decode();
  if (expected && (image.naturalWidth !== expected.width || image.naturalHeight !== expected.height)) throw new Error('Размер снимка не соответствует описанию.');
  if (revision !== state.revision) return null;
  const field = state.field;
  field('image').src = url;
  field('empty').hidden = true;
  field('image-button').hidden = false;
  field('zoom').disabled = false;
  field('download').hidden = false;
  field('download').href = url;
  field('download').download = 'mailframe-' + state.environment.id + '.png';
  field('image-size').textContent = image.naturalWidth + ' × ' + image.naturalHeight + ' px';
  state.imageUrl = url;
  return image;
}

async function refreshCard(state) {
  const revision = ++state.revision;
  try {
    const url = new URL('./' + state.environment.manifest, document.baseURI);
    url.searchParams.set('t', String(Date.now()));
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error('Не удалось загрузить результат.');
    const manifest = validateManifest(await response.json());
    if (revision !== state.revision) return;
    if (manifest.status === 'empty') {
      notice(state, state.local ? 'Локальный просмотр. Опубликованного снимка пока нет.' : state.ready ? 'В новой публикации нет снимка. Сохранён предыдущий просмотр.' : 'Опубликованного снимка пока нет.');
      state.failed = false;
      return;
    }
    const capture = manifest.capture;
    if (capture.device.os !== state.environment.os) throw new Error('Результат относится к другой платформе.');
    const image = await showImage(state, new URL('./' + capture.image.path, document.baseURI).href, revision, capture.image);
    if (!image) return;
    if (state.objectUrl) { URL.revokeObjectURL(state.objectUrl); state.objectUrl = null; }
    state.local = false; state.ready = true; state.failed = false;
    const field = state.field, full = capture.extent === 'full-message', ios = capture.device.os === 'iOS';
    field('platform').textContent = 'Gmail · ' + capture.device.os + ' ' + capture.device.osVersion + (capture.device.oneUiVersion ? ' · One UI ' + capture.device.oneUiVersion : '');
    field('image').alt = 'Скриншот Gmail · ' + capture.device.displayName + ' · ' + capture.device.os + ' ' + capture.device.osVersion;
    field('device').textContent = capture.device.displayName + ' · ' + capture.device.model;
    field('os').textContent = capture.device.os + ' ' + capture.device.osVersion;
    field('one-ui').textContent = capture.device.oneUiVersion ? 'One UI ' + capture.device.oneUiVersion : 'Не измерена';
    field('client-version').textContent = 'Gmail · версия ' + capture.client.version;
    field('resolution').textContent = capture.image.width + ' × ' + capture.image.height + ' px';
    field('captured-at').textContent = formatTime(capture.capturedAt);
    field('status').textContent = full ? 'Всё письмо' : 'Видимая область';
    field('status').classList.add('ready');
    field('provenance').textContent = ios ? 'PNG получен с iPhone. Параметры устройства и версия установленного Gmail считаны с телефона. Открытие письма в Gmail подтверждено владельцем, автоматически активное приложение не проверялось.' : full ? 'Длинный снимок получен штатным захватом Samsung. Начало и конец прокрутки проверены; исходник сохранён локально.' : 'PNG получен через ADB. Параметры считаны с телефона; Gmail проверен на переднем плане.';
    field('capture-note').textContent = full ? 'Показано всё письмо с прокруткой. Нажмите «Увеличить» для исходного размера.' : 'Показан один экран. Полное письмо с прокруткой этим результатом не подтверждается.';
    notice(state, 'Снимок · ' + formatTime(capture.capturedAt));
  } catch (error) {
    if (revision !== state.revision) return;
    state.failed = true;
    notice(state, 'Не удалось обновить результат.' + (state.imageUrl ? ' Сохранён предыдущий просмотр.' : ' Попробуйте ещё раз.'), true);
    console.error(state.environment.id + ': ' + error.message);
  }
}

async function refresh(automatic = false) {
  if (refreshing) return;
  refreshing = true; $('refresh').disabled = true;
  try {
    await Promise.all(cards.filter((state) => !automatic || !state.local).map(refreshCard));
    const count = cards.filter((state) => state.ready && !state.local).length;
    $('notice').textContent = cards.some((state) => state.failed) ? 'Часть результатов не удалось обновить. Подробности — в карточках телефонов.' : 'Получено результатов: ' + count + ' из ' + cards.length + '. Телефоны обновляются независимо.';
  } finally { refreshing = false; $('refresh').disabled = false; }
}

async function openLocal(state, event) {
  const file = event.target.files[0];
  if (!file) return;
  const revision = ++state.revision;
  let candidate;
  try {
    if (file.size > 20 * 1024 * 1024) throw new Error('Выберите PNG размером до 20 МБ.');
    const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    if ([137,80,78,71,13,10,26,10].some((byte, index) => header[index] !== byte)) throw new Error('Этот файл не является PNG.');
    candidate = URL.createObjectURL(file);
    const image = await showImage(state, candidate, revision);
    if (!image) { URL.revokeObjectURL(candidate); return; }
    if (state.objectUrl) URL.revokeObjectURL(state.objectUrl);
    state.objectUrl = candidate; state.local = true;
    const field = state.field;
    field('platform').textContent = 'Локальный PNG · устройство не проверено';
    field('image').alt = 'Локальный PNG; источник и устройство не проверены';
    field('status').textContent = 'Локальный PNG'; field('status').classList.remove('ready');
    field('device').textContent = 'Источник файла не проверен'; field('os').textContent = 'Не определено'; field('one-ui').textContent = 'Не определено';
    field('client-version').textContent = 'Приложение выбранного файла не проверено';
    field('resolution').textContent = image.naturalWidth + ' × ' + image.naturalHeight + ' px';
    field('captured-at').textContent = 'Время захвата неизвестно';
    field('provenance').textContent = 'PNG открыт только в этом браузере. Параметры телефона и открытое приложение для выбранного файла не проверены.';
    field('capture-note').textContent = 'Полнота письма для выбранного файла не проверялась.';
    notice(state, 'Локальный просмотр · ' + file.name + '. На сервер не загружен.');
  } catch (error) {
    if (candidate && candidate !== state.objectUrl) URL.revokeObjectURL(candidate);
    if (revision === state.revision) notice(state, error.message, true);
  } finally { event.target.value = ''; }
}

async function loadConfig() {
  try {
    const response = await fetch(new URL('./config.json', document.baseURI));
    if (!response.ok) return;
    const config = await response.json();
    if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(config.repository)) return;
    $('repository').href = 'https://github.com/' + config.repository; $('repository').hidden = false;
  } catch { /* Local viewer remains usable without repository configuration. */ }
}
$('refresh').addEventListener('click', () => refresh());
$('close-dialog').addEventListener('click', () => $('lightbox').close());
$('lightbox').addEventListener('click', (event) => { if (event.target === $('lightbox')) $('lightbox').close(); });
await Promise.all([refresh(), loadConfig()]);
setInterval(() => { if (!document.hidden && !$('lightbox').open) refresh(true); }, 30000);
