#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import {
  compactDocumentationFile, documentationPending, prepareApiDocumentationInstall, mutateApiDocumentation,
} from './deploy-existing-api-documentation-release.mjs';
import { createLanguageDeploymentIo, languagePending } from './deploy-existing-plm-language-runtime.mjs';
import { acquireNotificationDeploymentLock } from './deploy-existing-plm-notification-style.mjs';
import {
  ideaRuntimeAssetPaths, loadIdeaCreateRuntimeCandidate,
} from './prepare-plm-idea-create-runtime-release.mjs';
import { apiDocumentationRuntimeWitness } from './prepare-existing-api-documentation-release.mjs';
import { runtimeContainerId } from './deploy-existing-plm-vue3-util-runtime.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = path.join(workspace, '.artifacts');
const hostRoot = path.join(workspace, 'plm-web/dist');
const scopes = ['host', 'container'];
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
export const approvedIdeaRuntimeRelease = Object.freeze({
  manifestSha256: 'b4581bafc425f35c367ae7c007cfaa949cfbe3a99121bfcb8205ddaf7a631b2d',
  files: [
    ['static/js/model/entities/idea-legacy.js', 'a04a9bd42f6ed82ecf879a2ffcb7374253d207a5d02fa1245da6827a42f93a02'],
    ['extras/js/@ibiz-template/vue3-util/index.system.min.js', 'de4c3af732930417026bc2291ae9d92436acfbdc0f71aa63132fa7ddf41c38bc'],
    ['extras/js/@ibiz-template/runtime/lifecycle-529c247dced450f2/index.system.min.js', '529c247dced450f20772ca70ac7320ab4201c999af4eb85c40da9f873258c009'],
  ],
});
const toolPaths = [
  'scripts/deploy-existing-plm-idea-create-runtime.mjs',
  'scripts/tests/deploy-existing-plm-idea-create-runtime.test.mjs',
  'scripts/prepare-plm-idea-create-runtime-release.mjs',
  'scripts/deploy-existing-api-documentation-release.mjs',
  'scripts/deploy-existing-plm-language-runtime.mjs',
  'scripts/deploy-existing-plm-notification-style.mjs',
];
const seal = () => toolPaths.map(relative => ({ path: relative, sha256: hash(fs.readFileSync(path.join(workspace, relative))) }));
const contract = 'plm-idea-create-three-asset-deployment-v1';

function privateRead(filename) {
  assert.equal(fs.realpathSync(filename), filename);
  const fd = fs.openSync(filename, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const stat = fs.fstatSync(fd);
    assert.ok(stat.isFile() && stat.nlink === 1 && stat.uid === process.geteuid() && (stat.mode & 0o077) === 0);
    return fs.readFileSync(fd);
  } finally { fs.closeSync(fd); }
}

function safe(relative) {
  assert.ok(relative && !path.isAbsolute(relative) && !/[\0\\\r\n]/.test(relative));
  assert.ok(relative.split('/').every(part => part && !['.', '..'].includes(part)));
}

function journalAt(directory) {
  directory = path.resolve(workspace, directory);
  assert.equal(path.dirname(directory), artifacts);
  assert.match(path.basename(directory), /^plm-idea-create-runtime-install-(?:prepare|apply|rollback)-[a-z0-9-]+$/);
  for (let parent = artifacts; ; parent = path.dirname(parent)) {
    const stat = fs.lstatSync(parent);
    assert.ok(stat.isDirectory() && !stat.isSymbolicLink());
    if (parent === path.dirname(parent)) break;
  }
  fs.mkdirSync(directory, { mode: 0o700 });
  let sequence = 0;
  const bytes = (relative, value) => {
    safe(relative);
    const file = path.join(directory, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const fd = fs.openSync(file, 'wx', 0o600);
    try { fs.writeFileSync(fd, value); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    const parent = fs.openSync(path.dirname(file), fs.constants.O_RDONLY | fs.constants.O_DIRECTORY);
    try { fs.fsyncSync(parent); } finally { fs.closeSync(parent); }
  };
  return { directory, bytes, fixed: (relative, value) => bytes(relative, json(value)),
    event(stage, value) {
      bytes(`event-${String(++sequence).padStart(5, '0')}-${stage}.private.json`,
        json({ stage, ...value, at: new Date().toISOString() }));
    } };
}

export function assertIdeaRuntimeCandidateIdentity(sealed, production = false) {
  assert.equal(sealed.manifest.contract, 'plm-idea-create-root-fix-three-asset-v1');
  assert.equal(sealed.manifest.status, 'PREPARED-NOT-PUBLISHED');
  assert.deepEqual(sealed.manifest.files.map(row => row.path), ideaRuntimeAssetPaths);
  assert.equal(sealed.payload.size, 3);
  for (const row of sealed.manifest.files) {
    const bytes = sealed.payload.get(row.path);
    assert.ok(Buffer.isBuffer(bytes));
    assert.equal(hash(bytes), row.sha256); assert.equal(bytes.length, row.bytes);
  }
  if (production) {
    assert.equal(sealed.sha256, approvedIdeaRuntimeRelease.manifestSha256);
    assert.deepEqual(sealed.manifest.files.map(row => [row.path, row.sha256]), approvedIdeaRuntimeRelease.files);
  }
}

export function loadApprovedIdeaRuntimeRelease(directory, expectedSha256) {
  assert.equal(expectedSha256, approvedIdeaRuntimeRelease.manifestSha256, 'A different release requires a separate code review');
  const loaded = loadIdeaCreateRuntimeCandidate(directory, expectedSha256);
  const sealed = { ...loaded, sha256: expectedSha256, verifySources() {
    loaded.verifySources();
    assert.equal(hash(privateRead(path.join(loaded.directory, 'candidate.private.json'))), expectedSha256);
    for (const row of loaded.manifest.files) {
      const bytes = privateRead(path.join(loaded.directory, 'payload', row.path));
      assert.equal(hash(bytes), row.sha256); assert.equal(bytes.length, row.bytes);
    }
  } };
  assertIdeaRuntimeCandidateIdentity(sealed, true);
  return sealed;
}

function engineSealed(sealed) {
  assertIdeaRuntimeCandidateIdentity(sealed);
  return {
    directory: sealed.directory, sha256: sealed.sha256, payload: sealed.payload, original: sealed.original,
    release: { runtime: sealed.manifest.runtime, prefix: '/ibizplm-plmweb/',
      delta: Object.fromEntries(scopes.map(scope => [scope, sealed.manifest.files.map(row => ({
        path: row.path, candidate: { sha256: row.sha256, bytes: row.bytes },
        previous: sealed.manifest.targets[scope][row.path],
      }))])) },
    verify() {
      assertIdeaRuntimeCandidateIdentity(sealed);
      sealed.verifySources();
    },
  };
}

export function ideaRuntimePhysicalPending(relative, epoch, restoring = false) {
  assert.ok(ideaRuntimeAssetPaths.includes(relative));
  return languagePending(relative, epoch, restoring);
}

export function translateIdeaRuntimePath(relative, epoch) {
  for (const target of ideaRuntimeAssetPaths) {
    if (relative === target) return relative;
    for (const restoring of [false, true]) if (relative === documentationPending(target, epoch, restoring)) {
      return ideaRuntimePhysicalPending(target, epoch, restoring);
    }
  }
  assert.fail('Only the three reviewed targets and their exact epoch pending files are allowed');
}

function engineJournal(journal, epoch) {
  return {
    bytes(relative, bytes) { journal.bytes(`engine/${relative}`, bytes); },
    fixed(relative, value) { journal.fixed(`engine/${relative}`, value); },
    event(stage, value) {
      let physicalPending;
      if (value.pending) {
        const relative = value.path;
        assert.ok(ideaRuntimeAssetPaths.includes(relative));
        const restoring = value.pending === documentationPending(relative, epoch, true);
        assert.equal(value.pending, documentationPending(relative, epoch, restoring));
        physicalPending = ideaRuntimePhysicalPending(relative, epoch, restoring);
      }
      journal.event(stage, { ...value, ...(physicalPending ? { physicalPending } : {}) });
    },
  };
}

export async function prepareIdeaRuntimeDeployment({ sealed, io, journal, lock, epoch = randomUUID() }) {
  const adapter = engineSealed(sealed);
  const enginePlan = await prepareApiDocumentationInstall({ sealed: adapter, io,
    journal: engineJournal(journal, epoch), lock, epoch });
  const toolSeal = seal();
  for (const item of toolSeal) journal.bytes(`source-seal/${item.path}`, fs.readFileSync(path.join(workspace, item.path)));
  const plan = { contract, status: 'PREPARED-NOT-APPLIED', epoch,
    candidate: sealed.directory, candidateSha256: sealed.sha256,
    enginePlan, enginePlanSha256: hash(json(enginePlan)), toolSeal,
    pendingAliases: ideaRuntimeAssetPaths.flatMap(relative => [false, true].map(restoring => ({
      logical: documentationPending(relative, epoch, restoring),
      physical: ideaRuntimePhysicalPending(relative, epoch, restoring),
    }))),
    trustedExclusiveWriterWindowRequired: true, filesystemCompareAndSwapClaimed: false,
    emptyCreatedParentDirectoriesRetained: true, directoryInvarianceClaimed: false,
    preserveIndexesAndImportMaps: true, rootIndexChanged: false, importMapChanged: false,
    startupInputEquivalence: false, wholeReleaseAccepted: false,
    functionalAcceptance: false, preparedAt: new Date().toISOString() };
  journal.fixed('prepared.private.json', plan);
  return plan;
}

export async function mutateIdeaRuntimeDeployment({
  plan, sealed, io, journal, lock, expectedPlanSha256, trustedExclusiveWriterWindow,
  rollback = false, appliedReport, expectedApplySha256, originalBytes,
}) {
  const report = { contract: rollback ? 'plm-idea-create-three-asset-rollback-v1' : 'plm-idea-create-three-asset-apply-v1',
    status: 'REFUSED-BEFORE-MUTATION', epoch: plan?.epoch, planSha256: expectedPlanSha256,
    candidateSha256: sealed.sha256, functionalAcceptance: false, filesystemCompareAndSwapClaimed: false,
    emptyCreatedParentDirectoriesRetained: true, directoryInvarianceClaimed: false,
    startupInputEquivalence: false, wholeReleaseAccepted: false };
  try {
    assert.equal(plan.contract, contract);
    assert.equal(plan.status, 'PREPARED-NOT-APPLIED');
    assert.equal(hash(json(plan)), expectedPlanSha256);
    assert.equal(plan.candidateSha256, sealed.sha256);
    assert.equal(plan.candidate, sealed.directory);
    assert.equal(hash(json(plan.enginePlan)), plan.enginePlanSha256);
    assert.deepEqual(seal(), plan.toolSeal, 'Executor or audited helper source drift');
    assert.deepEqual(plan.pendingAliases, ideaRuntimeAssetPaths.flatMap(relative => [false, true].map(restoring => ({
      logical: documentationPending(relative, plan.epoch, restoring),
      physical: ideaRuntimePhysicalPending(relative, plan.epoch, restoring),
    }))));
    if (rollback) {
      assert.equal(hash(json(appliedReport)), expectedApplySha256);
      assert.equal(appliedReport.contract, 'plm-idea-create-three-asset-apply-v1');
      assert.equal(appliedReport.status, 'APPLIED-THREE-ASSET-ROOT-FIX-NATIVE-ACCEPTANCE-PENDING');
      assert.equal(appliedReport.planSha256, expectedPlanSha256);
      assert.equal(appliedReport.candidateSha256, sealed.sha256);
    }
    report.engine = await mutateApiDocumentation({
      plan: plan.enginePlan, sealed: engineSealed(sealed), io,
      journal: engineJournal(journal, plan.epoch), lock, expectedPlanSha256: plan.enginePlanSha256,
      trustedExclusiveWriterWindow, originalBytes, rollback,
      appliedReport: rollback ? appliedReport.engine : undefined,
      expectedApplySha256: rollback ? hash(json(appliedReport.engine)) : undefined,
    });
    report.status = ({
      'APPLIED-STATIC-DOCUMENTATION-NATIVE-ACCEPTANCE-PENDING': 'APPLIED-THREE-ASSET-ROOT-FIX-NATIVE-ACCEPTANCE-PENDING',
      'ROLLED-BACK-EXACT-DOCUMENTATION': 'ROLLED-BACK-EXACT-THREE-ASSET-ROOT-FIX',
    })[report.engine.status] ?? report.engine.status;
    if (report.engine.transportErrors.length && [
      'APPLIED-THREE-ASSET-ROOT-FIX-NATIVE-ACCEPTANCE-PENDING', 'ROLLED-BACK-EXACT-THREE-ASSET-ROOT-FIX',
    ].includes(report.status)) {
      report.status = 'FAILED-TRANSPORT-WITH-VERIFIED-FINAL-STATE';
      report.finalStateVerified = true;
      report.error = 'Verified final bytes do not erase a recorded transport failure';
    }
  } catch (error) { report.error = error.message; }
  journal.fixed('report.private.json', report);
  return report;
}

function docker(args) {
  return Buffer.from(execFileSync('docker', args, { timeout: 120000, maxBuffer: 64 * 1024 * 1024 }));
}

function directoryMetadata(stat) {
  return { uid: String(stat.uid), gid: String(stat.gid), mode: (stat.mode & 0o7777).toString(8),
    dev: String(stat.dev), ino: String(stat.ino) };
}

export function createIdeaRuntimeActualIo(sealed, epoch) {
  assertIdeaRuntimeCandidateIdentity(sealed, true);
  const manifest = sealed.manifest;
  const audited = createLanguageDeploymentIo({ files: manifest.files,
    manifest: { contract: manifest.contract, activeOriginalEntries: manifest.preservedEntries.container.entries } });
  const translate = relative => translateIdeaRuntimePath(relative, epoch);
  const observe = async () => {
    const actual = apiDocumentationRuntimeWitness(JSON.parse(docker(['inspect', runtimeContainerId]))[0]);
    for (const scope of scopes) for (const [relative, expected] of [
      ['index.html', manifest.preservedEntries[scope].index],
      [manifest.preservedEntries[scope].entries.importMap, manifest.preservedEntries[scope].importMap],
    ]) {
      const bytes = scope === 'host' ? fs.readFileSync(path.join(hostRoot, relative))
        : docker(['exec', runtimeContainerId, 'cat', `/dist/${relative}`]);
      assert.equal(hash(bytes), expected.sha256, 'A preserved index or import map changed');
    }
    return actual;
  };
  const excluded = new Set(ideaRuntimeAssetPaths);
  const expectedPreserved = {
    hostDist: manifest.preserved.host.entries.filter(row => !excluded.has(row.path))
      .map(({ path, sha256 }) => ({ path, sha256 })).sort((a, b) => a.path.localeCompare(b.path)),
    containerDist: manifest.preserved.container.entries.filter(row => !excluded.has(row.path)),
  };
  return {
    read: (scope, relative) => audited.read(scope, translate(relative)),
    observe,
    async rootMetadata() {
      const host = fs.lstatSync(hostRoot);
      assert.ok(host.isDirectory() && !host.isSymbolicLink());
      const fields = docker(['exec', runtimeContainerId, 'stat', '-c', '%u %g %a %d %i', '/dist'])
        .toString().trim().split(' ');
      assert.equal(fields.length, 5);
      return { host: directoryMetadata(host),
        container: Object.fromEntries(['uid', 'gid', 'mode', 'dev', 'ino'].map((name, i) => [name, fields[i]])) };
    },
    // Audited staging owns parent creation; empty parents are deliberately retained.
    async ensureParents() { return []; },
    async preserve() {
      const current = await audited.preserve(epoch);
      for (const name of ['hostDist', 'containerDist']) {
        assert.deepEqual(current[name].inventory, expectedPreserved[name], `Unplanned ${name} byte drift`);
      }
      return current;
    },
    stage: (scope, relative, bytes, desired) => audited.stage(scope, translate(relative), bytes, desired),
    publish: (scope, pending, relative, before, staged) =>
      audited.publish(scope, translate(pending), translate(relative), before, staged),
    remove: (scope, relative, expected) => audited.remove(scope, translate(relative), expected),
    async removeEmptyDirectory() { assert.fail('Directory removal is outside this release'); },
    http: relative => audited.http(translate(relative)),
  };
}

export async function main(argv = process.argv.slice(2)) {
  const { values } = parseArgs({ args: argv, options: {
    prepare: { type: 'boolean' }, apply: { type: 'boolean' }, rollback: { type: 'boolean' },
    candidate: { type: 'string' }, 'candidate-sha256': { type: 'string' },
    plan: { type: 'string' }, 'plan-sha256': { type: 'string' },
    'apply-receipt': { type: 'string' }, 'apply-receipt-sha256': { type: 'string' },
    output: { type: 'string' }, 'trusted-exclusive-writer-window': { type: 'boolean' },
  }, strict: true });
  assert.equal([values.prepare, values.apply, values.rollback].filter(Boolean).length, 1);
  const journal = journalAt(values.output), lock = acquireNotificationDeploymentLock();
  try {
    let plan, preparedDirectory, expectedPlanSha256;
    if (!values.prepare) {
      const planPath = path.resolve(workspace, values.plan);
      assert.equal(path.basename(planPath), 'prepared.private.json');
      preparedDirectory = path.dirname(planPath);
      assert.equal(path.dirname(preparedDirectory), artifacts);
      const bytes = privateRead(planPath);
      assert.equal(hash(bytes), values['plan-sha256']);
      plan = JSON.parse(bytes); expectedPlanSha256 = hash(bytes);
    }
    const sealed = loadApprovedIdeaRuntimeRelease(values.prepare ? path.resolve(workspace, values.candidate) : plan.candidate,
      values.prepare ? values['candidate-sha256'] : plan.candidateSha256);
    const epoch = plan?.epoch ?? randomUUID(), io = createIdeaRuntimeActualIo(sealed, epoch);
    if (values.prepare) {
      plan = await prepareIdeaRuntimeDeployment({ sealed, io, journal, lock, epoch });
      console.log(JSON.stringify({ status: plan.status, epoch, planSha256: hash(json(plan)),
        output: journal.directory, sharedOutputChanged: false }));
    } else {
      const applied = values.rollback ? privateRead(path.resolve(workspace, values['apply-receipt'])) : null;
      if (applied) assert.equal(hash(applied), values['apply-receipt-sha256']);
      const report = await mutateIdeaRuntimeDeployment({ plan, sealed, io, journal, lock, expectedPlanSha256,
        trustedExclusiveWriterWindow: values['trusted-exclusive-writer-window'] === true,
        rollback: values.rollback === true, appliedReport: applied ? JSON.parse(applied) : undefined,
        expectedApplySha256: values['apply-receipt-sha256'],
        originalBytes(scope, relative) {
          const bytes = privateRead(path.join(preparedDirectory, 'engine/original', scope, relative));
          const expected = plan.enginePlan.targets[scope].find(row => row.path === relative).before;
          assert.equal(bytes.length, expected.bytes); assert.equal(hash(bytes), expected.sha256);
          return bytes;
        } });
      console.log(JSON.stringify({ status: report.status, output: journal.directory,
        writes: report.engine?.ledger.filter(row => row.installed).length ?? 0 }));
      if (!['APPLIED-THREE-ASSET-ROOT-FIX-NATIVE-ACCEPTANCE-PENDING', 'ROLLED-BACK-EXACT-THREE-ASSET-ROOT-FIX'].includes(report.status)) {
        process.exitCode = 1;
      }
    }
  } finally { lock.release(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
