#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { M02_PLUGIN_TAG, writeM02CenterAccessCandidate } from './prepare-m02-center-access-candidate.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = path.join(workspace, 'ibiz-service-hub');
const production = [
  'libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/dataentity/security/DataEntityAccessManagerBase.java',
  'libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/dataentity/security/PSDevCenterDEAccessManager.java',
];
const fixture = path.join(workspace, 'scripts/m02-center-access-probe.java');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const bind = file => ({ path: path.relative(workspace, file), sha256: hash(fs.readFileSync(file)) });

export function runM02CenterAccessExecution({ javaHome, output }) {
  javaHome = path.resolve(javaHome);
  output = path.resolve(output);
  assert.ok(output.startsWith(path.join(workspace, '.artifacts/m02-center-access-')));
  assert.equal(fs.existsSync(output), false, 'Use a fresh private output directory');
  const provider = path.join(sourceRoot, 'ibiz-service-runner/ibizservicerunner-provider.jar');
  const inputs = [...production.map(file => path.join(sourceRoot, file)), fixture, provider,
    fileURLToPath(import.meta.url),
    path.join(workspace, 'scripts/prepare-m02-center-access-candidate.mjs')].map(bind);
  fs.mkdirSync(output, { recursive: true, mode: 0o700 });
  const run = (name, executable, args) => {
    const result = spawnSync(executable, args, {
      cwd: sourceRoot, encoding: 'utf8', timeout: 120000, maxBuffer: 16 * 1024 * 1024,
    });
    fs.writeFileSync(path.join(output, `${name}.private.log`),
      `${result.stdout ?? ''}${result.stderr ?? ''}`, { mode: 0o600 });
    return result;
  };
  const list = run('provider-entries', 'unzip', ['-Z1', provider]);
  assert.equal(list.status, 0, list.stderr);
  const entries = list.stdout.trim().split('\n')
    .filter(entry => /^BOOT-INF\/lib\/ibiz-modeling-core-[^/]+\.jar$/.test(entry));
  assert.equal(entries.length, 1);
  const libraryEntries = list.stdout.trim().split('\n')
    .filter(entry => /^BOOT-INF\/lib\/[^/]+\.jar$/.test(entry));
  assert.equal(new Set(libraryEntries.map(entry => path.basename(entry))).size, libraryEntries.length);
  const dependencyRoot = path.join(output, 'sealed-dependencies');
  fs.mkdirSync(dependencyRoot, { mode: 0o700 });
  const extract = run('extract-sealed-dependencies', 'unzip', [
    '-j', provider, 'BOOT-INF/lib/*.jar', '-d', dependencyRoot,
  ]);
  assert.equal(extract.status, 0, extract.stderr);
  const sealedJar = path.join(dependencyRoot, path.basename(entries[0]));
  const dependencies = libraryEntries.filter(entry => entry !== entries[0]).sort()
    .map(entry => path.join(dependencyRoot, path.basename(entry)));
  const commonClasspath = [sealedJar, ...dependencies].join(path.delimiter);
  const probeClasses = path.join(output, 'probe-classes');
  const currentClasses = path.join(output, 'current-classes');
  fs.mkdirSync(probeClasses, { mode: 0o700 });
  fs.mkdirSync(currentClasses, { mode: 0o700 });
  const compiler = path.join(javaHome, 'bin/javac');
  const java = path.join(javaHome, 'bin/java');
  const compileProbe = run('compile-probe', compiler, [
    '--release', '11', '-encoding', 'UTF-8', '-proc:none', '-cp', commonClasspath,
    '-d', probeClasses, fixture,
  ]);
  const compileCurrent = compileProbe.status === 0 ? run('compile-current', compiler, [
    '--release', '11', '-encoding', 'UTF-8', '-proc:none', '-cp', commonClasspath,
    '-d', currentClasses, ...production,
  ]) : null;
  const execute = (name, classes) => {
    const result = run(name, java, ['-Xmx512m', '-XX:ActiveProcessorCount=2', '-cp',
      [...classes, probeClasses, commonClasspath].join(path.delimiter), 'M02CenterAccessProbe']);
    const lines = result.stdout?.split('\n').filter(line => line.startsWith('M02_PROBE_JSON=')) ?? [];
    return { exitCode: result.status, signal: result.signal,
      report: lines.length === 1 ? JSON.parse(lines[0].slice('M02_PROBE_JSON='.length)) : null };
  };
  const sealed = compileProbe.status === 0 ? execute('sealed-provider', []) : null;
  const current = compileCurrent?.status === 0 ? execute('compiled-current', [currentClasses]) : null;
  const candidateFolder = path.join(output, 'm02-center-access-candidate');
  const candidate = writeM02CenterAccessCandidate({ output: candidateFolder });
  const candidateSource = path.join(output, 'ScopedPSDevCenterDEAccessManager.groovy');
  fs.writeFileSync(candidateSource, candidate.source, { flag: 'wx', mode: 0o600 });
  const candidateClasses = path.join(output, 'candidate-classes');
  const candidateProbeClasses = path.join(output, 'candidate-probe-classes');
  fs.mkdirSync(candidateClasses, { mode: 0o700 });
  fs.mkdirSync(candidateProbeClasses, { mode: 0o700 });
  const compileCandidate = run('compile-model-plugin-candidate', java, [
    '-Xmx512m', '-cp', commonClasspath, 'org.codehaus.groovy.tools.FileSystemCompiler',
    '-d', candidateClasses, candidateSource,
  ]);
  const candidateProbe = path.join(output, 'm02-center-access-candidate-probe.java');
  fs.writeFileSync(candidateProbe, fs.readFileSync(fixture, 'utf8')
    .replace('import net.ibizsys.modeling.core.dataentity.security.PSDevCenterDEAccessManager;',
      'import net.ibizsys.modeling.plugin.groovy.security.ScopedPSDevCenterDEAccessManager;')
    .replaceAll('extends PSDevCenterDEAccessManager', 'extends ScopedPSDevCenterDEAccessManager')
    .replace('origin(PSDevCenterDEAccessManager.class)', 'origin(ScopedPSDevCenterDEAccessManager.class)'),
  { flag: 'wx', mode: 0o600 });
  const compileCandidateProbe = compileCandidate.status === 0 ? run('compile-model-plugin-probe', compiler, [
    '--release', '11', '-encoding', 'UTF-8', '-proc:none',
    '-cp', [candidateClasses, commonClasspath].join(path.delimiter), '-d', candidateProbeClasses, candidateProbe,
  ]) : null;
  const pluginCandidate = compileCandidateProbe?.status === 0
    ? execute('model-plugin-candidate', [candidateProbeClasses, candidateClasses]) : null;
  const stableInputs = [...inputs, ...candidate.inputs].every(input =>
    hash(fs.readFileSync(path.join(workspace, input.path))) === input.sha256);
  const passed = stableInputs && compileProbe.status === 0 && compileCurrent?.status === 0
    && sealed?.exitCode === 2 && sealed.report?.status === 'FAILS_REQUIRED_SCOPE'
    && sealed.report?.checks.some(row => row.name === 'absent developer denied without context mutation'
      && row.passed === false)
    && current?.exitCode === 0 && current.report?.status === 'PASS_SOURCE_SCOPE_CONTRACT'
    && pluginCandidate?.exitCode === 0 && pluginCandidate.report?.status === 'PASS_SOURCE_SCOPE_CONTRACT';
  const report = {
    contract: 'm02-current-source-and-sealed-provider-access-execution-v1',
    generatedAt: new Date().toISOString(),
    status: passed ? 'PASS_CURRENT_SOURCE_WITH_SEALED_NEGATIVE_CONTROL' : 'FAILED',
    inputs, stableInputs, sealedModelingJar: bind(sealedJar),
    toolchain: [java, compiler].map(bind),
    dependencies: dependencies.map(bind),
    compileProbe: { status: compileProbe.status, signal: compileProbe.signal },
    compileCurrent: { status: compileCurrent?.status, signal: compileCurrent?.signal },
    sealed, current, pluginCandidate, candidate: {
      tag: M02_PLUGIN_TAG, folder: path.relative(workspace, candidateFolder),
      compile: compileCandidate.status, compileProbe: compileCandidateProbe?.status,
      sourceInputs: candidate.inputs, candidateOnly: true, sourceFactoryNotNativeVerified: true,
    },
    boundaries: { dockerOperations: 0, sqlWriteCount: 0, sharedChanges: false,
      modelReload: false, httpAcceptance: false, cleanBuild: false, provisioning: false,
      scope: 'Two actual source classes recompiled; real framework search DTO; protected authorization hooks with controlled developer identities; sealed provider negative control.' },
  };
  fs.writeFileSync(path.join(output, 'report.private.json'), `${JSON.stringify(report, null, 2)}\n`,
    { flag: 'wx', mode: 0o600 });
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: {
    'java-home': { type: 'string' }, output: { type: 'string' },
  } });
  for (const key of ['java-home', 'output']) assert.ok(values[key], `Missing --${key}`);
  const report = runM02CenterAccessExecution({
    javaHome: values['java-home'], output: values.output,
  });
  console.log(JSON.stringify({ status: report.status, currentPassed: report.current?.report?.passed,
    sealedFailed: report.sealed?.report?.failed, output: values.output }));
  process.exitCode = report.status === 'PASS_CURRENT_SOURCE_WITH_SEALED_NEGATIVE_CONTROL' ? 0 : 1;
}
