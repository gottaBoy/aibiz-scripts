#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { replaceOne } from './rehearse-owned-mcp-native-pipeline.mjs';
import { validateTransactionGuardPipelineResults } from './prepare-plm-transaction-guard-provider.mjs';

const filename = fileURLToPath(import.meta.url);
const workspace = path.resolve(path.dirname(filename), '..');
const artifacts = path.join(workspace, '.artifacts');
const defaultPackage = path.join(artifacts, 'plm-transaction-guard-provider-20261129-r3/report.private.json');
const defaultPackageSha = 'e551e86accffee81336856a23c4df1d66095b1753fb1da2f024c53ce239a4aab';
const candidateSha = 'bfddc5e6c022b8905b7a1e28c38e5ba999a5b24cdca3c871542611e3913263cd';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const encode = value => `${JSON.stringify(value, null, 2)}\n`;
const fileHash = file => hash(fs.readFileSync(file));

export function observePlatformTransactions(probe) {
  return replaceOne(probe,
    "spring.beanFactory.registerSingleton('ownedTransactionManager', new DataSourceTransactionManager(nativeDatasource))",
    String.raw`
def actualTransactionManager = new DataSourceTransactionManager(nativeDatasource)
def observedTransactionManager = Proxy.newProxyInstance(
  org.springframework.transaction.PlatformTransactionManager.classLoader,
  [org.springframework.transaction.PlatformTransactionManager] as Class[],
  { proxy, method, arguments ->
    def status = arguments && arguments[0] instanceof org.springframework.transaction.TransactionStatus ? arguments[0] : null
    boolean tracked = method.name in ['getTransaction','commit','rollback']
    if (tracked) store.trace.add([op:'platform-transaction-call',action:method.name,
      completedBefore:status?.isCompleted()])
    try {
      def result = method.invoke(actualTransactionManager,arguments)
      if (tracked) store.trace.add([op:'platform-transaction-result',action:method.name,
        completedAfter:status?.isCompleted(),failed:false])
      result
    } catch (InvocationTargetException failure) {
      if (tracked) store.trace.add([op:'platform-transaction-result',action:method.name,
        completedAfter:status?.isCompleted(),failed:true,
        errorType:failure.targetException.getClass().getName()])
      throw failure.targetException
    }
  } as java.lang.reflect.InvocationHandler) as org.springframework.transaction.PlatformTransactionManager
spring.beanFactory.registerSingleton('ownedTransactionManager', observedTransactionManager)
`, 'transparent real platform transaction manager observation');
}

export function validateObservedGuardPipeline(result) {
  const summary = validateTransactionGuardPipelineResults(result);
  for (const mode of result.modes) {
    const event = mode.cases.find(row => row.scenario === 'create-after-commit').events[0];
    assert.equal(event.trace.filter(call => call.op === 'platform-transaction-call' && call.action === 'rollback').length, 0);
    assert.ok(event.trace.some(call => call.op === 'platform-transaction-result' && call.action === 'commit'
      && call.failed === true && call.completedAfter === true));
    const activation = mode.cases.find(row => row.scenario === 'update-after-sql').events[0];
    assert.equal(activation.trace.filter(call => call.op === 'platform-transaction-call').length, 0,
      'MCP sysUpdate UNKNOWN/autocommit policy must stay unchanged');
    for (const control of mode.transactionGuardControls) {
      const rollback = control.trace.filter(call => call.op === 'platform-transaction-call' && call.action === 'rollback');
      assert.ok(rollback.every(call => call.completedBefore === false), 'No completed status may reach rollback');
      if (control.probe === 'completed-transaction-keeps-cause') {
        assert.equal(rollback.length, 0);
        assert.ok(control.trace.some(call => call.op === 'platform-transaction-result' && call.action === 'commit'
          && call.failed === true && call.completedAfter === true));
      } else {
        assert.equal(rollback.length, 1);
        assert.ok(control.trace.some(call => call.op === 'platform-transaction-result' && call.action === 'rollback'
          && call.completedAfter === true && call.failed === (control.probe === 'rollback-failure-preserves-original')));
      }
    }
  }
  return { ...summary, actualPlatformManagerObserved: true, completedRollbackAttempts: 0,
    unfinishedRollbackCallsPerControl: 1, sysUpdatePolicyChanged: false };
}

export function deriveObservedRunner(source, probe) {
  let text = source;
  const validationStart = text.indexOf('function validateNativePipelineResults(');
  const validationEnd = text.indexOf('const nativeClasses = String.raw');
  assert.ok(validationStart >= 0 && validationEnd > validationStart);
  const oldValidator = text.slice(validationStart, validationEnd).trim();
  const validator = validateObservedGuardPipeline.toString()
    .replace('validateObservedGuardPipeline', 'validateNativePipelineResults')
    .replace('const summary = validateTransactionGuardPipelineResults(result);',
      `const summary = (${oldValidator})(result);`);
  text = text.slice(0, validationStart) + `${validator}\n\n` + text.slice(validationEnd);
  const probeStart = text.indexOf('export function deriveNativeProbe(');
  const probeEnd = text.indexOf('export function deriveRuntime(');
  assert.ok(probeStart > 0 && probeEnd > probeStart);
  text = text.slice(0, probeStart)
    + `export function deriveNativeProbe() { return ${JSON.stringify(observePlatformTransactions(probe))}; }\n\n`
    + text.slice(probeEnd);
  return text;
}

export async function rehearseObservedTransactionGuard({ output, packageReport = defaultPackage,
  packageReportSha = defaultPackageSha }) {
  const directory = path.resolve(output);
  assert.equal(path.dirname(directory), fs.realpathSync(artifacts));
  assert.match(path.basename(directory), /^plm-mcp-owned-native-txg-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false);
  assert.match(packageReportSha, /^[a-f0-9]{64}$/);
  const packageBytes = fs.readFileSync(packageReport);
  assert.equal(hash(packageBytes), packageReportSha);
  const packaged = JSON.parse(packageBytes);
  assert.equal(packaged.status, 'PREPARED-SIXTH-FIX-AND-NATIVE-GUARD-REHEARSAL-VERIFIED-NOT-DEPLOYED');
  assert.equal(packaged.candidate.sha256, candidateSha);
  const packageRoot = path.dirname(packageReport);
  const sealBytes = fs.readFileSync(path.join(packageRoot, packaged.seal.path));
  assert.equal(hash(sealBytes), packaged.seal.sha256);
  for (const row of JSON.parse(sealBytes).files) {
    if (row.path.endsWith('.jar')) {
      const checked = spawnSync('sha256sum', [path.join(packageRoot, row.path)], { encoding: 'utf8' });
      assert.equal(checked.status, 0);
      assert.equal(checked.stdout.split(/\s/)[0], row.sha256);
    } else assert.equal(fileHash(path.join(packageRoot, row.path)), row.sha256);
  }
  const originalDriver = path.join(packageRoot, packaged.derivedRunner.path);
  assert.equal(fileHash(originalDriver), packaged.derivedRunner.sha256);
  const original = await import(pathToFileURL(originalDriver).href);
  const source = deriveObservedRunner(fs.readFileSync(originalDriver, 'utf8'), original.deriveNativeProbe());
  process.umask(0o077);
  const scratch = path.join(artifacts, `plm-txg-observer-driver-${randomUUID()}`);
  fs.mkdirSync(scratch, { mode: 0o700 });
  const executedSource = fs.readFileSync(filename);
  const testFile = path.join(workspace, 'scripts/tests/rehearse-owned-mcp-transaction-guard.test.mjs');
  const executedTest = fs.readFileSync(testFile);
  try {
    const driver = path.join(scratch, 'observed-driver.mjs');
    fs.writeFileSync(driver, source, { mode: 0o600, flag: 'wx' });
    const execution = spawnSync(process.execPath, [driver, '--output', directory], { encoding: 'utf8',
      timeout: 180000, maxBuffer: 2 * 1024 ** 2 });
    if (!fs.existsSync(directory)) fs.mkdirSync(directory, { mode: 0o700 });
    const write = (relative, bytes) => {
      const target = path.join(directory, relative);
      fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
      const content = typeof bytes === 'string' || Buffer.isBuffer(bytes) ? bytes : encode(bytes);
      fs.writeFileSync(target, content, { mode: 0o600, flag: 'wx' });
      return { path: relative, sha256: hash(content) };
    };
    write('observer.stdout.private.log', execution.stdout ?? '');
    write('observer.stderr.private.log', execution.stderr ?? '');
    write('source/rehearse-owned-mcp-transaction-guard.mjs', executedSource);
    write('source/rehearse-owned-mcp-transaction-guard.test.mjs', executedTest);
    const report = { contract: 'observed-real-platform-transaction-guard-v1',
      status: 'FAILED', packageReport: path.resolve(packageReport), packageReportSha256: packageReportSha,
      providerSha256: candidateSha, sourceSha256: hash(executedSource), testSha256: hash(executedTest),
      derivedRunnerSha256: hash(source), sharedWrites: 0, sysUpdatePolicyChanged: false,
      execution: { status: execution.status, signal: execution.signal, error: execution.error?.message } };
    if (execution.status === 0) {
      const core = JSON.parse(fs.readFileSync(`${directory}/report.private.json`));
      report.validation = validateObservedGuardPipeline(core.inner.native);
      assert.equal(core.inner.processExited, true);
      assert.equal(core.inner.ownedDatadirRemoved, true);
      assert.equal(core.ownedUnitExited, true);
      report.nativeReportSha256 = fileHash(`${directory}/report.private.json`);
      report.memoryPeak = core.inner.memoryPeak;
      report.runningRuntimeBytes = core.inner.runningRuntimeBytes;
      report.phase = fs.readFileSync(`${directory}/native-stage.private.txt`, 'utf8');
      report.processExited = true;
      report.dataCleaned = true;
      report.unitExited = true;
      report.status = 'PASS-REAL-PLATFORM-TRANSACTION-GUARD-OBSERVED';
    }
    const files = [];
    const collect = relative => {
      for (const entry of fs.readdirSync(path.join(directory, relative), { withFileTypes: true })) {
        const name = path.posix.join(relative, entry.name);
        if (entry.isDirectory()) collect(name);
        else {
          assert.ok(entry.isFile() && !entry.isSymbolicLink());
          assert.equal(fs.statSync(path.join(directory, name)).mode & 0o077, 0);
          files.push({ path: name, sha256: fileHash(path.join(directory, name)) });
        }
      }
    };
    collect('');
    report.seal = write('observer-manifest.private.json', { packageReportSha, files });
    write('observer-report.private.json', report);
    assert.equal(execution.status, 0, 'Observed native guard rehearsal failed; inspect private evidence');
    assert.equal(fileHash(filename), hash(executedSource));
    assert.equal(fileHash(testFile), hash(executedTest));
    return report;
  } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === filename) {
  try {
    const { values } = parseArgs({ strict: true, options: { output: { type: 'string' },
      'package-report': { type: 'string' }, 'package-report-sha': { type: 'string' } } });
    const report = await rehearseObservedTransactionGuard({ output: values.output,
      packageReport: values['package-report'], packageReportSha: values['package-report-sha'] });
    console.log(JSON.stringify({ status: report.status, validation: report.validation,
      report: `${path.resolve(values.output)}/observer-report.private.json`,
      reportSha256: fileHash(`${path.resolve(values.output)}/observer-report.private.json`) }));
  } catch {
    console.error('Observed transaction guard failed; inspect private evidence');
    process.exitCode = 1;
  }
}
