'use strict';
const { readFileSync, writeFileSync, renameSync, unlinkSync } = require('node:fs');
const { resolve, join } = require('node:path');
const { spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { normalizeIceServers } = require('./server.cjs');

function readJson(file) { return JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
function proveRelay(input) {
  const executable = join(__dirname, '../apps/desktop/node_modules/electron/dist/electron.exe');
  const test = join(__dirname, '../apps/desktop/tests/verify-turn-relay.cjs');
  const child = spawnSync(executable, [test, resolve(input)], { windowsHide: true, encoding: 'utf8', timeout: 50_000, maxBuffer: 64 * 1024 });
  // Only an explicit structured successful proof is accepted; never print credentials or raw native logs.
  const reports = String(child.stdout || '').split(/\r?\n/).flatMap(line => { try { return [JSON.parse(line)]; } catch { return []; } });
  return child.status === 0 && reports.some(report => report.success === true && report.messageVerified === true && report.videoFrames > 0 && report.localCandidateType === 'relay' && report.remoteCandidateType === 'relay');
}
function configureTurn({ input, config = join(__dirname, '../.risk/vila-pilot-server.json'), checkOnly = false, verify = proveRelay }) {
  const document = readJson(input);
  const servers = normalizeIceServers(Array.isArray(document) ? document : document.iceServers);
  const turn = servers.filter(server => [server.urls].flat().some(url => /^turns?:/i.test(url)));
  if (!turn.length) throw new Error('O arquivo precisa conter um servidor TURN com credenciais.');
  const current = readJson(config);
  const existing = normalizeIceServers(current.iceServers ?? [{ urls: 'stun:stun.cloudflare.com:3478' }, { urls: 'stun:stun.l.google.com:19302' }]);
  const iceServers = normalizeIceServers([...existing.filter(server => [server.urls].flat().every(url => /^stuns?:/i.test(url))), ...turn]);
  if (verify(input) !== true) throw new Error('A prova relay falhou. Nenhuma configuracao foi alterada. Confira credenciais, cota e acesso ao TURN.');
  if (!checkOnly) {
    const temporary = `${config}.${randomUUID()}.tmp`;
    try { writeFileSync(temporary, JSON.stringify({ ...current, iceServers }, null, 2) + '\n', { mode: 0o600, flag: 'wx' }); renameSync(temporary, config); }
    finally { try { unlinkSync(temporary); } catch (error) { if (error.code !== 'ENOENT') throw error; } }
  }
  return { relayVerified: true, turnServers: turn.length, saved: !checkOnly, restartRequired: !checkOnly };
}
if (require.main === module) {
  const args = process.argv.slice(2), input = args[0];
  if (!input || args.slice(1).some(arg => arg !== '--check-only')) {
    console.error('Uso: node pilot/configure-turn.cjs CAMINHO-ICE-SERVERS.json [--check-only]'); process.exitCode = 1;
  } else {
    try { console.log(JSON.stringify(configureTurn({ input: resolve(input), checkOnly: args.includes('--check-only') }))); }
    catch { console.error('TURN nao ativado. Verifique o JSON iceServers e execute o teste verify-turn-relay para diagnosticar. A configuracao anterior foi preservada.'); process.exitCode = 1; }
  }
}
module.exports = { configureTurn };
