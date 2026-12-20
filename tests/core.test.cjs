'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { deflateRawSync } = require('node:zlib');
const Reader = require('../docs/core.js');

const fixture = [
  '[31/12/2024, 23:59:59] Um: \u200eAs mensagens e ligações são protegidas.',
  '[31/12/2024, 23:59:59] Dois: Uma ligação',
  'em duas linhas \u200e<Mensagem editada>',
  '\u200e[01/01/2025, 00:00:01] Um: Relatório • 2 páginas \u200e<anexado: 00000009-Ação.pdf>',
  '[01/01/2025, 00:00:00] Dois:',
  '[01/01/2025, 00:00:03] Um: \u200eMensagem apagada',
  '[01/01/2025, 00:00:04] Dois: \u200eáudio ocultado',
  '[01/01/2025, 00:00:05] Um: \u200eLigação de voz perdida. \u200eToque para retornar',
  '[01/01/2025, 00:00:06] Dois: <img src=x> https://example.org/a?q=1&b=2',
  '[01/01/2025, 00:00:07] Um: \u200eVocê bloqueou essa pessoa',
].join('\r\n') + '\r\n';
const { rows, names } = Reader.parse(fixture);
test('mantém linhas, caracteres invisíveis, duplicatas de horário e ordem de origem', () => {
  assert.deepEqual(names, ['Um', 'Dois']);
  assert.equal(rows.length, 9);
  assert.equal(rows[2].line, 4);
  assert.equal(rows[1].out, true);
  assert.equal(rows[1].text, 'Uma ligação\nem duas linhas');
  assert.equal(rows[1].edited, true);
  assert.equal(rows.map(r => r.raw).join('\r\n') + '\r\n', fixture);
  assert.equal(rows[2].time, '00:00:01');
  assert.equal(rows[3].time, '00:00:00');
});
test('distingue avisos, anexo, mensagem vazia, exclusão, omissão e chamada', () => {
  assert.deepEqual(rows.map(r => r.kind),
    ['system','text','doc','empty','deleted','missing','call','text','system']);
  assert.equal(rows[2].file.id, '00000009');
  assert.equal(rows[2].file.label, 'Ação.pdf');
  assert.equal(rows[2].text, 'Relatório • 2 páginas');
  assert.equal(rows[7].text.startsWith('<img src=x>'), true);
});
test('busca ignora acento e caixa e combina participante com dia', () => {
  assert.equal(Reader.search(rows, 'LIGACAO').length, 2);
  assert.deepEqual(Reader.search(rows, 'LIGACAO', 'Dois', '2024-12-31').map(r => r.id), [1]);
  assert.equal(Reader.search(rows, '', 'Um').some(r => r.kind === 'system'), false);
  assert.equal(Reader.search(rows, 'acao.pdf', 'Um', '2025-01-01').length, 1);
});
test('só cria links de navegação web e não interpreta HTML', () => {
  const links = Reader.linksOf('javascript:alert(1) file:///x data:text/html,x https://example.org/a(b). www.example.org!');
  assert.deepEqual(links.map(l => l.href), ['https://example.org/a(b)', 'https://www.example.org/']);
  assert.equal(rows[7].links[0].href, 'https://example.org/a?q=1&b=2');
});
test('aceita textos de datas e conteúdos diferentes, sem exigir identificação fixa', async () => {
  const a = await Reader.load(new File([fixture], '_chat.txt'));
  const b = await Reader.load(new File([fixture.replaceAll('01/01/2025', '18/01/2025')], 'outra.TXT'));
  assert.equal(a.rows.length, 9);
  assert.equal(b.rows.at(-1).day, '2025-01-18');
  assert.notEqual(a.sha, b.sha);
  assert.equal(a.entries.size, 0);
});
test('sinaliza texto inválido e datas impossíveis', async () => {
  const load = value => Reader.load(new File([value], '_chat.txt'));
  await assert.rejects(load('sem cabeçalho'), /Não reconheci/);
  await assert.rejects(load(fixture.replace('31/12/2024', '31/02/2024')), /Data ou horário/);
  assert.equal((await load(fixture + '[01/01/2025, 00:00:08] Três: oi')).names.length, 3);
  await assert.rejects(load(Uint8Array.from([255])), /UTF-8/);
});
test('CRC-32 confere com vetor padrão', () => {
  assert.equal(Reader.crc32(Buffer.from('123456789')), 0xcbf43926);
});

function makeZip(compress, bad = false, filename = 'pasta/_chat.txt', raw = Buffer.from(fixture)) {
  const name = Buffer.from(filename);
  const data = compress ? deflateRawSync(raw) : raw;
  const local = Buffer.alloc(30);
  const central = Buffer.alloc(46);
  const end = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50);
  central.writeUInt32LE(0x02014b50);
  for (const [block, off] of [[local,0],[central,2]]) {
    block.writeUInt16LE(compress ? 8 : 0, off + 8);
    block.writeUInt32LE(bad ? 0 : Reader.crc32(raw), off + 14);
    block.writeUInt32LE(data.length, off + 18);
    block.writeUInt32LE(raw.length, off + 22);
    block.writeUInt16LE(name.length, off + 26);
  }
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + name.length, 12);
  end.writeUInt32LE(local.length + name.length + data.length, 16);
  return new Blob([local, name, data, central, name, end]);
}
for (const compressed of [true, false]) {
  test('lê ZIP em subpasta, compressão ' + compressed, async () => {
    const zip = makeZip(compressed);
    const parsed = await Reader.load(zip);
    assert.equal(parsed.rows.length, 9);
    assert.equal(parsed.entries.size, 0);
    const entries = await Reader.directory(zip);
    const bytes = await Reader.extract(zip, entries.get('chat'));
    assert.equal(new TextDecoder().decode(bytes), fixture);
  });
}
test('rejeita CRC incorreto e índice truncado', async () => {
  const zip = makeZip(true, true);
  const entries = await Reader.directory(zip);
  await assert.rejects(Reader.load(zip), /integridade/);
  await assert.rejects(Reader.extract(zip, entries.get('chat')), /integridade/);
  await assert.rejects(Reader.directory(zip.slice(0, -1)));
});

test('no pacote offline lê somente o texto codificado e ignora o HTML', () => {
  const body = Buffer.from(fixture).toString('base64');
  const html = '<script>throw new Error("não executar")</script>' +
    '<script type="application/octet-stream" id="local-chat">' + body + '</script>';
  const raw = Reader.offlineText(Buffer.from(html));
  assert.equal(Buffer.from(raw).toString('utf8'), fixture);
  assert.throws(() => Reader.offlineText(Buffer.from('<html>sem dados</html>')), /inválido/);
  assert.throws(() => Reader.offlineText(Buffer.from(html.replace(body, '<img src=x>'))), /inválido/);
});

const android = [
  '08/08/2020 13:57 - As mensagens e ligações são protegidas.',
  '08/08/2020 14:51 - Um 🐦: \u200eIMG-001.jpg (arquivo anexado)',
  'Legenda que continua\nna próxima linha',
  '09/08/2020 15:09 - Dois: <Mídia oculta>\nLegenda preservada',
  '18/12/2026 08:58 - Dois: IMG-001.jpg (arquivo anexado)',
  '18/12/2026 08:59 - Um 🐦: Ação.pdf (arquivo anexado)',
  '18/12/2026 09:00 - Dois: AUD-001.mp3 (arquivo anexado)',
  '18/12/2026 09:01 - Dois: DOC-001. (arquivo anexado)',
].join('\r\n') + '\r\n';
test('Android preserva avisos, minutos, repetição, legendas e o TXT original', async () => {
  const d = await Reader.load(new File([android], 'exportação.txt'));
  assert.equal(d.format, 'Android');
  assert.deepEqual(d.names, ['Um 🐦', 'Dois']);
  assert.deepEqual(d.rows.map(x => x.kind), ['system','photo','missing','photo','doc','audio','doc']);
  assert.equal(d.rows[0].time, '13:57');
  assert.equal(d.rows[1].text, 'Legenda que continua\nna próxima linha');
  assert.equal(d.rows[1].file.id, d.rows[3].file.id);
  assert.equal(d.rows[2].line, 5);
  assert.equal(d.rows[4].file.label, 'Ação.pdf');
  assert.equal(d.rows[5].file.mime, 'audio/mpeg');
  assert.equal(Reader.search(d.rows, 'PRESERVADA').length, 1);
  assert.equal(Buffer.from(d.raw).toString(), android);
});
test('pasta extraída com acentos em formas diferentes, MP3 e PDF sem extensão', async () => {
  const media = (body, name) => new File([body], name);
  const folder = Reader.folder([media(android, 'Conversa do WhatsApp com Exemplo.txt'),
    media('teste', 'IMG-001.jpg'), media('abc', 'Ação.pdf'.normalize('NFD')),
    media('áudio', 'AUD-001.mp3'), media('%PDF-1.4', 'DOC-001')]);
  const d = await Reader.load(folder);
  assert.equal(d.entries.size, 4);
  assert.equal((await d.getBlob(d.rows[6])).type, 'application/pdf');
  assert.equal(await (await d.getBlob(d.rows[4])).text(), 'abc');
  for (const row of [1, 3]) assert.equal(await (await d.getBlob(d.rows[row])).text(), 'teste');
});
test('aceita uma pasta de notas com uma única pessoa e sem segundos', async () => {
  const body = '[13/09/24, 9:34] Eu: Nota\n[13/09/24, 9:35] Eu: <anexado: 00000009-PHOTO.jpg>';
  const d = await Reader.load(Reader.folder([
    new File([body], '_chat.txt'), new File(['foto'], '00000009-PHOTO.jpg'),
    new File(['outro texto'], '00000011-outro.txt'),
  ]));
  assert.equal(d.names.length, 1);
  assert.equal(d.rows[0].day, '2024-09-13');
  assert.equal(d.rows[0].time, '09:34');
  assert.equal(d.rows[0].out, true);
  assert.equal(d.entries.size, 1);
});
test('em caso de dúvida não mistura anexos ou múltiplas conversas', async () => {
  const t = new File([android], 'arquivo.txt');
  await assert.rejects(Reader.load(Reader.folder([t,t])), /vários textos/);
  const img = new File(['foto'], 'IMG-001.jpg');
  const d = await Reader.load(Reader.folder([t,img,img]));
  assert.equal(d.entries.size, 0);
  await assert.rejects(Reader.load(Reader.folder([img])), /TXT da conversa/);
});
test('lê um arquivo acima de 700 MiB só pelas fatias necessárias', async () => {
  const zip = makeZip(true), content = Buffer.from(await zip.arrayBuffer());
  const shift = 800 * 1024 * 1024;
  const central = content.readUInt32LE(content.length - 6);
  content.writeUInt32LE(shift, central + 42);
  content.writeUInt32LE(central + shift, content.length - 6);
  let total = 0;
  const file = {size: shift + content.length, slice(a, b) {
    total += b - a;
    assert.ok(total < 128 * 1024);
    const part = Buffer.alloc(b - a);
    content.copy(part, Math.max(0, shift - a), Math.max(0,a - shift), b - shift);
    return new Blob([part]);
  }};
  assert.equal((await Reader.load(file)).rows.length, 9);
});

test('lista ZIPs internos sem misturar o conteúdo e abre só o escolhido', async () => {
  const inner = makeZip(true);
  const content = Buffer.from(await inner.arrayBuffer());
  const outer = makeZip(true, false, 'pasta/conversa.zip', content);
  const bundle = await Reader.load(outer);
  assert.equal(bundle.children.length, 1);
  assert.equal(bundle.children[0].name, 'conversa.zip');
  assert.equal((await Reader.load(bundle.children[0])).rows.length, 9);
  const folder = Reader.folder([new File([content], 'a.zip'), new File([content], 'b.zip')]);
  const choices = await Reader.load(folder);
  assert.equal(choices.children.length, 2);
  assert.equal((await Reader.load(choices.children[1])).rows.length, 9);
  const deep = await Reader.load(makeZip(true, false, 'sub.zip', Buffer.from(await outer.arrayBuffer())));
  await assert.rejects(Reader.load(deep.children[0]), /mais de uma camada/);
});
