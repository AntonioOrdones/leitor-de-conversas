'use strict';

(() => {
  const $ = id => document.getElementById(id);
  const screen = $('messages');
  const panel = $('panel');
  const profile = $('profile');
  const bar = $('toolbar');
  const source = $('file');
  const portable = $('local-chat') && location.protocol === 'file:';
  const manifest = portable && $('local-files') ? JSON.parse($('local-files').textContent) : null;
  const localKey = 'leitor:9863767d:';
  const readPref = (key, fallback) => {
    try { return JSON.parse(localStorage.getItem(localKey + key)) ?? fallback; }
    catch { return fallback; }
  };
  function savePref(key, value) {
    try { localStorage.setItem(localKey + key, JSON.stringify(value)); }
    catch { toast('Esta preferência vale só para esta sessão.'); }
  }
  const starred = new Set();
  const opened = new Map();
  let favoriteKey;
  const sourceLabel = file => file.name || 'Conversa exportada';
  const selected = new Set();
  const nf = new Intl.NumberFormat('pt-BR');
  const longDay = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
  const monthYear = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
  const friendly = (day, formatter = longDay) => formatter.format(new Date(day + 'T12:00:00'));
  const typeName = {
    photo: 'Foto', video: 'Vídeo', audio: 'Áudio', doc: 'Documento', sticker: 'Figurinha',
    empty: 'Registro sem texto', system: 'Aviso', call: 'Ligação', deleted: 'Mensagem apagada',
    missing: 'Mídia indisponível', text: 'Mensagem',
  };
  const state = {
    start: 0, end: 0, hits: [], active: -1, query: '', searching: false,
    selecting: false, history: [], font: readPref('size', 16),
    dark: readPref('dark', false), seconds: readPref('seconds', false), saved: false, busy: false,
  };
  let chat, original, rows = [], allMedia = [], scrollTimer, scrollFrame, toastTimer;
  let panelBack, panelClean, lastFocus;
  const bytesLabel = n => n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB'
    : Math.max(1, Math.round(n / 1024)) + ' KB';
  const preview = row => row.text || row.file?.label || typeName[row.kind];
  const meta = row => (row.kind === 'system' ? 'Aviso' : row.sender) + ' · ' + row.date + ' ' + row.time;
  const byId = (a, b) => a - b;
  function el(tag, cls = '', text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function btn(label, action, icon, cls = '', size = 23, solid = false) {
    const button = el('button', cls);
    button.type = 'button';
    button.title = label;
    button.setAttribute('aria-label', label);
    if (icon) button.append(glyph(icon, size, solid));
    else button.textContent = label;
    button.onclick = action;
    return button;
  }
  function action(label, icon, fn, note = '') {
    const item = btn(label, fn, icon, 'action');
    const copy = el('span', 'acttext', label);
    if (note) copy.append(el('small', '', note));
    item.append(copy, glyph('right', 15));
    return item;
  }
  function box(...items) {
    const group = el('div', 'group');
    group.append(...items.filter(Boolean));
    return group;
  }
  function toast(label) {
    $('toast').textContent = label;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3100);
  }
  function avatar(name, large = false) {
    const names = name.replace(/^~/u, '').trim().split(/\s+/);
    const first = Array.from(names[0])[0] || '?';
    const last = names.length > 1 ? Array.from(names.at(-1))[0] : '';
    return el('span', 'avatar' + (large ? ' large' : ''), first + last);
  }
  function updateTheme() {
    document.documentElement.classList.toggle('dark', state.dark);
    document.documentElement.style.setProperty('--font', state.font + 'px');
    document.querySelector('meta[name=theme-color]').content = state.dark ? '#17191b' : '#f7f8f8';
  }
  function status() {
    $('clock').textContent = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }
  status();
  setInterval(status, 15000);
  $('signal').innerHTML = '<svg viewBox="0 0 75 18" width="75" height="18" fill="currentColor" aria-hidden="true"><rect x="1" y="10" width="3" height="5" rx="1"/><rect x="6" y="8" width="3" height="7" rx="1"/><rect x="11" y="5" width="3" height="10" rx="1"/><rect x="16" y="2" width="3" height="13" rx="1"/><path d="M24 6Q34-2 44 6l-2.3 2.2Q34 2 26.3 8.2zm3.6 3.5Q34 4.4 40.4 9.5l-2.3 2.2q-4-3.1-8.2 0zm3.5 3.3q3-2.5 5.8 0L34 16Z"/><rect x="48.5" y="3" width="23" height="12" rx="3.4" fill="none" stroke="currentColor" opacity=".5"/><rect x="50" y="4.5" width="19.7" height="9" rx="2"/><path d="M73 7q3 2 0 4Z"/></svg>';
  updateTheme();
  $('brand').append(glyph('bubble', 40));
  $('assurance').prepend(glyph('lock', 14));
  $('choose').onclick = () => source.click();
  $('chooseFolder').prepend(glyph('folder', 20));
  $('forget').onclick = async () => {
    if (!confirm('Apagar a cópia protegida deste navegador? O arquivo original permanecerá intacto.')) return;
    try {
      await Vault.clear();
      state.saved = false;
      gateState();
      $('notice').textContent = 'Cópia local apagada.';
    } catch { $('notice').textContent = 'Não foi possível remover a cópia. Verifique as permissões do navegador.'; }
  };
  function gateState() {
    $('unlock').hidden = $('forget').hidden = !state.saved;
    $('welcome').textContent = state.saved ? 'Conversa protegida' : 'Leitor de conversas';
    $('intro').textContent = state.saved ? 'Digite a senha que você escolheu neste navegador.'
      : 'Escolha o ZIP ou TXT do WhatsApp para Android ou iPhone. Para arquivos grandes, você também pode abrir a pasta extraída.';
    $('choose').className = state.saved ? 'linkbtn' : 'primary';
    $('choose').textContent = state.saved ? 'Abrir outros arquivos' : 'Escolher arquivos';
  }
  function loading(value, message) {
    state.busy = value;
    $('notice').textContent = message;
    for (const b of $('gate').querySelectorAll('button,input')) b.disabled = value;
  }
  $('unlock').onsubmit = async e => {
    e.preventDefault();
    if (state.busy) return;
    loading(true, 'Abrindo…');
    try {
      const file = await Vault.open($('key').value, p => {
        $('notice').textContent = 'Abrindo… ' + Math.round(p * 100) + '%';
      });
      await start(file);
    } catch { loading(false, 'Senha incorreta ou cópia indisponível. Você também pode reabrir o ZIP original.'); }
    $('key').value = '';
  };
  function fileError(error) {
    return error?.constructor === Error ? error.message :
      'Não consegui ler o arquivo. Se estiver na nuvem, baixe uma cópia para o computador. Também é possível usar “Extrair tudo” e abrir a pasta.';
  }
  async function importFile(file) {
    if (!file || state.busy) return;
    loading(true, 'Abrindo a conversa…');
    try { await start(file); }
    catch (error) {
      const message = fileError(error);
      loading(false, message);
      if (chat || panel.open) filePicker(message, file);
    }
  }
  function collectChildren(data, file) {
    for (const child of data.children) {
      opened.set(child, 'Dentro de ' + sourceLabel(file) + ' · ' + bytesLabel(child.size));
    }
  }
  function fileSummary(data) {
    const available = new Set(data.rows.filter(r => r.file && data.entries.has(r.file.id)).map(r => r.file.id)).size;
    const range = data.rows[0].date + ' a ' + data.rows.at(-1).date;
    return data.format + ' · ' + range + ' · ' + nf.format(data.rows.length) + ' registros · ' +
      (available ? nf.format(available) + (available === 1 ? ' anexo' : ' anexos') : 'somente texto');
  }
  function filePicker(error = '', failed = null) {
    const body = show('Arquivos selecionados');
    if (failed) {
      const warning = el('div', 'read-error');
      warning.setAttribute('role', 'alert');
      warning.append(el('strong', '', sourceLabel(failed)), el('p', '', error));
      body.append(warning);
    }
    body.append(box(action('Escolher mais arquivos', 'file', () => source.click(), 'ZIP ou TXT do WhatsApp'),
      action('Abrir pasta extraída', 'folder', chooseFolder, 'Selecione a pasta com o TXT e as mídias')));
    if ([...opened.keys()].some(file => file.unpack)) {
      body.append(el('p', 'archive-note', 'O pacote contém ZIPs internos. Escolha um deles para ler a conversa. O histórico principal depende do TXT da exportação.'));
    }
    const items = [];
    for (const [file, note] of opened) {
      const entry = action(sourceLabel(file), original === file ? 'check' : file.members ? 'folder' : 'file', () => {
        if (file === original) closePanel();
        else return importFile(file);
      }, note);
      entry.classList.add('source-item');
      items.push(entry);
    }
    if (items.length) body.append(box(...items));
  }
  async function chooseFiles(files) {
    if (!files.length || state.busy) return;
    if (files.length === 1) return importFile(files[0]);
    if (files.some(f => /\.txt$/i.test(f.name)) && files.some(f => !/\.(zip|txt)$/i.test(f.name))) {
      return importFile(Reader.folder(files));
    }
    // Keep just the handles and a short description for inactive sources.
    loading(true, 'Lendo arquivos…');
    for (const [i, file] of files.entries()) {
      $('notice').textContent = 'Lendo arquivo ' + (i + 1) + ' de ' + files.length + '…';
      try {
        const data = await Reader.load(file);
        if (data.children) collectChildren(data, file);
        else opened.set(file, fileSummary(data));
      }
      catch (error) { opened.set(file, fileError(error)); }
    }
    loading(false, '');
    filePicker();
  }
  const folderInput = $('folder');
  function chooseFolder() {
    if (!('webkitdirectory' in folderInput)) {
      const warning = 'Neste navegador, use “Escolher arquivos” para abrir o ZIP ou o TXT. No computador, Chrome e Edge também permitem selecionar a pasta.';
      if (panel.open) toast(warning);
      else $('notice').textContent = warning;
      return;
    }
    folderInput.click();
  }
  $('chooseFolder').onclick = chooseFolder;
  folderInput.onchange = () => {
    const files = Array.from(folderInput.files);
    folderInput.value = '';
    if (files.length) return importFile(Reader.folder(files));
  };
  source.onchange = () => {
    const files = Array.from(source.files);
    source.value = '';
    return chooseFiles(files);
  };
  addEventListener('dragover', event => event.preventDefault());
  addEventListener('drop', event => {
    event.preventDefault();
    if (!manifest) chooseFiles(Array.from(event.dataTransfer.files));
  });
  function hasFile(row) { return !!(manifest?.[row.file.id] || chat.entries.has(row.file.id)); }
  function fileSize(row) { return manifest?.[row.file.id]?.size ?? chat.entries.get(row.file.id)?.size; }
  async function start(file) {
    let selectedArchive;
    if (file.unpack) {
      const pending = show('Abrindo ZIP interno');
      pending.append(el('p', 'archive-note', 'Lendo ' + sourceLabel(file) + ' no aparelho…'));
      selectedArchive = await file.unpack();
    }
    const data = await Reader.load(selectedArchive || file);
    if (data.children) {
      collectChildren(data, file);
      loading(false, '');
      filePicker();
      return;
    }
    const previous = chat?.sha === data.sha ? currentId() : null;
    clearTimeout(delay);
    clearTimeout(scrollTimer);
    $('floatingDay').hidden = true;
    playing?.pause();
    playing = null;
    selected.clear();
    state.selecting = false;
    state.history = [];
    state.query = '';
    mediaQuery = '';
    activeTab = 0;
    galleryRendered = 0;
    $('print').replaceChildren();
    if (panel.open) closePanel();
    $('gate').inert = false;
    chat = data;
    original = file;
    // Preserve the compressed parent handle, not another uncompressed copy.
    state.nested = !!selectedArchive;
    rows = data.rows;
    const savedSide = readPref('side:' + data.sha, null);
    if (Number.isInteger(savedSide) && data.names[savedSide]) setRightSide(savedSide);
    else state.right = data.names.length > 2 ? -1 : data.names.length - 1;
    opened.set(file, fileSummary(data));
    favoriteKey = 'favorites:' + chat.sha;
    const legacy = localKey === 'leitor:' + data.legacy + ':' ? readPref('favorites', []) : [];
    starred.clear();
    const stored = readPref(favoriteKey, legacy);
    if (Array.isArray(stored)) {
      for (const id of stored) if (Number.isInteger(id) && rows[id]) starred.add(id);
    }
    allMedia = rows.filter(r => ['photo', 'video', 'sticker'].includes(r.kind));
    $('gate').hidden = true;
    $('chat').hidden = false;
    $('side').replaceChildren(new Option('Todos', ''), ...data.names.map(n => new Option(n.replace(/^~/u, '').split(' ')[0], n)));
    $('when').min = rows[0].day;
    $('when').max = rows.at(-1).day;
    loading(false, '');
    mainHeader();
    resetSearch();
    toolbar();
    renderAt(previous ?? rows.length - 1, previous === null ? 'bottom' : 'center');
    if (!manifest && !chat.entries.size) toast('Esta exportação contém somente texto.');
  }
  function setRightSide(index) {
    state.right = index;
    for (const row of rows) row.out = !!row.sender && row.sender === chat.names[index];
  }
  function titleName() {
    if (!chat.names.length) return 'Avisos da conversa';
    if (chat.names.length > 2) return 'Conversa em grupo';
    const name = chat.names.length === 1 ? chat.names[0] : chat.names[1 - state.right];
    return name.replace(/^~/u, '').trim() || name;
  }
  function mainHeader() {
    const name = titleName();
    const contact = btn('Dados da conversa', showInfo, null, 'contact');
    const caption = el('span', 'contact-text');
    caption.append(el('strong', '', name), el('small', '', 'Reconstrução do texto exportado'));
    contact.replaceChildren(avatar(name), caption);
    profile.replaceChildren(
      btn('Opções da conversa', menu, 'back', 'back', 26),
      contact, btn('Mídias, links e docs', () => collection(), 'photo'),
      btn('Pesquisar', () => searchMode(true), 'search'),
    );
  }
  function toolbar() {
    bar.replaceChildren();
    if (state.selecting) {
      bar.append(btn('Cancelar', endSelection, null, 'linkbtn'),
        el('span', 'flexcenter', nf.format(selected.size) + ' selecionada(s)'),
        btn('Ações da seleção', selectionMenu, 'more'));
    } else if (state.searching) {
      const label = state.hits.length ? (nf.format(state.active + 1) + ' de ' + nf.format(state.hits.length))
        : state.query || $('side').value || $('when').value ? 'Sem resultados' : 'Pesquisar';
      const count = btn(label, () => results(state.hits, 'Resultados'), null, 'hitcount');
      count.disabled = !state.hits.length;
      const before = btn('Resultado anterior', () => moveHit(-1), 'up');
      const after = btn('Próximo resultado', () => moveHit(1), 'down');
      before.disabled = after.disabled = state.hits.length < 2;
      const list = btn('Listar resultados', () => results(state.hits, 'Resultados'), 'bubble');
      list.disabled = !state.hits.length;
      bar.append(before, after, count, list, btn('Ir para data', () => calendar(), 'calendar'));
    } else {
      const search = btn('Pesquisar na conversa', () => searchMode(true), 'search', 'pill', 17);
      search.append(el('span', '', 'Pesquisar na conversa'));
      bar.append(btn('Mais opções', menu, 'plus', '', 26), search,
        btn('Ir para data', () => calendar(), 'calendar'), btn('Favoritas', favorites, 'star'));
    }
  }

  // Local previews are created lazily and released when a message leaves the DOM.
  const dispose = new WeakMap();
  const watch = new IntersectionObserver(entries => {
    for (const item of entries) {
      if (!item.isIntersecting) continue;
      watch.unobserve(item.target);
      item.target.loadMedia?.();
    }
  }, { rootMargin: '220px' });
  function cleanup(node) {
    if (node.isConnected) return;
    watch.unobserve(node);
    dispose.get(node)?.();
    for (const child of node.children) cleanup(child);
  }
  new MutationObserver(changes => {
    for (const change of changes) for (const node of change.removedNodes) {
      if (node.nodeType === 1) cleanup(node);
    }
  }).observe($('phone'), { subtree: true, childList: true });

  async function fileURL(row, playback = false) {
    if (manifest) {
      const audio = playback && row.kind === 'audio';
      return (audio ? 'compativel/' : 'arquivos/') + row.file.id + '.' + (audio ? 'm4a' : row.file.ext);
    }
    return URL.createObjectURL(await chat.getBlob(row, playback));
  }
  function revoke(url) { if (url?.startsWith('blob:')) URL.revokeObjectURL(url); }
  async function attach(node, row, onError) {
    let url;
    try {
      url = await fileURL(row, true);
      if (!node.isConnected) { revoke(url); return; }
      dispose.set(node, () => {
        node.onerror = null;
        if (node.pause) { node.pause(); node.removeAttribute('src'); node.load(); }
        revoke(url);
      });
      node.onerror = onError;
      node.src = url;
    } catch { onError(); }
  }

  function thumbnail(row, grid = false) {
    const video = row.kind === 'video';
    const b = btn(typeName[row.kind] + ' de ' + meta(row), e => {
      e.stopPropagation();
      if (state.selecting && !panel.open) toggleSelected(row);
      else showFile(row, grid ? collectionReturn() : null);
    }, null, (grid ? 'tile' : 'visual') + (row.kind === 'sticker' ? ' sticker' : ''));
    b.replaceChildren();
    if (hasFile(row)) {
      const thumb = el(video ? 'video' : 'img');
      if (video) {
        thumb.muted = true;
        thumb.preload = 'metadata';
        thumb.playsInline = true;
        thumb.onloadedmetadata = () => { if (thumb.duration > 0.2) thumb.currentTime = 0.1; };
      } else { thumb.alt = typeName[row.kind]; thumb.decoding = 'async'; }
      b.append(thumb);
      b.loadMedia = () => attach(thumb, row, () => thumb.replaceWith(glyph(video ? 'video' : 'photo', 30)));
      watch.observe(b);
      if (video) {
        const overlay = el('span', 'playbadge');
        overlay.append(glyph('play', 18, true));
        b.append(overlay);
      }
    } else b.append(glyph(video ? 'video' : 'photo', 26), el('span', '', grid ? '' : 'Abrir com o ZIP'));
    return b;
  }

  let playing;
  function audioBubble(row) {
    const holder = el('div', 'sound');
    const player = el('audio');
    player.preload = 'metadata';
    const play = btn('Ouvir áudio', async e => {
      e.stopPropagation();
      if (state.selecting) { toggleSelected(row); return; }
      if (!hasFile(row) || player.error) { showFile(row); return; }
      if (!player.paused) { player.pause(); return; }
      if (!player.getAttribute('src')) return toast('Preparando o áudio. Toque em reproduzir novamente.');
      try { await player.play(); } catch { showFile(row); }
    }, 'play', 'audioplay', 24, true);
    const track = el('div', 'track');
    const seek = el('input');
    seek.type = 'range'; seek.min = 0; seek.max = 1000; seek.value = 0;
    seek.setAttribute('aria-label', 'Posição do áudio');
    const label = el('small', '', 'Áudio');
    const speed = btn('1×', e => {
      e.stopPropagation();
      player.playbackRate = player.playbackRate === 1 ? 1.5 : player.playbackRate === 1.5 ? 2 : 1;
      speed.textContent = String(player.playbackRate).replace('.', ',') + '×';
    }, null, 'speed');
    speed.title = 'Velocidade do áudio';
    speed.setAttribute('aria-label', speed.title);
    const clock = t => Number.isFinite(t) ? Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0') : 'Áudio';
    player.onloadedmetadata = () => { label.textContent = clock(player.duration); };
    player.onplay = () => {
      if (playing !== player) playing?.pause();
      playing = player;
      play.replaceChildren(glyph('pause', 24, true));
      play.setAttribute('aria-label', 'Pausar áudio');
    };
    player.onpause = () => {
      play.replaceChildren(glyph('play', 24, true));
      play.setAttribute('aria-label', 'Ouvir áudio');
    };
    player.ontimeupdate = () => {
      if (player.duration) seek.value = 1000 * player.currentTime / player.duration;
      label.textContent = clock(player.ended ? player.duration : player.currentTime);
    };
    seek.oninput = () => { if (player.duration) player.currentTime = player.duration * seek.value / 1000; };
    seek.onclick = e => e.stopPropagation();
    track.append(seek, label);
    holder.append(player, play, track, speed);
    if (hasFile(row)) {
      holder.loadMedia = () => attach(player, row, () => { label.textContent = 'Abrir arquivo'; });
      watch.observe(holder);
    } else label.textContent = 'Anexar ZIP';
    return holder;
  }
  function highlight(target, text, needle = state.query) {
    if (!needle) { target.append(text); return; }
    const hay = Reader.fold(text);
    const term = Reader.fold(needle);
    if (!term || !hay.includes(term)) { target.append(text); return; }
    // Map accent-insensitive matches back to their original UTF-16 positions.
    let pos = 0;
    const index = [];
    for (const c of text) {
      for (let i = 0; i < Reader.fold(c).length; i++) index.push(pos);
      pos += c.length;
    }
    index.push(pos);
    let last = 0;
    for (let i = hay.indexOf(term); i !== -1; i = hay.indexOf(term, last)) {
      target.append(text.slice(index[last], index[i]));
      last = i + term.length;
      target.append(el('mark', '', text.slice(index[i], index[last])));
    }
    target.append(text.slice(index[last]));
  }
  function format(target, text) {
    if (state.query) { highlight(target, text); return; }
    let last = 0;
    const tags = { '*': 'strong', '_': 'em', '~': 's' };
    for (const m of text.matchAll(/(?<!\S)([*_~])([^\s\n](?:[^\n]*?[^\s\n])?)\1(?=[\s!.,?]|$)/gu)) {
      target.append(text.slice(last, m.index), el(tags[m[1]], '', m[2]));
      last = m.index + m[0].length;
    }
    target.append(text.slice(last));
  }
  function anchor(link, label = link.label) {
    const a = el('a');
    a.href = link.href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer nofollow';
    a.referrerPolicy = 'no-referrer';
    a.onclick = e => { e.stopPropagation(); if (state.selecting) e.preventDefault(); };
    highlight(a, label);
    return a;
  }
  function messageText(row, full = false) {
    const span = el('span', 'msgtext');
    const short = !full && !state.query && row.text.length > 720;
    const text = short ? row.text.slice(0, 650) : row.text;
    let last = 0;
    for (const link of row.links) {
      if (link.start + link.label.length > text.length) break;
      format(span, text.slice(last, link.start));
      span.append(anchor(link));
      last = link.start + link.label.length;
    }
    format(span, text.slice(last));
    if (short) {
      span.append('… ', btn('Ler mais', e => {
        e.stopPropagation();
        span.replaceWith(messageText(row, true));
      }, null, 'readmore'));
    }
    return span;
  }
  function fileCard(row) {
    const open = btn('Abrir ' + row.file.label, e => {
      e.stopPropagation();
      if (state.selecting) toggleSelected(row);
      else showFile(row);
    }, null, 'filecard');
    const label = el('strong');
    highlight(label, row.file.label);
    const ext = row.file.ext.toUpperCase() || 'ARQ';
    const badge = el('span', 'badge ' + row.file.ext, ext);
    const info = el('span');
    info.append(label, el('small', '', fileSize(row) ? bytesLabel(fileSize(row)) : 'Abrir com o ZIP'));
    open.replaceChildren(badge, info, glyph('right', 14));
    return open;
  }
  function message(row) {
    const outer = el('article', 'item ' + (row.out ? 'out' : 'in') + ' ' + row.kind);
    outer.setAttribute('role', 'listitem');
    outer.dataset.id = row.id;
    outer.dataset.day = row.day;
    const prev = rows[row.id - 1];
    const groupStart = !prev || prev.day !== row.day || prev.sender !== row.sender || prev.kind === 'system';
    if (groupStart) outer.classList.add('first');
    if (!prev || prev.day !== row.day) outer.append(el('div', 'date', friendly(row.day)));
    const wrap = el('div', 'wrap');
    const bubble = el('div', 'bubble');
    bubble.tabIndex = 0;
    bubble.title = meta(row);
    bubble.setAttribute('aria-label', meta(row));
    const openMenu = () => state.selecting ? toggleSelected(row) : messageMenu(row);
    bubble.onkeydown = e => {
      if (e.target === bubble && ['Enter', ' '].includes(e.key)) { e.preventDefault(); openMenu(); }
    };
    bubble.onclick = e => {
      if (e.target.closest('button, a, input') || getSelection()?.toString()) return;
      openMenu();
    };
    bubble.oncontextmenu = e => {
      if (!e.target.closest('a') && !getSelection()?.toString()) { e.preventDefault(); openMenu(); }
    };
    if (state.selecting) {
      if (selected.has(row.id)) outer.classList.add('chosen');
      wrap.append(btn('Selecionar registro ' + (row.id + 1), () => toggleSelected(row),
        'select', 'choose-row', 22));
    }
    if (row.kind === 'system') {
      if (!row.id) bubble.append(glyph('lock', 13));
      bubble.append(messageText(row));
    } else {
      if (chat.names.length > 2 && groupStart) bubble.append(el('strong', 'author', row.sender));
      if (row.kind === 'audio') bubble.append(audioBubble(row));
      if (['photo', 'video', 'sticker'].includes(row.kind)) bubble.append(thumbnail(row));
      if (row.kind === 'doc') bubble.append(fileCard(row));
      if (row.kind === 'call') {
        const missed = row.text.includes('perdida');
        const icon = el('span', 'call-ico' + (missed ? ' missed' : ''));
        icon.append(glyph(row.text.includes('vídeo') ? 'video' : 'call', 20));
        const call = el('div', 'callinfo');
        const detail = el('span');
        const [what, ...rest] = row.text.split('. ');
        const label = el('strong');
        highlight(label, what);
        const note = el('small');
        highlight(note, rest.join('. '));
        detail.append(label, note);
        call.append(icon, detail);
        bubble.append(call);
      } else {
        if (['deleted', 'missing', 'empty'].includes(row.kind)) bubble.append(glyph('ban', 16));
        if (row.kind === 'empty') bubble.append(el('em', '', 'Registro sem texto'));
        if (row.text && !(row.kind === 'doc' && row.text === row.file.label)) bubble.append(messageText(row));
      }
      const stamp = el('span', 'stamp');
      if (starred.has(row.id)) stamp.append(glyph('star', 12, true));
      if (row.edited) stamp.append('Editada ');
      const time = el('time', '', state.seconds ? row.time : row.time.slice(0, 5));
      time.dateTime = row.day + 'T' + row.time;
      stamp.append(time);
      bubble.append(stamp);
    }
    if (row.kind === 'system' && starred.has(row.id)) bubble.prepend(glyph('star', 12, true));
    wrap.append(bubble);
    outer.append(wrap);
    return outer;
  }

  // Keep a bounded DOM while scrolling in either direction. Browser scroll
  // anchoring is disabled so that only the explicit anchor adjustment applies.
  const item = id => screen.querySelector('[data-id="' + id + '"]');
  function currentId() {
    const top = screen.getBoundingClientRect().top;
    for (const node of screen.children) if (node.getBoundingClientRect().bottom > top + 4) return +node.dataset.id;
    return state.start;
  }
  function fill(a, b) {
    const part = document.createDocumentFragment();
    for (let i = a; i < b; i++) part.append(message(rows[i]));
    return part;
  }
  function renderAt(id, how = 'center', flash = false) {
    state.start = Math.max(0, id - 48);
    state.end = Math.min(rows.length, id + 49);
    screen.replaceChildren(fill(state.start, state.end));
    const target = item(id);
    screen.scrollTop = how === 'bottom' ? screen.scrollHeight : how === 'top' ? target.offsetTop
      : target.offsetTop - Math.max(8, (screen.clientHeight - target.offsetHeight) / 2);
    if (flash) target.classList.add('flash');
    updateJumps();
  }
  function keepPlace(update) {
    const id = currentId();
    const offset = item(id).getBoundingClientRect().top - screen.getBoundingClientRect().top;
    update?.();
    screen.replaceChildren(fill(state.start, state.end));
    screen.scrollTop = item(id).offsetTop - offset;
  }
  function updateJumps() {
    const host = $('jumps');
    host.replaceChildren();
    if (state.history.length) host.append(btn('Voltar ao trecho anterior', () => {
      const id = state.history.pop();
      renderAt(id, 'center', true);
    }, 'arrow', 'round', 20));
    if (state.end < rows.length || screen.scrollHeight - screen.clientHeight - screen.scrollTop > 240) {
      host.append(btn('Fim da conversa', () => jump(rows.length - 1, 'bottom'), 'down', 'round', 23));
    }
  }
  function onScroll() {
    scrollFrame = null;
    if (!chat || $('chat').hidden) return;
    if (screen.scrollTop < 480 && state.start > 0) {
      const anchor = screen.firstElementChild;
      const initial = anchor.offsetTop;
      const start = Math.max(0, state.start - 36);
      screen.prepend(fill(start, state.start));
      state.start = start;
      while (state.end - state.start > 156) { screen.lastElementChild.remove(); state.end--; }
      screen.scrollTop += anchor.offsetTop - initial;
    } else if (screen.scrollHeight - screen.scrollTop - screen.clientHeight < 480 && state.end < rows.length) {
      const end = Math.min(rows.length, state.end + 36);
      screen.append(fill(state.end, end));
      state.end = end;
      const anchor = screen.lastElementChild;
      const before = anchor.offsetTop;
      const top = screen.scrollTop;
      while (state.end - state.start > 156) { screen.firstElementChild.remove(); state.start++; }
      screen.scrollTop = top + anchor.offsetTop - before;
    }
    updateJumps();
    const tag = $('floatingDay');
    const visible = currentId();
    tag.textContent = friendly(rows[visible].day);
    tag.hidden = (state.start === 0 && screen.scrollTop < 24) ||
      (state.end === rows.length && screen.scrollHeight - screen.scrollTop - screen.clientHeight < 20);
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => { tag.hidden = true; }, 1100);
  }
  screen.onscroll = () => { if (!scrollFrame) scrollFrame = requestAnimationFrame(onScroll); };
  function jump(id, how = 'center', remember = true) {
    const old = currentId();
    if (remember && old !== id) {
      state.history.push(old);
      if (state.history.length > 24) state.history.shift();
    }
    closePanel();
    renderAt(id, how, how === 'center');
  }

  function resetSearch() {
    state.searching = false;
    state.query = $('term').value = $('side').value = $('when').value = '';
    state.hits = [];
    state.active = -1;
    $('find').hidden = true;
  }
  function searchMode(enable) {
    closePanel();
    if (state.selecting) endSelection();
    keepPlace(() => {
      if (!enable) resetSearch();
      else { state.searching = true; $('find').hidden = false; }
      toolbar();
    });
    if (enable) $('term').focus();
  }
  function doSearch() {
    state.query = $('term').value.trim();
    const who = $('side').value, day = $('when').value;
    state.hits = state.query || who || day ? Reader.search(rows, state.query, who, day) : [];
    state.active = state.hits.length - 1;
    if (state.active >= 0) renderAt(state.hits[state.active].id, 'center', true);
    else keepPlace();
    toolbar();
  }
  function moveHit(step) {
    const n = state.hits.length;
    if (!n) return;
    state.active = (state.active + step + n) % n;
    renderAt(state.hits[state.active].id, 'center', true);
    toolbar();
  }
  let delay;
  $('term').oninput = () => {
    clearTimeout(delay);
    delay = setTimeout(() => { if (state.searching) doSearch(); }, 135);
  };
  $('side').onchange = $('when').onchange = doSearch;
  $('resetFilter').onclick = () => { $('side').value = $('when').value = ''; doSearch(); };
  $('cancel').onclick = () => searchMode(false);
  $('term').onkeydown = e => {
    if (e.key === 'Enter') {
      clearTimeout(delay);
      if (state.query !== $('term').value.trim()) doSearch();
      else moveHit(e.shiftKey ? 1 : -1);
    }
  };

  function closePanel() {
    if (!panel.open) return;
    panelClean?.();
    panelClean = panelBack = null;
    panel.close();
    panel.replaceChildren();
    $('chat').inert = false;
    $('gate').inert = false;
    lastFocus?.focus({ preventScroll: true });
  }
  function show(title, back = null, className = '') {
    if (!panel.open) lastFocus = document.activeElement;
    panelClean?.();
    panelClean = null;
    panelBack = back;
    panel.className = className;
    const head = el('header', 'phead');
    const heading = el('h2', '', title);
    heading.id = 'panelTitle';
    head.append(back ? btn('Voltar', back, 'back') : el('span'), heading,
      btn('Fechar', closePanel, 'close', '', 19));
    const body = el('div', 'pbody');
    panel.replaceChildren(head, body);
    $('chat').inert = true;
    $('gate').inert = true;
    if (!panel.open) panel.show();
    head.querySelector('button')?.focus({ preventScroll: true });
    return body;
  }
  function saveTextOnly() { return state.nested || original.members || original.size >= 700 * 1024 * 1024; }
  function menu() {
    const body = show('Conversa');
    const extras = [];

    if (!portable) extras.push(action(saveTextOnly() ? 'Guardar só o texto com senha' : 'Guardar com senha', 'lock', protect,
      state.saved ? 'Substituir a cópia deste navegador' : 'Opcional, só neste navegador'));
    if (!portable) extras.push(action('Fechar conversa', 'box', () => location.reload()));
    body.append(box(!manifest && action('Trocar arquivo', 'folder', filePicker,
      opened.size + (opened.size === 1 ? ' arquivo aberto' : ' arquivos selecionados')),
      action('Dados da conversa', 'info', showInfo),
      action('Mídias, links e docs', 'photo', () => collection()),
      action('Favoritas', 'star', favorites),
      action('Pesquisar', 'search', () => searchMode(true))),
    box(action('Ir para a data', 'calendar', () => calendar(menu)),
      action('Início da conversa', 'first', () => jump(0, 'top'), rows[0].date),
      action('Fim da conversa', 'last', () => jump(rows.length - 1, 'bottom'), rows.at(-1).date)),
    box(action('Selecionar mensagens', 'select', () => startSelection()),
      action('Aparência', 'sun', appearance), ...extras));
  }
  function appearance() {
    const body = show('Aparência', menu);
    const options = el('div', 'sizes');
    for (const size of [14, 16, 18, 20]) {
      const b = btn('A', () => {
        keepPlace(() => { state.font = size; savePref('size', size); updateTheme(); });
        appearance();
      });
      b.style.fontSize = size + 'px';
      b.setAttribute('aria-label', 'Tamanho ' + size);
      b.classList.toggle('active', size === state.font);
      options.append(b);
    }
    const controls = [action(state.dark ? 'Modo claro' : 'Modo escuro', state.dark ? 'sun' : 'moon', () => {
      state.dark = !state.dark;
      savePref('dark', state.dark);
      updateTheme();
      appearance();
    })];
    controls.push(action(state.seconds ? 'Ocultar segundos' : 'Mostrar segundos', 'info', () => {
      keepPlace(() => { state.seconds = !state.seconds; savePref('seconds', state.seconds); });
      appearance();
    }));
    if (matchMedia('(min-width: 620px)').matches) {
      controls.push(action($('phone').classList.contains('wide') ? 'Formato de iPhone' : 'Ampliar leitura',
        'size', () => {
          keepPlace(() => $('phone').classList.toggle('wide'));
          appearance();
        }));
    }
    body.append(el('h3', '', 'Tamanho do texto'), box(options), box(...controls));
  }
  function showInfo() {
    const body = show('Dados da conversa');
    const intro = el('div', 'identity');
    const title = titleName();
    intro.append(avatar(title, true), el('h2', '', title),
      el('p', '', chat.format + ' · ' + (chat.names.length === 2 ? 'Conversa com ' + chat.names[state.right] :
        chat.names.length === 1 ? 'Um remetente' : nf.format(chat.names.length) + ' participantes')));
    const total = new Set(rows.filter(r => r.file).map(r => r.file.id)).size;
    const available = new Set(rows.filter(r => r.file && hasFile(r)).map(r => r.file.id)).size;
    if (chat.names.length > 1) {
      const align = el('select', 'align-side');
      align.setAttribute('aria-label', 'Remetente à direita');
      if (chat.names.length > 2) align.append(new Option('Todos à esquerda', '-1'));
      chat.names.forEach((name, i) => align.append(new Option(name, String(i))));
      align.value = String(state.right);
      align.onchange = () => {
        setRightSide(Number(align.value));
        savePref('side:' + chat.sha, state.right);
        keepPlace(mainHeader);
        showInfo();
      };
      const control = el('label', 'align-label', 'Remetente à direita');
      control.append(align);
      intro.append(control);
    }
    const reversals = rows.filter((r, i) => i > 0 && r.day + r.time < rows[i - 1].day + rows[i - 1].time);
    const details = el('div', 'details');
    details.append(el('strong', '', 'Reconstrução do texto exportado'),
      el('p', '', 'Esta tela foi gerada a partir do arquivo de texto. Não é uma captura original do WhatsApp. Não há confirmação de entrega ou leitura.'),
      el('p', '', 'Os horários seguem o arquivo, sem conversão de fuso. Registros vazios, avisos e mídias omitidas permanecem identificados.'),
      el('p', '', 'Toque em uma mensagem para consultar o trecho original. Os segundos aparecem somente quando constam no arquivo.'),
      el('small', '', 'SHA-256 do texto aberto'), el('code', '', chat.sha));
    body.append(intro, box(action('Mídias, links e docs', 'photo', () => collection(),
      nf.format(available) + ' de ' + nf.format(total) + ' anexos disponíveis'),
    action('Favoritas', 'star', favorites, nf.format(starred.size)),
    action('Pesquisar', 'search', () => searchMode(true))),
    box(action(nf.format(rows.length) + ' registros', 'calendar', () => calendar(showInfo),
      rows[0].date + ' a ' + rows.at(-1).date),
    reversals.length && action('Horários fora de sequência', 'info', () => results(reversals, 'Horários fora de sequência'),
      reversals.length + ' registros com horário anterior ao precedente. Ordem original mantida.'),
    action('Baixar texto original', 'downfile', () => download(new Blob([chat.raw], { type: 'text/plain' }), '_chat.txt')),
    !manifest && action('Trocar arquivo', 'folder', filePicker, sourceLabel(original))),
    box(details));
  }
  function calendar(back = null) {
    const body = show('Ir para a data', back);
    const input = el('input', 'dayinput');
    input.type = 'date';
    input.setAttribute('aria-label', 'Data da conversa');
    input.min = rows[0].day; input.max = rows.at(-1).day; input.value = rows[currentId()].day;
    const go = () => {
      if (!input.value || !input.checkValidity()) return toast('Escolha uma data no período da conversa.');
      const row = rows.find(r => r.day >= input.value);
      if (!row) return;
      if (row.day !== input.value) toast('Sem registros nesse dia. Exibindo ' + row.date + '.');
      jump(row.id, 'top');
    };
    const ref = el('input');
    ref.type = 'number'; ref.min = '1'; ref.max = String(rows.length); ref.inputMode = 'numeric';
    ref.placeholder = 'Número de 1 a ' + nf.format(rows.length);
    ref.setAttribute('aria-label', 'Número do registro');
    const locate = () => {
      const id = Number(ref.value) - 1;
      if (Number.isInteger(id) && rows[id]) jump(id);
      else toast('Use um número de registro válido.');
    };
    const point = el('div', 'details');
    point.append(ref, btn('Ir para o registro', locate, null, 'primary'));
    const picker = el('div', 'details');
    picker.append(input, btn('Ir para o dia', go, null, 'primary'));
    const months = new Map();
    for (const row of rows) {
      const key = row.day.slice(0, 7);
      if (!months.has(key)) months.set(key, { first: row, count: 0 });
      months.get(key).count++;
    }
    body.append(box(picker), box(point), el('h3', '', 'Meses com registros'), box(...Array.from(months.values(), m =>
      action(friendly(m.first.day, monthYear), 'calendar', () => jump(m.first.id, 'top'), nf.format(m.count) + ' registros'))));
  }
  function protect() {
    const body = show('Guardar neste navegador', menu);
    const copy = saveTextOnly() ? new File([chat.raw], '_chat.txt') : original;
    const form = el('form', 'details');
    const password = el('input'), again = el('input');
    for (const field of [password, again]) {
      field.type = 'password'; field.required = true; field.minLength = 10; field.autocomplete = 'new-password';
    }
    password.placeholder = 'Senha com 10 caracteres ou mais';
    again.placeholder = 'Repita a senha';
    password.setAttribute('aria-label', password.placeholder);
    again.setAttribute('aria-label', again.placeholder);
    const submit = el('button', 'primary', 'Guardar com senha');
    const progress = el('p');
    progress.setAttribute('role', 'status');
    if (copy !== original) form.append(el('p', '', 'Para pastas, ZIPs internos ou ZIPs grandes, a cópia protegida guarda o texto. Abra o original para acessar as mídias.'));
    if (state.saved) form.append(el('p', '', 'Apenas uma cópia pode ficar salva. Ao guardar este arquivo, você substituirá a cópia protegida anterior.'));
    form.append(el('p', '', 'A cópia de ' + bytesLabel(copy.size) + ' ficará criptografada neste navegador. A senha será pedida ao reabrir o site.'),
      el('p', '', 'Mantenha o original. O navegador pode remover dados locais e não há recuperação de senha.'),
      password, again, submit, progress);
    form.onsubmit = async e => {
      e.preventDefault();
      if (state.busy) return;
      if (password.value !== again.value) { progress.textContent = 'As senhas não coincidem.'; return; }
      state.busy = submit.disabled = true;
      progress.textContent = 'Preparando a cópia…';
      try {
        await Vault.save(copy, password.value, p => { progress.textContent = 'Guardando… ' + Math.round(p * 100) + '%'; });
        state.saved = true;
        if (form.isConnected) closePanel();
        toast('Cópia protegida neste navegador.');
      } catch { toast('Sem espaço ou permissão para guardar. Mantenha o ZIP original.'); }
      finally { password.value = again.value = ''; state.busy = submit.disabled = false; }
    };
    body.append(box(form));
  }
  function resultRow(row, onClick) {
    const b = btn('Ver registro ' + (row.id + 1), onClick, null, 'result');
    const summary = el('span');
    const text = preview(row);
    let start = Math.max(0, Reader.fold(text).indexOf(Reader.fold(state.query)) - 32);
    if (start < 8) start = 0;
    highlight(summary, (start ? '…' : '') + text.slice(start, start + 185) + (text.length > start + 185 ? '…' : ''));
    b.replaceChildren(el('small', '', meta(row)), summary);
    return b;
  }
  function pageItems(host, items, make, size = 48) {
    let count = 0;
    const more = btn('Mostrar mais', append, null, 'moreitems');
    function append() {
      more.remove();
      const end = Math.min(items.length, count + size);
      while (count < end) host.append(make(items[count], count++));
      if (count < items.length) host.append(more);
    }
    append();
  }
  function results(items, title) {
    const body = show(title + ' (' + nf.format(items.length) + ')');
    if (!items.length) {
      body.append(el('p', 'empty-state', 'Toque em uma mensagem e escolha “Favoritar” para encontrá-la aqui.'));
      return;
    }
    const list = box();
    body.append(list);
    pageItems(list, [...items].reverse(), row => resultRow(row, () => {
      if (items === state.hits) { state.active = state.hits.indexOf(row); toolbar(); }
      jump(row.id);
    }));
  }
  function favorites() {
    results([...starred].sort(byId).map(i => rows[i]).filter(Boolean), 'Favoritas');
  }
  const mediaTabs = ['Mídias', 'Áudios', 'Links', 'Docs'];
  let activeTab = 0, mediaQuery = '', galleryRendered = 0;
  function collectionReturn() {
    const offset = panel.querySelector('.items')?.scrollTop || 0;
    const shown = galleryRendered;
    return () => collection(activeTab, mediaQuery, offset, shown);
  }
  function collection(tab = 0, filter = '', offset = 0, shown = 0) {
    const body = show('Mídias, links e docs', null, 'collection');
    const search = el('input');
    search.type = 'search'; search.autocomplete = 'off'; search.placeholder = 'Pesquisar nos arquivos e links';
    search.setAttribute('aria-label', search.placeholder);
    search.value = filter;
    const tabs = el('div', 'tabs');
    const summary = el('small', 'total');
    const host = el('div', 'items');
    const media = [
      allMedia, rows.filter(r => r.kind === 'audio'),
      rows.flatMap(row => row.links.map(link => ({ row, link }))), rows.filter(r => r.kind === 'doc'),
    ].map(items => items.slice().reverse());
    function build(k, restoring = false) {
      activeTab = k;
      mediaQuery = search.value;
      const query = Reader.fold(mediaQuery.trim());
      for (const [i, b] of Array.from(tabs.children).entries()) {
        b.classList.toggle('active', k === i); b.setAttribute('aria-pressed', k === i);
      }
      const filtered = media[k].filter(entry => {
        const row = entry.row || entry;
        return !query || row.index.includes(query) || Reader.fold(row.sender).includes(query);
      });
      summary.textContent = nf.format(filtered.length) + (filtered.length === 1 ? ' item' : ' itens');
      host.replaceChildren();
      host.scrollTop = 0;
      galleryRendered = 0;
      if (!filtered.length) { host.append(el('p', 'empty-state', 'Nenhum item encontrado.')); return; }
      let last = '', list;
      const more = btn('Mostrar mais', () => next(48), null, 'moreitems');
      function next(amount) {
        more.remove();
        const end = Math.min(filtered.length, galleryRendered + amount);
        while (galleryRendered < end) {
          const entry = filtered[galleryRendered++];
          const row = entry.row || entry;
          const month = friendly(row.day, monthYear);
          if (month !== last) {
            list = el('div', k === 0 ? 'grid' : 'group');
            host.append(el('h3', '', month), list);
            last = month;
          }
          if (k === 0) list.append(thumbnail(row, true));
          else if (k === 2) {
            const card = el('div', 'linkcard');
            card.append(el('small', '', meta(row)), anchor(entry.link),
              btn('Ver na conversa', () => jump(row.id), null, 'linkbtn'));
            list.append(card);
          } else {
            const b = action(k === 1 ? 'Áudio · ' + row.time.slice(0, 5) : row.file.label,
              k === 1 ? 'audio' : 'file', () => showFile(row, collectionReturn()),
              row.sender.split(' ')[0] + ' · ' + row.date + (fileSize(row) ? ' · ' + bytesLabel(fileSize(row)) : ''));
            list.append(b);
          }
        }
        if (galleryRendered < filtered.length) host.append(more);
      }
      next(restoring ? Math.max(48, shown) : 48);
      if (restoring) host.scrollTop = offset;
    }
    mediaTabs.forEach((title, k) => tabs.append(btn(title, () => build(k))));
    search.oninput = () => build(activeTab);
    body.append(search, tabs, summary, host);
    build(tab, true);
  }
  function downloadURL(url, name) {
    const a = el('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
  }
  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    downloadURL(url, name);
    setTimeout(() => revoke(url), 60000);
  }
  async function saveItem(row) {
    try {
      const url = await fileURL(row);
      const filename = row.file.ext === 'pdf' && !/\.pdf$/i.test(row.file.name)
        ? row.file.name.replace(/\.+$/u, '') + '.pdf' : row.file.name;
      downloadURL(url, filename.replace(/[\\/:*?"<>|]/g, '-'));
      setTimeout(() => revoke(url), 60000);
    } catch (error) { toast(fileError(error)); }
  }
  async function showFile(row, back = null) {
    const { file } = row;
    const where = allMedia.indexOf(row);
    const body = show(typeName[row.kind] + (where < 0 ? '' : ' ' + (where + 1) + ' de ' + allMedia.length),
      back, 'viewer');
    playing?.pause();
    const caption = el('div', 'view-meta');
    caption.append(el('strong', '', row.sender), el('small', '', row.date + ' às ' + row.time));
    const stage = el('div', 'stage');
    const bottom = el('div', 'view-actions');
    const details = el('div', 'view-name', file.label);
    if (row.text && row.text !== file.label) details.prepend(el('p', '', row.text));
    if (fileSize(row)) details.append(el('small', '', bytesLabel(fileSize(row))));
    body.append(caption, stage, details, bottom);
    const change = delta => {
      if (allMedia[where + delta]) showFile(allMedia[where + delta], back);
    };
    if (where >= 0) {
      const left = btn('Mídia anterior', () => change(-1), 'back');
      const right = btn('Próxima mídia', () => change(1), 'right');
      left.disabled = where === 0; right.disabled = where === allMedia.length - 1;
      bottom.append(left, right);
      let origin;
      stage.ontouchstart = e => { if (e.touches.length === 1) origin = e.touches[0]; else origin = null; };
      stage.ontouchend = e => {
        if (stage.classList.contains('zoomed') || !origin || row.kind === 'video') return;
        const dx = origin.clientX - e.changedTouches[0].clientX;
        if (Math.abs(dx) > 65 && Math.abs(origin.clientY - e.changedTouches[0].clientY) < 45) change(dx > 0 ? 1 : -1);
      };
    }
    bottom.append(btn('Ver na conversa', () => jump(row.id), 'bubble'));
    if (!hasFile(row)) {
      const empty = el('div', 'empty-state');
      empty.append(el('p', '', 'Esse anexo não está na versão aberta. Escolha o ZIP ou a pasta que contém o arquivo.'),
        btn('Escolher ZIP', () => source.click(), null, 'primary'),
        btn('Abrir pasta extraída', chooseFolder, null, 'linkbtn'));
      stage.append(empty); return;
    }
    bottom.append(btn('Baixar original', () => saveItem(row), 'downfile'));
    const fail = () => {
      const fallback = el('div', 'fallback');
      fallback.append(glyph('file', 46), el('p', '', 'Use um aplicativo compatível para abrir o arquivo original.'),
        btn('Baixar ' + file.ext.toUpperCase(), () => saveItem(row), null, 'primary'));
      stage.replaceChildren(fallback);
    };
    if (row.kind === 'doc') {
      if (file.ext === 'vcf') {
        try {
          const card = manifest ? manifest[file.id].contact : await (await chat.getBlob(row)).text();
          const clean = card.split(/\r?\n/).filter(l => /^(?:FN|TEL|EMAIL|ORG)(?:;|:)/i.test(l))
            .map(l => l.slice(l.indexOf(':') + 1)).join('\n');
          stage.append(el('pre', 'contactcard', clean || file.label));
        } catch { fail(); }
      } else if (file.ext === 'pdf') {
        try {
          const url = await fileURL(row);
          if (!stage.isConnected) { revoke(url); return; }
          panelClean = () => revoke(url);
          const external = el('a', 'openpdf', 'Abrir PDF');
          external.target = '_blank'; external.rel = 'noopener noreferrer'; external.href = url;
          bottom.append(external);
          const frame = el('iframe');
          frame.title = 'Prévia do PDF'; frame.src = url + '#view=FitH';
          stage.append(frame);
        } catch { fail(); }
      } else fail();
      return;
    }
    const media = el(row.kind === 'photo' || row.kind === 'sticker' ? 'img' : row.kind);
    if (media.tagName === 'IMG') {
      media.alt = file.label;
      const zoom = () => { stage.classList.toggle('zoomed'); };
      media.onclick = zoom;
      bottom.append(btn('Alterar zoom', zoom, 'zoom'));
    } else {
      media.controls = true; media.playsInline = true;
      if (row.kind === 'audio') {
        const speed = btn('1×', () => {
          media.playbackRate = media.playbackRate === 1 ? 1.5 : media.playbackRate === 1.5 ? 2 : 1;
          speed.textContent = String(media.playbackRate).replace('.', ',') + '×';
        });
        bottom.append(speed);
      }
    }
    stage.append(media);
    attach(media, row, fail);
  }

  function messageMenu(row) {
    const body = show('Mensagem');
    const isStar = starred.has(row.id);
    body.append(box(resultRow(row, () => jump(row.id))), box(
      row.file && action('Abrir ' + typeName[row.kind].toLowerCase(), 'folder', () => showFile(row, () => messageMenu(row))),
      action(isStar ? 'Remover das favoritas' : 'Favoritar', 'star', () => {
        if (isStar) starred.delete(row.id); else starred.add(row.id);
        savePref(favoriteKey, [...starred]);
        closePanel();
        item(row.id)?.replaceWith(message(row));
        toast(isStar ? 'Removida das favoritas.' : 'Marcada neste navegador.');
      }),
      action('Copiar texto', 'copy', () => copy(row.body)),
      action('Dados e texto original', 'info', () => details(row)),
      action('Selecionar mensagens', 'select', () => startSelection(row)),
      row.file && hasFile(row) && action('Baixar anexo original', 'downfile', () => saveItem(row))));
  }
  function details(row) {
    const body = show('Dados do registro', () => messageMenu(row));
    const data = el('div', 'details');
    data.append(el('strong', '', meta(row)),
      el('p', '', 'Registro ' + nf.format(row.id + 1) + ' · linha ' + nf.format(row.line) + ' do texto'),
      el('p', '', typeName[row.kind] + (row.edited ? ' · editada' : '')),
      el('pre', 'raw', row.raw));
    if (row.file && manifest) data.append(el('small', '', 'SHA-256 do anexo original'), el('code', '', manifest[row.file.id].sha));
    body.append(box(data), box(action('Copiar registro', 'copy', () => copy(row.raw)),
      action('Ver na conversa', 'bubble', () => jump(row.id))));
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Texto copiado.'); }
    catch {
      const body = show('Copiar texto');
      const field = el('textarea'); field.readOnly = true; field.value = text;
      body.append(field, el('p', '', 'Selecione e copie o trecho no seu aparelho.'));
      field.focus(); field.select();
    }
  }
  function startSelection(row) {
    closePanel();
    if (state.searching) searchMode(false);
    selected.clear();
    if (row) selected.add(row.id);
    keepPlace(() => { state.selecting = true; toolbar(); });
  }
  function endSelection() {
    closePanel();
    selected.clear();
    keepPlace(() => { state.selecting = false; toolbar(); });
  }
  function toggleSelected(row) {
    if (selected.has(row.id)) selected.delete(row.id); else selected.add(row.id);
    item(row.id)?.classList.toggle('chosen', selected.has(row.id));
    toolbar();
  }
  function selectionMenu() {
    if (!selected.size) return toast('Toque nas mensagens que deseja selecionar.');
    const selectedRows = [...selected].sort(byId).map(i => rows[i]);
    const text = ['Trechos selecionados da exportação de conversa',
      'Reconstrução em texto. A seleção pode omitir registros intermediários.',
      'SHA-256 do TXT de origem: ' + chat.sha, '',
      ...selectedRows.map(r => 'Registro ' + (r.id + 1) + ' · linha ' + r.line + '\n' + r.raw + '\n')].join('\n');
    const body = show('Seleção · ' + selected.size);
    body.append(box(action('Copiar com data e remetente', 'copy', () => copy(text)),
      action('Salvar trechos em TXT', 'downfile', () => download(new Blob([text], { type: 'text/plain;charset=utf-8' }), 'trechos.txt')),
      action('Imprimir ou salvar em PDF', 'print', () => {
        const host = $('print');
        host.replaceChildren(el('h1', '', 'Trechos da conversa exportada'),
          el('p', '', 'Reconstrução do arquivo de texto. Seleção parcial, com possíveis intervalos entre registros.'),
          el('code', '', 'SHA-256 do TXT de origem: ' + chat.sha));
        for (const r of selectedRows) {
          const article = el('article');
          article.append(el('strong', '', 'Registro ' + (r.id + 1) + ' · linha ' + r.line), el('pre', '', r.raw));
          host.append(article);
        }
        window.print();
      }),
      action('Favoritar seleção', 'star', () => {
        for (const i of selected) starred.add(i);
        savePref(favoriteKey, [...starred]);
        endSelection();
      }), action('Encerrar seleção', 'close', endSelection)));
  }
  addEventListener('afterprint', () => $('print').replaceChildren());
  addEventListener('keydown', e => {
    if (!chat && !panel.open) return;
    if (e.key === 'Escape') {
      if (panel.open) { if (panelBack) panelBack(); else closePanel(); }
      else if (state.searching) searchMode(false);
      else if (state.selecting) endSelection();
    } else if (chat && !panel.open && ((e.key.toLowerCase() === 'f' && (e.ctrlKey || e.metaKey))
        || (e.key === '/' && !/INPUT|TEXTAREA/.test(e.target.tagName)))) {
      e.preventDefault(); searchMode(true);
    } else if (panel.open && panel.classList.contains('viewer') && !e.target.closest('audio,video')) {
      if (e.key === 'ArrowLeft') panel.querySelector('[title="Mídia anterior"]')?.click();
      if (e.key === 'ArrowRight') panel.querySelector('[title="Próxima mídia"]')?.click();
    }
  });
  async function boot() {
    if (portable) {
      loading(true, 'Abrindo a conversa…');
      const raw = Uint8Array.from(atob($('local-chat').textContent.trim()), c => c.charCodeAt(0));
      try { await start(new File([raw], '_chat.txt')); }
      catch { loading(false, 'Use um navegador moderno ou selecione a exportação original.'); }
    } else {
      try { state.saved = await Vault.exists(); } catch { state.saved = false; }
      gateState();
    }
  }
  boot();
})();
