#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

export const RUNNER_VERSION = 'a03-background-lifecycle-native-v2';

export const productionSources = Object.freeze([
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/util/ActionSession.java',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/util/ActionSessionManager.java',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/backend/SysBackendTaskRuntimeBase.java',
  'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/spring/rt/util/TransactionalUtil.java',
  'ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/sysutil/ModelServerSysUtilRuntimeBase.java',
]);

export const focusedTestSources = Object.freeze([
  'ibiz-service-hub/libs/ibiz-modeling-core/src/test/java/net/ibizsys/runtime/backend/SysBackendTaskSessionScopeTest.java',
  'ibiz-service-hub/libs/ibiz-modeling-core/src/test/java/net/ibizsys/runtime/backend/SysBackendTaskLifecycleTest.java',
  'ibiz-service-hub/libs/ibiz-modeling-core/src/test/java/net/ibizsys/runtime/backend/SysBackendTaskTransactionFixture.java',
  'ibiz-service-hub/libs/ibiz-modeling-core/src/test/java/net/ibizsys/modeling/core/sysutil/ModelServerCallbackSessionScopeTest.java',
]);

export const managerTestSources = Object.freeze([
  'ibiz-service-hub/libs/ibiz-modeling-core/src/test/java/net/ibizsys/runtime/util/ActionSessionOwnedScopeTest.java',
  'ibiz-service-hub/libs/ibiz-modeling-core/src/test/java/net/ibizsys/runtime/util/ActionSessionManagerNestedTest.java',
  'ibiz-service-hub/libs/ibiz-modeling-core/src/test/java/net/ibizsys/runtime/util/ActionSessionRequiresNewTest.java',
  'ibiz-service-hub/libs/ibiz-modeling-core/src/test/java/net/ibizsys/runtime/util/ActionSessionManagerExecutionTest.java',
  'ibiz-service-hub/libs/ibiz-modeling-core/src/test/java/net/ibizsys/runtime/util/ActionSessionManagerCleanupTest.java',
]);

const runnerSource = 'scripts/tests/fixtures/authorization/RunAuthorizationTests.java';
const workspaceDefault = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const javaRelative = '.artifacts/local-java-toolchain-20261122-r1/openjdk';
const dependencyRelative = '.artifacts/native-nonadmin-fixtures/6189aef47735/workflow-schema-converge-wf-20261122-r1/dependencies';
const supportRelatives = Object.freeze([
  '.artifacts/authorization-closeout-20261123-r5/classes',
  '.artifacts/convergence-package-20261121-r1/worktree/libs/ibiz-modeling-core/target/classes',
]);
const sealRelative = '.artifacts/a03-background-lifecycle-20261202-r1/after-final/report.private.json';
const sealSha256 = '4a2314d160c33bb7ca0cbf6ac18ed1e5e191fb471714828968fea0dadeffca7b';
const guardRelative = '.artifacts/offline-network-guard-20261122-0jxrTM/offline-network-guard';
const guardSha256 = 'c4bd59bed41e1679a48cdf5f81627e52490ae05a902509d44ed8f47a52aea2dd';
const productionClassNames = Object.freeze([
  'net.ibizsys.runtime.util.ActionSession',
  'net.ibizsys.runtime.util.ActionSessionManager',
  'net.ibizsys.runtime.backend.SysBackendTaskRuntimeBase',
  'net.ibizsys.central.cloud.core.spring.rt.util.TransactionalUtil',
  'net.ibizsys.modeling.core.sysutil.ModelServerSysUtilRuntimeBase',
  'net.ibizsys.modeling.core.security.SystemAccessManagerBase',
  'net.ibizsys.modeling.core.security.SystemAccessManager',
]);
export const cleanSecuritySources = Object.freeze([
  'libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/security/SystemAccessManagerBase.java',
  'libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/security/SystemAccessManager.java',
]);
export const originalCenterTail = `    public static void setDefaultDCId(String strDCId) {
        defaultDCIdThreadLocal.set(strDCId);
    }
}
`;
export const patchedCenterTail = `    public static void setDefaultDCId(String strDCId) {
        if (strDCId == null) defaultDCIdThreadLocal.remove();
        else defaultDCIdThreadLocal.set(strDCId);
    }

    public static String getDefaultDCIdOverride() {
        return defaultDCIdThreadLocal.get();
    }
}
`;

export function deriveCleanCenterSource(headSource) {
  assert.equal(typeof headSource, 'string', 'Clean git source must be text');
  const alreadyCommitted = headSource.endsWith(patchedCenterTail);
  assert.ok(alreadyCommitted || headSource.endsWith(originalCenterTail), 'Unknown default-center tail refused');
  const oldTail = alreadyCommitted ? patchedCenterTail : originalCenterTail;
  const prefix = headSource.slice(0, -oldTail.length);
  assert.ok(!prefix.includes('getDefaultDCIdOverride') && !prefix.includes('public static void setDefaultDCId('),
    'Duplicate or unrelated center accessor refused');
  return {
    source: prefix + patchedCenterTail,
    alreadyCommitted,
    prefixSha256: sha256(prefix),
    patch: { before: oldTail, after: patchedCenterTail },
  };
}

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const fileBinding = (workspace, file) => {
  assert.equal(fs.lstatSync(file).isSymbolicLink(), false, `Symlink input refused: ${file}`);
  assert.ok(fs.statSync(file).isFile(), `Regular file required: ${file}`);
  const hash = createHash('sha256');
  const descriptor = fs.openSync(file, 'r');
  const buffer = Buffer.alloc(1024 * 1024);
  let bytes = 0;
  try {
    let count;
    while ((count = fs.readSync(descriptor, buffer, 0, buffer.length, null)) > 0) {
      hash.update(buffer.subarray(0, count));
      bytes += count;
    }
  } finally {
    fs.closeSync(descriptor);
  }
  return { path: path.relative(workspace, file), bytes, sha256: hash.digest('hex') };
};

export function parseArguments(argv) {
  assert.ok(argv.length === 2 || argv.length === 6,
    'Usage: node scripts/run-a03-background-lifecycle.mjs --output <private-output> [--manager-source <saved-file> --manager-sha256 <hash>]');
  assert.equal(argv[0], '--output', 'The runner is explicit opt-in and requires --output');
  if (argv.length === 2) return { output: argv[1] };
  assert.equal(argv[2], '--manager-source');
  assert.equal(argv[4], '--manager-sha256');
  assert.match(argv[5], /^[a-f0-9]{64}$/, 'A saved manager SHA-256 is required');
  return { output: argv[1], managerSource: argv[3], managerSha256: argv[5] };
}

export function validatePrivateOutput(workspace, requested) {
  const output = path.resolve(workspace, requested);
  const artifacts = path.join(workspace, '.artifacts');
  assert.equal(path.dirname(output), artifacts, 'Output must be a direct private child of .artifacts');
  assert.match(path.basename(output), /^a03-background-lifecycle-\d{8}-[a-z0-9-]+$/,
    'Output name must carry an explicit A03 run id');
  assert.equal(fs.existsSync(output), false, 'Output already exists; use a new private directory');
  return output;
}

export function buildCommandPlan(workspace = workspaceDefault) {
  const javaHome = path.join(workspace, javaRelative);
  const dependencyRoot = path.join(workspace, dependencyRelative);
  const production = productionSources.map(relative => path.join(workspace, relative));
  const focused = focusedTestSources.map(relative => path.join(workspace, relative));
  const manager = managerTestSources.map(relative => path.join(workspace, relative));
  const support = supportRelatives.map(relative => path.join(workspace, relative));
  const jvmCaps = Object.freeze([
    '-Xmx192m', '-XX:MaxMetaspaceSize=96m', '-XX:ReservedCodeCacheSize=32m',
    '-XX:+UseSerialGC', '-XX:ActiveProcessorCount=2', '-Xss512k',
  ]);
  return Object.freeze({
    workspace, javaHome, javac: path.join(javaHome, 'bin/javac'), java: path.join(javaHome, 'bin/java'),
    dependencyRoot, support: Object.freeze(support),
    production: Object.freeze(production), focused: Object.freeze(focused), manager: Object.freeze(manager),
    runner: path.join(workspace, runnerSource), jvmCaps,
    compileCaps: Object.freeze(jvmCaps.map(value => `-J${value}`)),
    classNames: productionClassNames, guard: path.join(workspace, guardRelative),
    seal: path.join(workspace, sealRelative),
  });
}

function classNamesFromJava(files) {
  return files.filter(file => file.endsWith('Test.java'))
    .map(file => file.split(`${path.sep}src${path.sep}test${path.sep}java${path.sep}`)[1]
      .slice(0, -5).split(path.sep).join('.'));
}

function writePrivate(file, bytes) {
  fs.writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 });
}

function generatedOriginProbe(classNames) {
  const encoded = classNames.map(value => JSON.stringify(value)).join(', ');
  return `import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
public class A03ClassOriginProbe {
  public static void main(String[] args) throws Exception {
    Path expected = Paths.get(System.getProperty("a03.classes")).toRealPath();
    String[] names = new String[] { ${encoded} };
    for (String name : names) {
      Class<?> type = Class.forName(name);
      Path origin = Paths.get(type.getProtectionDomain().getCodeSource().getLocation().toURI()).toRealPath();
      if (!expected.equals(origin)) throw new AssertionError("Wrong class origin for " + name + ": " + origin);
      String resource = name.replace('.', '/') + ".class";
      byte[] expectedBytes = Files.readAllBytes(expected.resolve(resource));
      try (InputStream input = type.getResourceAsStream("/" + resource)) {
        byte[] loaded = input.readAllBytes();
        if (!java.util.Arrays.equals(expectedBytes, loaded)) throw new AssertionError("Loaded bytes differ for " + name);
        StringBuilder digest = new StringBuilder();
        for (byte value : MessageDigest.getInstance("SHA-256").digest(loaded))
          digest.append(String.format("%02x", value & 255));
        System.out.println("A03_CLASS " + name + " " + digest + " " + origin);
      }
    }
    String[] dependencies = {
      "net.ibizsys.runtime.security.UserContext",
      "org.springframework.transaction.support.AbstractPlatformTransactionManager",
      "org.junit.platform.launcher.core.LauncherFactory"
    };
    for (String name : dependencies) {
      Class<?> type = Class.forName(name);
      String resource = name.replace('.', '/') + ".class";
      try (InputStream input = type.getResourceAsStream("/" + resource)) {
        StringBuilder digest = new StringBuilder();
        for (byte value : MessageDigest.getInstance("SHA-256").digest(input.readAllBytes()))
          digest.append(String.format("%02x", value & 255));
        System.out.println("A03_DEPENDENCY " + name + " " + digest + " "
          + type.getProtectionDomain().getCodeSource().getLocation());
      }
    }
    RunAuthorizationTests.main(args);
  }
}`;
}

export function parseSummary(stdout) {
  const found = /(\d+) tests found/.exec(stdout)?.[1];
  const successful = /(\d+) tests successful/.exec(stdout)?.[1];
  const failed = /(\d+) tests failed/.exec(stdout)?.[1];
  const skipped = /(\d+) tests skipped/.exec(stdout)?.[1];
  const aborted = /(\d+) tests aborted/.exec(stdout)?.[1];
  return {
    testsFound: found === undefined ? null : Number(found),
    testsSuccessful: successful === undefined ? null : Number(successful),
    testsFailed: failed === undefined ? null : Number(failed),
    testsSkipped: skipped === undefined ? null : Number(skipped),
    testsAborted: aborted === undefined ? null : Number(aborted),
  };
}

export function parseProcessMemory(status) {
  const value = name => {
    const matches = [...status.matchAll(new RegExp(`^${name}:\\s+(\\d+) kB$`, 'gm'))];
    assert.equal(matches.length, 1, `Exactly one ${name} memory observation is required`);
    const result = Number(matches[0][1]);
    assert.ok(Number.isSafeInteger(result) && result > 0, `Invalid ${name} memory observation`);
    return result;
  };
  const peakRssKiB = value('VmHWM');
  const currentRssKiB = value('VmRSS');
  assert.ok(peakRssKiB >= currentRssKiB, 'RSS peak must include current resident memory');
  return { peakRssKiB, currentRssKiB };
}

function bindClassTree(workspace, directory) {
  const rows = [];
  const walk = current => {
    assert.equal(fs.lstatSync(current).isSymbolicLink(), false, `Symlink directory refused: ${current}`);
    for (const entry of fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const file = path.join(current, entry.name);
      assert.equal(entry.isSymbolicLink(), false, `Symlink class refused: ${file}`);
      if (entry.isDirectory()) walk(file);
      else if (entry.name.endsWith('.class')) rows.push(fileBinding(workspace, file));
    }
  };
  walk(directory);
  return rows;
}

export function runA03BackgroundLifecycle({
  workspace = workspaceDefault, output: requestedOutput, managerSource, managerSha256,
}) {
  const output = validatePrivateOutput(workspace, requestedOutput);
  assert.equal(fs.realpathSync(path.dirname(output)), path.dirname(output), 'Private output parent must not be a symlink');
  fs.mkdirSync(output, { mode: 0o700 });
  const classes = path.join(output, 'classes');
  fs.mkdirSync(classes, { mode: 0o700 });
  const plan = buildCommandPlan(workspace);
  const allTests = [...plan.focused, ...plan.manager];
  const sourceFiles = [...plan.production, ...allTests, plan.runner];
  const report = {
    contract: RUNNER_VERSION,
    status: 'FAILED',
    startedAt: new Date().toISOString(),
    output: path.relative(workspace, output),
    sources: [],
    dependencies: [],
    supportingClasses: [],
    toolchain: [],
    commands: [],
    stages: [],
    managerTestClasses: classNamesFromJava(plan.manager),
    focusedTestClasses: classNamesFromJava(plan.focused),
    networkOperations: false,
    serviceOperations: false,
    dockerOperations: false,
    cleanReactorBuild: false,
    sourceStable: false,
    classOrigins: [],
    databaseOperations: false,
    perJvmRssLimitKiB: 384 * 1024,
    managerApiDependency: 'unverified-maintained-source-revision',
    gitReads: [],
  };
  const record = (phase, executable, args, result, logName) => {
    report.commands.push({ phase, executable, args, status: result.status, signal: result.signal, log: logName });
  };
  const run = (phase, executable, args) => {
    const logName = `${phase}.private.log`;
    const timeName = `${phase}.time.private.log`;
    const environment = { ...process.env, LC_ALL: 'C', LD_PRELOAD: '' };
    for (const name of ['JAVA_TOOL_OPTIONS', '_JAVA_OPTIONS', 'JDK_JAVA_OPTIONS', 'JAVA_OPTIONS']) delete environment[name];
    writePrivate(path.join(output, timeName), '');
    const result = spawnSync('/usr/bin/time', [
      '-v', '-o', path.join(output, timeName), plan.guard, executable, ...args,
    ], {
      cwd: workspace, encoding: 'utf8', timeout: 120000, maxBuffer: 16 * 1024 * 1024,
      env: environment, detached: true,
    });
    if ((result.error || result.signal) && result.pid > 0) {
      try {
        process.kill(-result.pid, 'SIGKILL');
      } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
    }
    writePrivate(path.join(output, logName), `${result.stdout ?? ''}${result.stderr ?? ''}`);
    record(phase, executable, args, result, logName);
    const command = report.commands.at(-1);
    command.wrapper = plan.guard;
    command.error = result.error?.message;
    if (fs.existsSync(path.join(output, timeName))) {
      const time = fs.readFileSync(path.join(output, timeName), 'utf8');
      command.maxRssKiB = Number(/Maximum resident set size \(kbytes\):\s*(\d+)/.exec(time)?.[1] ?? NaN);
    }
    command.withinMemoryLimit = command.maxRssKiB > 0 && command.maxRssKiB <= report.perJvmRssLimitKiB;
    assert.ok(command.withinMemoryLimit, `${phase} exceeded the measured JVM RSS bound or lacks memory evidence`);
    return result;
  };
  try {
    const sealBytes = fs.readFileSync(plan.seal);
    assert.equal(sha256(sealBytes), sealSha256, 'Retained input seal changed');
    const seal = JSON.parse(sealBytes);
    report.seal = { path: sealRelative, sha256: sealSha256 };
    report.guard = fileBinding(workspace, plan.guard);
    assert.equal(report.guard.sha256, guardSha256, 'Sealed offline network guard changed');
    assert.ok(fs.statSync(plan.java).isFile() && fs.statSync(plan.javac).isFile(), 'Sealed JDK is missing');
    report.toolchain = ['java', 'javac'].map(name => fileBinding(workspace, path.join(plan.javaHome, 'bin', name)));
    assert.deepEqual(report.toolchain, seal.toolchain, 'Sealed JDK binaries changed');
    report.jdkModules = fileBinding(workspace, path.join(plan.javaHome, 'lib/modules'));
    const jars = fs.readdirSync(plan.dependencyRoot).filter(name => name.endsWith('.jar')).sort()
      .map(name => path.join(plan.dependencyRoot, name));
    report.dependencies = jars.map(file => fileBinding(workspace, file));
    assert.deepEqual(report.dependencies, seal.dependencies, 'Sealed dependency inventory changed');
    assert.ok(plan.support.every(directory => fs.statSync(directory).isDirectory()), 'Supporting classes are missing');
    report.supportingClasses = plan.support.flatMap(directory => bindClassTree(workspace, directory));
    report.supportingClassesAreCurrentSourceBuild = false;
    report.sources = sourceFiles.map(file => fileBinding(workspace, file));
    report.runner = fileBinding(workspace, fileURLToPath(import.meta.url));
    const repository = path.join(workspace, 'ibiz-service-hub');
    const gitRead = (phase, args) => {
      const result = spawnSync('git', ['-C', repository, ...args], {
        encoding: 'utf8', timeout: 10000, maxBuffer: 2 * 1024 * 1024,
      });
      const log = `${phase}.git.private.log`;
      writePrivate(path.join(output, log), `${result.stdout ?? ''}${result.stderr ?? ''}`);
      report.gitReads.push({ args, status: result.status, log });
      assert.equal(result.status, 0, `${phase} git source read failed`);
      return result.stdout;
    };
    const revision = gitRead('revision', ['rev-parse', 'HEAD']).trim();
    assert.match(revision, /^[a-f0-9]{40}$/);
    report.maintainedSourceRevision = {
      revision,
      bindings: report.sources.filter(source => source.path.startsWith('ibiz-service-hub/'))
        .map((source, index) => {
          const gitPath = source.path.slice('ibiz-service-hub/'.length);
          const committed = gitRead(`maintained-source-${index}`, ['show', `${revision}:${gitPath}`]);
          return { path: source.path, committedSha256: sha256(committed),
            matchesMaintainedSource: source.sha256 === sha256(committed) };
        }),
    };
    report.maintainedSourceRevision.allMatch = report.maintainedSourceRevision.bindings
      .every(source => source.matchesMaintainedSource);
    report.managerApiDependency = managerSource !== undefined
      ? 'saved-manager-control; actual compiled source bound separately'
      : report.maintainedSourceRevision.allMatch
        ? 'committed-maintained-sources'
        : 'current-worktree-differs-from-commit; separate dependency review required';
    const gitDirectory = path.join(output, 'git-source');
    const candidateDirectory = path.join(output, 'clean-security-source');
    fs.mkdirSync(gitDirectory, { mode: 0o700 });
    fs.mkdirSync(candidateDirectory, { mode: 0o700 });
    report.cleanSecurity = { revision, files: [], dirtyWorktreeSourcesCompiled: false };
    const securityCompile = cleanSecuritySources.map((source, index) => {
      const original = gitRead(`source-${index}`, ['show', `${revision}:${source}`]);
      const filename = path.basename(source);
      const originalPath = path.join(gitDirectory, filename);
      writePrivate(originalPath, original);
      const derived = index === 0 ? deriveCleanCenterSource(original) : { source: original };
      const candidatePath = path.join(candidateDirectory, filename);
      writePrivate(candidatePath, derived.source);
      report.cleanSecurity.files.push({
        gitPath: source, revision,
        original: fileBinding(workspace, originalPath),
        compiled: fileBinding(workspace, candidatePath),
        alreadyCommitted: derived.alreadyCommitted,
        prefixSha256: derived.prefixSha256,
        patch: derived.patch,
      });
      return candidatePath;
    });
    const compileSources = [...sourceFiles];
    if (managerSource !== undefined) {
      const saved = path.resolve(workspace, managerSource);
      assert.ok(saved.startsWith(`${path.join(workspace, '.artifacts')}${path.sep}`),
        'Negative manager source must be private saved bytes');
      assert.equal(fs.realpathSync(saved), saved, 'Saved manager path must not contain symlinks');
      const savedBinding = fileBinding(workspace, saved);
      assert.equal(savedBinding.sha256, managerSha256, 'Saved manager source changed');
      const savedDirectory = path.join(output, 'saved-manager-source');
      fs.mkdirSync(savedDirectory, { mode: 0o700 });
      const copied = path.join(savedDirectory, 'ActionSessionManager.java');
      writePrivate(copied, fs.readFileSync(saved));
      compileSources[1] = copied;
      report.managerControl = { saved: savedBinding, compiled: fileBinding(workspace, copied) };
    }
    report.compiledSources = [...compileSources, ...securityCompile].map(file => fileBinding(workspace, file));
    const classpath = [classes, ...plan.support, ...jars].join(path.delimiter);
    report.classpath = [classes, ...plan.support, ...jars];
    const probeFile = path.join(output, 'A03ClassOriginProbe.java');
    const compiledNames = [...plan.classNames, ...classNamesFromJava(allTests),
      'net.ibizsys.runtime.backend.SysBackendTaskTransactionFixture', 'RunAuthorizationTests', 'A03ClassOriginProbe'];
    writePrivate(probeFile, generatedOriginProbe(compiledNames));
    report.generatedRunner = fileBinding(workspace, probeFile);
    const compileArgs = [
      ...plan.compileCaps, '--release', '11', '-encoding', 'UTF-8', '-proc:none', '-implicit:none',
      '-cp', classpath, '-d', classes, ...compileSources, ...securityCompile, probeFile,
    ];
    const compile = run('compile', plan.javac, compileArgs);
    report.stages.push({ stage: 'compile', status: compile.status });
    if (compile.status !== 0) throw new Error(`compile failed with status ${compile.status}`);
    for (const [stage, files] of [['focused', plan.focused], ['manager', plan.manager]]) {
      const classesToRun = classNamesFromJava(files);
      const test = run(`test-${stage}`, plan.java, [
        ...plan.jvmCaps, `-Da03.classes=${classes}`, '-cp', classpath,
        '-Djunit.jupiter.execution.parallel.enabled=false', 'A03ClassOriginProbe', ...classesToRun,
      ]);
      const summary = parseSummary(test.stdout ?? '');
      report.stages.push({ stage: `test-${stage}`, status: test.status, classes: classesToRun, summary });
      const origins = (test.stdout ?? '').split('\n').filter(line =>
        line.startsWith('A03_CLASS ') || line.startsWith('A03_DEPENDENCY '));
      report.classOrigins.push({ stage: `test-${stage}`, bindings: origins });
      if (test.status !== 0 || summary.testsFound !== (stage === 'focused' ? 22 : 59)
          || summary.testsSuccessful !== summary.testsFound
          || summary.testsFailed !== 0 || summary.testsSkipped !== 0 || summary.testsAborted !== 0) {
        report.status = 'FAILED_TESTS';
      }
    }
    if (report.status === 'FAILED') report.status = 'PASS';
  } catch (error) {
    report.failure = { name: error.name, message: String(error.message).split('\n')[0] };
    if (report.status === 'FAILED') report.status = 'FAILED_SETUP_OR_COMPILE';
  } finally {
    report.classBindings = bindClassTree(workspace, classes);
    report.sourceStable = report.sources.length === sourceFiles.length && report.sources.every(binding => {
      try {
        return binding.sha256 === fileBinding(workspace, path.join(workspace, binding.path)).sha256;
      } catch {
        return false;
      }
    });
    const bindings = [...report.dependencies, ...report.supportingClasses, ...report.toolchain,
      ...(report.compiledSources ?? []), ...(report.cleanSecurity?.files.map(file => file.original) ?? []),
      report.managerControl?.saved,
      report.guard, report.jdkModules, report.runner, report.generatedRunner].filter(Boolean);
    report.inputsStable = bindings.every(binding => {
      try {
        return binding.sha256 === fileBinding(workspace, path.join(workspace, binding.path)).sha256;
      } catch {
        return false;
      }
    });
    report.withinMemoryLimit = report.commands.length > 0 && report.commands.every(command => command.withinMemoryLimit);
    report.nodeResourceMaxRssKiB = process.resourceUsage().maxRSS;
    try {
      report.nodeMemory = parseProcessMemory(fs.readFileSync('/proc/self/status', 'utf8'));
      report.nodeMemorySource = '/proc/self/status:VmHWM';
      report.nodeMaxRssKiB = report.nodeMemory.peakRssKiB;
    } catch (error) {
      report.nodeMemoryFailure = { name: error.name, message: String(error.message).split('\n')[0] };
      report.status = 'FAILED_NODE_MEMORY_EVIDENCE';
    }
    report.aggregateRssUpperBoundKiB = report.nodeMaxRssKiB
      + Math.max(0, ...report.commands.map(command => command.maxRssKiB || 0));
    report.aggregateWithinMemoryLimit = report.aggregateRssUpperBoundKiB <= 768 * 1024;
    if (report.sources.length > 0 && !report.sourceStable) report.status = 'FAILED_SOURCE_DRIFT';
    if (!report.inputsStable) report.status = 'FAILED_INPUT_DRIFT';
    if (report.commands.length > 0 && !report.withinMemoryLimit) report.status = 'FAILED_MEMORY_BOUND';
    if (!report.aggregateWithinMemoryLimit) report.status = 'FAILED_AGGREGATE_MEMORY_BOUND';
    report.finishedAt = new Date().toISOString();
    writePrivate(path.join(output, 'report.private.json'), `${JSON.stringify(report, null, 2)}\n`);
  }
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const options = parseArguments(process.argv.slice(2));
    const report = runA03BackgroundLifecycle(options);
    console.log(JSON.stringify({
      status: report.status,
      output: report.output,
      focused: report.stages.find(stage => stage.stage === 'test-focused')?.summary ?? null,
      manager: report.stages.find(stage => stage.stage === 'test-manager')?.summary ?? null,
      sourceStable: report.sourceStable,
      networkOperations: report.networkOperations,
    }));
    process.exitCode = report.status === 'PASS' ? 0 : 1;
  } catch (error) {
    console.error(`${error.name}: ${error.message}`);
    process.exitCode = 2;
  }
}
