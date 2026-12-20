'use strict';

// Parsing is independent of the DOM. Retain the source lines and the order of
// equal timestamps, including year boundaries and entries with an empty body.
const Reader = (() => {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const mime = {
    jpeg: 'image/jpeg', gif: 'image/gif', heic: 'image/heic', m4v: 'video/mp4', webm: 'video/webm',
    mp3: 'audio/mpeg', ogg: 'audio/ogg', m4a: 'audio/mp4', wav: 'audio/wav', aac: 'audio/aac',
    amr: 'audio/amr', flac: 'audio/flac', xls: 'application/vnd.ms-excel', txt: 'text/plain',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    zip: 'application/zip', csv: 'text/csv', rtf: 'application/rtf', ppt: 'application/vnd.ms-powerpoint',
    jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4',
    mov: 'video/quicktime', opus: 'audio/ogg; codecs=opus', pdf: 'application/pdf',
    vcf: 'text/vcard', doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
  const fold = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const hex = bytes => Array.from(new Uint8Array(bytes), c => c.toString(16).padStart(2, '0')).join('');
  const digest = async data => hex(await crypto.subtle.digest('SHA-256', data));
  const plain = s => s.replace(/[\u200e\u200f]/g, '');
  const justName = name => name.split(/[\\/]/).pop();
  function ensure(condition, message = 'O índice do ZIP está incompleto. Use “Extrair tudo” no computador e escolha “Abrir pasta extraída”.') {
    if (!condition) throw new Error(message);
  }

  function linksOf(text) {
    const links = [];
    for (const match of text.matchAll(/(?:https?:\/\/|www\.)[^\s<>"\u200e\u200f]+/giu)) {
      let label = match[0].replace(/[.,;:!?*_\]}]+$/u, '');
      while (label.endsWith(')') && label.split(')').length > label.split('(').length) {
        label = label.slice(0, -1);
      }
      try {
        const url = new URL(/^www\./i.test(label) ? 'https://' + label : label);
        if (['http:', 'https:'].includes(url.protocol)) {
          links.push({ href: url.href, host: url.hostname, label, start: match.index });
        }
      } catch { /* Preserve malformed links as plain text. */ }
    }
    return links;
  }

  const trimName = name => plain(name).normalize('NFC').trim();
  // Windows removes trailing dots when extracting an extensionless filename.
  const nameKey = name => 'file:' + trimName(name).replace(/[. ]+$/u, '').toLowerCase();
  const extension = name => name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  function parse(text) {
    ensure(typeof text === 'string' && text.trim().length, 'O texto da conversa está vazio.');
    const rows = [];
    // Match the header before looking for a sender. Notices can have no sender
    // and a continuation line may include colons, links or blank lines.
    const ios = /^[\ufeff\u200e\u200f\s]*\[(\d{1,2})\/(\d{1,2})\/(\d{4}|\d\d),?\s+(\d{1,2}:\d\d(?::\d\d)?)\]\s*([\s\S]*)$/u;
    const android = /^[\ufeff\u200e\u200f]*(\d{1,2})\/(\d{1,2})\/(\d{4}|\d\d),?\s+(\d{1,2}:\d\d(?::\d\d)?)\s+[-–]\s+([\s\S]*)$/u;
    const parts = text.split(/(\r\n|\r|\n)/u);
    let header;
    if (!parts.at(-1)) parts.pop();
    for (let pos = 0; pos < parts.length; pos += 2) {
      const i = pos / 2, line = parts[pos];
      if (!header && line.trim()) header = ios.test(line) ? ios : android;
      const h = header && line.match(header);
      if (h) {
        const year = h[3].length === 2 ? '20' + h[3] : h[3];
        const dd = h[1].padStart(2, '0'), mm = h[2].padStart(2, '0');
        const day = year + '-' + mm + '-' + dd;
        const time = h[4].replace(/^(\d):/u, '0$1:');
        const stamp = day + 'T' + time + (time.length === 5 ? ':00' : '');
        const instant = new Date(stamp + 'Z');
        ensure(Number.isFinite(instant.getTime()) && instant.toISOString().slice(0, 19) === stamp,
          'Data ou horário inválido na linha ' + (i + 1) + '.');
        const author = h[5].match(/^([^:\n]{1,220}):(?:[ \t\u00a0]|$)([\s\S]*)$/u);
        rows.push({
          id: rows.length, line: i + 1, day, date: dd + '/' + mm + '/' + year, time,
          sender: author ? trimName(author[1]) : '', raw: line, body: author ? author[2] : h[5],
        });
      } else if (rows.length) {
        rows.at(-1).raw += parts[pos - 1] + line;
        rows.at(-1).body += '\n' + line;
      } else if (line.trim()) {
        throw new Error('Não reconheci as datas deste TXT. Selecione a exportação do WhatsApp para Android ou iPhone em português.');
      }
    }
    ensure(rows.length, 'Não encontrei registros com data neste TXT.');
    const names = [...new Set(rows.map(row => row.sender).filter(Boolean))];
    const format = header === ios ? 'iPhone' : 'Android';
    for (const row of rows) {
      const body = plain(row.body);
      const bracket = body.match(/<(?:anexado|attached): ([^<>\n]+)>/iu);
      const suffix = !bracket && body.match(/^([^\n]+?)\s+\((?:arquivo anexado|file attached)\)(?=\s|$)/iu);
      const match = bracket || suffix;
      const name = match ? trimName(match[1]) : '';
      const number = bracket && name.match(/^(\d{8})-/u);
      row.out = names.length < 3 && row.sender !== '' && row.sender === names.at(-1);
      row.edited = /<Mensagem editada>\s*$/iu.test(body);
      row.text = body.replace(/ ?<Mensagem editada>\s*$/iu, '').trimEnd();
      row.kind = 'text';
      const ext = extension(name);
      if (!row.sender) row.kind = 'system';
      else if (name && name === justName(name) && (Object.hasOwn(mime, ext) || !ext)) {
        row.file = { id: number ? number[1] : nameKey(name), name, label: number ? name.slice(9) : name,
          ext, mime: mime[ext] || 'application/octet-stream' };
        row.text = row.text.replace(match[0], '').replace(/^\n/u, '').trimEnd();
        if (ext === 'webp') row.kind = 'sticker';
        else if (row.file.mime.startsWith('audio/')) row.kind = 'audio';
        else if (row.file.mime.startsWith('image/')) row.kind = 'photo';
        else if (row.file.mime.startsWith('video/')) row.kind = 'video';
        else row.kind = 'doc';
      } else if (/^(As mensagens e ligações são protegidas|Você (?:des)?bloqueou essa pessoa\.?$)/u.test(body)
          || body.replace(/\.$/u, '') === names[0] + ' está na sua lista de contatos') {
        row.kind = 'system';
      } else if (/^Ligação de (?:voz|vídeo)(?: perdida)?[.,]/u.test(body)) row.kind = 'call';
      else if (/^(Mensagem apagada|Você apagou essa mensagem|Esta mensagem foi apagada)\.?$/iu.test(body)) row.kind = 'deleted';
      else if (/^(imagem ocultada|áudio ocultado|vídeo omitido|figurinha omitida|GIF omitido|Cartão do contato omitido|documento omitido|<Mídia oculta>|<Media omitted>)\.?(?:\n|$)/iu.test(body)) row.kind = 'missing';
      else if (!row.text) row.kind = 'empty';
      row.links = linksOf(row.text);
      row.index = fold(body + '\n' + row.date + ' ' + row.time);
    }
    return { rows, names, format };
  }

  function search(rows, query, side = '', day = '') {
    const needle = fold(query.trim());
    return rows.filter(row => (!side || (row.kind !== 'system' && row.sender === side))
      && (!day || row.day === day) && (!needle || row.index.includes(needle)));
  }

  // Single-disk ZIP and ZIP64. Read only the central directory and the requested member.
  // Never treat a path from a ZIP as a URL or as a path on the host.
  const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0);
    return c >>> 0;
  });
  function updateCRC(crc, bytes) {
    for (const b of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ b) & 255];
    return crc;
  }
  function crc32(bytes) {
    return (updateCRC(0xffffffff, bytes) ^ 0xffffffff) >>> 0;
  }
  const MiB = 1024 * 1024;
  const textLimit = 32 * MiB;
  const tooLarge = 'O texto excede 32 MiB. Use uma exportação com um período menor.';
  const folderHint = 'Use “Extrair tudo” e selecione “Abrir pasta extraída”.';
  const multiDisk = 'ZIP dividido em volumes. ' + folderHint;
  const read = async (blob, start, length) => {
    ensure(Number.isSafeInteger(start) && start >= 0 && length >= 0 && start + length <= blob.size);
    const data = await blob.slice(start, start + length).arrayBuffer();
    ensure(data.byteLength === length);
    return new DataView(data);
  };
  const short = (view, pos) => view.getUint16(pos, true);
  const int = (view, pos) => view.getUint32(pos, true);
  function long(view, pos) {
    const n = Number(view.getBigUint64(pos, true));
    ensure(Number.isSafeInteger(n), 'Endereço ZIP64 fora do alcance do navegador. ' + folderHint);
    return n;
  }

  // Use one catalogue for ZIPs and extracted folders. Only a selected TXT
  // and the attachments referenced by its messages are opened.
  function indexEntries(members) {
    const entries = new Map(), standard = [], named = [], other = [], offline = [], archives = [];
    const add = (key, entry) => {
      // A duplicated basename is ambiguous. Never silently replace one member
      // with another from a different subfolder or conversation.
      entries.set(key, entries.has(key) ? null : entry);
    };
    for (const entry of members) {
      const path = entry.path.replace(/\\/g, '/');
      const name = justName(path);
      if (!name || name.startsWith('._') || /(^|\/)__MACOSX\//i.test(path)) continue;
      const lower = trimName(name).toLowerCase();
      entry.ext = extension(lower);
      if (entry.ext === 'zip') archives.push(entry);
      if (lower === '_chat.txt' || lower === '_chat.txt.txt') standard.push(entry);
      else if (/^(?:conversa (?:do )?whatsapp|whatsapp chat|chat (?:do |de )?whatsapp|_?chat\b).*\.txt$/iu.test(lower)) named.push(entry);
      else if (entry.ext === 'txt') other.push(entry);
      else if (lower === 'abrir.html') offline.push(entry);
      const original = path.match(/(?:^|\/)arquivos\/(\d{8})\.[a-z0-9]+$/iu);
      const copy = path.match(/(?:^|\/)compativel\/(\d{8})\.m4a$/iu);
      const number = name.match(/^(\d{8})-/u)?.[1];
      if (number || original) add(number || original[1], entry);
      if (copy) add('audio-' + copy[1], entry);
      add(nameKey(name), entry);
    }
    const known = [...standard, ...named];
    const candidates = known.length ? known : offline.length ? offline : other;
    if (!candidates.length && archives.length) {
      entries.set('archives', archives);
      return entries;
    }
    ensure(candidates.length, 'Não encontrei o TXT da conversa. Selecione o ZIP do WhatsApp ou a pasta que contém o texto e as mídias.');
    ensure(candidates.length === 1, 'Encontrei vários textos possíveis. Abra a pasta de uma conversa ou selecione o TXT desejado.');
    const chat = candidates[0];
    ensure(chat.size <= textLimit && chat.packed <= textLimit + MiB, tooLarge);
    entries.set(candidates === offline ? 'offline' : 'chat', chat);
    return entries;
  }

  // A folder gives us File handles. No concatenation, re-zipping or upload.
  function folder(files) {
    const members = Array.from(files);
    ensure(members.length, 'A pasta está vazia.');
    const first = members[0].webkitRelativePath || '';
    const name = first.includes('/') ? first.split('/')[0] : 'Pasta da conversa';
    return { name, members };
  }
  function folderIndex(files) {
    return indexEntries(files.map(file => ({ path: file.webkitRelativePath || file.name,
      file, size: file.size, packed: file.size })));
  }
  // ZIP64 values occur in a fixed order, but only for fields carrying a sentinel.
  function unpack64(view, start, end, entry) {
    let cursor = start;
    while (cursor + 4 <= end) {
      const tag = short(view, cursor), next = cursor + 4 + short(view, cursor + 2);
      ensure(next <= end);
      if (tag === 1) {
        let at = cursor + 4;
        for (const key of ['size', 'packed', 'pos']) {
          if (entry[key] !== 0xffffffff) continue;
          ensure(at + 8 <= next);
          entry[key] = long(view, at);
          at += 8;
        }
        if (entry.disk === 0xffff) { ensure(at + 4 <= next); entry.disk = int(view, at); }
        return;
      }
      cursor = next;
    }
    throw new Error('Faltam os tamanhos ZIP64 de um arquivo. ' + folderHint);
  }
  async function directory(blob) {
    ensure(blob.size >= 22, 'O arquivo está vazio ou não é um ZIP. Selecione o TXT ou a pasta extraída.');
    const tailSize = Math.min(blob.size, 65557);
    const tail = await read(blob, blob.size - tailSize, tailSize);
    let pos = tailSize - 22;
    while (pos >= 0 && (int(tail, pos) !== 0x06054b50 || pos + 22 + short(tail, pos + 20) !== tailSize)) pos--;
    ensure(pos >= 0, 'Não encontrei o fim do ZIP. Confira se o download terminou. ' + folderHint);
    let end = blob.size - tailSize + pos;
    let count = short(tail, pos + 10), offset = int(tail, pos + 16), size = int(tail, pos + 12);
    const locator = end >= 20 ? await read(blob, end - 20, 20) : null;
    if (locator && int(locator, 0) === 0x07064b50) {
      ensure(int(locator, 4) === 0 && int(locator, 16) === 1, multiDisk);
      const location = long(locator, 8);
      ensure(location + 56 <= end - 20);
      const info = await read(blob, location, 56);
      ensure(int(info, 0) === 0x06064b50 && long(info, 4) >= 44);
      ensure(!int(info, 16) && !int(info, 20) && long(info, 24) === long(info, 32), multiDisk);
      count = long(info, 32); size = long(info, 40); offset = long(info, 48);
      end = location;
    } else {
      ensure(!int(tail, pos + 4) && short(tail, pos + 8) === count, multiDisk);
    }
    ensure(count <= 150000 && size <= 64 * MiB, 'O índice do ZIP é muito grande. ' + folderHint);
    ensure(offset + size <= end && count * 46 <= size);
    const view = await read(blob, offset, size);
    const members = [];
    let cursor = 0;
    const names = new TextDecoder();
    for (let i = 0; i < count; i++) {
      ensure(cursor + 46 <= size && int(view, cursor) === 0x02014b50);
      const u16 = p => short(view, cursor + p);
      const u32 = p => int(view, cursor + p);
      const nameSize = u16(28), extra = cursor + 46 + nameSize, limit = extra + u16(30);
      const next = limit + u16(32);
      ensure(next <= size);
      const path = names.decode(new Uint8Array(view.buffer, cursor + 46, nameSize));
      const entry = { path, flags: u16(8), method: u16(10), crc: u32(16),
        packed: u32(20), size: u32(24), disk: u16(34), pos: u32(42), limit: offset };
      if ([entry.size, entry.packed, entry.pos].includes(0xffffffff) || entry.disk === 0xffff) {
        unpack64(view, extra, limit, entry);
      }
      ensure(!entry.disk, multiDisk);
      ensure(entry.pos + 30 + entry.packed <= offset);
      members.push(entry);
      cursor = next;
    }
    return indexEntries(members);
  }

  // Bounded streaming decompression keeps memory independent of the ZIP size.
  // Verify the length and CRC before presenting any archived file to the user.
  async function memberBlob(blob, entry, type) {
    ensure(entry, 'Este anexo não está na exportação selecionada.');
    if (entry.file) return entry.file.slice(0, entry.size, type);
    ensure(!(entry.flags & 1), 'O ZIP está protegido por senha. ' + folderHint);
    ensure([0, 8].includes(entry.method), 'Método de compressão incompatível. ' + folderHint);
    const limit = entry.ext === 'zip' ? 1024 : 256;
    ensure(entry.size <= limit * MiB, 'Este arquivo interno excede ' + limit + ' MiB. ' + folderHint);
    const local = await read(blob, entry.pos, 30);
    ensure(int(local, 0) === 0x04034b50 && short(local, 8) === entry.method);
    const start = entry.pos + 30 + short(local, 26) + short(local, 28);
    ensure(start + entry.packed <= entry.limit);
    if (entry.method === 0) ensure(entry.size === entry.packed);
    const data = blob.slice(start, start + entry.packed, type);
    let stream = data.stream();
    if (entry.method === 8) {
      try { stream = stream.pipeThrough(new DecompressionStream('deflate-raw')); }
      catch { throw new Error('Seu navegador não descompacta este ZIP. ' + folderHint); }
    }
    const reader = stream.getReader();
    let written = 0, crc = 0xffffffff;
    const chunks = [];
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        written += value.length;
        ensure(written <= entry.size);
        crc = updateCRC(crc, value);
        if (entry.method !== 0) chunks.push(new Blob([value]));
      }
    } finally { await reader.cancel().catch(() => {}); }
    ensure(written === entry.size && ((crc ^ 0xffffffff) >>> 0) === entry.crc,
      'Falha de integridade no ZIP. Confira se o arquivo foi baixado por completo.');
    return entry.method === 0 ? data : new Blob(chunks, { type });
  }
  async function extract(blob, entry) {
    const value = await memberBlob(blob, entry, 'application/octet-stream');
    return new Uint8Array(await value.arrayBuffer());
  }

  // The offline bundle includes a base64 TXT. Never execute or render HTML
  // from the archive. Its script contents, attributes and URLs are untrusted.
  function offlineText(bytes) {
    const html = decoder.decode(bytes);
    const match = html.match(/<script type="application\/octet-stream" id=["']local-chat["']>([A-Za-z0-9+/=]+)<\/script>/u);
    ensure(match, 'Pacote offline inválido. Selecione o arquivo completo.');
    return Uint8Array.from(atob(match[1]), c => c.charCodeAt(0));
  }

  async function load(file) {
    ensure(globalThis.crypto?.subtle, 'Abra o arquivo local em um navegador atualizado ou use uma conexão HTTPS.');
    if (file.unpack) file = await file.unpack();
    let entries = new Map();
    let raw;
    if (!file.members && /\.txt$/i.test(file.name)) {
      ensure(file.size <= textLimit, tooLarge);
      raw = new Uint8Array(await file.arrayBuffer());
    } else {
      entries = file.members ? folderIndex(file.members) : await directory(file);
      if (entries.has('archives')) {
        // Only index the outer archive. An explicit click selects one nested
        // ZIP to unpack. Never search recursively or infer a combined timeline.
        ensure(!file.nested, 'Há mais de uma camada de ZIPs. ' + folderHint);
        const archives = entries.get('archives');
        ensure(archives.length <= 500, 'Há muitos ZIPs internos. ' + folderHint);
        return { children: archives.map(entry => ({
          name: justName(entry.path), size: entry.size,
          async unpack() {
            const blob = await memberBlob(file, entry, 'application/zip');
            const selected = new File([blob], justName(entry.path), { type: 'application/zip' });
            selected.nested = true;
            return selected;
          },
        })) };
      }
      raw = entries.has('offline') ? offlineText(await extract(file, entries.get('offline')))
        : await extract(file, entries.get('chat'));
    }
    let text;
    try { text = decoder.decode(raw); }
    catch { throw new Error('O texto não está em UTF-8. Use o arquivo original do WhatsApp.'); }
    const result = parse(text);

    // Android refers to the same filename in several messages. iOS also
    // supports a numeric prefix, including the portable archive format.
    const files = new Map(), untyped = new Map();
    for (const { file: ref } of result.rows) {
      if (!ref) continue;
      const key = nameKey(ref.name);
      const original = entries.has(key) ? entries.get(key) : entries.get(ref.id);
      if (!original || original.ext !== ref.ext) continue;
      files.set(ref.id, original);
      if (!ref.ext) {
        // Some exports end in a dot. Check the bytes instead of guessing
        // from the label. A failed signature check must not block the chat.
        if (!untyped.has(ref.id) && original.size <= 2 * MiB) {
          let isPDF = false;
          try {
            const part = await memberBlob(file, original, 'application/octet-stream');
            isPDF = await part.slice(0, 5).text() === '%PDF-';
          } catch { /* Keep the attachment as a generic download. */ }
          untyped.set(ref.id, isPDF);
        }
        if (untyped.get(ref.id)) { ref.ext = 'pdf'; ref.mime = mime.pdf; }
      }
      const copy = entries.get('audio-' + ref.id);
      if (entries.has('offline') && ref.ext === 'opus' && copy?.ext === 'm4a') files.set('audio-' + ref.id, copy);
    }
    const sha = await digest(raw);
    const legacy = (await digest(encoder.encode('leitor:v1:' + text.replace(/\r\n?/g, '\n')))).slice(0, 8);
    return { ...result, raw, sha, legacy, entries: files,
      async getBlob(row, playback = false) {
        const useM4A = playback && row.kind === 'audio' && files.has('audio-' + row.file.id);
        const entry = files.get((useM4A ? 'audio-' : '') + row.file.id);
        return memberBlob(file, entry, useM4A ? 'audio/mp4' : row.file.mime);
      } };
  }
  return { parse, search, linksOf, load, folder, fold, digest, directory, extract, crc32, offlineText };
})();
if (typeof module !== 'undefined') module.exports = Reader;
