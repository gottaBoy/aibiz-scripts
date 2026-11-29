import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { REQUIRED_D01_COMPONENTS } from '../harness-required-source-gates.mjs';
import {
  COMPONENTS, SERVICES, assessImageLock, auditSource, captureAudit, compareAudits,
  normalizeRuntime, publicSummary, safePath, writePrivateReport,
} from '../d03-version-runtime-audit.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
function fixture(t) {
  const root = fs.mkdtempSync(join(tmpdir(), 'd03-audit-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(join(root, 'component'));
  fs.mkdirSync(join(root, '.artifacts'), { mode: 0o700 });
  return root;
}
function git(root, args) {
  return execFileSync('git', ['-C', join(root, 'component'), ...args], {
    env: { PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}
function initialize(root) {
  fs.writeFileSync(join(root, 'component/source.js'), 'initial source');
  fs.writeFileSync(join(root, 'component/.gitignore'), 'ignored/\n');
  git(root, ['init', '-q', '--initial-branch=main']);
  git(root, ['add', '.']);
  git(root, ['-c', 'user.name=D03 Fixture', '-c', 'user.email=d03@example.invalid', 'commit', '-qm', 'initial']);
}
function runtime() {
  return SERVICES.map(({ service, container }, index) => ({
    Id: String(index).padStart(64, 'a'), Name: `/${container}`, Image: `sha256:${'b'.repeat(64)}`,
    Config: { Env: ['PASSWORD=private-business-value'], Labels: {
      'com.docker.compose.project': 'compose', 'com.docker.compose.service': service,
    } }, HostConfig: {}, State: { Running: true, StartedAt: '2026-11-30T00:00:00Z' },
    RestartCount: 0, Mounts: [],
  }));
}
function lockFixture() {
  return { lock: { services: Object.fromEntries(SERVICES.map(({ service }) =>
    [service, { image: `sha256:${'b'.repeat(64)}`, pull_policy: 'never' }])) },
  retention: { contract: 'aibiz-reviewed-image-retention-v1', acceptedRelease: false,
    runtimeLock: 'aibiz-runtime-images-20261113.compose.json',
    images: [{ imageId: `sha256:${'b'.repeat(64)}`, role: 'shared-runtime' }] } };
}
const emptyAudit = root => captureAudit({ workspace: root });

test('roster binds the existing twelve components and distinguishes twelve services', () => {
  assert.deepEqual(COMPONENTS.map(row => row.id), REQUIRED_D01_COMPONENTS);
  assert.equal(SERVICES.length, 12);
  assert.ok(!COMPONENTS.some(row => row.id === 'nacos'));
  assert.ok(SERVICES.some(row => row.service === 'nacos'));
});

test('canonical workspace paths reject traversal, absolute paths and control characters', t => {
  const root = fixture(t);
  for (const path of ['../outside', '/tmp/outside', 'component/../source', 'component//source',
    'component/./source', 'component\\source', 'C:/source', 'component/\nsource', '']) {
    assert.throws(() => safePath(root, path), /UNSAFE_PATH/);
  }
  assert.equal(safePath(root, 'component/source.js'), join(root, 'component/source.js'));
});

test('symlink files and ancestors cannot bind bytes outside the workspace', t => {
  const root = fixture(t);
  initialize(root);
  fs.symlinkSync('/etc', join(root, 'linked'));
  assert.throws(() => auditSource(root, 'linked'));
  fs.symlinkSync('/etc/passwd', join(root, 'component/private-link'));
  const observed = auditSource(root, 'component');
  assert.equal(observed.inventoryComplete, false);
  assert.equal(observed.entries.find(row => row.path === 'private-link').status, 'missing');
});

test('untracked inputs and later content drift are bound even when HEAD and status stay unchanged', t => {
  const root = fixture(t);
  initialize(root);
  fs.writeFileSync(join(root, 'component/untracked-input.js'), 'private first value');
  const first = auditSource(root, 'component');
  assert.equal(first.untracked, 1);
  assert.equal(first.dirty, true);
  assert.ok(first.entries.find(row => row.path === 'untracked-input.js').untracked);
  fs.writeFileSync(join(root, 'component/untracked-input.js'), 'private other value');
  const second = auditSource(root, 'component');
  assert.equal(first.head, second.head);
  assert.equal(first.statusSha256, second.statusSha256);
  assert.notEqual(first.fingerprint, second.fingerprint);
  assert.doesNotMatch(JSON.stringify(second), /private other value/);
});

test('ignored and budget-limited inputs stay explicit rather than claiming source closure', t => {
  const root = fixture(t);
  initialize(root);
  fs.mkdirSync(join(root, 'component/ignored'));
  fs.writeFileSync(join(root, 'component/ignored/generated.js'), 'not a committed input');
  const observed = auditSource(root, 'component', { limits: { maxBytes: 1, maxEntries: 100 } });
  assert.ok(observed.ignored.length > 0);
  assert.ok(observed.incompleteFiles > 0);
  assert.equal(observed.inventoryComplete, false);
  assert.equal(observed.fullEffectiveBuildInputs, false);
});

test('lock binding distinguishes proof, missing observations and contradictory image IDs', () => {
  const { lock, retention } = lockFixture();
  const rows = normalizeRuntime(runtime());
  assert.ok(assessImageLock(lock, retention, rows).every(row => row.status === 'proven'));
  assert.ok(assessImageLock(lock, retention, []).some(row => row.status === 'missing'));
  rows[0].imageId = `sha256:${'c'.repeat(64)}`;
  assert.ok(assessImageLock(lock, retention, rows).some(row => row.code === 'RUNTIME_LOCK_BINDING_DIFFERS'
    && row.status === 'contradiction'));
  retention.acceptedRelease = true;
  assert.ok(assessImageLock(lock, retention, rows).some(row => row.code === 'RETENTION_CONTRACT_DIFFERS'));
});

test('mount hashes ignore array order while preserving every mount field and lifecycle drift', () => {
  const raw = runtime().slice(0, 1);
  raw[0].Mounts = [
    { Type: 'bind', Source: '/owned/a', Destination: '/app', RW: false, Propagation: 'rprivate' },
    { Type: 'bind', Source: '/owned/b', Destination: '/models', RW: false, Propagation: 'rprivate' },
  ];
  const first = normalizeRuntime(raw)[0];
  raw[0].Mounts.reverse();
  const reordered = normalizeRuntime(raw)[0];
  assert.notEqual(first.rawMountsSha256, reordered.rawMountsSha256);
  assert.equal(first.mountsSha256, reordered.mountsSha256);
  raw[0].Mounts[0].Propagation = 'rshared';
  assert.notEqual(first.mountsSha256, normalizeRuntime(raw)[0].mountsSha256);
  raw[0].RestartCount = 1;
  assert.notEqual(first.restartCount, normalizeRuntime(raw)[0].restartCount);
});

test('live input capture binds ordered Compose/env and ignored mount bytes with independent budgets', t => {
  const root = fixture(t);
  const raw = runtime();
  fs.writeFileSync(join(root, 'first.yml'), 'services: {}');
  fs.writeFileSync(join(root, 'last.yml'), 'services: {} # overlay');
  fs.writeFileSync(join(root, 'secret.env'), 'PASSWORD=do-not-export');
  fs.mkdirSync(join(root, 'mount'));
  fs.writeFileSync(join(root, 'mount/.env'), 'RUNTIME_SECRET=do-not-export');
  fs.writeFileSync(join(root, 'oversized'), 'large file');
  fs.writeFileSync(join(root, 'small'), 'x');
  raw[0].Config.Labels['com.docker.compose.project.config_files'] = `${root}/first.yml,${root}/last.yml`;
  raw[0].Config.Labels['com.docker.compose.project.environment_file'] = `${root}/secret.env`;
  raw[0].Mounts = [
    { Type: 'bind', Source: `${root}/oversized`, Destination: '/large', RW: false },
    { Type: 'bind', Source: `${root}/mount`, Destination: '/mount', RW: false },
    { Type: 'bind', Source: `${root}/small`, Destination: '/small', RW: false },
  ];
  const observed = captureAudit({ workspace: root, liveDocker: true, inspect: () => structuredClone(raw),
    runtimeBudget: { maxBytes: 1024, maxEntries: 100 } });
  assert.equal(observed.inputs.length, 6);
  assert.ok(observed.inputs.every(row => row.measurement.status === 'proven'));
  assert.equal(observed.inputs.find(row => row.path === 'last.yml').uses[0].order, 1);
  assert.ok(observed.inputs.find(row => row.path === 'mount').measurement.value.entries.some(row => row.path === '.env'));
  assert.doesNotMatch(JSON.stringify(observed), /do-not-export|private-business-value/);
  const summary = publicSummary(observed);
  assert.equal(summary.runtime.composeUses, 2);
  assert.equal(summary.runtime.environmentUses, 1);
  const budgeted = captureAudit({ workspace: root, liveDocker: true, inspect: () => structuredClone(raw),
    runtimeBudget: { maxBytes: 8, maxEntries: 100 } });
  assert.ok(budgeted.inputs.some(row => row.measurement.status === 'missing'));
  assert.ok(budgeted.inputs.find(row => row.path === 'first.yml').measurement.status === 'missing');
  assert.equal(budgeted.inputs.find(row => row.path === 'small').measurement.status, 'proven');
});

test('unowned and noncanonical runtime paths are rejected before reading', t => {
  const root = fixture(t);
  const raw = runtime();
  raw[0].Mounts = [
    { Type: 'bind', Source: '/etc', Destination: '/unowned', RW: false },
    { Type: 'bind', Source: `${root}/component/../other`, Destination: '/traversal', RW: false },
  ];
  const observed = captureAudit({ workspace: root, liveDocker: true, inspect: () => structuredClone(raw) });
  assert.equal(observed.inputs.length, 0);
  assert.equal(observed.findings.filter(row => row.code === 'UNSAFE_PATH').length, 2);
});

test('runtime metadata drift is a contradiction, and unknown scope cannot enter the report', t => {
  const root = fixture(t);
  const raw = runtime();
  let calls = 0;
  const observed = captureAudit({ workspace: root, liveDocker: true, inspect: () => {
    const current = structuredClone(raw);
    current[0].RestartCount = calls++;
    return current;
  } });
  assert.equal(observed.status, 'CONTRADICTIONS');
  assert.ok(observed.findings.some(row => row.code === 'RUNTIME_METADATA_DRIFT'));
  assert.throws(() => normalizeRuntime([{ ...raw[0], Name: '/unrelated-project' }]), /scope/);
});

test('private output is exclusive 0700/0600 and public projection drops attacker-controlled fields', t => {
  const root = fixture(t);
  const report = emptyAudit(root);
  report.secret = 'private-secret';
  report.components[0].source.privateReason = 'private-secret';
  report.runtime.push({ arbitrary: 'private-secret' });
  const summary = publicSummary(report);
  assert.doesNotMatch(JSON.stringify(summary), /private-secret|privateReason|sourcePath|command|Env/);
  const output = '.artifacts/d03-audit-fixture';
  const written = writePrivateReport(root, output, report);
  const directory = join(root, output);
  assert.equal(fs.statSync(directory).mode & 0o777, 0o700);
  for (const file of ['report.private.json', 'summary.json']) {
    assert.equal(fs.statSync(join(directory, file)).mode & 0o777, 0o600);
  }
  assert.equal(written.privateReportSha256, hash(fs.readFileSync(join(directory, 'report.private.json'))));
  assert.throws(() => writePrivateReport(root, output, report), /overwritten/);
  for (const unsafe of ['scripts/records/d03-private.json', '.artifacts/d03-audit-fixture/../escape',
    '.artifacts/other']) assert.throws(() => writePrivateReport(root, unsafe, report));
  report.acceptedRelease = true;
  assert.throws(() => publicSummary(report), /acceptance/);
});

test('replay detects hash drift and forged recorded fingerprints without runtime acceptance', t => {
  const root = fixture(t);
  const first = emptyAudit(root);
  const same = emptyAudit(root);
  assert.equal(compareAudits(first, same).status, 'MATCH');
  fs.mkdirSync(join(root, 'task7'));
  fs.writeFileSync(join(root, 'task7/new-input'), 'changed');
  const current = emptyAudit(root);
  assert.equal(compareAudits(first, current).status, 'DRIFT');
  assert.equal(compareAudits(first, current).runtimePassed, false);
  first.fingerprint = 'f'.repeat(64);
  assert.throws(() => compareAudits(first, current), /fingerprint differs/);
});
