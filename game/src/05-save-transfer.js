/* ===========================================================
   05-save-transfer.js — 存档导出 / 导入
   导出流程：JSON → ZIP（deflate，浏览器不支持时退回 store）→ AES-GCM 加密。
   密码在打包时从项目根目录 key.txt 读取并内嵌到页面（window.GAME_KEY）。
   =========================================================== */

const SaveTransfer = (() => {
  const MAGIC = [0x53, 0x48, 0x47, 0x31]; /* "SHG1" */
  const SALT_LEN = 16;
  const IV_LEN = 12;
  const ITER = 100000;

  /* ---------- 基础工具 ---------- */
  const crcTable = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function u16(dv, o) { return dv.getUint16(o, true); }
  function u32(dv, o) { return dv.getUint32(o, true); }
  function w16(dv, o, v) { dv.setUint16(o, v, true); }
  function w32(dv, o, v) { dv.setUint32(o, v >>> 0, true); }
  function concat(parts) {
    let n = 0;
    for (const p of parts) n += p.length;
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }
  function utf8(s) { return new TextEncoder().encode(s); }
  function text(bytes) { return new TextDecoder().decode(bytes); }
  function getCrypto() {
    try {
      if (typeof crypto !== 'undefined' && crypto) return crypto;
      if (typeof window !== 'undefined' && window.crypto) return window.crypto;
    } catch (e) {}
    return null;
  }
  function getCompression() {
    try {
      if (typeof CompressionStream !== 'undefined') return CompressionStream;
      if (typeof window !== 'undefined' && window.CompressionStream) return window.CompressionStream;
    } catch (e) {}
    return null;
  }
  function getDecompression() {
    try {
      if (typeof DecompressionStream !== 'undefined') return DecompressionStream;
      if (typeof window !== 'undefined' && window.DecompressionStream) return window.DecompressionStream;
    } catch (e) {}
    return null;
  }

  /* ---------- 极简 ZIP（单文件） ---------- */
  async function deflateRaw(bytes) {
    const CS = getCompression();
    if (!CS) return null;
    try {
      const stream = new Blob([bytes]).stream().pipeThrough(new CS('deflate-raw'));
      const ab = await new Response(stream).arrayBuffer();
      return new Uint8Array(ab);
    } catch (e) { return null; }
  }
  async function inflateRaw(bytes) {
    const DS = getDecompression();
    if (!DS) throw new Error('no inflate');
    const stream = new Blob([bytes]).stream().pipeThrough(new DS('deflate-raw'));
    const ab = await new Response(stream).arrayBuffer();
    return new Uint8Array(ab);
  }
  async function zipPack(name, data) {
    const nameBytes = utf8(name);
    const crc = crc32(data);
    const deflated = await deflateRaw(data);
    const method = deflated ? 8 : 0;
    const body = deflated || data;
    const now = new Date();
    const dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | ((now.getSeconds() >> 1) & 31);
    const dosDate = (((now.getFullYear() - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    w32(lv, 0, 0x04034b50); w16(lv, 4, 20); w16(lv, 6, 0x0800); w16(lv, 8, method);
    w16(lv, 10, dosTime); w16(lv, 12, dosDate); w32(lv, 14, crc);
    w32(lv, 18, body.length); w32(lv, 22, data.length); w16(lv, 26, nameBytes.length); w16(lv, 28, 0);
    local.set(nameBytes, 30);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    w32(cv, 0, 0x02014b50); w16(cv, 4, 20); w16(cv, 6, 20); w16(cv, 8, 0x0800);
    w16(cv, 10, method); w16(cv, 12, dosTime); w16(cv, 14, dosDate);
    w32(cv, 16, crc); w32(cv, 20, body.length); w32(cv, 24, data.length);
    w16(cv, 28, nameBytes.length); w16(cv, 30, 0); w16(cv, 32, 0);
    w16(cv, 34, 0); w16(cv, 36, 0); w32(cv, 38, 0); w32(cv, 42, 0);
    central.set(nameBytes, 46);

    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    w32(ev, 0, 0x06054b50); w16(ev, 4, 0); w16(ev, 6, 0);
    w16(ev, 8, 1); w16(ev, 10, 1); w32(ev, 12, central.length); w32(ev, 16, local.length + body.length); w16(ev, 20, 0);
    return concat([local, body, central, eocd]);
  }

  async function zipUnpack(bytes, wantedName) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    /* 从文件尾找 EOCD */
    let eo = -1;
    const min = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= min; i--) {
      if (u32(dv, i) === 0x06054b50) { eo = i; break; }
    }
    if (eo < 0) throw new Error('bad zip');
    const count = u16(dv, eo + 10);
    const cdSize = u32(dv, eo + 12);
    const cdOff = u32(dv, eo + 16);
    let p = cdOff;
    for (let i = 0; i < count; i++) {
      if (u32(dv, p) !== 0x02014b50) throw new Error('bad central');
      const method = u16(dv, p + 10);
      const crc = u32(dv, p + 16);
      const compSize = u32(dv, p + 20);
      const nameLen = u16(dv, p + 28);
      const extraLen = u16(dv, p + 30);
      const commentLen = u16(dv, p + 32);
      const localOff = u32(dv, p + 42);
      const name = text(bytes.slice(p + 46, p + 46 + nameLen));
      if (name === wantedName) {
        if (u32(dv, localOff) !== 0x04034b50) throw new Error('bad local');
        const lNameLen = u16(dv, localOff + 26);
        const lExtraLen = u16(dv, localOff + 28);
        const start = localOff + 30 + lNameLen + lExtraLen;
        const raw = bytes.slice(start, start + compSize);
        const data = method === 8 ? await inflateRaw(raw) : raw;
        if (crc32(data) !== crc) throw new Error('crc');
        return { name: name, data: data };
      }
      p += 46 + nameLen + extraLen + commentLen;
    }
    throw new Error('not found');
  }

  /* ---------- 加密 ---------- */
  async function deriveKey(password, salt) {
    const c = getCrypto();
    if (!c || !c.subtle) throw new Error('no crypto');
    const base = await c.subtle.importKey('raw', utf8(password), 'PBKDF2', false, ['deriveKey']);
    return c.subtle.deriveKey(
      { name: 'PBKDF2', salt: salt, iterations: ITER, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function encryptBytes(data, password) {
    const c = getCrypto();
    if (!c || !c.subtle) throw new Error('no crypto');
    const salt = c.getRandomValues(new Uint8Array(SALT_LEN));
    const iv = c.getRandomValues(new Uint8Array(IV_LEN));
    const key = await deriveKey(password, salt);
    const header = concat([new Uint8Array(MAGIC), salt, iv]);
    const ct = new Uint8Array(await c.subtle.encrypt(
      { name: 'AES-GCM', iv: iv, additionalData: header, tagLength: 128 }, key, data));
    return concat([header, ct]);
  }
  async function decryptBytes(data, password) {
    if (!data || data.length < MAGIC.length + SALT_LEN + IV_LEN + 16) throw new Error('bad');
    for (let i = 0; i < MAGIC.length; i++) if (data[i] !== MAGIC[i]) throw new Error('bad magic');
    const salt = data.slice(MAGIC.length, MAGIC.length + SALT_LEN);
    const iv = data.slice(MAGIC.length + SALT_LEN, MAGIC.length + SALT_LEN + IV_LEN);
    const header = data.slice(0, MAGIC.length + SALT_LEN + IV_LEN);
    const ct = data.slice(header.length);
    const c = getCrypto();
    if (!c || !c.subtle) throw new Error('no crypto');
    const key = await deriveKey(password, salt);
    return new Uint8Array(await c.subtle.decrypt(
      { name: 'AES-GCM', iv: iv, additionalData: header, tagLength: 128 }, key, ct));
  }

  function embeddedPassword() {
    try {
      return (typeof window !== 'undefined' && typeof window.GAME_KEY === 'string') ? window.GAME_KEY : '';
    } catch (e) { return ''; }
  }

  /* ---------- 导出 ---------- */
  async function exportBytes() {
    const password = embeddedPassword();
    if (!password) throw new Error('no key');
    syncAndSave();
    const json = JSON.stringify(Save.data);
    const zip = await zipPack('save.json', utf8(json));
    return encryptBytes(zip, password);
  }

  function stamp() {
    const d = new Date();
    return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + pad2(d.getHours()) + pad2(d.getMinutes());
  }

  async function exportSave() {
    try {
      const enc = await exportBytes();
      const blob = new Blob([enc], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'shihuang_save_' + stamp() + '.zip';
      document.body.appendChild(a);
      a.click();
      if (a.remove) a.remove();
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) {} }, 4000);
      toast('存档已导出');
    } catch (e) {
      /* 有意设计，不是缺陷：
         导出失败时只提示“导出失败”，绝不提示“没有加载到密码”等具体原因，
         防止用户据此反推密钥。请勿改成详细报错。 */
      toast('导出失败');
    }
  }

  /* ---------- 导入 ---------- */
  async function importBytes(bytes) {
    try {
      const password = embeddedPassword();
      if (!password) throw new Error('no key');
      if (Raid.world) throw new Error('in raid');
      const zip = await decryptBytes(bytes, password);
      const entry = await zipUnpack(zip, 'save.json');
      const obj = JSON.parse(text(entry.data));
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('bad save');
      Save.data = Save.normalize(obj);
      Save.flush();
      initGrids();
      App.selected = null;
      App.mapSel = null;
      renderShelter();
      renderActions();
      toast('导入成功');
      return true;
    } catch (e) {
      /* 有意设计，不是缺陷：
         导入失败时只提示“导入失败”，不提示未加载密码、解密失败、格式错误等，
         防止用户据此反推密钥。请勿改成详细报错。 */
      toast('导入失败');
      return false;
    }
  }

  let importInput = null;
  function pickImportFile() {
    try {
      if (!importInput) {
        importInput = document.createElement('input');
        importInput.type = 'file';
        importInput.accept = '.zip,application/zip,application/octet-stream';
        importInput.style.display = 'none';
        importInput.addEventListener('change', async () => {
          const f = importInput.files && importInput.files[0];
          if (!f) return;
          try {
            const buf = await f.arrayBuffer();
            await importBytes(new Uint8Array(buf));
          } catch (e) {
            /* 同上：失败只显示“导入失败” */
            toast('导入失败');
          }
          importInput.value = '';
        });
        document.body.appendChild(importInput);
      }
      importInput.value = '';
      importInput.click();
    } catch (e) {
      toast('导入失败');
    }
  }

  return {
    zipPack: zipPack, zipUnpack: zipUnpack,
    encryptBytes: encryptBytes, decryptBytes: decryptBytes,
    exportBytes: exportBytes, exportSave: exportSave,
    importBytes: importBytes, pickImportFile: pickImportFile
  };
})();
