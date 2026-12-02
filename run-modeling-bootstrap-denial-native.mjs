#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const digest = value => createHash('sha256').update(value).digest('hex');
const json = value => `${JSON.stringify(value, null, 2)}\n`;
const sources = [
  'ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/security/SystemAccessManagerBase.java',
  'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/service/util/ResponseExceptionHandler.java',
  'ibiz-service-hub/libs/ibiz-modeling-core/src/test/java/net/ibizsys/modeling/core/security/SystemAccessManagerBootstrapDenialTest.java',
  'scripts/tests/fixtures/authorization/RunAuthorizationTests.java',
];
const originalDenial = '        throw new Exception(String.format("\\u65e0\\u6cd5\\u83b7\\u53d6\\u5f53\\u524d\\u7528\\u6237\\u7ed1\\u5b9a\\u5f00\\u53d1\\u7528\\u6237", new Object[0]));';

export function prepareCleanHeadDenial(head, newLine) {
  assert.ok(typeof head === 'string' && typeof newLine === 'string');
  assert.ok(!/[\r\n]/.test(newLine));
  assert.ok(newLine.startsWith('        throw new SystemRuntimeException(this.getSystemRuntime(), "zh".equals(')
    && newLine.endsWith('Errors.ACCESSDENY);'), 'Only the localized typed-denial statement is accepted');
  const originalCount = head.split(originalDenial).length - 1;
  assert.ok(originalCount === 0 || originalCount === 1, 'Ambiguous clean HEAD denial line');
  if (originalCount === 0) {
    assert.equal(head.split(newLine).length, 2, 'HEAD must contain the exact reviewed denial');
  }
  return { source: originalCount ? head.replace(originalDenial, newLine) : head,
    changedLines: originalCount, alreadyCommitted: originalCount === 0,
    oldLine: originalDenial, newLine };
}

export function testModelingBootstrapDenial(output) {
  output = path.resolve(output);
  assert.equal(path.dirname(output), path.join(workspace, '.artifacts'));
  assert.match(path.basename(output), /^modeling-bootstrap-denial-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(output), false, 'Use a new private output');
  const basisPath = '.artifacts/m02-center-access-20261128-r5/report.private.json';
  const basisBytes = fs.readFileSync(path.join(workspace, basisPath));
  assert.equal(digest(basisBytes), 'a6bab198e5253d77c9dda626e8c5c34300563fd0e843b8115c3347a489e8233a');
  const basis = JSON.parse(basisBytes);
  const dependencies = [basis.sealedModelingJar, ...basis.dependencies];
  for (const binding of [...dependencies, ...basis.toolchain]) {
    assert.equal(digest(fs.readFileSync(path.join(workspace, binding.path))), binding.sha256);
  }
  const priorPath = '.artifacts/authorization-closeout-20261130-r12/report.private.json';
  const priorBytes = fs.readFileSync(path.join(workspace, priorPath));
  const prior = JSON.parse(priorBytes);
  assert.equal(prior.compile.status, 0);
  assert.equal(prior.test.status, 0);
  const supports = [prior.classes, prior.supportingClasses];
  assert.ok(supports.every(directory => directory.startsWith(`${workspace}/.artifacts/`)
    && fs.statSync(directory).isDirectory()));
  const supportBindings = [];
  const bindClasses = (directory, child = '') => {
    for (const name of fs.readdirSync(path.join(directory, child)).sort()) {
      const relative = path.join(child, name);
      const absolute = path.join(directory, relative);
      const stat = fs.lstatSync(absolute);
      assert.equal(stat.isSymbolicLink(), false);
      if (stat.isDirectory()) bindClasses(directory, relative);
      else if (name.endsWith('.class')) supportBindings.push({
        path: path.relative(workspace, absolute), sha256: digest(fs.readFileSync(absolute)),
      });
    }
  };
  supports.forEach(directory => bindClasses(directory));
  const sourceBindings = [...sources, 'scripts/run-modeling-bootstrap-denial-native.mjs'].map(source => ({
    path: source, sha256: digest(fs.readFileSync(path.join(workspace, source))),
  }));
  fs.mkdirSync(output, { mode: 0o700 });
  const classes = path.join(output, 'classes');
  fs.mkdirSync(classes, { mode: 0o700 });
  const dependencyClasspath = [...supports,
    ...dependencies.map(binding => path.join(workspace, binding.path))].join(path.delimiter);
  const java = Object.fromEntries(basis.toolchain.map(binding =>
    [path.basename(binding.path), path.join(workspace, binding.path)]));
  const report = {
    contract: 'modeling-bootstrap-typed-denial-native-jvm-v1', status: 'FAILED',
    startedAt: new Date().toISOString(), sources: sourceBindings, supportBindings,
    dependencyBasis: { path: basisPath, sha256: digest(basisBytes), dependencies: dependencies.length },
    supportBasis: { path: priorPath, sha256: digest(priorBytes), sourceEquivalenceClaimed: false },
    commands: [], HTTPExecuted: false, runtimeLoaded: false, roleProvisioning: false,
    sharedServiceChanges: false, dockerOperations: 0, networkDownloads: 0,
  };
  const run = (phase, executable, args) => {
    const result = spawnSync(executable, args, { cwd: workspace, timeout: 60000,
      encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
    for (const stream of ['stdout', 'stderr']) fs.writeFileSync(
      path.join(output, `${phase}.${stream}.private.log`), result[stream] ?? '',
      { flag: 'wx', mode: 0o600 });
    report.commands.push({ phase, executable, args, status: result.status, signal: result.signal });
    return result;
  };
  try {
    const head = run('read-head-source', 'git', ['-C', path.join(workspace, 'ibiz-service-hub'),
      'show', 'HEAD:libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/security/SystemAccessManagerBase.java']);
    assert.equal(head.status, 0);
    const candidateLines = fs.readFileSync(path.join(workspace, sources[0]), 'utf8').split('\n')
      .filter(line => line.includes('throw new SystemRuntimeException(this.getSystemRuntime(), "zh".equals('));
    assert.equal(candidateLines.length, 1, 'Expected exactly one localized typed denial line');
    const newLine = candidateLines[0];
    const patch = prepareCleanHeadDenial(head.stdout, newLine);
    const headSource = patch.source;
    const headDirectory = path.join(output, 'head-only-source');
    fs.mkdirSync(headDirectory, { mode: 0o700 });
    const headFilename = path.join(headDirectory, 'SystemAccessManagerBase.java');
    fs.writeFileSync(headFilename, headSource, { flag: 'wx', mode: 0o600 });
    report.cleanHeadPatch = { originalSha256: digest(head.stdout), patchedSha256: digest(headSource),
      changedLines: patch.changedLines, alreadyCommitted: patch.alreadyCommitted,
      oldLine: patch.oldLine, newLine, cacheRewriteIncluded: false };
    report.stages = [];
    for (const stage of ['current-worktree', 'clean-head-one-line']) {
      const destination = stage === 'current-worktree' ? classes : path.join(output, 'head-only-classes');
      if (stage !== 'current-worktree') fs.mkdirSync(destination, { mode: 0o700 });
      const classpath = [destination, dependencyClasspath].join(path.delimiter);
      const sourceFiles = sources.map(source => path.join(workspace, source));
      if (stage !== 'current-worktree') sourceFiles[0] = headFilename;
      const compile = run(`compile-${stage}`, java.javac, ['-J-Xmx256m', '-J-XX:ActiveProcessorCount=2',
        '--release', '11', '-encoding', 'UTF-8', '-proc:none', '-cp', classpath, '-d', destination,
        ...sourceFiles]);
      assert.equal(compile.status, 0, `${stage} native compilation failed; inspect private log`);
      const execution = run(`test-${stage}`, java.java, ['-Xmx256m', '-XX:ActiveProcessorCount=2',
        '-cp', classpath, 'RunAuthorizationTests',
        'net.ibizsys.modeling.core.security.SystemAccessManagerBootstrapDenialTest']);
      assert.equal(execution.status, 0, `${stage} native tests failed; inspect private log`);
      assert.match(execution.stdout, /8 tests successful/);
      report.stages.push({ stage, testsPassed: 8 });
    }
    report.testsPassed = 16;
    report.status = 'PASS_TYPED_BOOTSTRAP_DENIAL_CANDIDATE_ONLY';
  } catch (error) {
    report.failure = { type: error.name, reason: error.message.split('\n')[0] };
  } finally {
    report.sourceStable = [...sourceBindings, ...supportBindings].every(binding =>
      digest(fs.readFileSync(path.join(workspace, binding.path))) === binding.sha256);
    if (!report.sourceStable) report.status = 'FAILED_SOURCE_DRIFT';
    report.finishedAt = new Date().toISOString();
    fs.writeFileSync(path.join(output, 'report.private.json'), json(report),
      { flag: 'wx', mode: 0o600 });
  }
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.equal(process.argv.length, 3, 'Pass one new private output directory');
  const report = testModelingBootstrapDenial(process.argv[2]);
  console.log(JSON.stringify({ status: report.status, testsPassed: report.testsPassed,
    sourceStable: report.sourceStable, HTTPExecuted: false, sharedServiceChanges: false }));
  process.exitCode = report.status.startsWith('PASS_') ? 0 : 1;
}
