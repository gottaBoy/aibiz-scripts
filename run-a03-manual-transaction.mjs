#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import v8 from 'node:v8';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildCommandPlan, parseProcessMemory, parseSummary } from './run-a03-background-lifecycle.mjs';

export const contract = 'a03-manual-external-transaction-v1';
export const production = Object.freeze([
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/util/ActionSession.java',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/util/ActionSessionManager.java',
  'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/spring/rt/util/TransactionalUtil.java',
]);
export const manualTests = Object.freeze([
  'net.ibizsys.runtime.util.A03ManualTransactionCompletionTest',
]);
export const regressionTests = Object.freeze([
  'net.ibizsys.runtime.util.ActionSessionAfterCommitOutcomeTest',
  'net.ibizsys.central.cloud.core.spring.rt.util.TransactionalUtilSpringCompletionTest',
  'net.ibizsys.runtime.util.ActionSessionOwnedScopeTest',
  'net.ibizsys.runtime.util.ActionSessionManagerNestedTest',
  'net.ibizsys.runtime.util.ActionSessionRequiresNewTest',
  'net.ibizsys.runtime.util.ActionSessionManagerExecutionTest',
  'net.ibizsys.runtime.util.ActionSessionManagerCleanupTest',
]);
const workspaceDefault = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const sealHash = '4a2314d160c33bb7ca0cbf6ac18ed1e5e191fb471714828968fea0dadeffca7b';
const guardHash = 'c4bd59bed41e1679a48cdf5f81627e52490ae05a902509d44ed8f47a52aea2dd';

export function parseOptions(argv) {
  assert.ok(argv.length === 2 || argv.length === 6,
    'Usage: node --max-old-space-size=256 --max-semi-space-size=16 scripts/run-a03-manual-transaction.mjs --output <private-output> [--baseline <private-directory> --baseline-sha256 <hash>]');
  assert.equal(argv[0], '--output');
  if (argv.length === 2) return { output: argv[1] };
  assert.equal(argv[2], '--baseline');
  assert.equal(argv[4], '--baseline-sha256');
  assert.match(argv[5], /^[a-f0-9]{64}$/);
  return { output: argv[1], baseline: argv[3], baselineSha256: argv[5] };
}

export function privateOutput(workspace, requested) {
  const result = path.resolve(workspace, requested);
  assert.equal(path.dirname(result), path.join(workspace, '.artifacts'));
  assert.match(path.basename(result), /^a03-manual-transaction-\d{8}-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(result), false, 'Use a new exclusive private output');
  return result;
}

const binding = (workspace, file) => {
  assert.equal(fs.lstatSync(file).isSymbolicLink(), false, 'Symlink input refused');
  const descriptor = fs.openSync(file, 'r');
  const digest = createHash('sha256');
  const buffer = Buffer.alloc(1024 * 1024);
  let bytes = 0;
  try {
    let read;
    while ((read = fs.readSync(descriptor, buffer, 0, buffer.length, null)) > 0) {
      bytes += read;
      digest.update(buffer.subarray(0, read));
    }
  } finally {
    fs.closeSync(descriptor);
  }
  return { path: path.relative(workspace, file), bytes, sha256: digest.digest('hex') };
};
const write = (file, bytes) => fs.writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 });
function classTree(workspace, directory) {
  assert.equal(fs.lstatSync(directory).isSymbolicLink(), false);
  return fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
    .flatMap(entry => {
      assert.equal(entry.isSymbolicLink(), false);
      const file = path.join(directory, entry.name);
      return entry.isDirectory() ? classTree(workspace, file) : entry.name.endsWith('.class') ? [binding(workspace, file)] : [];
    });
}

function originRunner(names) {
  return `import java.nio.file.*;
import java.io.InputStream;
import java.security.MessageDigest;
public class A03ManualOriginRunner {
  public static void main(String[] args) throws Exception {
    Path expected = Paths.get(System.getProperty("a03.classes")).toRealPath();
    String[] maintained = { ${names.map(name => JSON.stringify(name)).join(', ')} };
    for (String name : maintained) {
      Class<?> type = Class.forName(name);
      Path origin = Paths.get(type.getProtectionDomain().getCodeSource().getLocation().toURI()).toRealPath();
      if (!origin.equals(expected)) throw new AssertionError("Wrong maintained class origin: " + name);
      String resource = "/" + name.replace('.', '/') + ".class";
      try (InputStream input = type.getResourceAsStream(resource)) {
        byte[] loaded = input.readAllBytes();
        if (!java.util.Arrays.equals(loaded, Files.readAllBytes(expected.resolve(resource.substring(1)))))
          throw new AssertionError("Wrong loaded class bytes: " + name);
        System.out.println("A03_CLASS " + name + " " + digest(loaded) + " " + origin);
      }
    }
    for (String name : new String[] {"org.h2.jdbcx.JdbcDataSource",
      "org.springframework.jdbc.datasource.DataSourceTransactionManager",
      "org.springframework.transaction.support.TransactionSynchronizationManager"}) {
      Class<?> type = Class.forName(name);
      try (InputStream input = type.getResourceAsStream("/" + name.replace('.', '/') + ".class")) {
        System.out.println("A03_DEPENDENCY " + name + " " + digest(input.readAllBytes()) + " "
          + type.getProtectionDomain().getCodeSource().getLocation());
      }
    }
    RunAuthorizationTests.main(args);
  }
  private static String digest(byte[] bytes) throws Exception {
    StringBuilder value = new StringBuilder();
    for (byte item : MessageDigest.getInstance("SHA-256").digest(bytes)) value.append(String.format("%02x", item & 255));
    return value.toString();
  }
}`;
}

export function runManualTransactions({ workspace = workspaceDefault, output: requested, baseline, baselineSha256 }) {
  const output = privateOutput(workspace, requested);
  assert.equal(fs.realpathSync(path.dirname(output)), path.dirname(output));
  fs.mkdirSync(output, { mode: 0o700 });
  const classes = path.join(output, 'classes');
  fs.mkdirSync(classes, { mode: 0o700 });
  const report = { contract, status: 'FAILED', startedAt: new Date().toISOString(), commands: [], sources: [],
    inputs: [], stages: [], networkOperations: false, serviceOperations: false, sharedDatabaseOperations: false,
    database: 'unique-per-test-in-process-H2', cleanReactorBuild: false, classOrigins: [] };
  const plan = buildCommandPlan(workspace);
  const helper = path.join(workspace, 'scripts/run-a03-background-lifecycle.mjs');
  const tests = [...manualTests, ...regressionTests];
  const sourcePaths = [...production, ...tests.map(name =>
    `ibiz-service-hub/libs/ibiz-modeling-core/src/test/java/${name.replaceAll('.', '/')}.java`),
  'scripts/tests/fixtures/authorization/RunAuthorizationTests.java'];
  const run = (phase, executable, args) => {
    const timeFile = path.join(output, `${phase}.time.private.log`);
    write(timeFile, '');
    const env = { ...process.env, LC_ALL: 'C', LD_PRELOAD: '' };
    for (const name of ['JAVA_TOOL_OPTIONS', '_JAVA_OPTIONS', 'JDK_JAVA_OPTIONS', 'JAVA_OPTIONS']) delete env[name];
    const result = spawnSync('/usr/bin/time', ['-v', '-o', timeFile, plan.guard, executable, ...args],
      { cwd: workspace, env, encoding: 'utf8', timeout: 90000, maxBuffer: 8 * 1024 * 1024, detached: true });
    if ((result.error || result.signal) && result.pid > 0) {
      try { process.kill(-result.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
    }
    write(path.join(output, `${phase}.private.log`), `${result.stdout ?? ''}${result.stderr ?? ''}`);
    const maxRssKiB = Number(/Maximum resident set size \(kbytes\):\s*(\d+)/
      .exec(fs.readFileSync(timeFile, 'utf8'))?.[1]);
    report.commands.push({ phase, executable, args, status: result.status, signal: result.signal,
      error: result.error?.message, maxRssKiB, withinMemoryLimit: maxRssKiB > 0 && maxRssKiB <= 384 * 1024 });
    assert.ok(report.commands.at(-1).withinMemoryLimit, 'JVM memory evidence exceeds 384 MiB or is missing');
    return result;
  };
  try {
    assert.ok(process.execArgv.includes('--max-old-space-size=256'), 'Explicit Node heap256 is required');
    assert.ok(process.execArgv.includes('--max-semi-space-size=16'), 'Explicit Node semi-space16 is required');
    report.nodeHeapLimit = v8.getHeapStatistics().heap_size_limit;
    assert.ok(report.nodeHeapLimit <= 320 * 1024 * 1024, 'Effective Node heap exceeds the requested heap256 envelope');
    const sealBytes = fs.readFileSync(plan.seal);
    assert.equal(hash(sealBytes), sealHash);
    const seal = JSON.parse(sealBytes);
    const jars = fs.readdirSync(plan.dependencyRoot).filter(name => name.endsWith('.jar')).sort()
      .map(name => path.join(plan.dependencyRoot, name));
    const dependencies = jars.map(file => binding(workspace, file));
    assert.deepEqual(dependencies, seal.dependencies);
    const toolchain = [plan.java, plan.javac].map(file => binding(workspace, file));
    assert.deepEqual(toolchain, seal.toolchain);
    const guard = binding(workspace, plan.guard);
    assert.equal(guard.sha256, guardHash);
    report.inputs = [...dependencies, ...toolchain, guard, binding(workspace, plan.seal),
      binding(workspace, path.join(plan.javaHome, 'lib/modules')), binding(workspace, helper),
      ...plan.support.flatMap(directory => classTree(workspace, directory))];
    report.supportingClassesAreCurrentSourceBuild = false;
    report.sources = sourcePaths.map(file => binding(workspace, path.join(workspace, file)));
    report.runner = binding(workspace, fileURLToPath(import.meta.url));
    const compileFiles = sourcePaths.map(file => path.join(workspace, file));
    if (baseline) {
      const saved = path.resolve(workspace, baseline);
      assert.ok(saved.startsWith(path.join(workspace, '.artifacts') + path.sep));
      assert.equal(fs.realpathSync(saved), saved);
      const copies = [production[0], production[2]].map(relative =>
        path.join(saved, relative.slice('ibiz-service-hub/'.length)));
      const savedBindings = copies.map(file => binding(workspace, file));
      assert.equal(hash(JSON.stringify(savedBindings)), baselineSha256, 'Negative source inventory changed');
      const copiedDirectory = path.join(output, 'baseline-source');
      fs.mkdirSync(copiedDirectory, { mode: 0o700 });
      copies.forEach((file, index) => {
        const destination = path.join(copiedDirectory, path.basename(file));
        write(destination, fs.readFileSync(file));
        compileFiles[index === 0 ? 0 : 2] = destination;
      });
      report.baseline = { bindings: savedBindings, inventorySha256: baselineSha256 };
    }
    report.compiledSources = compileFiles.map(file => binding(workspace, file));
    const git = spawnSync('git', ['-C', path.join(workspace, 'ibiz-service-hub'), 'rev-parse', 'HEAD'],
      { encoding: 'utf8', timeout: 10000 });
    assert.equal(git.status, 0);
    report.revision = git.stdout.trim();
    const classpath = [classes, ...plan.support, ...jars].join(path.delimiter);
    report.classpath = [classes, ...plan.support, ...jars];
    const wrapper = path.join(output, 'A03ManualOriginRunner.java');
    write(wrapper, originRunner([
      'net.ibizsys.runtime.util.ActionSession', 'net.ibizsys.runtime.util.ActionSessionManager',
      'net.ibizsys.central.cloud.core.spring.rt.util.TransactionalUtil', ...tests,
      'RunAuthorizationTests', 'A03ManualOriginRunner',
    ]));
    report.wrapper = binding(workspace, wrapper);
    const compile = run('compile', plan.javac, [...plan.compileCaps, '--release', '11', '-encoding', 'UTF-8',
      '-proc:none', '-implicit:none', '-cp', classpath, '-d', classes, ...compileFiles, wrapper]);
    assert.equal(compile.status, 0, 'Native compile failed; private log retained');
    for (const [stage, suites] of [['manual', manualTests], ['regression', regressionTests]]) {
      const execution = run(`test-${stage}`, plan.java, [...plan.jvmCaps, `-Da03.classes=${classes}`,
        '-Djunit.jupiter.execution.parallel.enabled=false', '-cp', classpath, 'A03ManualOriginRunner', ...suites]);
      const summary = parseSummary(execution.stdout ?? '');
      report.stages.push({ stage, suites, status: execution.status, summary });
      report.classOrigins.push({ stage, origins: (execution.stdout ?? '').split('\n')
        .filter(line => /^A03_(CLASS|DEPENDENCY) /.test(line)) });
      if (execution.status !== 0 || summary.testsFound !== (stage === 'manual' ? 57 : 73)
          || summary.testsSuccessful !== summary.testsFound
          || summary.testsFailed !== 0 || summary.testsSkipped !== 0 || summary.testsAborted !== 0) report.status = 'FAILED_TESTS';
    }
    if (report.status === 'FAILED') report.status = 'PASS';
  } catch (error) {
    report.failure = { name: error.name, message: String(error.message).split('\n')[0] };
  } finally {
    const stable = row => {
      try { return binding(workspace, path.join(workspace, row.path)).sha256 === row.sha256; } catch { return false; }
    };
    report.classes = classTree(workspace, classes);
    report.sourceStable = report.sources.length === sourcePaths.length && report.sources.every(stable);
    report.inputStable = [...report.inputs, ...(report.compiledSources ?? []),
      report.runner, report.wrapper].filter(Boolean).every(stable);
    report.nodeResourceMaxRssKiB = process.resourceUsage().maxRSS;
    report.nodeMemory = parseProcessMemory(fs.readFileSync('/proc/self/status', 'utf8'));
    report.aggregateRssKiB = report.nodeMemory.peakRssKiB
      + Math.max(0, ...report.commands.map(command => command.maxRssKiB || 0));
    if (report.sources.length && !report.sourceStable) report.status = 'FAILED_SOURCE_DRIFT';
    if (!report.inputStable) report.status = 'FAILED_INPUT_DRIFT';
    if (report.aggregateRssKiB > 768 * 1024) report.status = 'FAILED_AGGREGATE_MEMORY';
    report.finishedAt = new Date().toISOString();
    write(path.join(output, 'report.private.json'), JSON.stringify(report, null, 2) + '\n');
  }
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const report = runManualTransactions(parseOptions(process.argv.slice(2)));
    console.log(JSON.stringify({ status: report.status, stages: report.stages,
      sourceStable: report.sourceStable, aggregateRssKiB: report.aggregateRssKiB }));
    process.exitCode = report.status === 'PASS' ? 0 : 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
