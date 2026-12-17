// Cofre do site publicado. Cada galeria e cada foto ficam cifradas (AES-256-GCM).
// A chave vem no link, depois do "#k=". O navegador nunca envia essa parte a servidor nenhum.
// Aqui a galeria é decifrada no próprio navegador, e a página usa os mesmos endereços de sempre
// (/api/g/…, /media/…), só que respondidos daqui, sem servidor.
(() => {
  const BASE = document.documentElement.dataset.base || '/';
  const MAGIC = [68, 68, 118, 49]; // "DDv1"
  const id = location.pathname.slice(BASE.length).split('/').filter(Boolean)[1] || '';
  const store = (() => { try { return localStorage; } catch { return null; } })();
  const getKey = (gid) => { try { return store?.getItem('dk:' + gid) || sessionStorage.getItem('dk:' + gid); } catch { return null; } };
  const putKey = (gid, k) => { try { store?.setItem('dk:' + gid, k); } catch {} try { sessionStorage.setItem('dk:' + gid, k); } catch {} };

  // 1. a chave do link vai para o armazenamento local e sai do endereço (as rotas #read, #see continuam iguais)
  const m = location.hash.match(/^#k=([A-Za-z0-9_-]{43})(?:[&/](.*))?$/);
  if (m && id) {
    putKey(id, m[1]);
    history.replaceState(null, '', location.pathname + location.search + (m[2] ? '#' + m[2] : ''));
  }

  const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4)), (c) => c.charCodeAt(0));
  const enc = new TextEncoder();
  const keys = new Map(); // id → CryptoKey
  async function cryptoKey(gid) {
    if (!keys.has(gid)) {
      const k = getKey(gid);
      if (!k) throw new Error('sem chave');
      keys.set(gid, crypto.subtle.importKey('raw', b64(k), 'AES-GCM', false, ['decrypt']));
    }
    return keys.get(gid);
  }
  // um objeto cifrado: "DDv1" + 12 bytes de IV + texto cifrado; o caminho entra como dado autenticado
  async function open(gid, name) {
    const r = await fetch(`${BASE}d/${gid}/${name}`, { cache: 'force-cache' });
    if (!r.ok) throw new Error('arquivo indisponível');
    const buf = new Uint8Array(await r.arrayBuffer());
    if (MAGIC.some((b, i) => buf[i] !== b)) throw new Error('formato inválido');
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.subarray(4, 16), additionalData: enc.encode(`${gid}/${name}`) },
      await cryptoKey(gid), buf.subarray(16));
  }

  // 2. manifestos: a galeria aberta traz também as chaves das outras que estão na mesma pilha
  const manifests = new Map();
  function manifest(gid) {
    if (!manifests.has(gid)) manifests.set(gid, open(gid, 'm.bin').then((b) => {
      const man = JSON.parse(new TextDecoder().decode(b));
      for (const [oid, o] of Object.entries(man.ring || {})) {
        putKey(oid, o.k);
        if (!manifests.has(oid)) manifests.set(oid, Promise.resolve({ files: o.files }));
      }
      return man;
    }));
    return manifests.get(gid);
  }

  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    const p = new URL(url, location.href).pathname;
    const mm = p.match(/\/api\/g\/([^/]+)$/);
    if (mm) {
      try { const man = await manifest(decodeURIComponent(mm[1])); return new Response(JSON.stringify(man.gallery), { headers: { 'Content-Type': 'application/json' } }); }
      catch (e) { return new Response(JSON.stringify({ error: e.message }), { status: 404 }); }
    }
    return realFetch(input, init);
  };

  // 3. fotos: a página pede /media/<galeria>/<tamanho>/<foto>; aqui isso vira uma imagem decifrada na memória
  const MARK = '#m/';
  const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  window.mediaURL = (gid, kind, pid) => `${PIXEL}${MARK}${gid}/${kind}/${pid}`;
  const blobs = new Map();
  const parse = (v) => { const i = String(v).indexOf(MARK); return i < 0 ? null : String(v).slice(i + MARK.length).split('/'); };
  async function bytes(gid, kind, pid) {
    const man = await manifest(gid);
    const f = man.files?.[pid];
    const names = f && (kind === 'thumb' ? [f.t] : kind === 'preview' ? [f.p] : f.o);
    if (!names || !names[0]) throw new Error('foto indisponível');
    const parts = [];
    for (const n of names) parts.push(await open(gid, n)); // em ordem: cada parte é verificada antes de seguir
    return parts;
  }
  function blobURL(gid, kind, pid) {
    const k = `${gid}/${kind}/${pid}`;
    if (!blobs.has(k)) blobs.set(k, bytes(gid, kind, pid).then((parts) => URL.createObjectURL(new Blob(parts, { type: 'image/jpeg' }))));
    return blobs.get(k);
  }
  const desc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    get() { return desc.get.call(this); },
    set(v) {
      const t = parse(v);
      if (!t) return desc.set.call(this, v);
      this._want = v;
      blobURL(...t).then((u) => { if (this._want === v) desc.set.call(this, u); }).catch(() => this.dispatchEvent(new Event('error')));
    },
  });
  const fix = (img) => { const v = img.getAttribute('src'); if (v && v.includes(MARK)) img.src = v; };
  new MutationObserver((list) => {
    for (const r of list) {
      if (r.type === 'attributes') { if (r.target.tagName === 'IMG') fix(r.target); continue; }
      for (const n of r.addedNodes) if (n.nodeType === 1) { if (n.tagName === 'IMG') fix(n); else n.querySelectorAll?.('img[src*="#m/"]').forEach(fix); }
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] });

  // 4. downloads: o original decifrado (bytes idênticos aos enviados) e o ZIP montado aqui mesmo
  const toast = (t) => { try { window.toast ? window.toast(t) : null; } catch {} };
  function save(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60_000);
  }
  async function photoInfo(gid, pid) { return (await manifest(gid)).gallery.photos.find((p) => p.id === pid); }
  document.addEventListener('click', async (e) => {
    const a = e.target.closest?.('a[href*="#m/"]');
    if (!a) return;
    e.preventDefault(); e.stopPropagation();
    const [gid, kind, pid] = parse(a.getAttribute('href'));
    try {
      toast('Preparando o original…');
      const info = await photoInfo(gid, pid);
      save(new Blob(await bytes(gid, kind, pid), { type: 'application/octet-stream' }), info?.filename || pid + '.jpg');
    } catch { toast('Não foi possível baixar. Tente de novo.'); }
  }, true);

  // ZIP sem compressão (os bytes dos originais entram intactos), com nomes em UTF-8
  const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = (parts) => { let c = 0xffffffff; for (const p of parts) { const u = new Uint8Array(p); for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 0xff] ^ (c >>> 8); } return (c ^ 0xffffffff) >>> 0; };
  window.saveZip = async (gid, ids, title) => {
    const man = await manifest(gid);
    const photos = man.gallery.photos.filter((p) => !ids || ids.includes(p.id));
    if (!photos.length) return;
    const out = [], central = [], used = new Set();
    let offset = 0, i = 0;
    const now = new Date(), dt = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)), dd = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate());
    for (const p of photos) {
      toast(`Preparando o ZIP — ${++i} de ${photos.length}`);
      const parts = await bytes(gid, 'original', p.id);
      const size = parts.reduce((s, x) => s + x.byteLength, 0);
      if (offset + size > 0xfffffff0) throw new Error('ZIP grande demais');
      let name = p.filename || p.id + '.jpg', n = 2;
      const dot = name.lastIndexOf('.'), stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
      while (used.has(name.toLowerCase())) name = `${stem} (${n++})${ext}`;
      used.add(name.toLowerCase());
      const nb = enc.encode(name), crc = crc32(parts);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, dt, true); h.setUint16(12, dd, true); h.setUint32(14, crc, true); h.setUint32(18, size, true); h.setUint32(22, size, true);
      h.setUint16(26, nb.length, true); h.setUint16(28, 0, true);
      out.push(h, nb, ...parts);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, dt, true); c.setUint16(14, dd, true); c.setUint32(16, crc, true); c.setUint32(20, size, true); c.setUint32(24, size, true);
      c.setUint16(28, nb.length, true); c.setUint32(42, offset, true);
      central.push(c, nb);
      offset += 30 + nb.length + size;
    }
    const csize = central.reduce((s, x) => s + x.byteLength, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, photos.length, true); e.setUint16(10, photos.length, true);
    e.setUint32(12, csize, true); e.setUint32(16, offset, true);
    save(new Blob([...out, ...central, e], { type: 'application/zip' }), `${(title || 'Fotos').replace(/[\\/:*?"<>|]/g, '')}${ids ? ' - selecionadas' : ''}.zip`);
    toast('ZIP pronto');
  };

  // 5. o link para compartilhar leva a chave
  window.shareURL = () => { const k = getKey(id); return location.origin + location.pathname + (k ? '#k=' + k : ''); };

  // 6. sem chave: explica, em vez de uma página quebrada
  if (id && !getKey(id)) {
    window.addEventListener('DOMContentLoaded', () => {
      document.body.innerHTML = '<div class="lock"><div><span class="cap">Link incompleto</span><h1>Peça o link completo</h1><p class="cap">Este endereço precisa da parte final do link enviado (depois do #).</p></div></div>';
    });
    window.__noKey = true;
  }
})();
