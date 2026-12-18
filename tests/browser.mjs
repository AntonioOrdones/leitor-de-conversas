// End-to-end test. Everything served by this ephemeral test is synthetic.
import { chromium, webkit } from 'playwright';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';

const text = Array.from({ length: 320 }, (_, i) =>
  '[10/01/2025, 12:00:00] ' + (i % 2 ? 'Dois' : 'Um') + ': ' +
  (i === 15 ? 'Café https://example.org' : i === 29 ? 'Mensagem apagada' : 'Teste ' + (i + 1))
).join('\n') + '\n';
// Generate both ZIP modes using the Python standard library on the CI runner.
function zip(name, body, withAttachment = false) {
  const buffer = execFileSync('python3', ['-c', `
import io, sys, zipfile
buf = io.BytesIO()
media = sys.argv[1] == 'true'
with zipfile.ZipFile(buf, 'w', compression=zipfile.ZIP_STORED if media else zipfile.ZIP_DEFLATED) as z:
    z.writestr('_chat.txt', sys.stdin.buffer.read())
    if media:
        z.writestr('00000001-Teste.pdf', b'%PDF-1.4')
sys.stdout.buffer.write(buf.getvalue())
`, String(withAttachment)], {input: body});
  return { name, mimeType: 'application/zip', buffer };
}
const short = '[02/02/2025, 10:00:00] Um: Mensagem curta\n' +
  '[02/02/2025, 10:00:01] Dois: <anexado: 00000001-Teste.pdf>\n';
const types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml' };
const files = ['index.html','app.js','vault.js','core.js','icons.js','style.css','pattern.svg'];
const server = createServer((req, res) => {
  const path = req.url.split('?')[0];
  const name = path === '/' ? 'index.html' : path.slice(1);
  if (!files.includes(name)) { res.writeHead(404); res.end(); return; }
  const body = readFileSync(new URL('../docs/' + name, import.meta.url), 'utf8');
  res.setHeader('Content-Type', types[name.slice(name.lastIndexOf('.'))] + '; charset=utf-8');
  res.end(body);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
try {
  for (const [engine, viewport] of [[chromium, {width:1150,height:900}], [webkit, {width:390,height:844}]]) {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ viewport });
      page.setDefaultTimeout(10000);
      const requests = [], errors = [];
      page.on('request', req => { if (!req.url().startsWith(origin)) requests.push(req.url()); });
      page.on('pageerror', error => errors.push(error.message));
      const click = name => page.getByRole('button',{ name, exact: true }).click();
      await page.goto(origin);
      await page.locator('#file').setInputFiles([
        zip('primeira.zip', text), zip('segunda.zip', short, true),
      ]);
      await page.getByText(/320 registros · somente texto/).waitFor();
      await page.getByText(/2 registros · 1 anexo/).waitFor();
      await click('primeira.zip');
      await page.locator('#chat').waitFor();
      await click('Pesquisar');
      await page.locator('#term').fill('cafe');
      await page.getByText('1 de 1',{ exact:true }).waitFor();
      assert.equal(await page.locator('mark').first().textContent(),'Café');
      await click('Cancelar');
      await page.locator('#messages [data-id="15"] .msgtext').click({position:{x:8,y:7}});
      await click('Favoritar');
      await click('Favoritas');
      await page.locator('#panel .result').click();
      await click('Mídias, links e docs');
      await click('Links');
      assert.equal(await page.locator('.linkcard a').getAttribute('href'),'https://example.org/');
      await click('Ver na conversa');
      await click('Ir para data');
      await page.getByLabel('Número do registro').fill('1');
      await click('Ir para o registro');
      await page.locator('[data-id="0"]').waitFor();
      await click('Mais opções');
      await click('Trocar arquivo');
      await click('segunda.zip');
      await page.locator('#messages .msgtext').filter({hasText:'Mensagem curta'}).waitFor();
      assert.equal(await page.locator('#messages .item').count(), 2);
      await click('Favoritas');
      await page.locator('#panel .empty-state').waitFor();
      await click('Fechar');
      await click('Mais opções');
      await click('Trocar arquivo');
      await click('primeira.zip');
      await page.locator('#panel').waitFor({state:'hidden'});
      await click('Favoritas');
      await page.locator('#panel .result').click();
      await click('Mais opções');
      await click('Guardar com senha');
      await page.getByLabel('Senha com 10 caracteres ou mais').fill('Amostra fictícia 13');
      await page.getByLabel('Repita a senha').fill('Amostra fictícia 13');
      await click('Guardar com senha');
      await page.locator('#panel').waitFor({state:'hidden'});
      await page.reload();
      await page.getByLabel('Senha da cópia local').fill('Amostra fictícia 13');
      await click('Desbloquear');
      await page.locator('#chat').waitFor();
      assert.deepEqual(errors, []);
      assert.deepEqual(requests, []);
      console.log(engine.name(), 'ok');
    } finally { await browser.close(); }
  }
} finally { server.close(); }
