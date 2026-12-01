import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  canonicalSourceRevision, collectCurrentParserInputs, frozenParserInputs, parserIsolationCommand,
  parserSourceBindingRoster,
  parserLimits, parserPaths, validateCurrentParserResult, validateParserReceiptBindings,
  validatePriorUncanonicalParserObservation,
} from '../inspect-current-central-member-parser.mjs';

const workspace = fileURLToPath(new URL('../../', import.meta.url));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const contract = JSON.parse(fs.readFileSync(path.join(workspace, parserPaths.contract)));
const oldFixture = path.join(workspace, 'scripts/fixtures/CentralMemberBindingSqlProbe.java');

function withInputs(run) {
  const root = fs.mkdtempSync(path.join(tmpdir(), 'm01-current-parser-test-'));
  try {
    const files = new Set([...Object.keys(frozenParserInputs),
      ...Object.values(contract.files).map(row => `${parserPaths.modelRoot}/${row.path}`)]);
    for (const name of files) {
      const target = path.join(root, name);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(path.join(workspace, name), target);
    }
    return run(root);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
}

function resultFixture() {
  const generation = current => ({ attempts: ['CurDCAdmin', 'CurDCSLNAdmin', 'CurDCSLNUser'].map(query => ({
    query, status: 'generated',
    generatorClass: 'net.ibizsys.central.plugin.util.dataentity.ds.util.PSDEDQSQLCodeGenEngine',
    generated: { queryCode: 'SELECT * FROM T' }, fullSQLSha256: 'a'.repeat(64),
    wholeQueryCodeEqual: true, wholeConditionsEqual: true,
    wholeSQLByteEqual: true,
    memberIdentityBindingCount: current && query === 'CurDCSLNUser' ? 1 : 0,
  })) });
  return {
    contract: 'current-central-native-parser-result-v2-canonical-sql', sourceRevision: canonicalSourceRevision,
    status: 'PASS-NATIVE-PARSER-AND-PREDICATES',
    current: { typedIdentity: { field: 'PSDEVUSEROBJID', variableKind: 'SESSIONCONTEXT',
      value: 'SRFPERSONID', ignoreEmpty: false, conditions: 1 },
    linkedQueries: Array.from({ length: 7 }, (_, index) => ({ query: `query${index}` })), generator: generation(true) },
    legacy: { sourceCommit: '96e9e54e5a20c0eea7f9ada21bdd1a38177caf9f',
      typedIdentity: null, generator: generation(false) },
    actors: 15, checks: Array.from({ length: 245 }, (_, index) => ({ name: `check${index}`, passed: true })),
    nativeMyBatisParameterBinding: true, databaseClosed: true, allFixtureColumnsUnchanged: true,
    nativeAcceptance: false, parentClosure: false,
  };
}

test('reviewed current inputs remain source-bound and the fixed96e controls are explicit', () => {
  const input = collectCurrentParserInputs(workspace);
  assert.equal(input.current.length, 7);
  assert.equal(input.frozen.length, 5);
  assert.equal(input.current.find(row => row.key === 'service').sha256,
    'fa82a0a59c315930448d998f14096cca5c9bb08d0047b5afd69919d2506328ba');
  assert.equal(input.current.find(row => row.key === 'backendEntity').sha256,
    'cfdd1b068109b0c08c8c1e0a20ac6f82ab8cb18677932dc3c4b1849433b284e5');
  assert.equal(input.current.find(row => row.key === 'memberSQL').sha256,
    '26e1c583988634c7b8135b149b4f77708158e08ce42d557963d802de149b91bc');
  assert.notEqual(input.contract.sourceCommit, input.contract.historicalNegativeControl.sourceCommit);
});

test('receipt bindings require exact current/frozen collectors and source roster', () => {
  const input = collectCurrentParserInputs(workspace);
  const sourceBindings = parserSourceBindingRoster;
  const receipt = {
    contract: 'current-central-native-parser-inspection-v2-canonical-sql',
    frozen: input.frozen, current: input.current,
    sourceBindings: sourceBindings.map(file => {
      const bytes = fs.readFileSync(path.join(workspace, file));
      return { path: file, bytes: bytes.length, sha256: digest(bytes) };
    }),
  };
  assert.equal(validateParserReceiptBindings(receipt, workspace), true);
  assert.throws(() => validateParserReceiptBindings({ ...receipt, current: [] }, workspace),
    /current inputs/);
  assert.throws(() => validateParserReceiptBindings({
    ...receipt, sourceBindings: receipt.sourceBindings.slice(1),
  }, workspace), /roster/);
});

for (const name of [...Object.keys(frozenParserInputs),
  ...Object.values(contract.memberBinding.files).map(row => `${parserPaths.modelRoot}/${row.path}`)]) {
  test(`unknown drift refuses the exact reviewed input ${name}`, () => withInputs(root => {
    const file = path.join(root, name);
    fs.appendFileSync(file, '\n');
    assert.throws(() => collectCurrentParserInputs(root), /changed|drift/);
    assert.equal(fs.existsSync(path.join(root, '.artifacts')), false);
  }));
}

test('source preflight rejects linked input symlinks', () => withInputs(root => {
  const name = `${parserPaths.modelRoot}/${contract.files.memberSQL.path}`;
  const file = path.join(root, name);
  fs.rmSync(file);
  fs.symlinkSync(path.join(workspace, name), file);
  assert.throws(() => collectCurrentParserInputs(root), /Symlink/);
}));

test('the execution command grants only bounded tmpfs writes in separate namespaces and cgroup', () => {
  const command = parserIsolationCommand({
    directory: '/private/.artifacts/m01-current-native-parser-test',
    unit: `aibiz-m01-parser-${'a'.repeat(32)}`, nonce: 'b'.repeat(8) + '-1234-1234-1234-' + 'c'.repeat(12),
    node: '/usr/bin/node', script: '/private/scripts/inspect-current-central-member-parser.mjs',
  });
  assert.equal(command.executable, '/usr/bin/systemd-run');
  for (const token of ['--user', '--wait', '--collect', '--property=MemoryMax=1073741824',
    '--property=MemorySwapMax=0', '--property=CPUQuota=200%', '--property=TasksMax=128',
    '--unshare-net', '--unshare-pid', '--unshare-user', '--unshare-ipc', '--unshare-uts',
    '--die-with-parent', '--ro-bind', '--clearenv']) assert.ok(command.args.includes(token), token);
  assert.equal(command.args.includes('--bind'), false, 'No writable host bind is granted');
  assert.equal(command.args.includes('docker'), false);
  assert.equal(command.args.filter(value => value === '--tmpfs').length, 3);
  assert.ok(parserLimits.runtimeDisk + parserLimits.retainedDisk + 2 * 1024 ** 2 < parserLimits.privateDisk);
});

test('canonical validation requires all six real generation calls and all raw SQL comparisons', () => {
  const input = resultFixture();
  assert.equal(validateCurrentParserResult(input).actualVendorGeneratorCalls, 6);
  input.current.generator.attempts[0] = {
    status: 'failed', error: { type: 'java.lang.UnsupportedOperationException', message: 'Unisolated boundary' },
  };
  assert.throws(() => validateCurrentParserResult(input), /requires all six/);
});

test('fabricated observations and stale native result contracts are rejected without private inputs', () => {
  const fabricated = Buffer.from(JSON.stringify({ contract: 'current-central-native-parser-inspection-v1' }));
  assert.throws(() => validatePriorUncanonicalParserObservation(fabricated),
    /exact versioned r4/);
  const stale = resultFixture();
  stale.contract = 'current-central-native-parser-result-v1';
  assert.throws(() => validateCurrentParserResult(stale), /result-v/);
});

test('the committed c571 member bytes are rejected before a current canonical parser execution', () => withInputs(root => {
  const file = path.join(root, parserPaths.modelRoot, contract.files.memberSQL.path);
  const change = contract.sourceRevisions.localChanges[0].changes[0];
  const oldBytes = Buffer.from(fs.readFileSync(file, 'utf8')
    .replace(JSON.stringify(change.to), JSON.stringify(change.from)));
  assert.equal(digest(oldBytes), contract.sourceRevisions.localChanges[0].baseSha256);
  fs.writeFileSync(file, oldBytes);
  assert.throws(() => collectCurrentParserInputs(root), /Current source drift/);
  assert.equal(fs.existsSync(path.join(root, '.artifacts')), false);
}));

for (const [name, mutate] of [
  ['identity field', result => { result.current.typedIdentity.field = 'LOGINNAME'; }],
  ['identity variable', result => { result.current.typedIdentity.variableKind = 'DATACONTEXT'; }],
  ['optional identity', result => { result.current.typedIdentity.ignoreEmpty = true; }],
  ['duplicate identity', result => { result.current.typedIdentity.conditions = 2; }],
  ['historical current confusion', result => { result.legacy.typedIdentity = result.current.typedIdentity; }],
  ['unresolved SQL reference', result => { result.current.linkedQueries.pop(); }],
  ['failed actor check', result => { result.checks[0].passed = false; }],
  ['controlled binder mislabeled native', result => { result.nativeMyBatisParameterBinding = false; }],
  ['unclosed connection', result => { result.databaseClosed = false; }],
  ['fixture write', result => { result.allFixtureColumnsUnchanged = false; }],
  ['parent closure', result => { result.parentClosure = true; }],
  ['native acceptance', result => { result.nativeAcceptance = true; }],
  ['invented generator', result => { result.current.generator.attempts[0].generatorClass = 'OurProjection'; }],
  ['hidden generation failure', result => { result.current.generator.attempts[0] = { status: 'failed' }; }],
  ['lost generated identity', result => { result.current.generator.attempts[2].memberIdentityBindingCount = 0; }],
  ['changed whole queryCode', result => { result.current.generator.attempts[0].wholeQueryCodeEqual = false; }],
  ['changed ordered CUSTOM conditions', result => { result.current.generator.attempts[1].wholeConditionsEqual = false; }],
  ['ignored member parentheses difference', result => { result.current.generator.attempts[2].wholeSQLByteEqual = false; }],
  ['stale source revision', result => { result.sourceRevision = 'uncanonical-r4'; }],
]) {
  test(`native result validation rejects ${name}`, () => {
    const result = resultFixture();
    mutate(result);
    assert.throws(() => validateCurrentParserResult(result), assert.AssertionError);
  });
}

test('the new fixture uses the real parser, generator and MyBatis binder without changing the historical fixture', () => {
  const current = fs.readFileSync(path.join(workspace, parserPaths.fixture), 'utf8');
  assert.match(current, /extends PSModelServiceImpl/);
  assert.match(current, /super\.getObjectNode\(name\)/);
  assert.match(current, /query\.getAllPSDEDataQueryCodes\(\)/);
  assert.match(current, /new PSDEDQSQLCodeGenEngine/);
  assert.match(current, /engine\.generatePSDEDataQueryCode\(query, null\)/);
  assert.match(current, /new DefaultParameterHandler\(mapped, params, bound\)\.setParameters/);
  assert.match(current, /Unisolated entity runtime call/);
  assert.doesNotMatch(current, /ProcessBuilder|Runtime\.getRuntime\(\)\.exec|jdbc:mysql:|jdbc:h2:tcp/);
  const historical = fs.readFileSync(oldFixture, 'utf8');
  assert.match(historical, /Original member join must really lack the person condition/);
});

if (process.env.M01_PARSER_RECEIPT) {
  test('explicit private r4 evidence remains historical and cannot satisfy the canonical revision', () => {
    const file = path.join(workspace, contract.sourceRevisions.canonicalVendorObservation.report.path);
    const bytes = fs.readFileSync(file);
    const historical = validatePriorUncanonicalParserObservation(bytes);
    assert.equal(historical.status, 'historical-uncanonical-observation-only');
    assert.equal(historical.previousMemberInputSha256, contract.sourceRevisions.localChanges[0].baseSha256);
    assert.equal(historical.currentCanonicalAcceptance, false);
    assert.equal(historical.priorWholeSQLByteMatches, 5);
    assert.throws(() => validateCurrentParserResult(JSON.parse(bytes).inner.native), /result-v/);
    assert.throws(() => validatePriorUncanonicalParserObservation(Buffer.concat([bytes, Buffer.from('\n')])),
      /exact versioned r4/);
  });

  test('completed source-bound native execution has exact input/class hashes and proven cleanup', () => {
    const receipt = JSON.parse(fs.readFileSync(path.resolve(workspace, process.env.M01_PARSER_RECEIPT)));
    assert.equal(receipt.contract, 'current-central-native-parser-inspection-v2-canonical-sql');
    assert.equal(receipt.sourceRevision, canonicalSourceRevision);
    assert.equal(receipt.status, 'PASS-NATIVE-PARSER-AND-PREDICATES');
    validateCurrentParserResult(receipt.inner.native);
    assert.equal(receipt.cleanup.processExited, true);
    assert.equal(receipt.cleanup.runtimeEmpty, true);
    assert.equal(receipt.inner.runtimeRemoved, true);
    assert.equal(receipt.inner.isolation.hostReadOnly, true);
    assert.equal(receipt.inner.isolation.memoryMax, parserLimits.memory);
    assert.ok(receipt.privateDiskBytes < parserLimits.privateDisk);
    assert.equal(receipt.resolvedInputHashesVerified, true);
    assert.ok(receipt.classEntriesVerified.length >= 10);
    assert.equal(receipt.validation.actualVendorGeneratorCalls, 6);
    assert.equal(receipt.validation.wholeSQLByteMatches, 6);
    assert.equal(receipt.validation.checks, 245);
    assert.equal(receipt.dockerOperations, 0);
    assert.equal(receipt.sharedWrites, 0);
    assert.equal(receipt.priorUncanonicalObservation.currentCanonicalAcceptance, false);
    assert.equal(receipt.historicalReceipts.length, 4);
    for (const row of receipt.historicalReceipts) {
      assert.equal(digest(fs.readFileSync(path.join(workspace, row.path))), row.sha256);
    }
    for (const row of receipt.sourceBindings) {
      assert.equal(digest(fs.readFileSync(path.join(workspace, row.path))), row.sha256);
    }
    const base = path.dirname(path.resolve(workspace, process.env.M01_PARSER_RECEIPT));
    assert.equal(digest(fs.readFileSync(path.join(base, receipt.nativeOutput.path))), receipt.nativeOutput.sha256);
    assert.equal(receipt.generatedOutputs.length, 6);
    for (const row of receipt.generatedOutputs) {
      for (const output of [row.nativeModel, row.assembledSQL]) {
        assert.equal(digest(fs.readFileSync(path.join(base, output.path))), output.sha256);
      }
    }
  });
}
