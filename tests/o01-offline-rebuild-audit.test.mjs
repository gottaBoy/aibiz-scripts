import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import {
  auditOfflineRebuild,
  COMPONENTS,
  DEFAULT_PATHS,
  publicSummary,
} from '../o01-offline-rebuild-audit.mjs';

const image = n => `sha256:${String(n).repeat(64).slice(0, 64)}`;

function fixture(t, complete = false) {
  const workspace = mkdtempSync(join(tmpdir(), 'o01-offline-rebuild-'));
  const paths = Object.fromEntries(Object.keys(DEFAULT_PATHS).map(key => [key, `${key}.json`]));
  const write = (path, value) => {
    fs.mkdirSync(join(workspace, path, '..'), { recursive: true });
    fs.writeFileSync(join(workspace, path), `${JSON.stringify(value, null, 2)}\n`);
  };
  const source = {
    contract: 'existing-delivery-closure-readonly-audit-v1',
    ledger: { recursiveDependencyClosure: complete },
    components: COMPONENTS.map(component => ({
      component,
      source: {
        status: 'observed',
        value: {
          repository: component,
          sourcePath: component,
          revision: 'a'.repeat(40),
          tree: 'b'.repeat(40),
          dirty: false,
          inventoryComplete: true,
          files: 2,
          bytes: 20,
          inputFingerprint: 'c'.repeat(64),
        },
      },
    })),
  };
  const stages = Object.fromEntries(['source', 'build', 'image', 'mount', 'http'].map(stage => [
    stage, { status: 'proved', reason: null },
  ]));
  const build = {
    contract: 'd02-current-byte-binding-audit-v1',
    components: COMPONENTS.map(component => ({ component, stages })),
  };
  const services = Object.fromEntries(COMPONENTS.map((component, index) => [
    component, { image: image(index + 1) },
  ]));
  write(paths.sourceReceipt, source);
  write(paths.buildReceipt, build);
  write(paths.imageLock, complete
    ? { contract: 'o01-image-lock-v1', offlineBuildProvenance: true, services }
    : { services });
  write(paths.imageRetention, complete
    ? {
      contract: 'aibiz-reviewed-image-retention-v1', date: '2026-11-30',
      acceptedRelease: false, offlineRebuildVerified: true,
      images: Object.values(services).map(value => ({ imageId: value.image })),
    }
    : {
      contract: 'aibiz-reviewed-image-retention-v1', date: '2026-11-13',
      acceptedRelease: false, images: Object.values(services).map(value => ({ imageId: value.image })),
    });
  if (complete) {
    write(paths.cleanHostReceipt, {
      contract: 'o01-clean-host-v1', disposable: true, noPreinstalledDependencies: true,
      networkDisabled: true, destroyedAfterEvidence: true,
    });
    write(paths.toolchainReceipt, {
      contract: 'o01-toolchain-v1', pinned: true, offline: true,
      recursiveSourceClosure: true, allComponentsCovered: true, coreOnlyCompilation: false,
    });
    write(paths.dependencyReceipt, {
      contract: 'o01-dependency-closure-v1', recursiveSourceClosure: true,
      offlineBundle: true, allComponentsCovered: true, licensesBound: true,
      cacheOnly: false, prebuiltOnly: false,
    });
    write(paths.offlineReplayReceipt, {
      contract: 'o01-offline-replay-v1', networkDenied: true, allComponentsBuilt: true,
      startupReady: true, servedBytesBound: true, smokePassed: true,
    });
  }
  t.after(() => fs.rmSync(workspace, { recursive: true, force: true }));
  return { workspace, paths };
}

test('current receipts remain a blocked O01 gate and retain shortcut distinctions', () => {
  const report = auditOfflineRebuild();
  assert.equal(report.contract, 'o01-offline-rebuild-audit-v1');
  assert.equal(report.components.length, 12);
  assert.equal(report.gates.O01.status, 'blocked');
  assert.equal(report.gates.O01.acceptedRelease, false);
  assert.equal(report.gates.dependencies.status, 'contradictory');
  assert.equal(report.gates.images.status, 'contradictory');
  assert.equal(report.gates.cleanHost.status, 'missing');
  assert.equal(report.cacheDependenciesAccepted, false);
  assert.equal(report.coreOnlyCompilationAccepted, false);
  assert.equal(report.historicalImageLockAccepted, false);
  assert.equal(report.dockerMutations, false);
  assert.equal(report.dependencyDownloads, false);
});

test('a complete fixture requires every clean-host, recursive, image and replay authority', t => {
  const f = fixture(t, true);
  const report = auditOfflineRebuild({ workspace: f.workspace, paths: f.paths });
  assert.equal(report.fullOfflineReconstruction, true);
  assert.equal(report.gates.O01.status, 'proved');
  assert.equal(report.gates.components.status, 'proved');
  assert.equal(report.gates.components.observed, 12);
});

test('three core compilation and cache-only dependency receipts cannot close the gate', t => {
  const f = fixture(t, true);
  const dependency = JSON.parse(fs.readFileSync(join(f.workspace, f.paths.dependencyReceipt)));
  dependency.cacheOnly = true;
  fs.writeFileSync(join(f.workspace, f.paths.dependencyReceipt), `${JSON.stringify(dependency)}\n`);
  const toolchain = JSON.parse(fs.readFileSync(join(f.workspace, f.paths.toolchainReceipt)));
  toolchain.recursiveSourceClosure = false;
  toolchain.coreOnlyCompilation = true;
  fs.writeFileSync(join(f.workspace, f.paths.toolchainReceipt), `${JSON.stringify(toolchain)}\n`);
  const report = auditOfflineRebuild({ workspace: f.workspace, paths: f.paths });
  assert.equal(report.gates.dependencies.status, 'contradictory');
  assert.equal(report.gates.toolchain.status, 'contradictory');
  assert.equal(report.gates.O01.status, 'blocked');
});

test('missing authorities fail closed and summary omits private receipt values', t => {
  const f = fixture(t);
  fs.rmSync(join(f.workspace, f.paths.buildReceipt));
  const report = auditOfflineRebuild({ workspace: f.workspace, paths: f.paths });
  const summary = publicSummary(report);
  assert.equal(summary.gates.O01.status, 'blocked');
  assert.equal(summary.authorities.build.status, 'missing');
  assert.equal(JSON.stringify(summary).includes('password'), false);
});

test('audit is deterministic apart from generatedAt', t => {
  const f = fixture(t);
  const first = auditOfflineRebuild({ workspace: f.workspace, paths: f.paths });
  const second = auditOfflineRebuild({ workspace: f.workspace, paths: f.paths });
  const strip = value => JSON.parse(JSON.stringify(value, (key, current) =>
    key === 'generatedAt' ? undefined : current));
  assert.deepEqual(strip(first), strip(second));
});
