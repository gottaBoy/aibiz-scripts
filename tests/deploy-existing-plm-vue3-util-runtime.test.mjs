import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  inspectExistingRuntimeAsset, main, parseRuntimeAssetMetadata, readOnlyRuntimeDocker,
  runtimeAssetMode, runtimeAssetPaths, runtimeContainerId, validateReadOnlyRuntimeDockerArgs,
} from '../deploy-existing-plm-vue3-util-runtime.mjs';

const workspace = fileURLToPath(new URL('../../', import.meta.url));
const asset = runtimeAssetPaths.vue3Util;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function fixture() {
  const body = Buffer.from('old');
  const calls = [], hooks = {};
  let inspections = 0;
  const container = {
    Id: runtimeContainerId, Image: 'sha256:027de06a1f8d8d5e44e17b849d44d39a421c6fe0787433b5e229ba00655ca99c',
    Name: '/plmweb', State: { Status: 'running', StartedAt: '2026-11-22T03:37:30Z' },
    RestartCount: 0, Config: { Env: ['PRIVATE_INPUT=must-not-leak'] },
    Mounts: [
      ['plm-web/dist', '/opt/aibiz/local-dist'],
      ['plm-web/public/plugins', '/opt/aibiz/local-plugins'],
      ['plm/model', '/app/model'],
    ].map(([source, Destination]) => ({ Type: 'bind', Source: path.join(workspace, source), Destination, RW: false })),
  };
  return { calls, hooks, container, dependencies: {
    dockerRead(args) {
      validateReadOnlyRuntimeDockerArgs(args);
      calls.push(args);
      if (args[0] === 'inspect') {
        const current = structuredClone(container);
        hooks.inspect?.(current, ++inspections);
        return Buffer.from(JSON.stringify([current]));
      }
      return args[2] === 'cat' ? body : Buffer.from(hooks.metadata?.() ?? '1:2:101:101:644:3\n');
    },
    async httpGet(url) {
      assert.equal(url, `http://127.0.0.1:30250/ibizplm-plmweb/${asset}`);
      return hooks.http?.() ?? { status: 200, bytes: body };
    },
  } };
}

test('octal permissions round-trip as octal strings, including actual stat metadata', () => {
  assert.deepEqual(runtimeAssetMode('0644'), { bits: 0o644, mode: '644' });
  assert.deepEqual(runtimeAssetMode('755'), { bits: 0o755, mode: '755' });
  for (let bits = 0; bits <= 0o7777; bits++) {
    assert.equal(runtimeAssetMode(bits.toString(8).padStart(3, '0')).bits, bits);
  }
  const metadata = parseRuntimeAssetMetadata(Buffer.from('1048743:45427:101:101:644:3\n'), Buffer.from('old'));
  assert.equal(metadata.mode, '644');
  assert.notEqual(metadata.mode, Number('644').toString(8));
  assert.equal(metadata.sha256, digest(Buffer.from('old')));
  for (const invalid of [644, '89', '10000', '644\n', '-1', '']) {
    assert.throws(() => runtimeAssetMode(invalid));
  }
});

test('the actual Docker adapter rejects shell, copy, permission and lifecycle mutations before executing', () => {
  const calls = [];
  const execute = (...args) => { calls.push(args); return Buffer.from('read-only'); };
  const result = readOnlyRuntimeDocker(['exec', runtimeContainerId, 'cat', `/dist/${asset}`], execute);
  assert.equal(result.toString(), 'read-only');
  assert.equal(calls.length, 1);
  for (const args of [
    ['restart', runtimeContainerId], ['pull', 'image'], ['create', 'image'],
    ['cp', 'local', `${runtimeContainerId}:/dist/file`],
    ['exec', runtimeContainerId, 'chmod', '0644', `/dist/${asset}`],
    ['exec', runtimeContainerId, 'sh', '-c', 'cat > /dist/file'],
    ['exec', '-i', runtimeContainerId, 'cat', `/dist/${asset}`],
    ['exec', runtimeContainerId, 'cat', '/dist/another-project.js'],
    ['inspect', 'another-container'],
  ]) {
    assert.throws(() => readOnlyRuntimeDocker(args, execute));
  }
  assert.equal(calls.length, 1);
});

test('import and retired CLI commands perform no Docker or HTTP calls', async t => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'aibiz-runtime-readonly-import-'));
  t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  const log = path.join(temporary, 'docker-called');
  fs.writeFileSync(path.join(temporary, 'docker'),
    `#!${process.execPath}\nrequire('fs').appendFileSync(${JSON.stringify(log)},'called');process.exit(91);\n`,
    { mode: 0o700 });
  const module = new URL('../deploy-existing-plm-vue3-util-runtime.mjs', import.meta.url);
  const imported = spawnSync(process.execPath, ['--input-type=module', '-e',
    `globalThis.fetch=()=>{throw new Error('unexpected HTTP')};await import(${JSON.stringify(module.href)});`],
  { env: { ...process.env, PATH: `${temporary}${path.delimiter}${process.env.PATH}` }, encoding: 'utf8' });
  assert.equal(imported.status, 0, imported.stderr);
  assert.equal(imported.stdout, '');
  for (const args of [[], ['apply', 'old-plan'], ['rollback', 'old-plan'], ['create'], ['prepare']]) {
    const child = spawnSync(process.execPath, [fileURLToPath(module), ...args],
      { env: { ...process.env, PATH: `${temporary}${path.delimiter}${process.env.PATH}` }, encoding: 'utf8' });
    assert.equal(child.status, 1);
    assert.match(child.stderr, /is retired/);
    assert.equal(fs.existsSync(log), false);
  }
});

test('read-only observation binds container identity, bytes and HTTP without claiming functionality', async () => {
  const f = fixture();
  const result = await inspectExistingRuntimeAsset(asset, f.dependencies);
  assert.equal(result.target.current.mode, '644');
  assert.equal(result.functionalAcceptance, false);
  assert.equal(result.sourceEquivalenceClaimed, false);
  assert.equal(result.sharedOutputChanged, false);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_INPUT|must-not-leak/);
  assert.equal(f.calls.length, 6);
  for (const args of f.calls) validateReadOnlyRuntimeDockerArgs(args);
});

test('identity, mount, lifetime, metadata and HTTP mismatch remain errors', async t => {
  for (const [name, change] of [
    ['container ID', f => { f.container.Id = '0'.repeat(64); }],
    ['image', f => { f.container.Image = 'sha256:unreviewed'; }],
    ['writable input', f => { f.container.Mounts[0].RW = true; }],
    ['foreign mount', f => { f.container.Mounts[0].Source = '/other-project'; }],
    ['new lifetime', f => { f.hooks.inspect = (row, round) => { if (round === 2) row.RestartCount++; }; }],
    ['changing metadata', f => { let round = 0; f.hooks.metadata = () => `1:${++round}:101:101:644:3\n`; }],
    ['HTTP bytes', f => { f.hooks.http = () => ({ status: 200, bytes: Buffer.from('foreign') }); }],
    ['HTTP status', f => { f.hooks.http = () => ({ status: 403, bytes: Buffer.from('old') }); }],
  ]) await t.test(name, async () => {
    const f = fixture(); change(f);
    await assert.rejects(inspectExistingRuntimeAsset(asset, f.dependencies));
    for (const args of f.calls) validateReadOnlyRuntimeDockerArgs(args);
  });
});

test('private prepare and digest-bound observe have no shared mutation path', async t => {
  const directory = path.join(workspace, '.artifacts', `vue3-util-runtime-prepare-test-${randomUUID()}`);
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const f = fixture();
  const result = await main(['prepare', directory], f.dependencies);
  assert.equal(result.status, 'PREPARED-READONLY-NOT-DEPLOYABLE');
  const plan = JSON.parse(fs.readFileSync(path.join(directory, 'plan.private.json')));
  assert.equal(plan.executableMutationToolProvided, false);
  assert.equal(plan.inputClosureClaimed, false);
  const observation = await main(['observe', directory, result.planSha256], f.dependencies);
  assert.equal(observation.status, 'OBSERVED-READONLY-NOT-FUNCTIONALLY-ACCEPTED');
  for (const args of f.calls) validateReadOnlyRuntimeDockerArgs(args);
  const priorCalls = f.calls.length;
  await assert.rejects(main(['apply', directory], f.dependencies), { code: 'ERR_RUNTIME_MUTATION_RETIRED' });
  await assert.rejects(main(['rollback', directory], f.dependencies), { code: 'ERR_RUNTIME_MUTATION_RETIRED' });
  await assert.rejects(main(['observe', directory, '0'.repeat(64)], f.dependencies));
  assert.equal(f.calls.length, priorCalls);
  const planFile = path.join(directory, 'plan.private.json');
  for (const alter of [
    value => { value.contract = 'aibiz-existing-plm-vue3-util-runtime-v1'; },
    value => { value.sources[0].sha256 = '0'.repeat(64); },
    value => { value.candidate.sha256 = '0'.repeat(64); },
  ]) {
    const changed = structuredClone(plan);
    alter(changed);
    const bytes = Buffer.from(`${JSON.stringify(changed, null, 2)}\n`);
    fs.writeFileSync(planFile, bytes);
    await assert.rejects(main(['observe', directory, digest(bytes)], f.dependencies));
    assert.equal(f.calls.length, priorCalls);
  }
});
