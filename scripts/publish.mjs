// Copies an explicit allowlist to a fresh tree. No history, personal ZIP, local
// preferences, secrets or working-directory extras are ever added to the push.
import { execFileSync } from 'node:child_process';
import { copyFileSync, lstatSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

const root = fileURLToPath(new URL('..', import.meta.url));
const repo = 'leitor-de-conversa';
const files = [
  '.gitignore','.gitattributes','README.md','SECURITY.md','package.json',
  'docs/index.html','docs/.nojekyll','docs/style.css','docs/icons.js',
  'docs/core.js','docs/vault.js','docs/app.js','docs/pattern.svg',
  'tests/core.test.cjs','tests/site.test.cjs','tests/browser.mjs',
  'scripts/publish.mjs','.github/workflows/ci.yml',
];
const work = mkdtempSync(join(tmpdir(), 'publicar-leitor-'));
const options = { cwd:work, encoding:'utf8', env:{ ...process.env, GH_HOST:'github.com' } };
const run = (bin, args, opts = {}) => execFileSync(bin, args, { ...options, stdio:'inherit', ...opts });
const read = (bin, args) => run(bin, args, {stdio:['ignore','pipe','inherit']}).trim();
try {
  for (const name of files) {
    const src = join(root,name);
    if (!lstatSync(src).isFile()) throw new Error('Arquivo inválido em ' + name);
    mkdirSync(dirname(join(work,name)), { recursive:true });
    copyFileSync(src,join(work,name));
  }
  run(process.execPath,['--test','tests/core.test.cjs','tests/site.test.cjs']);
  run('git',['init','-b','main']);
  run('git',['add','--', ...files]);
  if (read('git',['ls-files']).split('\n').length !== files.length) throw new Error('Falha ao conferir os arquivos.');
  run('git',['-c','user.name=Leitor local','-c','user.email=leitor@users.noreply.github.com',
    'commit','-m','Cria leitor local de conversa com testes e documentação']);
  if (process.argv.includes('--check')) {
    console.log('Verificação local concluída. Nenhum acesso ao GitHub.');
  } else {
    run('gh',['--version']);
    try { run('gh',['auth','status','--hostname','github.com'],{stdio:'ignore'}); }
    catch { run('gh',['auth','login','--hostname','github.com','--web','--git-protocol','https']); }
    const owner=read('gh',['api','user','--jq','.login']);
    if (!/^[a-z0-9-]+$/i.test(owner)) throw new Error('Conta inválida.');
    const full = owner + '/' + repo;
    const cli = createInterface({input:stdin,output:stdout});
    let ok;
    try {
      console.log('O repositório e o site serão públicos. Apenas o projeto do leitor será enviado.');
      ok=await cli.question('Criar ' + full + ' nesta conta pessoal e ativar o Pages? Digite SIM para continuar. ');
    } finally { cli.close(); }
    if (ok.trim().toUpperCase() !== 'SIM') throw new Error('Publicação cancelada.');
    run('gh',['repo','create',full,'--public','--description','Leitor local de uma conversa exportada']);
    run('git',['remote','add','origin','https://github.com/'+full+'.git']);
    run('git',['-c','credential.helper=','-c','credential.helper=!gh auth git-credential','push','-u','origin','main']);
    const api='repos/'+full+'/pages';
    try {
      run('gh',['api','--method','POST',api,'--input','-','--jq','.html_url'],{
        stdio:['pipe','inherit','inherit'],
        input:JSON.stringify({source:{branch:'main',path:'/docs'}}),
      });
      console.log('Pages configurado. A primeira publicação pode levar alguns minutos.');
    } catch {
      console.error('O código foi enviado. Confira o Pages em https://github.com/'+full+'/settings/pages');
      console.error('Selecione Deploy from a branch, main e /docs.');
      process.exitCode = 1;
    }
  }
} catch (e) {
  console.error(e.code === 'ENOENT' ? 'Verifique se o pacote foi extraído e se Git e GitHub CLI estão instalados.' : e.message);
  process.exitCode=1;
} finally { rmSync(work,{recursive:true,force:true}); }
