/* ===========================================================
   06-sfx.js — 枪声音效（audio 资源由 build.js 内嵌成 data URI）
   =========================================================== */

const Sfx = {
  ctx: null,
  buffers: {},
  loading: {},
  muted: false,

  audioContext() {
    if (this.ctx) return this.ctx;
    try {
      const AC = (typeof AudioContext !== 'undefined') ? AudioContext
        : (typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext));
      if (!AC) return null;
      this.ctx = new AC();
    } catch (e) { this.ctx = null; }
    return this.ctx;
  },

  async preload(name) {
    const src = audioSource(name);
    if (!src) return null;
    if (this.buffers[name]) return this.buffers[name];
    if (this.loading[name]) return this.loading[name];
    const ctx = this.audioContext();
    if (!ctx || typeof fetch !== 'function') return null;
    this.loading[name] = (async () => {
      try {
        const ab = await (await fetch(src)).arrayBuffer();
        const buf = await new Promise((resolve, reject) => {
          try {
            const p = ctx.decodeAudioData(ab, resolve, reject);
            if (p && p.then) p.then(resolve, reject);
          } catch (e) { reject(e); }
        });
        this.buffers[name] = buf;
        return buf;
      } catch (e) {
        return null;
      } finally {
        delete this.loading[name];
      }
    })();
    return this.loading[name];
  },

  preloadAll() {
    const audio = DATA.audio || {};
    for (const name in audio) this.preload(name);
  },

  async play(name, volume) {
    if (this.muted || !name) return;
    const src = audioSource(name);
    if (!src) return;
    try {
      const ctx = this.audioContext();
      if (!ctx) return;
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
      let buf = this.buffers[name];
      if (!buf) buf = await this.preload(name);
      if (!buf) return;
      const s = ctx.createBufferSource();
      s.buffer = buf;
      const g = ctx.createGain();
      const master = clamp((Settings().音量 == null ? 70 : Settings().音量) / 100, 0, 1);
      g.gain.value = ((typeof volume === 'number') ? volume : 0.55) * master;
      s.connect(g);
      g.connect(ctx.destination);
      s.start(0);
    } catch (e) {}
  }
};

function playGunSound(gun) {
  if (!gun || !gun.音效) return;
  Sfx.play(gun.音效, 0.55);
}
