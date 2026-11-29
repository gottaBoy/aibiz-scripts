#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const workspace = path.resolve(import.meta.dirname, '..');
const artifacts = path.join(workspace, '.artifacts');
const candidateRoot = path.join(artifacts, 'plm-source-fixes-provider-20261129-r3');
const candidateReportHash = '5e605b262c02be4c19bc90b1780bf5d1f26d56da1b89e05fc6edb1eeb134b06b';
const baseRoot = path.join(artifacts, 'plm-no-install-data-provider-20261129-r2');
const baseReportHash = '31b0e495ecd283c4ee745414f944d90f99618cd6d4eec812823a10ba8b140931';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const encode = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
const probes = {
  mapped: {
    path: '.artifacts/mapped-get-missing-key-20261129-r3/native-probe.private.groovy',
    sha256: '0b0c5b70a076a00142d3f651483e83e76888dd43ff4b5793492402864c0387d6',
  },
  operator: {
    path: '.artifacts/operator-scope-runtime-test-KGXbjb/probe.groovy',
    sha256: '51ce8ac343fa9bd1ee8d3e3b974d46b095cfa5c1594d82a98d8acd9cbffed0a1',
  },
  dto: {
    path: '.artifacts/owned-dto-runtime-tests-7a83145141fc/native-probe.private.groovy',
    sha256: '027d6f9c152b3f84ff3576bd17f39a8b9df7e32fbeed806e8ac449f139fa4774',
  },
  fill: {
    path: '.artifacts/owned-fill-search-conds-tests-db4a2cac68da/probe.private.groovy',
    sha256: '519127d8427d8de88965f1d08005d4d6a1d1bca499fa05ae5cfb8a863ed4aba2',
  },
  dtoInput: {
    path: '.artifacts/owned-dto-runtime-tests-7a83145141fc/probe-input.private.json',
    sha256: '9c4206b700fda4a55ff89603e9635702a7764bea3a9c5de3daa1a0b3b853099a',
  },
};

export function validatePackagedSourceFixBehavior(old, current) {
  assert.equal(old.mapped.rows.length, 21);
  assert.equal(current.mapped.rows.length, 21);
  const missing = ['missing', 'reflected-missing', 'double-reflected-missing'];
  const denied = ['denied', 'script-denied', 'denied-missing-cause', 'reflected-denied',
    'double-reflected-denied', 'reflected-script-denied'];
  for (const row of current.mapped.rows) {
    const previous = old.mapped.rows.find(item => item.id === row.id);
    assert.ok(previous);
    const status = missing.includes(row.id) ? 404 : denied.includes(row.id) ? 403 : 500;
    if (row.id === 'found') assert.deepEqual(row, previous);
    else {
      assert.equal(row.status, status, row.id);
      assert.equal(previous.status, 500, `Old negative control changed: ${row.id}`);
      assert.equal(row.code, missing.includes(row.id) ? current.mapped.invalidDataCode
        : denied.includes(row.id) ? current.mapped.accessDenyCode : current.mapped.internalCode);
      for (const field of ['sourceOwner', 'mappingOwner', 'originalCausePreserved']) {
        assert.equal(row[field], true, `${row.id}: ${field}`);
      }
    }
    assert.equal(row.inputUnchanged, true);
    assert.equal(row.argumentArrayCopied, true);
    assert.equal(row.destinationCalls, 1);
  }
  assert.deepEqual(current.mapped.controls, old.mapped.controls);
  assert.equal(old.mapped.directHandler.gateway.status, 500);
  assert.equal(current.mapped.directHandler.gateway.status, 403);
  assert.equal(current.operator.rows.length, 16);
  const same = row => JSON.stringify(row.actual) === JSON.stringify(row.expected);
  assert.ok(current.operator.rows.every(same));
  const oldCacheFailures = old.operator.rows.filter(row => !same(row)).length;
  assert.equal(oldCacheFailures, 10);
  assert.equal(current.operator.actualFrameworkCache, true);
  assert.equal(current.dto.calculation.rows.length, 4);
  for (const result of [old.dto, current.dto]) {
    assert.equal(result.mapper.ideaUnicodeRoundtrip, true);
    assert.equal(result.mapper.nestedTypedListRoundtrip, true);
    assert.equal(result.mapper.explicitNullPreserved, true);
  }
  for (const row of old.dto.calculation.rows) {
    assert.equal(row.resultIsOriginalDTO, row.followFramework);
    assert.equal(row.resultNull, !row.followFramework);
  }
  for (const row of current.dto.calculation.rows) {
    assert.equal(row.resultIsOriginalDTO, true);
    assert.equal(row.resultNull, false);
    assert.deepEqual(row.trace, ['RAWSFCODE1', 'END1']);
    const previous = old.dto.calculation.rows.find(item =>
      item.followFramework === row.followFramework && JSON.stringify(item.levels) === JSON.stringify(row.levels));
    assert.deepEqual(row.serializedFields, previous.serializedFields, 'Score semantics changed');
  }
  assert.equal(old.fill.returnsOriginalDTO, false);
  assert.equal(old.fill.resultNull, true);
  assert.equal(current.fill.returnsOriginalDTO, true);
  assert.equal(current.fill.resultNull, false);
  assert.deepEqual(current.fill.trace, ['RAWSFCODE1', 'END1']);
  for (const field of ['serializedNestedUnicodeVerified', 'explicitNullPreserved',
    'nestedTypedDtoVerified', 'actualNativeDeserializeEntity']) assert.equal(current.fill[field], true);
  return { mappedCases: 21, operatorCases: 16, oldOperatorFailures: oldCacheFailures,
    scoreCases: 4, fillCases: 1, gatewayDenialPreserved: true,
    sourceAcceptanceOnly: true, HTTPAcceptance: false, databaseAcceptance: false };
}

export function inspectPlmPackagedSourceFixes({ output }) {
  const directory = path.resolve(output);
  assert.equal(path.dirname(directory), fs.realpathSync(artifacts));
  assert.match(path.basename(directory), /^plm-packaged-source-fixes-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false);
  const previousUmask = process.umask(0o077);
  fs.mkdirSync(directory, { mode: 0o700 });
  const report = { contract: 'plm-packaged-five-fixes-native-behavior-v1', status: 'FAILED',
    startedAt: new Date().toISOString(), commands: [], inputs: [],
    HTTPExecuted: false, databaseExecuted: false, sharedRuntimeModified: false,
    actualPersistenceBoundary: false, businessAcceptance: false, deployed: false };
  const read = filename => {
    assert.equal(fs.realpathSync(filename), path.resolve(filename));
    const stat = fs.lstatSync(filename);
    assert.ok(stat.isFile() && stat.nlink === 1);
    return fs.readFileSync(filename);
  };
  const write = (relative, bytes) => {
    const filename = path.join(directory, relative);
    fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
    fs.writeFileSync(filename, bytes, { mode: 0o600, flag: 'wx' });
    return { path: relative, sha256: sha(bytes), bytes: Buffer.byteLength(bytes) };
  };
  const bound = (filename, expected) => {
    const bytes = read(filename);
    assert.equal(sha(bytes), expected);
    report.inputs.push({ file: filename, sha256: expected });
    return bytes;
  };
  try {
    const candidate = JSON.parse(bound(path.join(candidateRoot, 'report.private.json'), candidateReportHash));
    assert.equal(candidate.status, 'PREPARED-AND-PACKAGED-LOAD-VERIFIED-NOT-DEPLOYED');
    const base = JSON.parse(bound(path.join(baseRoot, 'report.private.json'), baseReportHash));
    bound(candidate.candidate.path, candidate.candidate.sha256);
    const candidateDependencies = candidate.dependencies.map(row => {
      const packaged = path.join(candidateRoot, 'second', path.basename(row.entry));
      const expected = candidate.providerAudit.entries.find(item => item.entry === row.entry).afterSha256;
      bound(packaged, expected);
      bound(row.file, row.sha256);
      return { ...row, file: packaged, sha256: expected };
    });
    const modelRoot = path.join(baseRoot, base.recovery.currentModel.root);
    const modelManifest = JSON.parse(bound(path.join(baseRoot, base.recovery.currentModel.manifest),
      base.recovery.currentModel.sha256));
    for (const row of modelManifest) bound(path.join(modelRoot, row.path), row.sha256);
    const jdk = path.join(baseRoot, base.toolchain.jdk.root);
    const jdkManifest = JSON.parse(bound(path.join(baseRoot, base.toolchain.jdk.manifest.path),
      base.toolchain.jdk.manifest.sha256));
    for (const row of jdkManifest) bound(path.join(jdk, row.path), row.sha256);
    const probeFiles = {};
    for (const [name, value] of Object.entries(probes)) {
      const snapshot = write(`probes/${name}.private.${name === 'dtoInput' ? 'json' : 'groovy'}`,
        bound(path.join(workspace, value.path), value.sha256));
      probeFiles[name] = path.join(directory, snapshot.path);
    }
    write('source/inspector.private.mjs', read(fileURLToPath(import.meta.url)));
    const java = path.join(jdk, 'bin/java');
    const execute = (mode, kind, dependencies, args) => {
      const phase = `${mode}-${kind}`;
      const command = ['-Xmx512m', '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false',
        '-cp', dependencies.map(row => row.file).join(path.delimiter),
        'groovy.ui.GroovyMain', probeFiles[kind], ...args];
      const result = spawnSync(java, command, {
        cwd: directory, encoding: 'utf8', timeout: 60000, maxBuffer: 8 * 1024 * 1024,
      });
      report.commands.push({ phase, executable: java, args: command, status: result.status, signal: result.signal,
        stdout: write(`commands/${phase}.stdout.private.log`, result.stdout ?? ''),
        stderr: write(`commands/${phase}.stderr.private.log`, result.stderr ?? '') });
      assert.equal(result.error, undefined, `${phase}: inspect private logs`);
      assert.equal(result.status, 0, `${phase}: inspect private logs`);
      return JSON.parse(result.stdout.trim().split('\n').at(-1));
    };
    report.observed = {};
    for (const [mode, dependencies] of [['old', candidate.dependencies], ['candidate', candidateDependencies]]) {
      report.observed[mode] = {
        mapped: execute(mode, 'mapped', dependencies, [modelRoot]),
        operator: execute(mode, 'operator', dependencies, [modelRoot]),
        dto: execute(mode, 'dto', dependencies, [probeFiles.dtoInput, modelRoot, mode]),
        fill: execute(mode, 'fill', dependencies, [modelRoot]),
      };
      const result = report.observed[mode];
      const nativeClasses = [
        ['net/ibizsys/central/dataentity/demap/DEMapRuntimeBase.class', result.mapped.classes.mapping.origin],
        ['net/ibizsys/central/cloud/core/service/util/ResponseExceptionHandler.class', result.mapped.classes.handler.origin],
        ['net/ibizsys/central/cloud/core/codelist/OperatorCodeListRuntime.class', result.operator.operatorOrigin],
        ['cn/ibizlab/plm/prodmgmt/idea/logic/GetCustomerScore.class', result.dto.classes.scoreLogic],
        ['cn/ibizlab/plm/base/viewthemesetting/logic/FillSearchConds.class', result.fill.classes.logic],
      ];
      for (const [entry, origin] of nativeClasses) {
        const target = candidate.compiled.find(row => row.entry === entry);
        const expected = dependencies.find(row => row.entry === target.archive);
        assert.equal(path.resolve(fileURLToPath(origin)), expected.file, 'Probe loaded an unpackaged override');
      }
    }
    report.validation = validatePackagedSourceFixBehavior(report.observed.old, report.observed.candidate);
    for (const row of report.inputs) assert.equal(sha(read(row.file)), row.sha256);
    report.candidate = candidate.candidate;
    report.inputBytesStable = true;
    report.status = 'PASS-PACKAGED-FIVE-FIXES-NATIVE-BEHAVIOR-NOT-HTTP';
    return report;
  } catch (error) {
    report.failure = { name: error.name, message: error.message, stack: error.stack };
    throw Object.assign(error, { privateReport: path.join(directory, 'report.private.json') });
  } finally {
    report.finishedAt = new Date().toISOString();
    write('report.private.json', encode(report));
    process.umask(previousUmask);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values } = parseArgs({ options: { output: { type: 'string' } }, strict: true });
    const report = inspectPlmPackagedSourceFixes({ output: values.output });
    console.log(JSON.stringify({ status: report.status, validation: report.validation,
      candidateSha256: report.candidate.sha256, deployed: false }));
  } catch {
    console.error('Packaged source-fixes inspection failed; inspect the new private report.');
    process.exitCode = 1;
  }
}
