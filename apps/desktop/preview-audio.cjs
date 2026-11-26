const { spawn } = require('node:child_process');
const { existsSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const path = require('node:path');

function normalizeRoute(value) {
  if (!value || !['none', 'all', 'include', 'exclude', 'window'].includes(value.mode)) throw new Error('Modo de áudio inválido.');
  if (value.mode === 'none' || value.mode === 'all' || value.mode === 'window') return { mode: value.mode, apps: [] };
  if (!Array.isArray(value.apps) || value.apps.length > 256 || value.apps.some(name => typeof name !== 'string' || !/^[^\\/:\0]{1,240}\.exe$/i.test(name.trim()))) throw new Error('Seleção de aplicativos inválida.');
  const apps = [...new Set(value.apps.map(name => name.trim().toLowerCase()))].sort();
  if (!apps.length) throw new Error('Escolha pelo menos um aplicativo.');
  return { mode: value.mode, apps };
}

class NativeAudioRouter {
  constructor({ send, spawnProcess = spawn, executable = path.join(__dirname, '../../native/audio-router/target/x86_64-pc-windows-msvc/release/vila-audio-router.exe'), available = existsSync, ownerPid = process.pid, normalize = normalizeRoute, bindWindow, startupTimeoutMs = 8000, listTimeoutMs = 6000 }) {
    this.send = send; this.spawnProcess = spawnProcess; this.executable = executable; this.available = available; this.ownerPid = ownerPid;
    this.normalize = normalize; this.bindWindow = bindWindow;
    this.startupTimeoutMs = startupTimeoutMs; this.listTimeoutMs = listTimeoutMs;
    this.active = new Map(); this.pending = null; this.children = new Set();
  }
  spawn(args) {
    if (!this.available(this.executable)) throw new Error('O módulo de áudio por aplicativo não está disponível.');
    const child = this.spawnProcess(this.executable, args, { windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'pipe'] });
    this.children.add(child); child.once('close', () => this.children.delete(child));
    child.stdin.on('error', () => {});
    return child;
  }
  async list() {
    const child = this.spawn(['list', String(this.ownerPid)]);
    return new Promise((resolve, reject) => {
      let stdout = '', stderr = '';
      const timer = setTimeout(() => { child.kill(); reject(new Error('A lista de áudio não respondeu. Tente atualizar.')); }, this.listTimeoutMs);
      child.stdout.on('data', data => { stdout += data.toString(); if (stdout.length > 1024 * 1024) child.kill(); });
      child.stderr.on('data', data => { stderr = (stderr + data.toString()).slice(-16000); });
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('close', code => {
        clearTimeout(timer);
        try {
          if (code !== 0) { let message = 'Não foi possível listar o áudio dos aplicativos.'; try { message = JSON.parse(stderr.trim().split('\n').at(-1)).message || message; } catch {} throw new Error(message); }
          const result = JSON.parse(stdout);
          if (!result.supported || !Array.isArray(result.apps)) throw new Error('Captura por aplicativo indisponível neste computador.');
          resolve(result.apps.filter(app => app && typeof app.name === 'string' && typeof app.label === 'string').slice(0, 256));
        } catch (error) { reject(error); }
      });
      child.stdin.end();
    });
  }
  async start(selection, windowSourceId) {
    const route = this.normalize(selection);
    if (route.mode === 'window') {
      if (this.bindWindow) Object.assign(route, this.bindWindow(windowSourceId));
      else {
      const handle = typeof windowSourceId === 'string' && /^window:([1-9][0-9]{0,19}):[0-9]+$/.exec(windowSourceId)?.[1];
      if (!handle || BigInt(handle) > 0xffffffffffffffffn) throw new Error('Selecione uma janela disponível para capturar seu áudio.');
      route.windowHandle = handle;
      }
    }
    if (route.mode === 'none') throw new Error('Escolha uma fonte de áudio.');
    if (this.active.size >= 2) throw new Error('Uma troca de áudio ainda está em andamento.');
    this.cancelPending();
    const child = this.spawn(['stream']);
    const capture = {
      id: randomUUID(), child, ready: false, stopping: false, sequence: 0,
      inflight: new Set(), remainder: Buffer.alloc(0), timer: null,
    };
    this.pending = capture;
    return new Promise((resolve, reject) => {
      let stderr = '';
      capture.rejectStart = reject;
      const report = message => {
        if (capture.ready) {
          try { this.send('vila:audio:error', { id: capture.id, message }); } catch {}
        }
        reject(new Error(message));
      };
      const fail = message => {
        if (capture.stopping) return;
        report(message);
        void this.stop(capture.id);
      };
      capture.timer = setTimeout(() => fail('O áudio dos aplicativos não iniciou no prazo esperado.'), this.startupTimeoutMs);
      child.stderr.on('data', data => {
        stderr += data.toString();
        if (stderr.length > 64000) { fail('Resposta de áudio inválida.'); return; }
        let newline;
        while ((newline = stderr.indexOf('\n')) >= 0) {
          const line = stderr.slice(0, newline).trim(); stderr = stderr.slice(newline + 1);
          let status; try { status = JSON.parse(line); } catch { continue; }
          if (status.type === 'error') { fail(status.message || 'A captura de áudio foi interrompida.'); return; }
          if (status.type === 'ready' && this.pending === capture && !capture.ready) {
            clearTimeout(capture.timer);
            capture.ready = true;
            capture.timer = setTimeout(() => fail('O áudio dos aplicativos não foi confirmado no prazo esperado.'), 8000);
            resolve({ id: capture.id, sampleRate: 48000, channels: 2 });
          }
        }
      });
      child.stdout.on('data', data => {
        if (capture.stopping) return;
        const packetSize = 7680; // 20 ms, float32 stereo, 48 kHz.
        let bytes = Buffer.concat([capture.remainder, data]);
        if (!this.active.has(capture.id)) {
          // Drain unconfirmed PCM, retaining only enough bytes to preserve frame alignment.
          capture.remainder = Buffer.from(bytes.subarray(bytes.length - bytes.length % packetSize));
          return;
        }
        // Drop old complete frames instead of allowing a stalled renderer to queue indefinitely.
        if (bytes.length > packetSize * 16) bytes = bytes.subarray(Math.floor((bytes.length - packetSize * 4) / packetSize) * packetSize);
        let offset = 0;
        for (; offset + packetSize <= bytes.length; offset += packetSize) {
          if (capture.inflight.size >= 4) continue;
          const sequence = capture.sequence++;
          capture.inflight.add(sequence);
          try { this.send('vila:audio:chunk', { id: capture.id, sequence, samples: Uint8Array.from(bytes.subarray(offset, offset + packetSize)) }); }
          catch { void this.stop(capture.id); return; }
        }
        capture.remainder = Buffer.from(bytes.subarray(offset));
      });
      child.once('error', error => fail(error.message));
      child.once('close', () => {
        clearTimeout(capture.timer);
        if (this.pending === capture) this.pending = null;
        this.active.delete(capture.id);
        if (!capture.stopping) report('A captura de áudio dos aplicativos foi encerrada.');
      });
      try { child.stdin.write(JSON.stringify({ ...route, ownerPid: this.ownerPid }) + '\n'); }
      catch (error) { fail(error.message); }
    });
  }
  commit(id) {
    if (this.active.has(id)) return;
    const capture = this.pending;
    if (!capture?.ready || capture.id !== id) throw new Error('Captura de áudio cancelada.');
    clearTimeout(capture.timer);
    this.pending = null;
    // The renderer retains ownership of the old ID until its replacement is published.
    this.active.set(id, capture);
  }
  acknowledge({ id, sequence } = {}) { this.active.get(id)?.inflight.delete(sequence); }
  cancelPending() {
    if (this.pending) void this.stop(this.pending.id);
  }
  async stop(id) {
    const capture = this.pending?.id === id ? this.pending : this.active.get(id);
    if (!capture) return;
    if (this.pending === capture) this.pending = null;
    this.active.delete(id);
    capture.stopping = true;
    capture.inflight.clear();
    capture.remainder = Buffer.alloc(0);
    clearTimeout(capture.timer);
    capture.rejectStart(new Error('Captura de áudio cancelada.'));
    const { child } = capture;
    if (child.exitCode !== null) return;
    await new Promise(resolve => {
      const timer = setTimeout(() => { child.kill(); resolve(); }, 1200);
      child.once('close', () => { clearTimeout(timer); resolve(); });
      try { child.stdin.end('stop\n'); } catch { child.kill(); }
    });
  }
  close() {
    this.cancelPending();
    for (const id of this.active.keys()) void this.stop(id);
    for (const child of this.children) {
      if (!child.stdin.writableEnded) { try { child.stdin.end('stop\n'); } catch {} }
    }
  }
}
module.exports = { NativeAudioRouter, normalizeRoute };
