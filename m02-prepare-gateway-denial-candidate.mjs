#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const filename = fileURLToPath(import.meta.url);
const workspace = path.resolve(path.dirname(filename), '..');
const sourceRoot = 'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java';
const classRoot = 'net/ibizsys/central/cloud/core';
const gatewayClass = `${classRoot}/spring/controller/GatewayRestController.class`;
const handlerClass = `${classRoot}/service/util/ResponseExceptionHandler.class`;
const moduleEntry = 'BOOT-INF/lib/ibiz-cloud-core-8.1.0.584.1.jar';
const providerPath = 'ibiz-service-hub/ibiz-service-runner/ibizservicerunner-provider.jar';
const basisPath = '.artifacts/m02-center-access-20261128-r5/report.private.json';
const basisHash = 'a6bab198e5253d77c9dda626e8c5c34300563fd0e843b8115c3347a489e8233a';
const providerHash = 'b8d04a0fde6bfcfaef15479f0b502e0ec85c065a0b49e9983fc47ded5d6d6a4c';
const sourcePins = {
  [`${sourceRoot}/${gatewayClass.replace(/\.class$/, '.java')}`]:
    '365173fb96ae22e83fc9ab4196d5bc2ec91c263d28ec9cb9c1894cecfa06a0f8',
  [`${sourceRoot}/${handlerClass.replace(/\.class$/, '.java')}`]:
    '671cda849afeb878232dbc38544a786912b7664623eef03a0fbe1028475537e6',
  'scripts/fixtures/PrepareRuntimeArchiveOverlay.java':
    'dbda82c828e18a41facd1de8246a4456a2600d6e40c45c6ebd44d8c3c1be63d4',
};
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const read = file => {
  const absolute = path.resolve(file);
  assert.equal(fs.realpathSync(absolute), absolute, 'Symlink input rejected');
  assert.ok(fs.statSync(absolute).isFile());
  return fs.readFileSync(absolute);
};
const encode = value => `${JSON.stringify(value, null, 2)}\n`;
const binding = file => {
  const bytes = read(file);
  return { path: path.relative(workspace, file), bytes: bytes.length, sha256: hash(bytes) };
};

export function validateM02GatewayProbeStages(stages) {
  assert.deepEqual(Object.keys(stages).sort(), ['combined', 'gatewayOnly', 'sealed']);
  for (const [name, value] of Object.entries(stages)) {
    assert.equal(value.httpExecuted, false);
    assert.equal(value.nativeAuthenticationExecuted, false);
    assert.equal(value.controlledServiceHub, true);
    assert.equal(value.rows.length, 5);
    assert.deepEqual(value.rows.map(row => row.name).sort(),
      ['denied', 'message-only', 'ordinary-gateway', 'ordinary-runtime', 'success']);
    assert.ok(value.rows.every(row => row.calls === 1));
    const rows = Object.fromEntries(value.rows.map(row => [row.name, row]));
    assert.equal(rows.success.status, 200);
    for (const id of ['ordinary-gateway', 'ordinary-runtime', 'message-only']) {
      assert.equal(rows[id].status, 500, `${name}:${id}`);
    }
    assert.equal(rows.denied.status, name === 'combined' ? 403 : 500);
    assert.equal(rows.denied.sameException, name !== 'sealed');
    assert.equal(rows.denied.errorCode, name === 'sealed' ? 1 : 2);
  }
  return { casesPerStage: 5, stages: 3, gatewayOnlyStillReturns500: true,
    combinationPreserves403: true, HTTPAcceptance: false, deployed: false };
}

export async function prepareM02GatewayDenialCandidate(output) {
  output = path.resolve(output);
  assert.equal(path.dirname(output), path.join(workspace, '.artifacts'));
  assert.match(path.basename(output), /^m02-gateway-denial-candidate-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(output), false, 'Fresh private output required');
  process.umask(0o077);
  fs.mkdirSync(output, { mode: 0o700 });
  const write = (name, bytes) => {
    const target = path.join(output, name);
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
    fs.writeFileSync(target, bytes, { flag: 'wx', mode: 0o600 });
    return binding(target);
  };
  const report = { contract: 'm02-gateway-denial-private-provider-candidate-v1',
    status: 'FAILED', startedAt: new Date().toISOString(), commands: [], inputs: [],
    sharedRuntimeModified: false, modelReload: false, HTTPExecuted: false,
    nativeAuthenticationExecuted: false, databaseWrites: 0, deployed: false,
    requiresSharedRestart: true, loadedJvmBytesProven: false };
  const run = (phase, executable, args, binary = false) => {
    const result = spawnSync(executable, args, { cwd: workspace, encoding: binary ? null : 'utf8',
      timeout: 60000, maxBuffer: 16 * 1024 * 1024 });
    report.commands.push({ phase, executable, args, status: result.status, signal: result.signal,
      stdout: binary ? undefined : write(`logs/${phase}.stdout.private.log`, result.stdout ?? ''),
      stderr: write(`logs/${phase}.stderr.private.log`, result.stderr ?? '') });
    assert.equal(result.error, undefined, `${phase} failed`);
    assert.equal(result.status, 0, `${phase} failed: inspect private logs`);
    return result.stdout;
  };
  try {
    const basisBytes = read(path.join(workspace, basisPath));
    assert.equal(hash(basisBytes), basisHash);
    const basis = JSON.parse(basisBytes);
    assert.equal(basis.status, 'PASS_CURRENT_SOURCE_WITH_SEALED_NEGATIVE_CONTROL');
    const dependencies = [basis.sealedModelingJar, ...basis.dependencies];
    for (const row of dependencies) {
      assert.equal(hash(read(path.join(workspace, row.path))), row.sha256);
    }
    const binaries = Object.fromEntries(basis.toolchain.map(row => {
      assert.equal(hash(read(path.join(workspace, row.path))), row.sha256);
      return [path.basename(row.path), path.join(workspace, row.path)];
    }));
    const javac = binaries.javac;
    const java = binaries.java;
    const sources = Object.entries(sourcePins).map(([name, sha256]) => {
      const absolute = path.join(workspace, name);
      assert.equal(hash(read(absolute)), sha256, `Reviewed source changed: ${name}`);
      report.inputs.push(binding(absolute));
      return absolute;
    });
    report.inputs.push(binding(filename), binding(path.join(workspace, 'scripts/m02-gateway-denial-probe.java')));
    const provider = path.join(workspace, providerPath);
    assert.equal(hash(read(provider)), providerHash);
    report.baseline = binding(provider);
    const oldCloud = dependencies.find(row => row.path.endsWith('/ibiz-cloud-core-8.1.0.584.1.jar'));
    assert.ok(oldCloud);
    const cloudFile = path.join(workspace, oldCloud.path);
    const embedded = run('read-current-cloud', 'unzip', ['-p', provider, moduleEntry], true);
    assert.equal(hash(embedded), oldCloud.sha256, 'Current provider differs from sealed basis');
    write('cloud-core.base.private.jar', embedded);
    const classpath = dependencies.map(row => path.join(workspace, row.path)).join(path.delimiter);
    const helperClasses = path.join(output, 'helper-classes');
    const gatewayClasses = path.join(output, 'gateway-classes');
    const handlerClasses = path.join(output, 'handler-classes');
    const probeClasses = path.join(output, 'probe-classes');
    for (const folder of [helperClasses, gatewayClasses, handlerClasses, probeClasses]) fs.mkdirSync(folder, { mode: 0o700 });
    const compile = (phase, destination, files) => run(phase, javac,
      ['-J-Xmx256m', '-J-XX:ActiveProcessorCount=2', '--release', '11', '-encoding', 'UTF-8',
        '-proc:none', '-cp', classpath, '-d', destination, ...files]);
    compile('compile-helper', helperClasses, [sources[2]]);
    compile('compile-gateway', gatewayClasses, [sources[0]]);
    compile('compile-handler', handlerClasses, [sources[1]]);
    compile('compile-probe', probeClasses, [path.join(workspace, 'scripts/m02-gateway-denial-probe.java')]);
    const overlay = (phase, base, target, pairs) => JSON.parse(run(phase, java,
      ['-Xmx384m', '-XX:ActiveProcessorCount=2', '-cp', helperClasses,
        'PrepareRuntimeArchiveOverlay', 'overlay', base, target, ...pairs]));
    const cloudCandidate = path.join(output, 'cloud-core.combined.private.jar');
    const cloudAudit = overlay('overlay-cloud', cloudFile, cloudCandidate, [
      `${gatewayClass}=${path.join(gatewayClasses, gatewayClass)}`,
      `${handlerClass}=${path.join(handlerClasses, handlerClass)}`,
    ]);
    assert.deepEqual(cloudAudit.entries.filter(row => row.changed).map(row => row.entry).sort(),
      [gatewayClass, handlerClass].sort());
    assert.ok(cloudAudit.entries.every(row => !row.added));
    const providerCandidate = path.join(output, 'ibizservicerunner-provider.candidate.private.jar');
    const providerAudit = overlay('overlay-provider', provider, providerCandidate,
      [`${moduleEntry}=${cloudCandidate}`]);
    assert.deepEqual(providerAudit.entries.filter(row => row.changed).map(row => row.entry), [moduleEntry]);
    assert.ok(providerAudit.entries.every(row => !row.added));
    const executeProbe = (phase, prefix) => {
      const stdout = run(phase, java, ['-Xmx256m', '-XX:ActiveProcessorCount=2',
        '-Djava.net.preferIPv4Stack=true', '-cp',
        [...prefix, probeClasses, classpath].join(path.delimiter), 'M02GatewayDenialProbe']);
      const rows = stdout.split('\n').filter(row => row.startsWith('M02_GATEWAY_JSON='));
      assert.equal(rows.length, 1);
      return JSON.parse(rows[0].slice('M02_GATEWAY_JSON='.length));
    };
    const stages = {
      sealed: executeProbe('probe-sealed', []),
      gatewayOnly: executeProbe('probe-gateway-only', [gatewayClasses]),
      combined: executeProbe('probe-combined', [cloudCandidate]),
    };
    report.validation = validateM02GatewayProbeStages(stages);
    report.stages = stages;
    const origin = value => path.resolve(fileURLToPath(value));
    assert.equal(origin(stages.sealed.gatewayOrigin), cloudFile);
    assert.equal(origin(stages.sealed.handlerOrigin), cloudFile);
    assert.equal(origin(stages.gatewayOnly.gatewayOrigin), gatewayClasses);
    assert.equal(origin(stages.gatewayOnly.handlerOrigin), cloudFile);
    assert.equal(origin(stages.combined.gatewayOrigin), cloudCandidate);
    assert.equal(origin(stages.combined.handlerOrigin), cloudCandidate);
    report.candidate = binding(providerCandidate);
    report.cloudCandidate = binding(cloudCandidate);
    report.classBindings = [
      binding(path.join(gatewayClasses, gatewayClass)),
      binding(path.join(handlerClasses, handlerClass)),
    ];
    report.archiveAudits = { cloud: cloudAudit, provider: providerAudit };
    report.dependencies = dependencies;
    report.toolchain = basis.toolchain;
    const rollbackProvider = path.join(output, 'ibizservicerunner-provider.rollback.private.jar');
    fs.copyFileSync(provider, rollbackProvider, fs.constants.COPYFILE_EXCL);
    fs.chmodSync(rollbackProvider, 0o600);
    assert.equal(hash(read(rollbackProvider)), providerHash);
    report.rollback = { currentProvider: binding(provider), retainedProvider: binding(rollbackProvider),
      mountedDestination: '/ibizservicerunner-provider.jar',
      recoverableDiskBytes: true, loadedJvmRecoveryProven: false, executable: false,
      replacementAllowedByThisRunner: false,
      reviewBeforeUse: ['Review complete existing runtime model/config startup side effects.',
        'Establish independent database recovery input before any shared JVM restart.',
        'After approved exact replacement, verify mounted provider hash and normal account 403.',
        'Restore exact baseline provider and verify the agreed startup/readback if rollout fails.'] };
    for (const row of report.inputs.concat(report.dependencies, report.toolchain)) {
      assert.equal(hash(read(path.join(workspace, row.path))), row.sha256);
    }
    assert.equal(hash(read(provider)), providerHash);
    report.status = 'PASS_PRIVATE_COMBINED_CANDIDATE_NOT_LOADED';
  } catch (error) {
    report.failure = { name: error.name, message: error.message };
    throw error;
  } finally {
    report.finishedAt = new Date().toISOString();
    write('report.private.json', encode(report));
  }
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === filename) {
  assert.equal(process.argv.length, 3);
  const report = await prepareM02GatewayDenialCandidate(process.argv[2]);
  console.log(JSON.stringify({ status: report.status, candidate: report.candidate,
    validation: report.validation, deployed: report.deployed }));
}
