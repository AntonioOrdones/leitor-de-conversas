'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const base = path.join(__dirname, '..', 'docs');
const read = name => fs.readFileSync(path.join(base, name), 'utf8');
const html = read('index.html');

test('publicação contém somente o leitor sem dados embutidos', () => {
  const allowed = ['.nojekyll','app.js','core.js','icons.js','index.html','pattern.svg','style.css','vault.js'];
  assert.deepEqual(fs.readdirSync(base).sort(), allowed);
  for (const file of allowed) {
    assert.ok(fs.lstatSync(path.join(base, file)).isFile());
    assert.ok(Buffer.byteLength(read(file)) < 100000);
    assert.doesNotMatch(read(file), /\[\d{2}\/\d{2}\/\d{4}, \d\d:\d\d:\d\d\]|id="local-(chat|files)"|data:[^,]+;base64,/i);
  }
});
test('scripts compilam juntos, caminhos relativos e IDs consistentes', () => {
  const scripts = [...html.matchAll(/<script src="(.*?)"/g)].map(m => m[1]);
  assert.deepEqual(scripts, ['core.js','vault.js','icons.js','app.js']);
  const code = scripts.map(read).join('\n');
  new vm.Script(code);
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const m of code.matchAll(/\$\('([\w-]+)'\)/g)) {
    assert.ok([...ids,'local-chat','local-files'].includes(m[1]), m[1]);
  }
  assert.doesNotMatch(code, /\b(?:fetch|XMLHttpRequest|sendBeacon|WebSocket|eval)\s*\(/);
  assert.match(html, /connect-src 'none'/);
  assert.match(html, /name="referrer" content="no-referrer"/);
  assert.doesNotMatch(html, /(?:src|href)="(?:https?:|\/)/);
});
