// End-to-end test. Everything served by this ephemeral test is synthetic.
import { chromium, webkit } from 'playwright';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import assert from 'node:assert/strict';

const text = Array.from({ length: 320 }, (_, i) =>
  '[10/01/2025, 12:00:00] ' + (i % 2 ? 'Dois' : 'Um') + ': ' +
  (i === 15 ? 'Café https://example.org' : i === 29 ? 'Mensagem apagada' : 'Teste ' + (i + 1))
).join('\n') + '\n';
const hash = createHash('sha256').update('leitor:v1:' + text).digest('hex');
const types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml' };
const files = ['index.html','app.js','vault.js','core.js','icons.js','style.css','pattern.svg'];
const server = createServer((req, res) => {
  const name = req.url === '/' ? 'index.html' : req.url.slice(1);
  if (!files.includes(name)) { res.writeHead(404); res.end(); return; }
  let body = readFileSync(new URL('../docs/' + name, import.meta.url), 'utf8');
  if (name === 'core.js') body = body.replace(/const MESSAGE_KEY = '[a-f0-9]+'/, "const MESSAGE_KEY = '" + hash + "'");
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
      await page.locator('#file').setInputFiles({ name:'_chat.txt', mimeType:'text/plain', buffer:Buffer.from(text) });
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
