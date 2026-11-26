const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, writeFileSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, dirname, resolve, basename } = require('node:path');
const { configureTurn } = require('./configure-turn.cjs');

const turn = { urls: ['turn:relay.example.test:80?transport=udp', 'turns:relay.example.test:443?transport=tcp'], username: 'dedicated-test-user', credential: 'test-only-relay-password' };
function fixture(callback) {
  const dir = mkdtempSync(join(tmpdir(), 'vila-turn-test-'));
  const input = join(dir, 'ice.json'), config = join(dir, 'server.json');
  const original = { accessKey: 'test-only-signal-secret', host: '127.0.0.1', port: 1471 };
  writeFileSync(input, JSON.stringify([turn])); writeFileSync(config, JSON.stringify(original));
  try { return callback({ input, config, original }); } finally {
    if (dirname(resolve(dir)) !== resolve(tmpdir()) || !basename(dir).startsWith('vila-turn-test-')) throw new Error('Unsafe test cleanup path');
    rmSync(dir, { recursive: true, force: true });
  }
}
test('saves verified TURN preserving signal access and existing STUN', () => fixture(({ input, config, original }) => {
  const result = configureTurn({ input, config, verify: () => true });
  const saved = JSON.parse(readFileSync(config));
  assert.equal(saved.accessKey, original.accessKey); assert.equal(saved.port, original.port);
  assert.deepEqual(saved.iceServers.at(-1), turn);
  assert.ok(saved.iceServers.some(server => String(server.urls).startsWith('stun:')));
  assert.equal(result.restartRequired, true);
  assert.ok(!JSON.stringify(result).includes(turn.credential));
}));
test('failed relay proof never changes server configuration', () => fixture(({ input, config, original }) => {
  assert.throws(() => configureTurn({ input, config, verify: () => false }), /relay/i);
  assert.deepEqual(JSON.parse(readFileSync(config)), original);
}));
test('rejects missing credentials and STUN-only input before probing', () => fixture(({ input, config, original }) => {
  for (const servers of [[{ urls: turn.urls }], [{ urls: 'stun:stun.example.test' }]]) {
    writeFileSync(input, JSON.stringify(servers));
    assert.throws(() => configureTurn({ input, config, verify: () => { throw new Error('probe must not run'); } }), /Credenciais|TURN/);
    assert.deepEqual(JSON.parse(readFileSync(config)), original);
  }
}));
test('check-only proves relay without writing and accepts iceServers wrapper', () => fixture(({ input, config, original }) => {
  writeFileSync(input, JSON.stringify({ iceServers: [turn] }));
  const result = configureTurn({ input, config, checkOnly: true, verify: () => true });
  assert.equal(result.restartRequired, false);
  assert.deepEqual(JSON.parse(readFileSync(config)), original);
}));
test('refuses unverified success values', () => fixture(({ input, config, original }) => {
  assert.throws(() => configureTurn({ input, config, verify: () => undefined }), /relay/i);
  assert.deepEqual(JSON.parse(readFileSync(config)), original);
}));
