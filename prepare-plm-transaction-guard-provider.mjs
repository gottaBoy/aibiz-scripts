#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { validateSourceFixArchive } from './prepare-plm-source-fixes-provider.mjs';
import { deriveNativeProbe, replaceOne, validateNativePipelineResults } from './rehearse-owned-mcp-native-pipeline.mjs';

const filename = fileURLToPath(import.meta.url);
const workspace = path.resolve(path.dirname(filename), '..');
const artifacts = path.join(workspace, '.artifacts');
const baseline = path.join(artifacts, 'plm-source-fixes-provider-20261129-r3');
const baselineReportSha = '5e605b262c02be4c19bc90b1780bf5d1f26d56da1b89e05fc6edb1eeb134b06b';
const baselineProviderSha = '8e6a635af635163635f79f293a3b521de48830f5a889e48272fb9b5817a92b94';
const frozenPipeline = path.join(workspace, 'scripts/rehearse-owned-mcp-native-pipeline.mjs');
const frozenPipelineSha = 'c181ef5c11ebafff52c41cf42bff78319318939fd839ec602ca4d0dbcb656b18';
const frozenReceipt = path.join(artifacts, 'plm-mcp-owned-native-20261129-r14/wrapper-report.private.json');
const frozenReceiptSha = '268ec016026ce46279b0bcc220da8ed7e0fd1f722d381cb6062490773e8ca0cf';
const sourceRelative = 'libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/spring/rt/util/TransactionalUtil.java';
const sourceSha = 'e11a3a3736134604c0c1ea4777071f9811c466696564687564ad7297627803fb';
const helperSha = 'dbda82c828e18a41facd1de8246a4456a2600d6e40c45c6ebd44d8c3c1be63d4';
const moduleEntry = 'BOOT-INF/lib/ibiz-cloud-core-8.1.0.584.1.jar';
const classPrefix = 'net/ibizsys/central/cloud/core/spring/rt/util/TransactionalUtil';
export const allowedClasses = Object.freeze([`${classPrefix}.class`, `${classPrefix}$TransactionContext.class`]);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const encode = value => `${JSON.stringify(value, null, 2)}\n`;
const gib = 1024 ** 3;
const memoryLimit = 512 * 1024 ** 2;

function hashFile(file) {
  const descriptor = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const before = fs.fstatSync(descriptor);
    assert.ok(before.isFile());
    const digest = createHash('sha256');
    const buffer = Buffer.alloc(1024 ** 2);
    for (let size; (size = fs.readSync(descriptor, buffer)) > 0;) digest.update(buffer.subarray(0, size));
    const after = fs.fstatSync(descriptor);
    assert.equal(after.size, before.size);
    assert.equal(after.mtimeMs, before.mtimeMs);
    return digest.digest('hex');
  } finally { fs.closeSync(descriptor); }
}

export function validateGuardSourceDelta(before, after) {
  const original = '\t        if (transactionStatus != null)\n\t            platformTransactionManager.rollback(transactionStatus);';
  const replacement = '\t        if (transactionStatus != null && !transactionStatus.isCompleted()) {\n'
    + '\t            try {\n\t                platformTransactionManager.rollback(transactionStatus);\n'
    + '\t            } catch (Throwable rollbackFailure) {\n'
    + '\t                if (rollbackFailure != e) e.addSuppressed(rollbackFailure);\n'
    + '\t            }\n\t        }';
  const normalized = before.endsWith('\n') ? before : `${before}\n`;
  if (normalized === after) return 'already-in-head';
  assert.equal(replaceOne(normalized, original, replacement, 'only existing transaction guard'), after,
    'An additional production source difference needs review');
  return 'guard-and-final-newline-only';
}

export function validateCompiledClasses(entries) {
  assert.deepEqual([...entries].sort(), [...allowedClasses].sort(),
    'Unexpected emitted classes require coordinator review before packaging');
}

export function validateDiskBudget(providerBytes, staticBytes = 0) {
  const runtimeBytes = (256 + 96 + 32) * 1024 ** 2;
  const packagingPeak = 3 * providerBytes + 128 * 1024 ** 2;
  assert.ok(packagingPeak < gib, 'Three provider archives exceed the bounded packaging budget');
  if (staticBytes) assert.ok(staticBytes + runtimeBytes < gib, 'Retained input/output plus bounded runtime exceeds 1 GiB');
  return { totalLimit: gib, runtimeBytes, packagingPeak, retainedStaticBytes: staticBytes };
}

export function validateTransactionGuardPipelineResults(result) {
  const summary = validateNativePipelineResults(result);
  const contains = (value, fragment) => Boolean(value && (String(value.message ?? '').includes(fragment)
    || contains(value.cause, fragment) || (value.suppressed ?? []).some(item => contains(item, fragment))));
  for (const mode of result.modes) {
    const event = mode.cases.find(row => row.scenario === 'create-after-commit').events[0];
    assert.ok(event.error);
    assert.equal(event.error.includes('Transaction is already completed'), false);
    assert.ok(contains(event.errorEvidence, 'owned create-after-commit'), 'Original commit failure must survive');
    assert.equal(event.trace.filter(call => call.op === 'rollback').length, 0);
    assert.equal(mode.transactionGuardControls.length, 3);
    for (const control of mode.transactionGuardControls) assert.equal(control.passed, true, control.probe);
    const find = name => mode.transactionGuardControls.find(row => row.probe === name);
    const rollback = find('rollback-failure-preserves-original');
    assert.equal(rollback.originalIdentity, true);
    assert.equal(rollback.suppressedCount, 1);
    assert.ok(contains(rollback.errorEvidence, 'owned rollback failure'));
    assert.equal(rollback.rollbackCalls, 1);
    assert.equal(rollback.persisted, false);
    const ordinary = find('unfinished-transaction-rolls-back');
    assert.equal(ordinary.originalIdentity, true);
    assert.equal(ordinary.suppressedCount, 0);
    assert.equal(ordinary.rollbackCalls, 1);
    assert.equal(ordinary.persisted, false);
    const completed = find('completed-transaction-keeps-cause');
    assert.equal(completed.rollbackCalls, 0);
    assert.equal(completed.persisted, true);
    assert.ok(contains(completed.errorEvidence, 'owned update-after-commit'));
  }
  return { ...summary, nativeCases: 46, transactionGuardControls: 6,
    originalFailurePreserved: true, completedStatusNotRolledBack: true, rollbackFailureSuppressed: true };
}

const errorCapture = String.raw`
class FailureEvidence {
  static Map capture(Throwable thrown) { captureBounded(thrown,new IdentityHashMap(),0) }
  static Map captureBounded(Throwable thrown, IdentityHashMap seen, int depth) {
    if (thrown == null || depth >= 12 || seen.containsKey(thrown)) return null
    seen.put(thrown,Boolean.TRUE)
    def suppressed = []
    for (Throwable item : thrown.getSuppressed()) suppressed.add(captureBounded(item,seen,depth+1))
    [type:thrown.getClass().getName(),message:thrown.getMessage(),
      cause:captureBounded(thrown.getCause(),seen,depth+1),suppressed:suppressed]
  }
}
def describeFailure = { Throwable thrown -> FailureEvidence.capture(thrown) }
`;

const guardControls = String.raw`
  def controls = []
  for (probe in ['rollback-failure-preserves-original','unfinished-transaction-rolls-back',
    'completed-transaction-keeps-cause']) {
    jdbc.update('DELETE FROM AI_AGENT_TOOL_REL'); jdbc.update('DELETE FROM AI_TOOL')
    store.trace.clear(); store.failure = null
    seed(0)
    def before = store.snapshot()
    def f = fixture(false)
    def dto = f.entity.createEntity()
    dto.set('id',store.rows('owned-mcp-deployment')[0].id); dto.set('active',1)
    def original = new IllegalStateException('owned original ' + probe)
    store.failure = probe == 'rollback-failure-preserves-original' ? 'guard-rollback-failure' :
      probe == 'completed-transaction-keeps-cause' ? 'update-after-commit' : null
    Throwable caught
    try {
      store.transaction.required({ Object[] values ->
        f.entity.sysUpdate(dto)
        if (probe != 'completed-transaction-keeps-cause') throw original
        null
      } as IAction,null)
    } catch (Throwable thrown) { caught = thrown }
    assert caught != null
    def after = store.snapshot()
    int rollbackCalls = store.trace.count { it.op == 'rollback' }
    boolean persisted = before != after
    if (probe == 'completed-transaction-keeps-cause') {
      assert persisted && rollbackCalls == 0
      assert !caught.message.contains('Transaction is already completed')
    } else {
      assert caught.is(original) && !persisted && rollbackCalls == 1
      assert caught.suppressed.length == (probe == 'rollback-failure-preserves-original' ? 1 : 0)
    }
    controls.add([probe:probe,passed:true,originalIdentity:caught.is(original),
      suppressedCount:caught.suppressed.length,rollbackCalls:rollbackCalls,persisted:persisted,
      before:before,after:after,errorEvidence:describeFailure(caught),trace:store.trace.toList()])
    store.failure = null
  }
`;

export function deriveTransactionGuardProbe(base) {
  let text = base;
  text = replaceOne(text, "def input = new JsonSlurper()", `${errorCapture}\ndef input = new JsonSlurper()`,
    'structured original and suppressed exception evidence');
  text = replaceOne(text, 'String error = null\n  try { f.utility.',
    'String error = null\n  def errorEvidence = null\n  try { f.utility.', 'capture error graph');
  text = replaceOne(text,
    "catch (Throwable thrown) { error = thrown.getClass().getName() + ':' + thrown.message }",
    "catch (Throwable thrown) { error = thrown.getClass().getName() + ':' + thrown.message; errorEvidence = describeFailure(thrown) }",
    'native exception chain');
  text = replaceOne(text, 'error:error,installed:f.utility.isInstalled(),',
    'error:error,errorEvidence:errorEvidence,installed:f.utility.isInstalled(),', 'persist exception graph');
  text = replaceOne(text,
    "if (called.name == 'commit' && failure == lastOperation + '-after-commit')",
    "if (called.name == 'rollback' && failure == 'guard-rollback-failure')\n"
      + "              throw new SQLException('owned rollback failure')\n"
      + "            if (called.name == 'commit' && failure == lastOperation + '-after-commit')",
    'fault after actual JDBC rollback');
  text = replaceOne(text,
    "results.add([mode:mode,declaredInstallData:mode == 'old-default' ? null : 'FALSE',cases:cases])",
    `${guardControls}\n  results.add([mode:mode,declaredInstallData:mode == 'old-default' ? null : 'FALSE',`
      + 'cases:cases,transactionGuardControls:controls])', 'real transaction guard controls');
  text = replaceOne(text, 'def baseline = store.snapshot()',
    "def baseline = store.snapshot()\n    new File(input.root+'/runtime/native-stage.private.txt').text = mode+':'+scenario",
    'native case checkpoint');
  text = replaceOne(text, "boolean existing = scenario == 'conditional-existing-restore'",
    "new File(input.root+'/runtime/native-stage.private.txt').text = mode+':'+scenario\n"
      + "    boolean existing = scenario == 'conditional-existing-restore'", 'recovery checkpoint');
  text = replaceOne(text, "def original = new IllegalStateException('owned original ' + probe)",
    "new File(input.root+'/runtime/native-stage.private.txt').text = mode+':'+probe\n"
      + "    def original = new IllegalStateException('owned original ' + probe)", 'transaction guard checkpoint');
  return text;
}

export function deriveTransactionGuardRunner(source, packageDirectory, packageReportSha, candidateSha) {
  assert.equal(hash(source), frozenPipelineSha);
  let text = source;
  text = replaceOne(text,
    "const filename = fileURLToPath(import.meta.url);\nconst workspace = path.resolve(path.dirname(filename), '..');",
    `const filename = fileURLToPath(import.meta.url);\nconst workspace = ${JSON.stringify(workspace)};`,
    'runner workspace');
  text = replaceOne(text, "from './rehearse-owned-mcp-persistence.mjs'",
    `from ${JSON.stringify(pathToFileURL(path.join(workspace, 'scripts/rehearse-owned-mcp-persistence.mjs')).href)}`,
    'frozen predecessor import');
  text = replaceOne(text,
    "const combination = path.join(artifacts, 'plm-source-fixes-provider-20261129-r3');",
    `const combination = ${JSON.stringify(packageDirectory)};`, 'sixth-fix package');
  text = replaceOne(text, `const combinationSha = '${baselineReportSha}';`,
    `const combinationSha = '${packageReportSha}';`, 'immutable package report');
  text = replaceOne(text, `const providerSha = '${baselineProviderSha}';`,
    `const providerSha = '${candidateSha}';`, 'sixth-fix provider bytes');
  text = replaceOne(text, "const file = path.join(combination, 'second', path.basename(row.entry));",
    'const file = row.file;', 'sealed unchanged dependencies reused without duplicate extraction');
  const validatorStart = text.indexOf('export function validateNativePipelineResults(');
  const validatorEnd = text.indexOf('const nativeClasses = String.raw');
  assert.ok(validatorStart > 0 && validatorEnd > validatorStart);
  const validator = validateTransactionGuardPipelineResults.toString()
    .replace('validateTransactionGuardPipelineResults', 'validateNativePipelineResults')
    .replace('const summary = validateNativePipelineResults(result);',
      `const summary = (${validateNativePipelineResults.toString()})(result);`);
  text = text.slice(0, validatorStart) + `${validator}\n\n` + text.slice(validatorEnd);
  const probeStart = text.indexOf('export function deriveNativeProbe(');
  const probeEnd = text.indexOf('export function deriveRuntime(');
  assert.ok(probeStart > 0 && probeEnd > probeStart);
  const probe = deriveTransactionGuardProbe(deriveNativeProbe());
  text = text.slice(0, probeStart) + `export function deriveNativeProbe() { return ${JSON.stringify(probe)}; }\n\n`
    + text.slice(probeEnd);
  const coreChanges = [
    ['tmpfs: 768 * 1024 ** 2', 'tmpfs: 256 * 1024 ** 2', 'bounded total archive and runtime disk'],
    ['size=786432k', 'size=262144k', 'smaller tmpfs mount evidence'],
    ["['-Xmx128m', '-XX:ActiveProcessorCount=2',", "['-Xmx160m', '-XX:ActiveProcessorCount=2',", 'bounded heap for native error controls'],
    ["encoding: 'utf8', timeout: 60000,", "encoding: 'utf8', timeout: 90000,", 'bounded extended native controls'],
    ["if (fs.existsSync(`${runtime}/mysql-error.log`)) {",
      "if (fs.existsSync(`${runtime}/native-stage.private.txt`)) {\n"
        + "      privateWrite(directory, 'native-stage.private.txt', fs.readFileSync(`${runtime}/native-stage.private.txt`));\n"
        + "    }\n    if (fs.existsSync(`${runtime}/mysql-error.log`)) {", 'preserve final phase before cleanup'],
  ].map(([before, after, label]) => `text = replaceOne(text, ${JSON.stringify(before)}, ${JSON.stringify(after)}, ${JSON.stringify(label)});`);
  text = replaceOne(text, 'return text;\n}\n\nexport async function rehearseNativePipeline',
    `${coreChanges.join('\n  ')}\n  return text;\n}\n\nexport async function rehearseNativePipeline`, 'bounded runtime scratch');
  text = text.replaceAll('source/rehearse-owned-mcp-native-pipeline.mjs', 'source/transaction-guard-runner.derived.mjs');
  return text;
}

const boundedCommand = String.raw`
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
process.umask(0o077);
const input=JSON.parse(fs.readFileSync(process.argv[2]));
const group=fs.readFileSync('/proc/self/cgroup','utf8').trim().match(/^0::(.+)$/)[1];
const root='/sys/fs/cgroup'+group;
assert.equal(Number(fs.readFileSync(root+'/memory.max','utf8')),536870912);
assert.equal(Number(fs.readFileSync(root+'/memory.swap.max','utf8')),0);
assert.notEqual(fs.readlinkSync('/proc/self/ns/net'),input.parentNetwork);
const result=spawnSync(input.executable,input.args,{cwd:input.cwd,encoding:'utf8',timeout:60000,maxBuffer:8*1024**2});
fs.writeFileSync(input.stdout,result.stdout??'',{mode:0o600,flag:'wx'});
fs.writeFileSync(input.stderr,result.stderr??'',{mode:0o600,flag:'wx'});
fs.writeFileSync(input.receipt,JSON.stringify({status:result.status,signal:result.signal,error:result.error?.message,
memoryPeak:Number(fs.readFileSync(root+'/memory.peak','utf8')),network:fs.readlinkSync('/proc/self/ns/net')})+'\n',
{mode:0o600,flag:'wx'});
process.exitCode=result.status===0&&!result.error?0:1;
`;

export async function prepareTransactionGuardProvider({ output }) {
  const directory = path.resolve(output);
  assert.equal(path.dirname(directory), fs.realpathSync(artifacts));
  assert.match(path.basename(directory), /^plm-transaction-guard-provider-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false);
  const oldUmask = process.umask(0o077);
  fs.mkdirSync(directory, { mode: 0o700 });
  const report = { contract: 'plm-sixth-transaction-guard-provider-v1', status: 'FAILED',
    startedAt: new Date().toISOString(), sourceFixCount: 6, commands: [], deployed: false, sharedWrites: 0,
    sharedServiceTransitions: 0, dockerCreates: 0, imagePulls: 0, sourceModified: false, sysUpdatePolicyChanged: false };
  const write = (relative, value) => {
    const target = path.join(directory, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
    const bytes = Buffer.isBuffer(value) || typeof value === 'string' ? value : encode(value);
    fs.writeFileSync(target, bytes, { mode: 0o600, flag: 'wx' });
    return { path: relative, sha256: hash(bytes), bytes: Buffer.byteLength(bytes) };
  };
  let nativeDirectory;
  const check = result => {
    assert.equal(result.error, undefined);
    assert.equal(result.status, 0);
    return result.stdout;
  };
  try {
    assert.equal(hashFile(frozenPipeline), frozenPipelineSha);
    assert.equal(hashFile(frozenReceipt), frozenReceiptSha);
    const baseBytes = fs.readFileSync(`${baseline}/report.private.json`);
    assert.equal(hash(baseBytes), baselineReportSha);
    const base = JSON.parse(baseBytes);
    assert.equal(hashFile(base.candidate.path), baselineProviderSha);
    report.base = { reportSha256: baselineReportSha, provider: base.candidate.path,
      providerSha256: baselineProviderSha };
    report.budget = validateDiskBudget(base.candidate.bytes);
    write('provenance/five-fix-report.private.json', baseBytes);
    write('provenance/old-r14-wrapper.private.json', fs.readFileSync(frozenReceipt));
    const oldCore = JSON.parse(fs.readFileSync(path.join(path.dirname(frozenReceipt), 'report.private.json')));
    assert.equal(oldCore.inner.native.modes[0].cases.find(row => row.scenario === 'create-after-commit')
      .events[0].error.includes('Transaction is already completed'), true);
    report.oldNegativeControl = { receiptSha256: frozenReceiptSha,
      nativeClassSha256: oldCore.inner.native.classes.transaction.sha256, errorMaskingReproduced: true };
    const sourceFile = path.join(workspace, 'ibiz-service-hub', sourceRelative);
    const currentSource = fs.readFileSync(sourceFile);
    assert.equal(hash(currentSource), sourceSha);
    const headSource = execFileSync('git', ['-C', path.join(workspace, 'ibiz-service-hub'),
      'show', `HEAD:${sourceRelative}`]);
    report.sourceDelta = validateGuardSourceDelta(headSource.toString(), currentSource.toString());
    report.source = { file: sourceFile, sha256: sourceSha,
      snapshot: write(`source/${sourceRelative}`, currentSource),
      headSnapshot: write('source/TransactionalUtil.HEAD.java', headSource) };
    write('source/executed-builder.mjs', fs.readFileSync(filename));
    report.testSource = write('source/prepare-plm-transaction-guard-provider.test.mjs',
      fs.readFileSync(path.join(workspace, 'scripts/tests/prepare-plm-transaction-guard-provider.test.mjs')));
    const deps = base.dependencies.map(row => {
      const file = path.join(baseline, 'second', path.basename(row.entry));
      const expected = base.providerAudit.entries.find(item => item.entry === row.entry).afterSha256;
      assert.equal(hashFile(file), expected);
      return { entry: row.entry, file, sha256: expected, bytes: fs.statSync(file).size };
    });
    const oldModule = deps.find(row => row.entry === moduleEntry);
    assert.ok(oldModule);
    const jdk = path.join(artifacts, 'plm-no-install-data-provider-20261129-r2/toolchain/openjdk');
    const manifest = JSON.parse(fs.readFileSync(path.join(artifacts,
      'plm-no-install-data-provider-20261129-r2/candidate-manifest.private.json')));
    for (const row of manifest.privateFiles.filter(row => row.path.startsWith('toolchain/openjdk/'))) {
      assert.equal(hashFile(path.join(artifacts, 'plm-no-install-data-provider-20261129-r2', row.path)), row.sha256);
    }
    const helper = fs.readFileSync(path.join(workspace, 'scripts/fixtures/PrepareRuntimeArchiveOverlay.java'));
    assert.equal(hash(helper), helperSha);
    write('tools/PrepareRuntimeArchiveOverlay.java', helper);
    write('tools/bounded-command.mjs', boundedCommand);
    for (const name of ['tools/classes', 'compiled', 'empty-sourcepath', 'rollback', 'package/second']) {
      fs.mkdirSync(path.join(directory, name), { recursive: true, mode: 0o700 });
    }
    const run = (label, executable, args) => {
      const input = write(`commands/${label}.input.private.json`, { executable, args, cwd: directory,
        parentNetwork: fs.readlinkSync('/proc/self/ns/net'), stdout: `${directory}/commands/${label}.stdout.private.log`,
        stderr: `${directory}/commands/${label}.stderr.private.log`, receipt: `${directory}/commands/${label}.receipt.private.json` });
      const unit = `aibiz-transaction-guard-build-${randomUUID().replaceAll('-', '')}`;
      const result = spawnSync('/usr/bin/systemd-run', ['--user', `--unit=${unit}`, '--wait', '--pipe', '--collect',
        `--property=MemoryMax=${memoryLimit}`, '--property=MemorySwapMax=0', '--property=LimitCORE=0',
        '/usr/bin/bwrap', '--unshare-user', '--unshare-net', '--unshare-pid', '--new-session', '--die-with-parent',
        '--ro-bind', '/', '/', '--bind', directory, directory, '--proc', '/proc', '--dev', '/dev',
        '--size', '4194304', '--tmpfs', '/tmp', '--size', '1048576', '--tmpfs', '/run', '--clearenv',
        '--setenv', 'PATH', '/usr/bin:/bin', '--setenv', 'LANG', 'C.UTF-8',
        process.execPath, `${directory}/tools/bounded-command.mjs`, path.join(directory, input.path)],
      { encoding: 'utf8', timeout: 90000, maxBuffer: 1024 ** 2 });
      write(`commands/${label}.launcher.stdout.private.log`, result.stdout ?? '');
      write(`commands/${label}.launcher.stderr.private.log`, result.stderr ?? '');
      const state = spawnSync('/usr/bin/systemctl', ['--user', 'show', unit,
        '--property=ActiveState', '--property=MainPID'], { encoding: 'utf8' });
      if (/ActiveState=(active|activating|deactivating)/.test(state.stdout)) {
        check(spawnSync('/usr/bin/systemctl', ['--user', 'stop', unit], { encoding: 'utf8', timeout: 15000 }));
      }
      assert.ok(!/MainPID=[1-9]/.test(spawnSync('/usr/bin/systemctl', ['--user', 'show', unit,
        '--property=MainPID'], { encoding: 'utf8' }).stdout));
      check(result);
      const receipt = JSON.parse(fs.readFileSync(`${directory}/commands/${label}.receipt.private.json`));
      assert.equal(receipt.status, 0, `${label} failed; inspect private logs`);
      assert.ok(receipt.memoryPeak <= memoryLimit);
      report.commands.push({ label, executable, args, unit, ...receipt });
      return fs.readFileSync(`${directory}/commands/${label}.stdout.private.log`, 'utf8');
    };
    run('compile-archive-helper', `${jdk}/bin/javac`, ['-J-Xmx96m', '--release', '11', '-proc:none',
      '-d', `${directory}/tools/classes`, `${directory}/tools/PrepareRuntimeArchiveOverlay.java`]);
    const archive = (label, args) => JSON.parse(run(label, `${jdk}/bin/java`,
      ['-Xmx192m', '-XX:ActiveProcessorCount=2', '-cp', `${directory}/tools/classes`, 'PrepareRuntimeArchiveOverlay', ...args]));
    for (const entry of allowedClasses) {
      const bytes = check(spawnSync('unzip', ['-p', oldModule.file, entry], { maxBuffer: 1024 ** 2 }));
      assert.equal(bytes.readUInt32BE(0), 0xcafebabe);
      assert.equal(bytes.readUInt16BE(6), 55);
      write(`rollback/original-classes/${entry}`, bytes);
    }
    fs.copyFileSync(base.candidate.path, `${directory}/rollback/plm-provider.five-fixes.private.jar`, fs.constants.COPYFILE_EXCL);
    fs.chmodSync(`${directory}/rollback/plm-provider.five-fixes.private.jar`, 0o600);
    assert.equal(hashFile(`${directory}/rollback/plm-provider.five-fixes.private.jar`), baselineProviderSha);
    fs.copyFileSync(oldModule.file, `${directory}/rollback/${path.basename(moduleEntry)}`, fs.constants.COPYFILE_EXCL);
    fs.chmodSync(`${directory}/rollback/${path.basename(moduleEntry)}`, 0o600);
    run('compile-complete-reviewed-util', `${jdk}/bin/javac`, ['-J-Xmx128m', '-J-XX:ActiveProcessorCount=2',
      '--release', '11', '-encoding', 'UTF-8', '-proc:none', '-implicit:none', '-sourcepath', `${directory}/empty-sourcepath`,
      '-cp', deps.map(row => row.file).join(path.delimiter), '-d', `${directory}/compiled`,
      path.join(directory, report.source.snapshot.path)]);
    const emitted = [];
    const collect = relative => {
      for (const item of fs.readdirSync(path.join(directory, 'compiled', relative), { withFileTypes: true })) {
        const name = path.posix.join(relative, item.name);
        if (item.isDirectory()) collect(name);
        else emitted.push(name);
      }
    };
    collect('');
    report.emittedClasses = emitted;
    validateCompiledClasses(emitted);
    report.compiled = emitted.map(entry => {
      const bytes = fs.readFileSync(`${directory}/compiled/${entry}`);
      assert.equal(bytes.readUInt16BE(6), 55);
      const beforeSha256 = hashFile(`${directory}/rollback/original-classes/${entry}`);
      return { archive: moduleEntry, entry, beforeSha256, afterSha256: hash(bytes),
        major: 55, bytes: bytes.length, changed: beforeSha256 !== hash(bytes) };
    });
    const replacements = report.compiled.filter(row => row.changed);
    assert.ok(replacements.some(row => row.entry === `${classPrefix}.class`));
    const newModule = `${directory}/package/second/${path.basename(moduleEntry)}`;
    report.moduleAudit = archive('overlay-only-guard-classes', ['overlay', oldModule.file, newModule,
      ...replacements.map(row => `${row.entry}=${directory}/compiled/${row.entry}`)]);
    validateSourceFixArchive(report.moduleAudit, replacements);
    const overlay = { entry: moduleEntry, beforeSha256: oldModule.sha256, afterSha256: hashFile(newModule) };
    const candidate = `${directory}/package/plm-provider.candidate.private.jar`;
    report.providerAudit = archive('overlay-only-cloud-core', ['overlay', base.candidate.path, candidate,
      `${moduleEntry}=${newModule}`]);
    validateSourceFixArchive(report.providerAudit, [overlay]);
    const repeated = `${directory}/package/provider-replay.private.jar`;
    const replayAudit = archive('repeat-provider-overlay', ['overlay', base.candidate.path, repeated,
      `${moduleEntry}=${newModule}`]);
    validateSourceFixArchive(replayAudit, [overlay]);
    assert.equal(hashFile(repeated), hashFile(candidate));
    fs.rmSync(repeated);
    const candidateDependencies = deps.map(row => row.entry === moduleEntry
      ? { ...row, file: newModule, sha256: overlay.afterSha256, bytes: fs.statSync(newModule).size } : row);
    const packagedModule = check(spawnSync('unzip', ['-p', candidate, moduleEntry], { maxBuffer: 32 * 1024 ** 2 }));
    assert.equal(hash(packagedModule), overlay.afterSha256);
    report.candidate = { path: candidate, sha256: hashFile(candidate), bytes: fs.statSync(candidate).size };
    report.archiveReplayByteIdentical = true;
    report.dependencies = candidateDependencies;
    report.configurationAndNonTargetPayloadUnchanged = true;
    report.modelsUnmodified = true;
    const packageReport = { contract: 'plm-six-fix-transaction-guard-package-v1',
      candidate: report.candidate, dependencies: candidateDependencies, providerAudit: report.providerAudit,
      compiled: report.compiled, source: report.source, base: report.base, moduleAudit: report.moduleAudit,
      sysUpdatePolicyChanged: false, deployed: false };
    report.packageReport = write('package/report.private.json', packageReport);
    let staticBytes = 0;
    const measure = root => {
      for (const item of fs.readdirSync(root, { withFileTypes: true })) {
        const file = path.join(root, item.name);
        if (item.isDirectory()) measure(file);
        else staticBytes += fs.statSync(file).size;
      }
    };
    measure(directory);
    report.budget = validateDiskBudget(base.candidate.bytes, staticBytes);
    const pipelineSource = fs.readFileSync(frozenPipeline, 'utf8');
    const driver = deriveTransactionGuardRunner(pipelineSource, `${directory}/package`,
      report.packageReport.sha256, report.candidate.sha256);
    report.derivedRunner = write('tools/transaction-guard-pipeline.derived.mjs', driver);
    const suffix = path.basename(directory).slice('plm-transaction-guard-provider-'.length);
    nativeDirectory = path.join(artifacts, `plm-mcp-owned-native-guard-${suffix}`);
    assert.equal(fs.existsSync(nativeDirectory), false);
    const executed = spawnSync(process.execPath, [path.join(directory, report.derivedRunner.path), '--output', nativeDirectory],
      { encoding: 'utf8', timeout: 180000, maxBuffer: 2 * 1024 ** 2 });
    write('commands/guard-native-run.stdout.private.log', executed.stdout ?? '');
    write('commands/guard-native-run.stderr.private.log', executed.stderr ?? '');
    check(executed);
    const wrapper = JSON.parse(fs.readFileSync(`${nativeDirectory}/wrapper-report.private.json`));
    const core = JSON.parse(fs.readFileSync(`${nativeDirectory}/report.private.json`));
    report.nativeValidation = validateTransactionGuardPipelineResults(core.inner.native);
    assert.equal(core.inner.native.classes.transaction.sha256,
      report.compiled.find(row => row.entry === `${classPrefix}.class`).afterSha256);
    assert.equal(core.inner.processExited, true);
    assert.equal(core.inner.ownedDatadirRemoved, true);
    assert.equal(core.ownedUnitExited, true);
    report.nativeEvidence = { directory: nativeDirectory,
      wrapperSha256: hashFile(`${nativeDirectory}/wrapper-report.private.json`),
      reportSha256: hashFile(`${nativeDirectory}/report.private.json`), seal: wrapper.seal,
      memoryPeak: core.inner.memoryPeak, runningRuntimeBytes: core.inner.runningRuntimeBytes,
      processExited: true, dataCleaned: true, unitExited: true };
    assert.equal(hashFile(sourceFile), sourceSha);
    assert.equal(hashFile(base.candidate.path), baselineProviderSha);
    assert.equal(hashFile(frozenPipeline), frozenPipelineSha);
    assert.equal(hashFile(frozenReceipt), frozenReceiptSha);
    report.status = 'PREPARED-SIXTH-FIX-AND-NATIVE-GUARD-REHEARSAL-VERIFIED-NOT-DEPLOYED';
  } catch (error) {
    report.failure = { name: error.name, message: error.message };
    throw error;
  } finally {
    report.finishedAt = new Date().toISOString();
    if (report.status === 'FAILED') {
      report.failedArchiveCleanup = [];
      const clearFailedArchives = root => {
        for (const item of fs.readdirSync(root, { withFileTypes: true })) {
          const file = path.join(root, item.name);
          if (item.isDirectory()) clearFailedArchives(file);
          else if (item.isFile() && item.name.endsWith('.jar')) {
            report.failedArchiveCleanup.push({ path: path.relative(directory, file),
              bytes: fs.statSync(file).size, sha256: hashFile(file) });
            fs.rmSync(file);
          }
        }
      };
      clearFailedArchives(directory);
    }
    const inventory = [];
    const visit = relative => {
      for (const item of fs.readdirSync(path.join(directory, relative), { withFileTypes: true })) {
        const name = path.posix.join(relative, item.name);
        if (item.isDirectory()) visit(name);
        else {
          assert.ok(item.isFile() && !item.isSymbolicLink());
          inventory.push({ path: name, bytes: fs.statSync(path.join(directory, name)).size,
            sha256: hashFile(path.join(directory, name)) });
        }
      }
    };
    visit('');
    report.seal = write('input-output-manifest.private.json', { baselineReportSha, frozenPipelineSha,
      frozenReceiptSha, sourceSha, files: inventory });
    write('report.private.json', report);
    process.umask(oldUmask);
  }
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === filename) {
  try {
    const { values } = parseArgs({ strict: true, options: { output: { type: 'string' } } });
    const report = await prepareTransactionGuardProvider({ output: values.output });
    console.log(JSON.stringify({ status: report.status, candidate: report.candidate, native: report.nativeValidation,
      report: `${path.resolve(values.output)}/report.private.json`,
      reportSha256: hashFile(`${path.resolve(values.output)}/report.private.json`), deployed: false }));
  } catch {
    console.error('Transaction-guard candidate or native rehearsal failed; inspect the private output receipt');
    process.exitCode = 1;
  }
}
