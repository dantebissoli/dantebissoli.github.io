// Modo "Read": a seleção vira uma revista que se folheia da esquerda para a direita.
// Usa o que gallery.html já definiu: G, media, esc, pad2, ar, isWide, looksOf,
// SECT_NAME, titleHTML, statsHTML, fmt, openLb.

const A4 = 297 / 210;
const MAG = { pages: [], s: 0, built: false, pw: 0 };
const magSingle = () => innerWidth < 900;

// ---------------------------------------------------------------------------
// 1. Diagramação: transforma os looks em páginas
// ---------------------------------------------------------------------------
function buildMagazine() {
  const photos = G.photos.filter((p) => p.hasPreview);
  const looks = looksOf(photos);
  const coverP = photos.find((p) => p.id === G.cover) || photos[0];
  const pages = [{ t: 'cover', p: coverP }];

  // cada look começa numa página da esquerda (abre a página dupla)
  const ensureLeft = () => {
    if (pages.length % 2 === 1) return;
    const last = pages[pages.length - 1];
    if (last.t === 'duo' && !last.twin) { pages.pop(); pages.push({ t: 'single', p: last.ps[0] }, { t: 'single', p: last.ps[1] }); return; }
    if (last.t === 'quad') { pages.pop(); pages.push({ t: 'duo', ps: last.ps.slice(0, 2) }, { t: 'duo', ps: last.ps.slice(2) }); return; }
    const prev = pages[pages.length - 2];
    if (last.t === 'single' && prev && prev.t === 'single' && !isWide(last.p) && !isWide(prev.p)) { pages.splice(-2, 2, { t: 'duo', ps: [prev.p, last.p] }); return; }
    for (let j = pages.length - 1; j > 0 && !pages[j].start; j--) {
      if (pages[j].t === 'duo' && !pages[j].twin) { const d = pages[j]; pages.splice(j, 1, { t: 'single', p: d.ps[0] }, { t: 'single', p: d.ps[1] }); return; }
    }
    pages.push({ t: 'blank' });
  };

  const pattern = ['full', 'duo', 'single', 'quad', 'full', 'duo', 'single', 'full'];
  looks.forEach((l, li) => {
    ensureLeft();
    const units = [];
    for (const p of l.photos) { if (p.pair && units.length) units[units.length - 1].push(p); else units.push([p]); }
    const [first, ...rest] = units;
    // abertura do look: a foto mais forte em página cheia
    if (first.length > 1) pages.push({ t: 'duo', ps: first, twin: true, start: true });
    else pages.push({ t: isWide(first[0]) ? 'single' : 'full', p: first[0], start: true });
    let k = li % pattern.length;
    for (let i = 0; i < rest.length;) {
      const u = rest[i];
      if (u.length > 1) { pages.push({ t: 'duo', ps: u, twin: true }); i++; continue; }
      if (isWide(u[0])) { pages.push({ t: 'single', p: u[0] }); i++; continue; }
      let want = pattern[k++ % pattern.length];
      const need = { single: 1, full: 1, duo: 2, quad: 4 }[want];
      const got = [];
      for (let j = i; j < rest.length && got.length < need; j++) {
        if (rest[j].length > 1 || isWide(rest[j][0])) break;
        got.push(rest[j][0]);
      }
      if (want === 'quad' && got.length < 4) want = got.length >= 2 ? 'duo' : 'single';
      if (want === 'duo' && got.length < 2) want = 'single';
      if (want === 'duo') { pages.push({ t: 'duo', ps: got.slice(0, 2) }); i += 2; }
      else if (want === 'quad') { pages.push({ t: 'quad', ps: got.slice(0, 4) }); i += 4; }
      else { pages.push({ t: want, p: got[0] || u[0] }); i++; }
    }
  });
  pages.push({ t: 'back' });
  MAG.pages = pages;
  MAG.built = true;
}

// ---------------------------------------------------------------------------
// 2. Cada tipo de página
// ---------------------------------------------------------------------------
const big = () => MAG.pw * (devicePixelRatio || 1) > 900;
const pimg = (p, cls = '', hi = false) => {
  const img = `<img class="${cls}" data-src="${media(hi && big() ? 'preview' : 'thumb', p.id)}" alt="" draggable="false">`;
  return cls.includes('zoomable') ? `<a class="zoom ${cls.includes('bleed') ? 'bleedwrap' : ''}" href="#" data-pid="${p.id}">${img}</a>` : img;
};
const num = (p) => pad2(G.photos.indexOf(p) + 1);

// informações do modelo na contracapa (só o que estiver preenchido)
const BACK_INFO = [['altura', 'Altura'], ['torax', 'Tórax / Busto'], ['cintura', 'Cintura'], ['quadril', 'Quadril'],
  ['sapato', 'Sapato'], ['olhos', 'Olhos'], ['cabelo', 'Cabelo'], ['nacionalidade', 'Nacionalidade']];

function pageHTML(i) {
  const pg = MAG.pages[i];
  if (!pg) return '';
  const side = i === 0 ? 'right' : i % 2 ? 'left' : 'right';
  let inner = '';
  switch (pg.t) {
    case 'cover':
      inner = coverHTML(myCover(), 'preview') || `<div class="hc"><h1 class="hc-name">${titleHTML(G.title)}</h1></div>`;
      break;
    case 'full':
      inner = pimg(pg.p, 'bleed zoomable', true);
      break;
    case 'single':
      inner = `<div class="pad single-pg"><div class="fr">${pimg(pg.p, 'zoomable', true)}</div></div>`;
      break;
    case 'duo':
      inner = `<div class="pad duo-pg ${pg.twin ? 'twin' : ''}">${pg.ps.map((p) => `<figure>${pimg(p, 'zoomable')}</figure>`).join('')}</div>`;
      break;
    case 'quad':
      inner = `<div class="pad quad-pg">${pg.ps.map((p) => `<figure>${pimg(p, 'zoomable')}</figure>`).join('')}</div>`;
      break;
    case 'blank':
      inner = '';
      break;
    case 'back': {
      const m = G.model || {};
      const info = BACK_INFO.filter(([k]) => (m[k] || '').trim());
      inner = `<div class="pad back-pg">
        ${info.length ? `<dl class="binfo">${info.map(([k, l]) => `<div><dt class="cap">${l}</dt><dd>${esc(m[k])}</dd></div>`).join('')}</dl>` : ''}
      </div>`;
      break;
    }
  }
  const st = (pg.t === 'cover' || pg.t === 'back') && G.meta && G.meta.cover ? ' st-' + (G.meta.coverStyle || 'revista') : '';
  return `<div class="pg pg-${pg.t} ${side}${st}">${inner}</div>`;
}

// ---------------------------------------------------------------------------
// 3. Visualizador: a folha dobra a partir da ponta, como virando com a mão
//    (StPageFlip, licença MIT — public/vendor/page-flip.browser.js)
// ---------------------------------------------------------------------------
let PF = null;

function magSize() {
  const stage = $('#magStage');
  const single = magSingle();
  const navW = single ? 0 : 84;
  const W = stage.clientWidth - navW * 2 - (single ? 24 : 0);
  const H = stage.clientHeight - (single ? 16 : 40);
  return Math.max(120, Math.floor(Math.min(single ? W : W / 2, H / A4)));
}

function mountFlip(startPage = 0) {
  if (PF) { try { PF.destroy(); } catch {} PF = null; }
  $('#bookwrap')?.remove();
  const wrap = document.createElement('div');
  wrap.id = 'bookwrap';
  wrap.className = 'bookwrap';
  wrap.innerHTML = '<div class="shadow"></div><div class="stackL"></div><div class="stackR"></div>';
  const book = document.createElement('div');
  book.id = 'book';
  book.className = 'book';
  wrap.appendChild(book);
  $('#magStage').insertBefore(wrap, $('#magNext'));
  const pw = magSize();
  wrap.style.width = (magSingle() ? pw : pw * 2) + 'px';
  wrap.style.height = Math.round(pw * A4) + 'px';
  wrap.style.setProperty('--pw', pw + 'px');
  $('#mag').style.setProperty('--cm', pw / 21 + 'px'); // a folha A4 tem 21 cm
  MAG.pw = pw;
  book.style.width = (magSingle() ? pw : pw * 2) + 'px';
  book.style.height = Math.round(pw * A4) + 'px';
  book.style.setProperty('--pw', pw + 'px');
  book.style.setProperty('--u', pw / 100 + 'px');
  const last = MAG.pages.length - 1;
  book.innerHTML = MAG.pages.map((pg, i) =>
    `<div class="page${i === 0 || i === last ? ' cover-page' : ''}" data-density="soft">${pageHTML(i)}</div>`).join('');
  PF = new St.PageFlip(book, {
    width: pw, height: Math.round(pw * A4), size: 'fixed',
    showCover: true, usePortrait: true, autoSize: false,
    drawShadow: true, maxShadowOpacity: 0.5, flippingTime: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 950,
    showPageCorners: true, mobileScrollSupport: false,
    clickEventForward: true, swipeDistance: 30, startPage,
    disableFlipByClick: true, // clicar na foto amplia; virar é pelo canto, setas, teclado ou deslizando
  });
  PF.loadFromHTML(book.querySelectorAll('.page'));
  // no celular, um deslizar normal leva mais que 250 ms: sem isso a folha vira para o lado errado ou volta
  try { PF.getUI().swipeTimeout = 650; } catch {}
  PF.on('flip', (e) => onFlip(e.data));
  PF.on('changeOrientation', () => onFlip(PF.getCurrentPageIndex()));
  // começa a carregar as próximas fotos assim que a folha começa a virar
  PF.on('changeState', () => loadAround(PF.getCurrentPageIndex()));
  book.addEventListener('click', bookClick);
  onFlip(startPage);
  setTimeout(() => onFlip(PF.getCurrentPageIndex()), 60);
}

// carrega as fotos da página atual e das próximas (e mostra uma versão leve enquanto a nítida chega)
function loadAround(i) {
  const pages = $('#book')?.querySelectorAll('.page');
  if (!pages) return;
  for (let k = Math.max(0, i - 2); k <= Math.min(pages.length - 1, i + 5); k++) {
    pages[k].querySelectorAll('img[data-src]').forEach((im) => {
      const hi = im.dataset.src; im.removeAttribute('data-src');
      if (hi.includes('/preview/')) {
        im.src = hi.replace('/preview/', '/thumb/');
        const full = new Image(); full.onload = () => (im.src = hi); full.src = hi;
      } else im.src = hi;
    });
  }
}

// espessura da revista: folhas lidas à esquerda, folhas por ler à direita
function sheetEdges(k, dir) {
  const tones = ['#ece9e2', '#d3cec4', '#f2efe9', '#c9c4b9'];
  const out = [];
  for (let j = 1; j <= k; j++) out.push(`${dir * j}px ${j * 0.9}px 0 ${tones[j % tones.length]}`);
  return out.join(', ') || 'none';
}
function updateStacks(i) {
  const wrap = $('#bookwrap'); if (!wrap) return;
  const n = MAG.pages.length, max = Math.max(3, Math.min(9, Math.round(n / 5)));
  const portrait = PF && PF.getOrientation && PF.getOrientation() === 'portrait';
  const read = Math.round(max * (i / (n - 1))), left = max - read;
  const L = wrap.querySelector('.stackL'), R = wrap.querySelector('.stackR');
  const closedFront = i === 0, closedBack = !portrait && i >= n - 1;
  wrap.classList.toggle('closed-front', closedFront && !portrait);
  wrap.classList.toggle('closed-back', closedBack);
  wrap.classList.toggle('portrait', !!portrait);
  L.style.boxShadow = portrait || closedFront ? 'none' : sheetEdges(Math.max(1, read), -1);
  R.style.boxShadow = closedBack ? 'none' : sheetEdges(Math.max(1, left), 1);
}

function onFlip(i) {
  MAG.s = i;
  loadAround(i);
  updateStacks(i);
  const n = MAG.pages.length;
  const portrait = PF && PF.getOrientation && PF.getOrientation() === 'portrait';
  let shown = [i];
  if (!portrait && i > 0 && i < n - 1) shown = i % 2 ? [i, i + 1] : [i - 1, i];
  $('#magCount').textContent = `${shown.filter((x) => x < n).map((x) => pad2(x + 1)).join('–')} / ${pad2(n)}`;
  $('#magProg').style.transform = `scaleX(${(i + 1) / n})`;
  $('#magPrev').disabled = i === 0;
  $('#magNext').disabled = i >= n - 1 || (!portrait && i === n - 2);
  if (location.hash.startsWith('#read') && location.hash !== '#read/' + (i + 1)) history.replaceState(null, '', '#read/' + (i + 1));
}

function bookClick(e) {
  if (PF && PF.getState() !== 'read') return; // a folha está virando: não abre nada por baixo
  const go = e.target.closest('[data-go]');
  if (go) { e.preventDefault(); PF.flip(+go.dataset.go, 'bottom'); return; }
  const z = e.target.closest('a.zoom');
  if (z) { e.preventDefault(); openLb(G.photos.findIndex((p) => p.id === z.dataset.pid), G.photos); }
}

function magNext() { PF && PF.flipNext('bottom'); }
function magPrev() { PF && PF.flipPrev('bottom'); }

function openMag() {
  if (!MAG.built) buildMagazine();
  $('#mag').classList.add('open');
  const want = parseInt((location.hash.split('/')[1] || '1'), 10) - 1;
  // espera o layout da tela abrir para medir o espaço
  setTimeout(() => mountFlip(Math.min(Math.max(0, isNaN(want) ? 0 : want), MAG.pages.length - 1)), 30);
}
function closeMag() { $('#mag')?.classList.remove('open'); }

function magKeys(e) {
  if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); magNext(); }
  if (e.key === 'ArrowLeft') magPrev();
  if (e.key === 'Escape') location.hash = '';
}

function initMag() {
  $('#magPrev').onclick = magPrev;
  $('#magNext').onclick = magNext;
  let t, lastW = innerWidth, lastH = innerHeight;
  addEventListener('resize', () => {
    if (!$('#mag').classList.contains('open')) return;
    clearTimeout(t);
    t = setTimeout(() => {
      if (Math.abs(innerWidth - lastW) < 40 && Math.abs(innerHeight - lastH) < 40) return;
      lastW = innerWidth; lastH = innerHeight;
      mountFlip(PF ? PF.getCurrentPageIndex() : 0);
    }, 250);
  });
}
