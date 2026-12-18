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
test('sinaliza texto inválido, datas impossíveis e grupos', async () => {
  const load = value => Reader.load(new File([value], '_chat.txt'));
  await assert.rejects(load('sem cabeçalho'), /Não reconheci/);
  await assert.rejects(load(fixture.replace('31/12/2024', '31/02/2024')), /Data ou horário/);
  await assert.rejects(load(fixture + '[01/01/2025, 00:00:08] Três: oi'), /duas pessoas/);
  await assert.rejects(load(Uint8Array.from([255])), /UTF-8/);
});
test('CRC-32 confere com vetor padrão', () => {
  assert.equal(Reader.crc32(Buffer.from('123456789')), 0xcbf43926);
});

function makeZip(compress, bad = false) {
  const name = Buffer.from('pasta/_chat.txt');
  const raw = Buffer.from(fixture);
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
