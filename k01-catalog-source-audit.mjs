#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { PinnedDirectories, readPinnedFile } from './native-candidate-files.mjs';
import { collectPluginReferences } from './harness-plugin-audit.mjs';
import { inspectRecursiveSourceClosure, summarizeRecursiveSourceClosure,
  validateInstalledSnapshotManifest } from './k01-recursive-source-closure.mjs';

const workspaceDefault = resolve(import.meta.dirname, '..');
const inventoryPath = 'scripts/docs/MARKETPLACE-SOURCE-INVENTORY-20261103.json';
const recoveryPath = '.artifacts/k01-marketplace-source-20261126-r2/report.private.json';
const recoverySha256 = 'a58d2bfb66711dca4b8689147d73c6c098d541a46daf7ff48ed5500139360332';
const packagePath = 'scripts/records/aibiz-real-marketplace-package-20261122.json';
const hash = data => createHash('sha256').update(data).digest('hex');
const encode = value => `${JSON.stringify(value, null, 2)}\n`;
const safePath = value => typeof value === 'string' && value.length > 0
  && !/[\0\r\n\\]/.test(value) && !value.startsWith('/')
  && value.split('/').every(part => part && part !== '.' && part !== '..');
const oid = value => /^[a-f0-9]{40}$/.test(value ?? '');
const binding = (path, data) => ({ path, bytes: data.length, sha256: hash(data) });

function reader(workspace) {
  const directories = new PinnedDirectories(), inputs = new Map(), modes = new Map();
  const read = path => {
    assert.ok(safePath(path), 'Noncanonical input path');
    const absolute = join(workspace, path);
    const { data, identity } = readPinnedFile(directories,
      directories.open(dirname(absolute)), basename(absolute));
    const item = binding(path, data);
    if (inputs.has(path)) assert.deepEqual(item, inputs.get(path), 'Input changed during audit');
    const mode = identity.mode & 0o111 ? '100755' : '100644';
    if (modes.has(path)) assert.equal(mode, modes.get(path), 'Input mode changed during audit');
    inputs.set(path, item);
    modes.set(path, mode);
    return data;
  };
  return { read, inputs, modes, directories, close: () => directories.close(),
    verify: () => { for (const path of inputs.keys()) read(path); } };
}

function git(repository, args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !key.startsWith('GIT_') && key !== 'SSH_ASKPASS'));
  Object.assign(env, { GIT_OPTIONAL_LOCKS: '0', GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null', GIT_TERMINAL_PROMPT: '0', GIT_NO_REPLACE_OBJECTS: '1',
    GIT_ASKPASS: '/bin/false', SSH_ASKPASS: '/bin/false', LC_ALL: 'C' });
  return execFileSync('git', ['--no-pager', '--literal-pathspecs', '-C', repository,
    '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', ...args],
  { env, timeout: 15000, maxBuffer: 16 * 1024 ** 2, stdio: ['ignore', 'pipe', 'pipe'] });
}

function observe(run) {
  try { return { status: 'observed', ...run() }; }
  catch (error) {
    return { status: 'blocked-input', errorCode: /^[A-Z_0-9]+$/.test(error.code ?? '')
      ? error.code : 'INPUT_CONTRACT_MISMATCH' };
  }
}

export function validateCatalog(inventory, batches) {
  assert.equal(inventory.contract, 'marketplace-local-source-observations-v1');
  assert.equal(inventory.entries.length, 23);
  assert.equal(new Set(inventory.entries.map(row => row.catalogId)).size, 23, 'Duplicate catalog ID');
  assert.ok(Array.isArray(batches) && batches.length > 0, 'Catalog receipt required');
  for (const entry of inventory.entries) {
    assert.match(entry.catalogId, /^(?:BASE|EXTENSION)\.ibizmodeling\.[A-Za-z0-9_.]+$/);
    assert.ok(['0', '1', '2'].includes(entry.catalogState));
    assert.ok(safePath(entry.localPath ?? entry.expectedLocalPath));
    assert.ok((entry.localPath ?? entry.expectedLocalPath).startsWith('extensions/upstream/'));
    assert.ok(entry.gitCommit === null || oid(entry.gitCommit));
    const url = new URL(entry.repository);
    assert.ok(['https:', 'http:'].includes(url.protocol)
      && !url.username && !url.password && !url.search && !url.hash);
  }
  for (const batch of batches) {
    assert.equal(batch.status, 200);
    assert.equal(batch.total, 23);
    assert.equal(batch.items.length, 23);
    assert.equal(new Set(batch.items.map(row => row.pscoreprdfuncid)).size, 23);
    for (const entry of inventory.entries) {
      const row = batch.items.find(item => item.pscoreprdfuncid === entry.catalogId);
      assert.ok(row, 'Catalog identity missing');
      assert.equal(row.httpurltorepo, entry.repository);
      assert.equal(row.funcstate, entry.catalogState);
    }
  }
  return inventory.entries;
}

function xmlParser() {
  const require = createRequire(import.meta.url);
  const root = join(workspaceDefault,
    'ibiz-app-hub/node_modules/.pnpm/@xmldom+xmldom@0.8.11/node_modules/@xmldom/xmldom');
  assert.equal(require(join(root, 'package.json')).version, '0.8.11');
  return require(root).DOMParser;
}

export function inspectDeclarations(files) {
  const poms = [], appModels = [], manifests = [], generators = [];
  const children = (node, name) => Array.from(node.childNodes ?? []).filter(child =>
    child.nodeType === 1 && (!name || child.localName === name));
  const text = (node, name) => children(node, name)[0]?.textContent.trim() ?? null;
  const coordinate = node => Object.fromEntries(['groupId', 'artifactId', 'version', 'scope',
    'type', 'classifier', 'optional'].map(name => [name, text(node, name)]));
  const structure = node => ({ name: node.localName,
    text: children(node).length ? null : node.textContent.trim(),
    children: children(node).map(structure) });
  for (const { path, data } of files) {
    const item = binding(path, data);
    if (basename(path) === 'pom.xml') {
      const errors = [], DOMParser = xmlParser();
      const document = new DOMParser({ errorHandler: {
        warning: message => errors.push(message), error: message => errors.push(message),
        fatalError: message => errors.push(message),
      } }).parseFromString(data.toString(), 'application/xml');
      assert.ok(!errors.length && !document.doctype && document.documentElement?.localName === 'project',
        'Valid project XML without DOCTYPE required');
      const project = document.documentElement;
      const descendants = name => Array.from(document.getElementsByTagNameNS('*', name));
      const properties = children(project, 'properties')[0];
      poms.push({ ...item, parent: children(project, 'parent').map(coordinate),
        dependencies: descendants('dependency').map(node => ({ ...coordinate(node),
          context: `${node.parentNode?.parentNode?.localName}/${node.parentNode?.localName}`,
          exclusions: children(node, 'exclusions').flatMap(parent => children(parent, 'exclusion')
            .map(coordinate)) })),
        plugins: descendants('plugin').map(coordinate),
        profiles: descendants('profile').map(node => ({ id: text(node, 'id'),
          activationSha256: hash(encode(children(node, 'activation').map(structure))) })),
        platformVersion: properties ? text(properties, 'ibiz.cloud.version') : null,
        declarationSha256: hash(encode(structure(project))),
        effectiveGraphResolved: false });
    } else if (/^PSSYSAPP(?:\.[^/]+)?\.json$/.test(basename(path))) {
      const references = collectPluginReferences(JSON.parse(data));
      assert.deepEqual(references.invalidReferences, [], 'Invalid exact PF reference');
      appModels.push({ ...item, referenceCount: references.referenceCount,
        directPackages: references.packages.map(row => row.repo) });
    } else if (basename(path) === 'package.json') {
      const value = JSON.parse(data);
      manifests.push({ ...item, name: value.name ?? null, version: value.version ?? null,
        dependencyCount: ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']
          .reduce((sum, key) => sum + Object.keys(value[key] ?? {}).length, 0) });
    } else if (['.ibizproject', 'ibizmodel.yaml'].includes(basename(path))) generators.push(item);
  }
  return { poms, appModels, manifests, generators,
    directPfPackages: [...new Set(appModels.flatMap(row => row.directPackages))].sort(),
    transitiveDependencyClosure: false, transitiveLicenseClosure: false,
    generatorImplementationRebuilt: false, repositoryScriptsExecuted: false };
}

const selected = path => /(?:^|\/)(?:pom\.xml|package\.json|package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|\.ibizproject|ibizmodel\.yaml|PSSYSAPP(?:\.[^/]+)?\.json|LICENSE(?:\.[^/]+)?|NOTICE(?:\.[^/]+)?)$/i.test(path);

function inspectCurrentTrackedSource(io, sourcePath, treeBytes) {
  const records = new TextDecoder('utf-8', { fatal: true }).decode(treeBytes).split('\0').filter(Boolean);
  assert.ok(records.length > 0 && records.length <= 20000, 'Source path count exceeds audit budget');
  let total = 0;
  const entries = records.map(record => {
    const match = /^([0-7]{6}) (blob|commit) ([a-f0-9]{40}) +(\d+|-)\t(.+)$/.exec(record);
    assert.ok(match && safePath(match[5]), 'Unsupported source tree entry');
    const [, mode, type, objectId, size, path] = match;
    total += size === '-' ? 0 : Number(size);
    assert.ok(total <= 128 * 1024 ** 2, 'Source byte count exceeds audit budget');
    return { mode, type, objectId, bytes: size === '-' ? null : Number(size), path };
  });
  const observed = entries.map(entry => observe(() => {
    assert.ok(entry.type === 'blob' && ['100644', '100755'].includes(entry.mode),
      'Symlinks and submodules require independent source evidence');
    const path = `${sourcePath}/${entry.path}`, data = io.read(path);
    assert.equal(data.length, entry.bytes, 'Source size differs from revision');
    const blob = createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');
    assert.equal(blob, entry.objectId, 'Current source bytes differ from revision');
    assert.equal(io.modes.get(path), entry.mode, 'Current source mode differs from revision');
    return { ...binding(entry.path, data), mode: entry.mode };
  }));
  const matched = observed.filter(row => row.status === 'observed');
  const complete = matched.length === entries.length;
  return { trackedFiles: entries.length, trackedBytes: total, matchedTrackedFiles: matched.length,
    fullCurrentSourceBytesRevalidated: complete,
    trackedSourceFingerprint: complete ? hash(JSON.stringify(matched.map(({ status, ...row }) => row)
      .sort((left, right) => left.path.localeCompare(right.path)))) : null,
    unsupportedOrMismatchedTrackedFiles: entries.length - matched.length,
    sourceTreeEntryFingerprint: hash(treeBytes) };
}

export function auditInstalledSourceSnapshot({ workspace, entry, checkout, manifestPath, manifestSha256 }) {
  assert.match(manifestSha256 ?? '', /^[a-f0-9]{64}$/, 'Exact installed manifest digest required');
  const io = reader(workspace);
  try {
    const source = auditCheckout({ workspace, entry });
    const sourceEvidence = value => Object.fromEntries(['revision', 'tree', 'trackedSourceFingerprint',
      'fullCurrentSourceBytesRevalidated', 'clean'].map(key => [key, value[key]]));
    if (checkout) assert.deepEqual(sourceEvidence(checkout), sourceEvidence(source),
      'Source checkout evidence differs from current audit');
    const bytes = io.read(manifestPath);
    assert.equal(hash(bytes), manifestSha256, 'Installed manifest digest differs');
    const manifest = validateInstalledSnapshotManifest(bytes, entry, source);
    assert.ok(safePath(manifest.installedSourcePath), 'Canonical installed source path required');
    const sourcePath = entry.localPath ?? entry.expectedLocalPath;
    assert.ok(manifest.installedSourcePath !== sourcePath
      && !manifest.installedSourcePath.startsWith(`${sourcePath}/`)
      && !sourcePath.startsWith(`${manifest.installedSourcePath}/`),
    'Installed snapshot and source checkout must have disjoint roots');
    const root = join(workspace, manifest.installedSourcePath);
    const scan = () => {
      const entries = [];
      let total = 0, directoryCount = 0;
      const visit = (directory, depth = 0) => {
        directoryCount += 1;
        assert.ok(directoryCount <= 20000 && depth <= 128, 'Installed source directory budget exceeded');
        io.directories.verify(directory);
        const names = fs.readdirSync(directory.access).sort();
        for (const name of names) {
          assert.ok(name !== '.git', 'Git metadata is not an installed source payload');
          const absolute = join(directory.path, name);
          const info = fs.lstatSync(io.directories.entry(directory, name));
          assert.ok(!info.isSymbolicLink(), 'Installed source symlink rejected');
          if (info.isDirectory()) visit(io.directories.open(absolute), depth + 1);
          else {
            assert.ok(entries.length < 20000, 'Installed source path count exceeds audit budget');
            total += info.size;
            assert.ok(total <= 128 * 1024 ** 2, 'Installed source bytes exceed audit budget');
            const path = relative(workspace, absolute), data = io.read(path);
            entries.push({ ...binding(relative(root, absolute), data), mode: io.modes.get(path) });
          }
        }
        io.directories.verify(directory);
        assert.deepEqual(fs.readdirSync(directory.access).sort(), names, 'Installed source membership changed');
      };
      visit(io.directories.open(root));
      entries.sort((left, right) => left.path.localeCompare(right.path));
      return { files: entries.length, fingerprint: hash(JSON.stringify(entries)) };
    };
    const before = scan();
    assert.equal(before.fingerprint, source.trackedSourceFingerprint, 'Installed source differs from exact tree');
    io.verify();
    assert.deepEqual(scan(), before, 'Installed source changed during audit');
    io.verify();
    assert.deepEqual(sourceEvidence(auditCheckout({ workspace, entry })), sourceEvidence(source),
      'Source checkout changed while binding installed snapshot');
    return { contract: manifest.contract, catalogId: entry.catalogId, revision: manifest.revision,
      tree: manifest.tree, manifestSha256, installedSourceFiles: before.files,
      trackedSourceFingerprint: before.fingerprint, suppliedSourceSnapshotBound: true,
      nativeInstallationObserved: false, currentRuntimeArtifactBinding: false,
      acceptance: false };
  } finally { io.close(); }
}

export function auditCheckout({ workspace, entry }) {
  const io = reader(workspace), sourcePath = entry.localPath ?? entry.expectedLocalPath;
  const repository = join(workspace, sourcePath);
  try {
    const pin = new PinnedDirectories();
    try { pin.open(join(repository, '.git')); } finally { pin.close(); }
    assert.equal(git(repository, ['rev-parse', '--show-toplevel']).toString().trim(), repository);
    const snapshot = () => ({
      revision: git(repository, ['rev-parse', 'HEAD']).toString().trim(),
      tree: git(repository, ['rev-parse', 'HEAD^{tree}']).toString().trim(),
      statusSha256: hash(git(repository, ['status', '--porcelain=v1', '-z', '--untracked-files=all'])),
      indexSha256: fs.existsSync(join(repository, '.git/index'))
        ? hash(io.read(`${sourcePath}/.git/index`)) : null,
      configSha256: hash(io.read(`${sourcePath}/.git/config`)),
    });
    const before = snapshot();
    assert.ok(oid(before.revision) && oid(before.tree));
    const treeBytes = git(repository, ['ls-tree', '-rz', '--name-only', before.revision]);
    const names = new TextDecoder('utf-8', { fatal: true }).decode(treeBytes).split('\0').filter(Boolean);
    assert.ok(names.length > 0 && names.length <= 20000);
    assert.ok(names.every(safePath));
    const files = names.filter(selected).map(path => {
      const data = git(repository, ['show', `${before.revision}:${path}`]);
      return { path, data };
    });
    let present = 0;
    // Keep materialization observations distinct from the complete tracked-byte check below.
    for (const path of names) if (fs.existsSync(join(repository, path))) present += 1;
    const current = files.map(file => observe(() => {
      const data = io.read(`${sourcePath}/${file.path}`);
      assert.deepEqual(data, file.data, 'Selected current source differs from revision');
      return binding(file.path, data);
    }));
    const declarations = inspectDeclarations(files);
    const recursiveClosure = inspectRecursiveSourceClosure(files);
    const fullTreeBytes = git(repository, ['ls-tree', '-rz', '--long', before.revision]);
    const fullSource = inspectCurrentTrackedSource(io, sourcePath, fullTreeBytes);
    const licenses = files.filter(file => /^(?:LICENSE|NOTICE)(?:\.[^/]+)?$/i.test(file.path))
      .map(file => ({ ...binding(file.path, file.data),
        observedFirstLine: file.data.toString().split(/\r?\n/, 1)[0] === 'MIT License' ? 'MIT License' : 'other',
        legalReviewAccepted: false }));
    io.verify();
    assert.deepEqual(snapshot(), before, 'Repository changed during audit');
    assert.deepEqual(git(repository, ['ls-tree', '-rz', '--name-only', before.revision]), treeBytes);
    assert.deepEqual(git(repository, ['ls-tree', '-rz', '--long', before.revision]), fullTreeBytes);
    return { status: present === 0 ? 'git-objects-only' : 'checkout-metadata-observed',
      sourcePath, ...before, recordedRevision: entry.gitCommit,
      recordedRevisionMatches: before.revision === entry.gitCommit,
      trackedFiles: names.length, presentTrackedPaths: present,
      clean: before.statusSha256 === hash(Buffer.alloc(0)),
      selectedFiles: files.length, selectedCurrentFilesMatched: current.filter(row => row.status === 'observed').length,
      selectedInputsFingerprint: hash(encode(files.map(file => binding(file.path, file.data)))),
      ...fullSource, originAuthenticatesSource: false,
      sourceAndIndexUnchanged: true, licenses, declarations,
      recursiveClosure: summarizeRecursiveSourceClosure(recursiveClosure) };
  } finally { io.close(); }
}

export function auditRetainedRecovery({ workspace, inventory }) {
  const io = reader(workspace);
  try {
    const bytes = io.read(recoveryPath);
    assert.equal(hash(bytes), recoverySha256, 'Retained source receipt hash differs');
    const report = JSON.parse(bytes);
    assert.equal(report.contract, 'owned-marketplace-complete-git-source-export-v1');
    const sources = [report.source, report.modelLibrary].map((source, index) => {
      const entry = inventory.entries.find(row => row.catalogId === source.catalogId);
      assert.equal(source.repository, entry.repository);
      assert.ok(oid(source.revision) && oid(source.tree));
      assert.equal(source.tree, source.rebuiltTree);
      assert.equal(source.tree, source.restoredTree);
      if (entry.gitCommit !== null) assert.equal(source.revision, entry.gitCommit);
      const root = `${dirname(recoveryPath)}${index ? '/model-library' : ''}`;
      const files = source.entries.filter(row => selected(row.path)).map(row => {
        const data = io.read(`${root}/source/${row.path}`);
        assert.deepEqual(binding(row.path, data), row);
        assert.deepEqual(io.read(`${root}/restored-source/${row.path}`), data);
        return { path: row.path, data };
      });
      const license = files.find(file => file.path === source.license.path);
      assert.ok(license);
      assert.equal(hash(license.data), source.license.sha256);
      const refs = report.upstreamRefs.find(row => row.catalogId === source.catalogId);
      return { catalogId: source.catalogId, revision: source.revision, tree: source.tree,
        historicalFiles: source.files, selectedSourceAndRestoredFilesMatched: files.length,
        selectedInputsFingerprint: hash(encode(files.map(file => binding(file.path, file.data)))),
        license: { ...binding(source.license.path, license.data), observedFirstLine: 'MIT License' },
        historicalTransportAuthenticated: refs?.transportAuthenticated === true,
        historicalRefMatched: refs?.refs?.some(ref => ref === `${source.revision}\tHEAD`) ?? false,
        upstreamObservationAt: report.finishedAt, upstreamRequeriedThisAudit: false,
        fullSourceTreeRevalidatedThisAudit: false, sourceBuildExecutedThisAudit: false,
        sourceAuthenticityAccepted: false, declarations: inspectDeclarations(files) };
    });
    io.verify();
    return { receipt: binding(recoveryPath, bytes), sources, acceptance: false };
  } finally { io.close(); }
}

export function auditResourceReceipts({ workspace }) {
  const io = reader(workspace);
  try {
    const record = JSON.parse(io.read(packagePath)), official = record.officialCatalog;
    const versions = record.localDeliveries.map(delivery => {
      const bytes = io.read(delivery.receipt.path);
      assert.equal(hash(bytes), delivery.receipt.sha256);
      const report = JSON.parse(bytes);
      assert.equal(report.catalogId, official.catalogId);
      assert.equal(report.revision, official.revision);
      assert.equal(report.version, delivery.version);
      const manifestBytes = io.read(`${report.bundlePath}/manifest.json`);
      assert.equal(hash(manifestBytes), delivery.manifestSha256);
      const manifest = JSON.parse(manifestBytes);
      assert.equal(manifest.catalogId, official.catalogId);
      assert.equal(manifest.source.revision, official.revision);
      assert.equal(manifest.version, delivery.version);
      assert.equal(manifest.files.length, delivery.files);
      assert.equal(new Set(manifest.files.map(file => file.path)).size, manifest.files.length);
      const resources = manifest.files.filter(file => ['license', 'icon'].includes(file.role));
      assert.ok(resources.some(file => file.role === 'license') && resources.some(file => file.role === 'icon'));
      for (const file of resources) {
        assert.ok(safePath(file.path));
        assert.deepEqual(binding(file.path, io.read(`${report.bundlePath}/payload/${file.path}`)),
          { path: file.path, bytes: file.bytes, sha256: file.sha256 });
      }
      return { version: delivery.version, sourceRevision: manifest.source.revision,
        manifestSha256: delivery.manifestSha256, declaredFiles: manifest.files.length,
        licenseAndIconBytesRevalidated: resources.length,
        completePayloadRevalidatedThisAudit: false, nativeInstalledRevision: null,
        hostFrontendClosure: false, dependencyAndLicenseClosure: false };
    });
    io.verify();
    return { catalogId: official.catalogId, sourceRevision: official.revision, versions,
      inputs: [...io.inputs.values()], distinctCatalogs: 1, nativeInstallationObservedThisAudit: false };
  } finally { io.close(); }
}

export function deriveClosureGates(entry, checkout, recovery) {
  const missing = ['current-authoritative-source-authenticity', 'native-installed-revision-and-artifact-binding',
    'resolved-transitive-dependency-source-and-license-graph', 'exact-PF-and-host-frontend-source-build-binding'];
  if (checkout.status === 'git-objects-only') missing.push('materialized-current-source-checkout');
  if (checkout.status === 'blocked-input' && !recovery) missing.push('readable-exact-source-and-license');
  if (checkout.recordedRevisionMatches === false) missing.push('source-revision-differs-from-inventory');
  if (checkout.fullCurrentSourceBytesRevalidated !== true) missing.push('complete-current-tracked-source-tree-not-bound');
  if (checkout.recursiveClosure?.graphResolved !== true) missing.push('recursive-dependency-graph-not-resolved');
  return { catalogId: entry.catalogId, sourceAuthenticity: false, installedRevision: false,
    transitiveDependenciesAndLicenses: false, hostFrontend: false,
    accepted: false, missing };
}

export function auditK01CatalogSources({ workspace = workspaceDefault, onProgress = () => {},
  installedSnapshot } = {}) {
  workspace = resolve(workspace);
  const io = reader(workspace);
  const implementation = reader(workspaceDefault);
  try {
    for (const path of ['scripts/k01-catalog-source-audit.mjs', 'scripts/native-candidate-files.mjs',
      'scripts/harness-plugin-audit.mjs', 'scripts/k01-recursive-source-closure.mjs']) implementation.read(path);
    const inventory = JSON.parse(io.read(inventoryPath));
    const entries = validateCatalog(inventory, JSON.parse(io.read(inventory.catalogEvidence)));
    if (installedSnapshot) {
      assert.ok(entries.some(entry => entry.catalogId === installedSnapshot.catalogId),
        'Installed snapshot must select an exact catalog identity');
    }
    const recovery = observe(() => auditRetainedRecovery({ workspace, inventory }));
    const resources = observe(() => auditResourceReceipts({ workspace }));
    const host = observe(() => {
      const files = ['modelingweb/app/src/modeling-plugins/catalog.json', 'modelingweb/app/package.json'];
      const bindings = files.map(path => binding(path, io.read(path)));
      const catalog = JSON.parse(io.read(files[0]));
      assert.equal(catalog.length, 23);
      assert.equal(new Set(catalog.map(row => row.id)).size, 23);
      return { inputs: bindings, catalogEntries: catalog.length,
        productIdentitiesUnmapped: catalog.filter(row => !row.upstreamProductId).length,
        fullHostSourceOrServedBytesAudited: false, closureAccepted: false };
    });
    const catalogs = entries.map(entry => {
      onProgress(entry.catalogId);
      const checkout = observe(() => auditCheckout({ workspace, entry }));
      const recovered = recovery.sources?.find(row => row.catalogId === entry.catalogId) ?? null;
      const declarations = checkout.declarations ?? recovered?.declarations ?? null;
      const { declarations: checkoutDeclarations, ...checkoutSummary } = checkout;
      const { declarations: recoveryDeclarations, ...recoverySummary } = recovered ?? {};
      const installedSourceSnapshot = installedSnapshot?.catalogId === entry.catalogId
        ? observe(() => auditInstalledSourceSnapshot({ workspace, entry, checkout,
          manifestPath: installedSnapshot.path, manifestSha256: installedSnapshot.sha256 }))
        : { status: 'missing-input', suppliedSourceSnapshotBound: false,
          nativeInstallationObserved: false, acceptance: false };
      return { catalogId: entry.catalogId, repository: entry.repository,
        historicalCatalogState: entry.catalogState, catalogObservedAt: inventory.catalogObservedAt,
        nativeInstalledRevision: null, installedRevisionInferredFromLocalHead: false,
        checkout: checkoutSummary, retainedRecovery: recovered ? recoverySummary : null,
        installedSourceSnapshot,
        dependencyObservation: declarations ? {
          poms: declarations.poms.length, dependencies: declarations.poms.reduce((sum, row) => sum + row.dependencies.length, 0),
          profiles: declarations.poms.reduce((sum, row) => sum + row.profiles.length, 0),
          exclusions: declarations.poms.reduce((sum, row) => sum + row.dependencies.reduce((n, dep) => n + dep.exclusions.length, 0), 0),
          appVariants: declarations.appModels.length, directPfPackages: declarations.directPfPackages,
          declarationsFingerprint: hash(encode(declarations)),
          effectiveGraphResolved: false, recursiveSourceAndLicenseClosure: false,
        } : null, gates: deriveClosureGates(entry, checkout, recovered) };
    });
    io.verify();
    implementation.verify();
    return { contract: 'k01-catalog-source-readonly-audit-v1', schemaVersion: 1,
      observedAt: new Date().toISOString(), status: 'PARTIAL-K01-CLOSURE-BLOCKED',
      scope: 'current-tracked-source-bytes-and-bounded-npm-v3-graph-native-install-authenticity-and-licenses-unproven',
      implementationInputs: [...implementation.inputs.values()],
      inputs: [...io.inputs.values()], recoveryReceipt: recovery.receipt ?? recovery,
      resourceReceipts: resources, hostFrontend: host,
      summary: { catalogs: catalogs.length,
        checkoutMetadataObserved: catalogs.filter(row => row.checkout.status === 'checkout-metadata-observed').length,
        gitObjectsOnly: catalogs.filter(row => row.checkout.status === 'git-objects-only').length,
        blockedExpectedCheckouts: catalogs.filter(row => row.checkout.status === 'blocked-input').length,
        retainedRecoverySelectedBytesRevalidated: recovery.sources?.length ?? 0,
        completeCurrentTrackedSources: catalogs.filter(row => row.checkout.fullCurrentSourceBytesRevalidated).length,
        suppliedInstalledSourceSnapshotsBound: catalogs.filter(row =>
          row.installedSourceSnapshot.suppliedSourceSnapshotBound).length,
        recursiveDependencyGraphsResolved: catalogs.filter(row => row.checkout.recursiveClosure?.graphResolved).length,
        acceptedCatalogs: 0, installedRevisionsBound: 0, sourceAuthenticityAccepted: 0,
        dependencyLicenseClosures: 0, hostFrontendClosures: 0 },
      catalogs, fullK01Acceptance: false, topLevelItemsClosed: [],
      boundaries: { networkRequests: false, repositoryWrites: false, dependencyInstallation: false,
        dockerOperations: false, sharedWrites: false, historicalRefsPromotedToCurrent: false,
        sourceOrLicenseLegalApproval: false } };
  } finally { io.close(); implementation.close(); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ strict: true, allowPositionals: false,
    options: { workspace: { type: 'string' }, 'installed-snapshot': { type: 'string' },
      'installed-snapshot-sha256': { type: 'string' }, 'installed-catalog-id': { type: 'string' } } });
  const installed = ['installed-snapshot', 'installed-snapshot-sha256', 'installed-catalog-id'];
  assert.ok(installed.every(key => values[key]) || installed.every(key => !values[key]),
    'Installed snapshot path, exact digest and catalog ID are required together');
  const report = auditK01CatalogSources({ workspace: values.workspace,
    installedSnapshot: values['installed-snapshot'] ? { path: values['installed-snapshot'],
      sha256: values['installed-snapshot-sha256'], catalogId: values['installed-catalog-id'] } : undefined,
    onProgress: id => process.stderr.write(`K01 tracked-source and recursive-input audit: ${id}\n`) });
  process.stdout.write(encode(report));
  process.exitCode = report.fullK01Acceptance ? 0 : 2;
}
