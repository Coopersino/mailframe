const SIGNATURE = Buffer.from([137,80,78,71,13,10,26,10]);

export function inspectPng(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 57 || bytes.length > 20 * 1024 * 1024 || !bytes.subarray(0,8).equals(SIGNATURE)) throw new Error('Устройство не вернуло допустимый PNG (до 20 МБ).');
  let offset = 8, width, height, hasData = false;
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    if (offset + length + 12 > bytes.length) throw new Error('PNG повреждён или обрезан.');
    if (offset === 8) {
      if (type !== 'IHDR' || length !== 13) throw new Error('Нет заголовка PNG.');
      width = bytes.readUInt32BE(offset + 8); height = bytes.readUInt32BE(offset + 12);
      if (!width || !height || width > 16384 || height > 65535 || width * height > 64000000) throw new Error('Недопустимое разрешение PNG.');
    }
    if (type === 'IDAT' && length > 0) hasData = true;
    offset += length + 12;
    if (type === 'IEND') {
      if (length !== 0 || !hasData || offset !== bytes.length) throw new Error('Некорректное завершение PNG.');
      return { width, height };
    }
  }
  throw new Error('PNG не завершён.');
}
