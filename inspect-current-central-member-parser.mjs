#!/usr/bin/env node

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const filename = fileURLToPath(import.meta.url);
const workspace = path.resolve(path.dirname(filename), '..');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const encode = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
export const canonicalSourceRevision = 'central-member-vendor-canonical-sql-v1';
const priorUncanonicalReportSHA = '6466f856e07cee9bab7495219e701423689e630848f9d29613ff9664bcad044e';
const preservedParserReports = [
  '4e5af91739d7092be422ca3d2d7070e577bf3eeebcf0c402199f88c985fef94f',
  '0756e64cbc8b5da437ee7b5f10ac4700ffc8f189c5568da65ce38c6fceeee05a',
  '00876cdfcb28b38b0873e7358615d540ecc41cc0cadcc88ecad6e211d185f5b2',
  priorUncanonicalReportSHA,
].map((sha256, index) => ({
  path: `.artifacts/m01-current-native-parser-20261129-r${index + 1}/report.private.json`, sha256,
}));
export const parserLimits = Object.freeze({
  memory: 1024 ** 3, swap: 0, cpuQuota: '200%', tasks: 128,
  runtimeDisk: 256 * 1024 ** 2, privateDisk: 1024 ** 3, retainedDisk: 64 * 1024 ** 2,
  outputBytes: 12 * 1024 ** 2, timeout: 180_000,
});
export const parserPaths = Object.freeze({
  contract: 'scripts/fixtures/native-service-migration-contract.json',
  modelRoot: 'vendor-upstream/ibizmodeling-standard/modelapi-core/src/main/resources/model/net/ibizsys/modeling',
  fixture: 'scripts/fixtures/CurrentCentralMemberParserProbe.java',
  dependencies: '.artifacts/plm-source-fixes-provider-20261129-r3/report.private.json',
  toolchain: '.artifacts/plm-no-install-data-provider-20261129-r2',
});
export const frozenParserInputs = Object.freeze({
  'scripts/prepare-native-service-candidate.mjs': 'a82354ce1ceb8d8e54c19d7b86672ca8cefcced99551896324478e7fa252a1a5',
  'scripts/tests/native-service-candidate.test.mjs': 'b7fb6fdfd5ea26aa37a26467ff072cbce532c8f3b86fe8bd3d447dc9fd408d64',
  [parserPaths.contract]: '77ab3dbc59266bb1bc3d0861ce885a5f40cbe1e6487eb90b534a1f08bd3bced4',
  [`${parserPaths.modelRoot}/PSSYSSERVICEAPIS/ModelAPI.json`]:
    'fa82a0a59c315930448d998f14096cca5c9bb08d0047b5afd69919d2506328ba',
  [`${parserPaths.modelRoot}/PSMODULES/SysDesign/PSDATAENTITIES/PSDevSln.json`]:
    'cfdd1b068109b0c08c8c1e0a20ac6f82ab8cb18677932dc3c4b1849433b284e5',
});
const correctedCentralViewSha256 = 'c1de5099097206d8395b61819d6c76cfea6cd595b5ce2704bd5f9eca97a699f7';
const dependencyReportSHA = '5e605b262c02be4c19bc90b1780bf5d1f26d56da1b89e05fc6edb1eeb134b06b';
const toolchainManifestSHA = '843b2f703335c5e1a3007389b24fa52b4aa2fc4b29f9a8767b602129bd7f5b3d';
const historicalToolPins = {
  'scripts/harness-central-member-binding-sql.mjs': '76f373195a8e867d3a726d8bcc7839bf94c6448836380756536c824332583f10',
  'scripts/fixtures/CentralMemberBindingSqlProbe.java': '44d024bfd25a808d3568ffcd501bffcf964c1c48f905d55434bb654ed16f90cf',
};
const fixtureName = 'CurrentCentralMemberParserProbe';
const auditedSources = [
  'ibiz-model/src/main/java/net/ibizsys/model/PSModelServiceImpl.java',
  'ibiz-model/src/main/java/net/ibizsys/model/PSModelServiceImplBaseBase.java',
  'ibiz-model/src/main/java/net/ibizsys/model/dataentity/ds/PSDEDataQueryImpl.java',
  'ibiz-model/src/main/java/net/ibizsys/model/dataentity/ds/PSDEDQFieldConditionImpl.java',
  'ibiz-plugin-util/src/main/java/net/ibizsys/central/plugin/util/dataentity/ds/util/PSDEDQSQLCodeGenEngine.java',
  'ibiz-plugin-util/src/main/java/net/ibizsys/central/plugin/util/dataentity/ds/RealtimeDEDataQueryCodeRuntime.java',
  'ibiz-runtime/src/main/java/net/ibizsys/central/database/mysql/MySQL5Dialect.java',
  'ibiz-runtime/src/main/java/net/ibizsys/runtime/dataentity/DataEntityRuntimeBase.java',
].map(name => `ibiz-service-hub/libs/${name}`);
export const parserSourceBindingRoster = Object.freeze([
  path.relative(workspace, filename), parserPaths.fixture,
  'scripts/tests/current-central-member-parser.test.mjs', ...Object.keys(historicalToolPins),
  ...auditedSources,
]);

function readRegular(file) {
  const absolute = path.resolve(file);
  let cursor = path.parse(absolute).root;
  for (const part of path.relative(cursor, absolute).split(path.sep)) {
    cursor = path.join(cursor, part);
    const stat = fs.lstatSync(cursor);
    assert.equal(stat.isSymbolicLink(), false, `Symlink input/ancestor rejected: ${cursor}`);
  }
  const before = fs.statSync(absolute);
  assert.ok(before.isFile() && before.size <= 32 * 1024 ** 2, `Bounded regular input required: ${absolute}`);
  const fd = fs.openSync(absolute, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const bytes = fs.readFileSync(fd);
    const after = fs.fstatSync(fd);
    const current = fs.lstatSync(absolute);
    for (const key of ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs']) {
      assert.equal(after[key], before[key], `Input changed during read: ${absolute}`);
      assert.equal(current[key], before[key], `Input changed during read: ${absolute}`);
    }
    return bytes;
  } finally { fs.closeSync(fd); }
}

function fileDigest(file) {
  const before = fs.lstatSync(file);
  assert.ok(before.isFile() && !before.isSymbolicLink() && before.size < 256 * 1024 ** 2);
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const digest = createHash('sha256');
    const buffer = Buffer.alloc(1024 ** 2);
    let length;
    while ((length = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) digest.update(buffer.subarray(0, length));
    const after = fs.fstatSync(fd);
    const current = fs.lstatSync(file);
    for (const key of ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs']) {
      assert.equal(after[key], before[key]);
      assert.equal(current[key], before[key]);
    }
    return digest.digest('hex');
  } finally { fs.closeSync(fd); }
}

function writePrivate(directory, name, data) {
  assert.ok(!path.isAbsolute(name) && !name.split('/').includes('..'));
  const bytes = Buffer.isBuffer(data) ? data : typeof data === 'string' ? Buffer.from(data) : encode(data);
  assert.ok(bytes.length <= parserLimits.outputBytes);
  const target = path.join(directory, name);
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
  fs.writeFileSync(target, bytes, { flag: 'wx', mode: 0o600 });
  return { path: name, sha256: hash(bytes), bytes: bytes.length };
}

export function collectCurrentParserInputs(root = workspace) {
  root = path.resolve(root);
  const frozen = Object.entries(frozenParserInputs).map(([name, sha256]) => {
    const bytes = readRegular(path.join(root, name));
    assert.equal(hash(bytes), sha256, `Frozen reviewed source changed: ${name}`);
    return { path: name, sha256, bytes: bytes.length };
  });
  const contract = JSON.parse(readRegular(path.join(root, parserPaths.contract)));
  assert.equal(contract.sourceCommit, '82cb9cd192b778544762322839be9fe35409bec7');
  assert.equal(contract.sourceRevision, canonicalSourceRevision);
  assert.equal(contract.sourceModelRoot, parserPaths.modelRoot);
  assert.equal(contract.historicalNegativeControl.sourceCommit, '96e9e54e5a20c0eea7f9ada21bdd1a38177caf9f');
  const current = Object.entries(contract.files).map(([key, row]) => {
    const bytes = readRegular(path.join(root, contract.sourceModelRoot, row.path));
    const sha256 = hash(bytes);
    const acceptedMaintainedRepair = key === 'view' && sha256 === correctedCentralViewSha256;
    assert.ok(sha256 === row.sha256 || acceptedMaintainedRepair,
      `Current source drift: ${row.path}`);
    return { key, ...row, sha256, bytes: bytes.length,
      sourceState: acceptedMaintainedRepair ? 'corrected-maintained-pair' : 'pinned-contract' };
  });
  assert.equal(current.length, 7);
  return { contract, frozen, current };
}

export function validateParserReceiptBindings(receipt, root = workspace) {
  root = path.resolve(root);
  assert.equal(receipt?.contract, 'current-central-native-parser-inspection-v2-canonical-sql');
  const inputs = collectCurrentParserInputs(root);
  assert.deepEqual(receipt.frozen, inputs.frozen, 'Receipt frozen inputs do not match current collector');
  assert.deepEqual(receipt.current, inputs.current, 'Receipt current inputs do not match current collector');
  const expectedPaths = parserSourceBindingRoster.toSorted();
  const actualPaths = (receipt.sourceBindings ?? []).map(row => row.path).sort();
  assert.deepEqual(actualPaths, expectedPaths, 'Receipt source binding roster drift');
  for (const row of receipt.sourceBindings) {
    const bytes = readRegular(path.join(root, row.path));
    assert.equal(hash(bytes), row.sha256, `Receipt source binding drift: ${row.path}`);
    assert.equal(bytes.length, row.bytes, `Receipt source byte drift: ${row.path}`);
  }
  return true;
}

export function parserIsolationCommand({ directory, unit, nonce, node = process.execPath, script = filename }) {
  assert.match(unit, /^aibiz-m01-parser-[a-f0-9]{32}$/);
  assert.match(nonce, /^[a-f0-9-]{36}$/);
  assert.ok(path.isAbsolute(directory) && path.isAbsolute(node) && path.isAbsolute(script));
  return {
    executable: '/usr/bin/systemd-run',
    args: ['--user', `--unit=${unit}`, '--wait', '--pipe', '--collect',
      `--property=MemoryMax=${parserLimits.memory}`, '--property=MemorySwapMax=0',
      `--property=CPUQuota=${parserLimits.cpuQuota}`, '--property=TasksMax=128',
      '--property=LimitCORE=0', '--property=LimitFSIZE=16777216', '--property=RuntimeMaxSec=150',
      '/usr/bin/bwrap', '--unshare-user', '--unshare-net', '--unshare-pid', '--unshare-ipc', '--unshare-uts',
      '--new-session', '--die-with-parent', '--ro-bind', '/', '/',
      '--size', String(parserLimits.runtimeDisk), '--tmpfs', `${directory}/runtime`,
      '--size', '1048576', '--tmpfs', '/tmp', '--size', '1048576', '--tmpfs', '/run',
      '--proc', '/proc', '--dev', '/dev', '--clearenv',
      '--setenv', 'PATH', '/usr/bin:/bin', '--setenv', 'LANG', 'C.UTF-8',
      '--setenv', 'HOME', `${directory}/runtime`, '--setenv', 'MALLOC_ARENA_MAX', '2',
      '--setenv', 'M01_PARSER_NONCE', nonce, node, script, '--inner', directory],
  };
}

export function validateCurrentParserResult(result) {
  assert.equal(result.contract, 'current-central-native-parser-result-v2-canonical-sql');
  assert.equal(result.sourceRevision, canonicalSourceRevision);
  assert.equal(result.status, 'PASS-NATIVE-PARSER-AND-PREDICATES');
  assert.equal(result.current.typedIdentity.field, 'PSDEVUSEROBJID');
  assert.equal(result.current.typedIdentity.variableKind, 'SESSIONCONTEXT');
  assert.equal(result.current.typedIdentity.value, 'SRFPERSONID');
  assert.equal(result.current.typedIdentity.ignoreEmpty, false);
  assert.equal(result.current.typedIdentity.conditions, 1);
  assert.equal(result.legacy.sourceCommit, '96e9e54e5a20c0eea7f9ada21bdd1a38177caf9f');
  assert.equal(result.legacy.typedIdentity, null);
  assert.equal(result.current.linkedQueries.length, 7);
  assert.equal(result.actors, 15);
  assert.ok(result.checks.length === 245 && result.checks.every(row => row.passed === true));
  assert.equal(result.nativeMyBatisParameterBinding, true);
  assert.equal(result.databaseClosed, true);
  assert.equal(result.allFixtureColumnsUnchanged, true);
  assert.equal(result.nativeAcceptance, false);
  assert.equal(result.parentClosure, false);
  for (const version of ['current', 'legacy']) {
    assert.equal(result[version].generator.attempts.length, 3);
    for (const attempt of result[version].generator.attempts) {
      assert.equal(attempt.status, 'generated', 'Canonical acceptance requires all six actual vendor generation calls');
      if (attempt.status === 'generated') {
        assert.equal(attempt.generatorClass, 'net.ibizsys.central.plugin.util.dataentity.ds.util.PSDEDQSQLCodeGenEngine');
        assert.ok(typeof attempt.generated.queryCode === 'string' && attempt.generated.queryCode.startsWith('SELECT'));
        assert.match(attempt.fullSQLSha256, /^[a-f0-9]{64}$/);
        assert.equal(attempt.wholeQueryCodeEqual, true);
        assert.equal(attempt.wholeConditionsEqual, true);
        assert.equal(attempt.wholeSQLByteEqual, true, 'No whitespace or group-parentheses normalization is accepted');
        if (attempt.query === 'CurDCSLNUser') {
          assert.equal(attempt.memberIdentityBindingCount, version === 'current' ? 1 : 0);
        }
      }
    }
  }
  return {
    actors: result.actors, checks: result.checks.length,
    actualVendorGeneratorCalls: ['current', 'legacy'].flatMap(version => result[version].generator.attempts)
      .filter(row => row.status === 'generated').length,
    wholeSQLByteMatches: ['current', 'legacy'].flatMap(version => result[version].generator.attempts)
      .filter(row => row.status === 'generated' && row.wholeSQLByteEqual).length,
    nativeParserPassed: true, predicateChecksPassed: true, parentClosure: false,
  };
}

export function validatePriorUncanonicalParserObservation(bytes) {
  assert.equal(hash(bytes), priorUncanonicalReportSHA, 'Only the exact versioned r4 historical observation is accepted');
  const receipt = JSON.parse(bytes);
  assert.equal(receipt.contract, 'current-central-native-parser-inspection-v1');
  assert.equal(receipt.inner.native.contract, 'current-central-native-parser-result-v1');
  assert.equal(receipt.validation.wholeSQLByteMatches, 5);
  const member = receipt.inner.native.current.generator.attempts.find(row => row.query === 'CurDCSLNUser');
  assert.equal(member.wholeSQLByteEqual, false);
  assert.equal(member.reviewedMemberGroupParenthesesOnly, true);
  return {
    status: 'historical-uncanonical-observation-only', sha256: priorUncanonicalReportSHA,
    previousMemberInputSha256: receipt.current.find(row => row.key === 'memberSQL').sha256,
    priorWholeSQLByteMatches: 5, currentCanonicalAcceptance: false,
  };
}

function execute(executable, args, options = {}) {
  return spawnSync(executable, args, {
    encoding: 'utf8', timeout: parserLimits.timeout, maxBuffer: parserLimits.outputBytes, ...options,
  });
}

async function inner(directory) {
  const input = JSON.parse(readRegular(`${directory}/input.private.json`));
  assert.equal(input.directory, directory);
  assert.equal(process.env.M01_PARSER_NONCE, input.nonce);
  const namespaces = Object.fromEntries(['net', 'mnt', 'pid'].map(name =>
    [name, fs.readlinkSync(`/proc/self/ns/${name}`)]));
  for (const name of Object.keys(namespaces)) assert.notEqual(namespaces[name], input.namespaces[name]);
  const cgroup = fs.readFileSync('/proc/self/cgroup', 'utf8').trim().match(/^0::(.+)$/)[1];
  const cgroupRoot = `/sys/fs/cgroup${cgroup}`;
  const memoryMax = fs.readFileSync(`${cgroupRoot}/memory.max`, 'utf8').trim();
  const cpuMax = fs.readFileSync(`${cgroupRoot}/cpu.max`, 'utf8').trim().split(/\s+/).map(Number);
  assert.equal(Number(memoryMax), parserLimits.memory);
  assert.equal(fs.readFileSync(`${cgroupRoot}/memory.swap.max`, 'utf8').trim(), '0');
  assert.equal(cpuMax[0] / cpuMax[1], 2);
  const mounts = fs.readFileSync('/proc/self/mountinfo', 'utf8').split('\n');
  const host = mounts.find(line => line.split(' ')[4] === '/');
  assert.ok(host?.split(' ')[5].split(',').includes('ro'));
  const runtime = `${directory}/runtime`;
  const runtimeMount = mounts.find(line => line.split(' ')[4] === runtime);
  assert.ok(runtimeMount?.includes(' - tmpfs ') && runtimeMount.includes('size=262144k'));
  const interfaces = fs.readFileSync('/proc/net/dev', 'utf8').trim().split('\n').slice(2)
    .map(line => line.split(':')[0].trim());
  assert.deepEqual(interfaces, ['lo']);
  const isolation = { namespaces, cgroup, memoryMax: Number(memoryMax), swapMax: 0, cpuMax,
    rootMount: host, runtimeMount, onlyLoopback: true, hostReadOnly: true };
  const logs = [];
  const run = (label, executable, args) => {
    const result = execute(executable, args, { cwd: runtime });
    logs.push({ label, executable, args, status: result.status, signal: result.signal,
      error: result.error?.message, stdout: result.stdout ?? '', stderr: result.stderr ?? '' });
    assert.equal(result.status, 0, `Isolated ${label} failed: ${result.stderr}`);
    return result.stdout;
  };
  let report;
  try {
    const jvm = ['-Xmx512m', '-XX:MaxMetaspaceSize=192m', '-XX:ActiveProcessorCount=2', '-XX:+UseSerialGC',
      '-Djava.io.tmpdir=' + runtime, '-Duser.home=' + runtime];
    const classes = `${runtime}/classes`;
    fs.mkdirSync(classes, { mode: 0o700 });
    const classpath = input.dependencies.map(row => row.file).join(path.delimiter);
    run('java-version', `${input.javaRoot}/bin/java`, ['-version']);
    run('native-api-signatures', `${input.javaRoot}/bin/javap`, ['-classpath', classpath,
      'net.ibizsys.central.plugin.util.dataentity.ds.util.PSDEDQSQLCodeGenEngine',
      'net.ibizsys.model.PSModelServiceImpl', 'org.apache.ibatis.builder.SqlSourceBuilder',
      'org.apache.ibatis.scripting.defaults.DefaultParameterHandler']);
    run('compile-current-native-parser', `${input.javaRoot}/bin/javac`,
      ['-J-Xmx256m', '-J-XX:ActiveProcessorCount=2', '--release', '17', '-cp', classpath,
        '-d', classes, path.join(workspace, parserPaths.fixture)]);
    const nativeText = run('execute-current-native-parser', `${input.javaRoot}/bin/java`,
      [...jvm, '-cp', [classes, classpath].join(path.delimiter), fixtureName, `${directory}/input.private.json`]);
    const native = JSON.parse(nativeText.trim().split('\n').at(-1));
    const validation = validateCurrentParserResult(native);
    const compiled = fs.readdirSync(classes).map(name => {
      const bytes = fs.readFileSync(`${classes}/${name}`);
      return { name, sha256: hash(bytes), bytes: bytes.length };
    });
    report = { status: 'PASS', isolation, native, validation, compiled,
      memoryPeak: Number(fs.readFileSync(`${cgroupRoot}/memory.peak`, 'utf8').trim()), logs };
  } catch (error) {
    report = { status: 'FAILED', isolation, error: String(error), logs };
  } finally {
    for (const name of fs.readdirSync(runtime)) fs.rmSync(`${runtime}/${name}`, { recursive: true, force: true });
    report.runtimeRemoved = fs.readdirSync(runtime).length === 0;
  }
  console.log(JSON.stringify(report));
  assert.equal(report.status, 'PASS', 'Native parser failed; private report retains execution evidence');
}

export async function inspectCurrentCentralMemberParser({ output, root = workspace } = {}) {
  root = path.resolve(root);
  assert.equal(root, workspace, 'Execution only supports this source-bound workspace');
  const directory = path.resolve(output ?? path.join(root, '.artifacts',
    `m01-current-native-parser-${new Date().toISOString().replaceAll(':', '-')}-${randomUUID()}`));
  assert.equal(path.dirname(directory), fs.realpathSync(`${root}/.artifacts`));
  assert.match(path.basename(directory), /^m01-current-native-parser-[a-zA-Z0-9.-]+$/);
  assert.equal(fs.existsSync(directory), false, 'Use a new private output; sealed evidence is immutable');
  const inputs = collectCurrentParserInputs(root);
  process.umask(0o077);
  fs.mkdirSync(directory, { mode: 0o700 });
  const report = { contract: 'current-central-native-parser-inspection-v2-canonical-sql', status: 'FAILED',
    sourceCommit: inputs.contract.sourceCommit, sourceRevision: canonicalSourceRevision,
    sourceRevisions: inputs.contract.sourceRevisions,
    startedAt: new Date().toISOString(), limits: parserLimits, frozen: inputs.frozen, current: inputs.current,
    parentClosure: false, nativeAcceptance: false, sharedWrites: 0, dockerOperations: 0, sourceChanges: 0,
    dependenciesDownloaded: false, commands: [], cleanup: { processExited: false, runtimeRemoved: false } };
  const run = (label, executable, args, options) => {
    const result = execute(executable, args, options);
    const stdout = writePrivate(directory, `commands/${label}.stdout.private.log`, result.stdout ?? '');
    const stderr = writePrivate(directory, `commands/${label}.stderr.private.log`, result.stderr ?? '');
    report.commands.push({ label, executable, args, status: result.status, signal: result.signal,
      error: result.error?.message, stdout, stderr });
    return result;
  };
  let unit;
  try {
    report.sourceBindings = parserSourceBindingRoster.map(name => {
      const bytes = readRegular(path.join(root, name));
      if (historicalToolPins[name]) assert.equal(hash(bytes), historicalToolPins[name]);
      return { path: name, sha256: hash(bytes), bytes: bytes.length };
    });
    const observation = inputs.contract.sourceRevisions.canonicalVendorObservation;
    const priorBytes = readRegular(path.join(root, observation.report.path));
    report.priorUncanonicalObservation = validatePriorUncanonicalParserObservation(priorBytes);
    report.historicalReceipts = preservedParserReports.map(row => {
      assert.equal(hash(readRegular(path.join(root, row.path))), row.sha256, 'Historical parser receipt changed');
      return { ...row };
    });
    const generatedBytes = readRegular(path.join(root, observation.model.path));
    assert.equal(hash(generatedBytes), observation.model.sha256);
    const currentMember = JSON.parse(readRegular(path.join(root, parserPaths.modelRoot,
      inputs.contract.files.memberSQL.path)));
    assert.equal(currentMember.getPSDEDataQueryCodeConds[0].customCond,
      JSON.parse(generatedBytes).getPSDEDataQueryCodeConds[0].customCond,
      'Current canonical member condition must equal the exact r4 vendor output');
    const dependencyBytes = readRegular(path.join(root, parserPaths.dependencies));
    assert.equal(hash(dependencyBytes), dependencyReportSHA, 'Sealed classpath report drift');
    const dependencyReceipt = JSON.parse(dependencyBytes);
    report.dependencyReport = { path: parserPaths.dependencies, sha256: dependencyReportSHA };
    report.dependencies = dependencyReceipt.dependencies.map(row => {
      assert.ok(row.file.startsWith(`${root}/.artifacts/plm-no-install-data-provider-20261129-r2/dependencies/`));
      const bytes = readRegular(row.file);
      assert.equal(hash(bytes), row.sha256, `Cached classpath drift: ${path.basename(row.file)}`);
      return { ...row };
    });
    const toolchainRoot = path.join(root, parserPaths.toolchain);
    const manifestBytes = readRegular(`${toolchainRoot}/candidate-manifest.private.json`);
    assert.equal(hash(manifestBytes), toolchainManifestSHA);
    report.toolchainManifest = { path: `${parserPaths.toolchain}/candidate-manifest.private.json`,
      sha256: toolchainManifestSHA };
    report.toolchain = JSON.parse(manifestBytes).privateFiles.filter(row => row.path.startsWith('toolchain/openjdk/'))
      .map(row => {
        assert.equal(fileDigest(`${toolchainRoot}/${row.path}`), row.sha256, `Toolchain drift: ${row.path}`);
        return { ...row };
      });
    report.legacy = [];
    const repository = path.join(root, 'vendor-upstream/ibizmodeling-standard');
    const revision = inputs.contract.historicalNegativeControl;
    for (const [key, row] of Object.entries(revision.files)) {
      const result = run(`read-fixed96e-${key}`, 'git',
        ['show', `${revision.sourceCommit}:modelapi-core/src/main/resources/model/net/ibizsys/modeling/${row.path}`],
        { cwd: repository });
      assert.equal(result.status, 0);
      assert.equal(hash(result.stdout), row.sha256, 'Historical negative control drift');
      report.legacy.push({ key, ...row, sourceCommit: revision.sourceCommit,
        staged: writePrivate(directory, `fixed96e/${row.path}`, result.stdout) });
    }
    fs.mkdirSync(`${directory}/runtime`, { mode: 0o700 });
    const input = { directory, nonce: randomUUID(),
      sourceCommit: inputs.contract.sourceCommit, sourceRevision: canonicalSourceRevision,
      namespaces: Object.fromEntries(['net', 'mnt', 'pid'].map(name => [name, fs.readlinkSync(`/proc/self/ns/${name}`)])),
      modelRoot: path.join(root, parserPaths.modelRoot), legacyRoot: `${directory}/fixed96e`,
      legacyPaths: revision.files, legacyCommit: revision.sourceCommit,
      javaRoot: `${toolchainRoot}/toolchain/openjdk`, dependencies: report.dependencies,
      current: inputs.current, runtimeDisk: parserLimits.runtimeDisk };
    writePrivate(directory, 'input.private.json', input);
    unit = `aibiz-m01-parser-${randomUUID().replaceAll('-', '')}`;
    const command = parserIsolationCommand({ directory, unit, nonce: input.nonce });
    report.unit = unit;
    const result = run('bounded-native-execution', command.executable, command.args);
    const lines = (result.stdout ?? '').trim().split('\n');
    const innerReport = JSON.parse(lines.at(-1));
    report.inner = innerReport;
    assert.equal(result.status, 0, 'Isolated native execution failed; retain private logs');
    report.validation = validateCurrentParserResult(innerReport.native);
    report.nativeOutput = writePrivate(directory, 'native-result.private.json', innerReport.native);
    report.generatedOutputs = [];
    for (const version of ['current', 'legacy']) {
      for (const attempt of innerReport.native[version].generator.attempts.filter(row => row.status === 'generated')) {
        report.generatedOutputs.push({
          version, query: attempt.query,
          nativeModel: writePrivate(directory, `generated/${version}-${attempt.query}.model.private.json`, attempt.generated),
          assembledSQL: writePrivate(directory, `generated/${version}-${attempt.query}.sql.private.txt`, attempt.fullSQL),
          sqlAssemblyBoundary: 'Whole native queryCode plus ordered native CUSTOM conditions assembled by probe',
        });
      }
    }
    assert.equal(innerReport.runtimeRemoved, true);
    assert.deepEqual(fs.readdirSync(`${directory}/runtime`), []);
    report.cleanup.runtimeRemoved = true;
    for (const binding of innerReport.native.resolvedInputs) {
      const base = binding.scope === 'fixed96e' ? `${directory}/fixed96e` : input.modelRoot;
      assert.equal(hash(readRegular(path.join(base, binding.path))), binding.sha256,
        `Resolved model changed after native read: ${binding.path}`);
    }
    report.resolvedInputHashesVerified = true;
    report.classEntriesVerified = Object.entries(innerReport.native.classes).map(([name, binding]) => {
      assert.ok(report.dependencies.some(row => row.file === binding.origin), 'Class loaded outside pinned dependencies');
      assert.equal(binding.entry, name.replaceAll('.', '/') + '.class');
      const entry = execute('/usr/bin/unzip', ['-p', binding.origin, binding.entry], { encoding: null });
      assert.equal(entry.status, 0);
      assert.equal(hash(entry.stdout), binding.sha256, `Loaded class does not match pinned artifact: ${name}`);
      return { name, ...binding };
    });
    collectCurrentParserInputs(root);
    assert.equal(hash(readRegular(path.join(root, observation.report.path))), observation.report.sha256);
    assert.equal(hash(readRegular(path.join(root, observation.model.path))), observation.model.sha256);
    for (const row of report.historicalReceipts) {
      assert.equal(hash(readRegular(path.join(root, row.path))), row.sha256, 'Historical receipt changed during canonical execution');
    }
    for (const row of report.sourceBindings) assert.equal(hash(readRegular(path.join(root, row.path))), row.sha256);
    validateParserReceiptBindings(report, root);
    for (const row of report.dependencies) assert.equal(hash(readRegular(row.file)), row.sha256);
    for (const row of report.toolchain) assert.equal(fileDigest(`${toolchainRoot}/${row.path}`), row.sha256);
    report.status = 'PASS-NATIVE-PARSER-AND-PREDICATES';
  } catch (error) {
    report.error = String(error);
  } finally {
    if (unit) {
      const state = run('verify-owned-unit-exited', '/usr/bin/systemctl',
        ['--user', 'show', unit, '--property=LoadState', '--property=ActiveState',
          '--property=SubState', '--property=ControlGroup']);
      report.cleanup.unitQuery = { status: state.status, output: state.stdout?.trim(), error: state.stderr?.trim() };
      const values = Object.fromEntries((state.stdout ?? '').trim().split('\n').map(line => line.split('=')));
      report.cleanup.processExited = ['inactive', 'failed'].includes(values.ActiveState)
        && ['loaded', 'not-found'].includes(values.LoadState);
      const groupPath = report.inner?.isolation?.cgroup ?? values.ControlGroup;
      if (groupPath) {
        assert.ok(groupPath.includes(`${unit}.service`), 'Cleanup may inspect only this exact owned cgroup');
        const group = `/sys/fs/cgroup${groupPath}`;
        report.cleanup.cgroupAbsent = !fs.existsSync(group);
        if (fs.existsSync(`${group}/cgroup.procs`)) {
          report.cleanup.cgroupEmpty = fs.readFileSync(`${group}/cgroup.procs`, 'utf8').trim() === '';
          assert.equal(report.cleanup.cgroupEmpty, true, 'Owned cgroup still contains processes');
        }
      }
      assert.equal(report.cleanup.processExited, true, 'Owned execution has not exited');
    }
    if (fs.existsSync(`${directory}/runtime`)) {
      report.cleanup.runtimeEmpty = fs.readdirSync(`${directory}/runtime`).length === 0;
      assert.equal(report.cleanup.runtimeEmpty, true, 'Runtime namespace left owned files');
      report.cleanup.runtimeRemoved = true;
    }
    const disk = execute('/usr/bin/du', ['-sb', directory]);
    report.privateDiskBytes = Number(disk.stdout?.split(/\s/)[0]);
    assert.ok(report.privateDiskBytes < parserLimits.retainedDisk);
    report.finishedAt = new Date().toISOString();
    writePrivate(directory, 'report.private.json', report);
  }
  assert.equal(report.status, 'PASS-NATIVE-PARSER-AND-PREDICATES', `Parser inspection failed: ${directory}`);
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const args = process.argv.slice(2);
    if (args[0] === '--inner' && args.length === 2) await inner(path.resolve(args[1]));
    else {
      assert.ok(args.length === 0 || (args[0] === '--output' && args.length === 2),
        'Usage: inspect-current-central-member-parser.mjs [--output new-private-directory]');
      const report = await inspectCurrentCentralMemberParser({ output: args[1] });
      console.log(JSON.stringify({ status: report.status, validation: report.validation,
        cleanup: report.cleanup, privateDiskBytes: report.privateDiskBytes, parentClosure: false }));
    }
  } catch (error) { console.error(String(error)); process.exitCode = 1; }
}
