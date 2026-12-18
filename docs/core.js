'use strict';

// Parsing is independent of the DOM. Retain the source lines and the order of
// equal timestamps, including year boundaries and entries with an empty body.
const Reader = (() => {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const mime = {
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
  function ensure(condition, message = 'Arquivo inválido ou incompleto. Selecione o ZIP original.') {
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

  function parse(text) {
    ensure(typeof text === 'string' && text.trim().length, 'O texto da conversa está vazio.');
    const rows = [];
    const header = /^[\u200e\u200f]*\[(\d{2})\/(\d{2})\/(\d{4}), (\d\d:\d\d:\d\d)\] ([^:\n]+): ?(.*)$/u;
    const parts = text.split(/(\r\n|\r|\n)/u);
    if (!parts.at(-1)) parts.pop();
    for (let pos = 0; pos < parts.length; pos += 2) {
      const i = pos / 2, line = parts[pos];
      const h = line.match(header);
      if (h) {
        const day = h[3] + '-' + h[2] + '-' + h[1];
        const stamp = new Date(day + 'T' + h[4] + 'Z');
        ensure(Number.isFinite(stamp.getTime()) && stamp.toISOString().slice(0, 19) === day + 'T' + h[4],
          'Data ou horário inválido na linha ' + (i + 1) + '.');
        rows.push({
          id: rows.length, line: i + 1, day,
          date: h[1] + '/' + h[2] + '/' + h[3], time: h[4],
          sender: h[5], raw: line, body: h[6],
        });
      } else if (rows.length) {
        rows.at(-1).raw += parts[pos - 1] + line;
        rows.at(-1).body += '\n' + line;
      } else ensure(false, 'Não reconheci a conversa. Selecione o ZIP exportado pelo WhatsApp no iPhone ou o _chat.txt.');
    }
    const names = [...new Set(rows.map(row => row.sender))];
    ensure(names.length === 2, 'O leitor aceita uma conversa entre duas pessoas por arquivo.');
    // Match only safe document types for inline presentation. Unknown suffixes
    // remain readable as text, without creating an executable attachment URL.
    for (const row of rows) {
      const body = plain(row.body);
      const match = body.match(/<anexado: ((\d{8})-[^>\n]+)>/u);
      row.out = row.sender === names[1];
      row.edited = body.endsWith('<Mensagem editada>');
      row.text = body.replace(/ ?<Mensagem editada>$/u, '').trimEnd();
      row.kind = 'text';
      const ext = match?.[1].split('.').pop().toLowerCase();
      if (match && Object.hasOwn(mime, ext)) {
        row.file = { id: match[2], name: match[1], label: match[1].slice(9), ext, mime: mime[ext] };
        row.text = row.text.replace(match[0], '').trimEnd();
        if (ext === 'webp') row.kind = 'sticker';
        else if (ext === 'opus') row.kind = 'audio';
        else if (['jpg', 'png'].includes(ext)) row.kind = 'photo';
        else if (['mp4', 'mov'].includes(ext)) row.kind = 'video';
        else row.kind = 'doc';
      } else if (/^(As mensagens e ligações são protegidas|Você (?:des)?bloqueou essa pessoa\.?$)/u.test(body)
          || body.replace(/\.$/u, '') === names[0] + ' está na sua lista de contatos') {
        row.kind = 'system';
      } else if (/^Ligação de (?:voz|vídeo)(?: perdida)?\./u.test(body)) row.kind = 'call';
      else if (/^(Mensagem apagada|Você apagou essa mensagem)$/iu.test(body)) row.kind = 'deleted';
      else if (/^(imagem ocultada|áudio ocultado|vídeo omitido|figurinha omitida|GIF omitido|Cartão do contato omitido|documento omitido)\.?$/iu.test(body)) row.kind = 'missing';
      else if (!row.text) row.kind = 'empty';
      row.links = linksOf(row.text);
      row.index = fold(body + '\n' + row.date + ' ' + row.time);
    }
    return { rows, names };
  }

  function search(rows, query, side = '', day = '') {
    const needle = fold(query.trim());
    return rows.filter(row => (!side || (row.kind !== 'system' && row.sender === side))
      && (!day || row.day === day) && (!needle || row.index.includes(needle)));
  }

  // ZIP32, single disk. Read only the central directory and the requested member.
  // Never treat a path from a ZIP as a URL or as a path on the host.
  const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0);
    return c >>> 0;
  });
  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const b of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ b) & 255];
    return (crc ^ 0xffffffff) >>> 0;
  }
  const read = async (blob, start, length) => {
    ensure(start >= 0 && length >= 0 && start + length <= blob.size);
    return new DataView(await blob.slice(start, start + length).arrayBuffer());
  };
  const short = (view, pos) => view.getUint16(pos, true);
  const int = (view, pos) => view.getUint32(pos, true);
  async function directory(blob) {
    ensure(blob.size > 21 && blob.size < 700 * 1024 * 1024);
    const tailSize = Math.min(blob.size, 65557);
    const tail = await read(blob, blob.size - tailSize, tailSize);
    let pos = tailSize - 22;
    while (pos >= 0 && (int(tail, pos) !== 0x06054b50 || pos + 22 + short(tail, pos + 20) !== tailSize)) pos--;
    ensure(pos >= 0 && !int(tail, pos + 4));
    const count = short(tail, pos + 10);
    const offset = int(tail, pos + 16);
    const size = int(tail, pos + 12);
    ensure(count < 20000 && size < 12 * 1024 * 1024 && offset + size <= blob.size - tailSize + pos);
    const view = await read(blob, offset, size);
    const entries = new Map();
    let cursor = 0;
    for (let i = 0; i < count; i++) {
      ensure(cursor + 46 <= size && int(view, cursor) === 0x02014b50);
      const u16 = p => short(view, cursor + p);
      const u32 = p => int(view, cursor + p);
      const nameSize = u16(28);
      const next = cursor + 46 + nameSize + u16(30) + u16(32);
      ensure(next <= size && !(u16(8) & 1));
      const member = new TextDecoder().decode(new Uint8Array(view.buffer, cursor + 46, nameSize));
      const name = justName(member);
      if (member.startsWith('__MACOSX/') || name.startsWith('._')) { cursor = next; continue; }
      const original = member.match(/^arquivos\/(\d{8})\.[a-z0-9]+$/iu);
      const audio = member.match(/^compativel\/(\d{8})\.m4a$/iu);
      let id = name.toLowerCase() === '_chat.txt' ? 'chat' : name.match(/^(\d{8})-/u)?.[1];
      if (member === 'Abrir.html') id = 'offline';
      if (original) id = original[1];
      if (audio) id = 'audio-' + audio[1];
      if (id) {
        const entry = { id, ext: name.split('.').pop().toLowerCase(), method: u16(10), crc: u32(16), packed: u32(20), size: u32(24), pos: u32(42) };
        ensure(!entries.has(id), 'O ZIP contém arquivos repetidos ou mais de uma conversa. Abra cada exportação separadamente.');
        ensure([0, 8].includes(entry.method), 'Método de compressão incompatível. Use o ZIP original do WhatsApp.');
        ensure(entry.pos + 30 + entry.packed <= offset);
        const text = id === 'chat' || id === 'offline';
        if (!text && (entry.size > 64 * 1024 * 1024 || entry.packed > 66 * 1024 * 1024)) {
          cursor = next; continue;
        }
        ensure(!text || (entry.size <= 16 * 1024 * 1024 && entry.packed <= 17 * 1024 * 1024), 'O texto da conversa excede 16 MB.');
        entries.set(id, entry);
      }
      cursor = next;
    }
    ensure(entries.has('chat') !== entries.has('offline'), 'Escolha um ZIP com _chat.txt ou um pacote offline com Abrir.html.');
    return entries;
  }
  async function extract(blob, entry) {
    ensure(entry);
    const local = await read(blob, entry.pos, 30);
    ensure(int(local, 0) === 0x04034b50 && short(local, 8) === entry.method);
    const start = entry.pos + 30 + short(local, 26) + short(local, 28);
    ensure(start + entry.packed <= blob.size);
    const data = blob.slice(start, start + entry.packed);
    let bytes;
    if (entry.method === 0) bytes = new Uint8Array(await data.arrayBuffer());
    else {
      let inflate;
      try { inflate = new DecompressionStream('deflate-raw'); }
      catch { throw new Error('Atualize o navegador para abrir ZIPs ou use o arquivo de texto.'); }
      const reader = data.stream().pipeThrough(inflate).getReader();
      bytes = new Uint8Array(entry.size);
      let written = 0;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          ensure(written + value.length <= bytes.length);
          bytes.set(value, written);
          written += value.length;
        }
        ensure(written === bytes.length);
      } finally { await reader.cancel().catch(() => {}); }
    }
    ensure(bytes.length === entry.size && crc32(bytes) === entry.crc, 'Falha de integridade no ZIP.');
    return bytes;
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
    let entries = new Map();
    let raw;
    if (/\.txt$/i.test(file.name)) {
      ensure(file.size <= 16 * 1024 * 1024, 'O texto da conversa excede 16 MB.');
      raw = new Uint8Array(await file.arrayBuffer());
    } else {
      entries = await directory(file);
      raw = entries.has('offline') ? offlineText(await extract(file, entries.get('offline')))
        : await extract(file, entries.get('chat'));
    }
    let text;
    try { text = decoder.decode(raw); }
    catch { throw new Error('O texto não está em UTF-8. Use o arquivo original do WhatsApp.'); }
    const result = parse(text);

    // Each export stands on its own. Only reference numeric IDs from this
    // transcript and this ZIP, with matching file extensions. TXT-only and
    // media-free archives are valid. CRC is checked when a member is read.
    const files = new Map();
    for (const { file: ref } of result.rows) {
      if (!ref) continue;
      const original = entries.get(ref.id);
      if (original?.ext !== ref.ext) continue;
      files.set(ref.id, original);
      const copy = entries.get('audio-' + ref.id);
      if (entries.has('offline') && ref.ext === 'opus' && copy?.ext === 'm4a') files.set(copy.id, copy);
    }
    const sha = await digest(raw);
    // v1 stored favorite positions under a prefix of a normalized TXT digest.
    // Use that prefix for preference migration only, never as an import filter.
    const legacy = (await digest(encoder.encode('leitor:v1:' + text.replace(/\r\n?/g, '\n')))).slice(0, 8);
    return { ...result, raw, sha, legacy, entries: files,
      async getBlob(row, playback = false) {
        const useM4A = playback && row.kind === 'audio' && files.has('audio-' + row.file.id);
        const bytes = await extract(file, files.get((useM4A ? 'audio-' : '') + row.file.id));
        return new Blob([bytes], { type: useM4A ? 'audio/mp4' : row.file.mime });
      } };
  }
  return { parse, search, linksOf, load, fold, digest, directory, extract, crc32, offlineText };
})();
if (typeof module !== 'undefined') module.exports = Reader;
