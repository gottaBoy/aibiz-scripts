import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { basename, dirname, posix } from 'node:path';

const hash = data => createHash('sha256').update(data).digest('hex');
const encode = value => JSON.stringify(value);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (value, key) => Object.hasOwn(value, key);
const scopes = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
const packageName = value => typeof value === 'string'
  && /^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/.test(value)
  && value.split('/').every(part => !['.', '..', 'node_modules'].includes(part));
const exactVersion = value => {
  if (typeof value !== 'string') return false;
  const match = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(value);
  return Boolean(match && (!match[1] || match[1].split('.')
    .every(part => !/^\d+$/.test(part) || part === '0' || !part.startsWith('0'))));
};
const lockPath = value => value === '' || (typeof value === 'string'
  && value.split('/node_modules/').every((part, index) =>
    packageName(index === 0 ? part.slice('node_modules/'.length) : part))
  && value.startsWith('node_modules/'));

// JSON.parse validates syntax; the token walk additionally rejects duplicate keys
// (including escaped spellings) before a last-key-wins parse can hide evidence.
export function parseUnambiguousJson(data) {
  assert.ok(data.length <= 16 * 1024 ** 2, 'Structured input exceeds audit budget');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(data);
  const value = JSON.parse(text);
  const tokens = text.match(/"(?:[^"\\]|\\.)*"|[{}\[\]:,]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/g) ?? [];
  let offset = 0;
  const walk = depth => {
    assert.ok(depth <= 128, 'Structured input nesting exceeds audit budget');
    const token = tokens[offset++];
    if (token === '{') {
      const keys = new Set();
      while (tokens[offset] !== '}') {
        const key = JSON.parse(tokens[offset++]);
        assert.ok(!keys.has(key), 'Ambiguous duplicate JSON key');
        keys.add(key);
        assert.equal(tokens[offset++], ':');
        walk(depth + 1);
        if (tokens[offset] !== ',') break;
        offset += 1;
      }
      assert.equal(tokens[offset++], '}');
    } else if (token === '[') {
      while (tokens[offset] !== ']') {
        walk(depth + 1);
        if (tokens[offset] !== ',') break;
        offset += 1;
      }
      assert.equal(tokens[offset++], ']');
    }
  };
  walk(0);
  assert.equal(offset, tokens.length);
  return value;
}

function declarations(value) {
  assert.ok(object(value), 'Package declaration must be an object');
  const edges = new Map();
  for (const scope of scopes) {
    if (!own(value, scope)) continue;
    assert.ok(object(value[scope]), 'Dependency scope must be an object');
    for (const [name, reference] of Object.entries(value[scope])) {
      assert.ok(packageName(name) && typeof reference === 'string' && reference.length > 0,
        'Invalid dependency identity/reference');
      const edge = edges.get(name) ?? { name, references: [], scopes: [] };
      edge.references.push(reference);
      edge.scopes.push(scope);
      edges.set(name, edge);
    }
  }
  return [...edges.values()].sort((left, right) => left.name.localeCompare(right.name));
}

function resolveDependency(packages, from, name) {
  // npm's nearest installed ancestor wins; multiple installed versions are not
  // ambiguous merely because both exist at different node_modules depths.
  let location = from;
  while (true) {
    const candidate = location ? `${location}/node_modules/${name}` : `node_modules/${name}`;
    if (own(packages, candidate)) return candidate;
    if (!location) return null;
    const last = location.lastIndexOf('/node_modules/');
    location = last < 0 ? '' : location.slice(0, last);
  }
}

function container(path) {
  const last = path.lastIndexOf('/node_modules/');
  return last < 0 ? '' : path.slice(0, last);
}

function provenance(record) {
  let transport = false;
  try {
    const url = new URL(record.resolved);
    transport = url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash;
  } catch { /* An absent or unsupported locator stays unproven. */ }
  const integrity = typeof record.integrity === 'string'
    && /^sha512-[A-Za-z0-9+/]{86}==$/.test(record.integrity)
    && Buffer.from(record.integrity.slice(7), 'base64').length === 64;
  return { locatorSha256: typeof record.resolved === 'string' ? hash(record.resolved) : null,
    integrity: record.integrity ?? null, httpsLocatorObserved: transport,
    sha512IntegrityDeclared: integrity, archiveBytesRevalidated: false,
    verdict: transport && integrity ? 'lock-declaration-only-source-and-archive-unproven'
      : 'missing-or-unsupported-archive-locator-or-integrity',
    exactRepositoryRevisionBound: false, fullSourceTreeBound: false,
    authenticityAccepted: false };
}

function license(record) {
  return { declared: record.license ?? null,
    verdict: typeof record.license === 'string' && record.license.trim()
      ? 'declaration-only-license-and-notice-bytes-unproven' : 'missing-or-unsupported-license-declaration',
    licenseAndNoticeBytesBound: false, legalReviewAccepted: false };
}

export function inspectPackageLockClosure(manifestBytes, lockBytes) {
  const manifest = parseUnambiguousJson(manifestBytes), lock = parseUnambiguousJson(lockBytes);
  assert.ok(object(manifest) && object(lock), 'Manifest/lock must be objects');
  assert.equal(lock.lockfileVersion, 3, 'Only npm package-lock v3 is supported');
  assert.ok(!own(lock, 'dependencies'), 'Ambiguous legacy lock graph');
  assert.ok(object(lock.packages) && own(lock.packages, ''), 'Lock root package required');
  const packages = lock.packages, paths = Object.keys(packages).sort();
  assert.ok(paths.length > 0 && paths.length <= 20000, 'Lock package count exceeds audit budget');
  for (const path of paths) {
    assert.ok(lockPath(path) && object(packages[path]), 'Unsupported lock package path/schema');
    assert.ok(!own(packages[path], 'link') && !own(packages[path], 'bundledDependencies')
      && !own(packages[path], 'bundleDependencies') && !packages[path].inBundle,
    'Links and bundled dependency schemas require independent source evidence');
    if (path) {
      assert.ok(exactVersion(packages[path].version), 'Exact lock package version required');
      const name = path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length);
      assert.ok(!own(packages[path], 'name') || packages[path].name === name,
        'Lock package identity differs from install path');
    }
  }
  assert.ok(packageName(manifest.name) && exactVersion(manifest.version),
    'Exact root package identity required');
  assert.equal(lock.name, manifest.name, 'Manifest/lock name differs');
  assert.equal(lock.version, manifest.version, 'Manifest/lock version differs');
  assert.equal(packages[''].name, manifest.name, 'Lock root name differs');
  assert.equal(packages[''].version, manifest.version, 'Lock root version differs');
  assert.deepEqual(declarations(packages['']), declarations(manifest),
    'Manifest and lock dependency declarations differ');
  assert.ok(!own(manifest, 'workspaces') && !own(manifest, 'overrides')
    && !own(manifest, 'bundledDependencies') && !own(manifest, 'bundleDependencies'),
  'Workspace, override and bundle semantics are unsupported');
  const nodes = [], edges = [], blockers = [], visited = new Set(), active = new Set();
  const block = (code, from, name = null) => blockers.push({ code, from, name });
  const visit = (path, depth) => {
    assert.ok(depth <= 256, 'Dependency depth exceeds audit budget');
    if (active.has(path)) {
      block('dependency-cycle', path);
      return;
    }
    if (visited.has(path)) return;
    visited.add(path);
    active.add(path);
    const record = packages[path];
    nodes.push({ path, name: path ? path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length) : manifest.name,
      version: record.version, license: license(record), provenance: provenance(record) });
    for (const edge of declarations(record)) {
      assert.ok(edges.length < 100000, 'Dependency edge count exceeds audit budget');
      const targets = [...new Set(edge.scopes.map(scope => resolveDependency(packages,
        scope === 'peerDependencies' ? container(path) : path, edge.name)))];
      const target = targets.find(candidate => candidate !== null) ?? null;
      const references = [...new Set(edge.references)];
      edges.push({ from: path, to: target, candidateTargets: targets, ...edge });
      if (references.length !== 1) block('ambiguous-dependency-reference', path, edge.name);
      if (!references.every(exactVersion)) block('unsupported-dependency-reference', path, edge.name);
      if (targets.length > 1) block('ambiguous-dependency-resolution', path, edge.name);
      if (targets.includes(null)) block('unresolved-dependency', path, edge.name);
      for (const candidate of targets.filter(Boolean)) {
        if (references.some(reference => exactVersion(reference) && reference !== packages[candidate].version)) {
          block('locked-version-mismatch', path, edge.name);
        }
        visit(candidate, depth + 1);
      }
    }
    active.delete(path);
  };
  visit('', 0);
  for (const path of paths) if (!visited.has(path)) block('unreachable-lock-package', path);
  return { schema: 'npm-package-lock-v3-exact-references', nodes, edges, blockers,
    graphResolved: blockers.length === 0, declaredPackages: paths.length,
    visitedPackages: nodes.length, graphFingerprint: hash(encode({ nodes, edges, blockers })),
    transitiveSourceAndLicenseClosure: false, repositoryScriptsExecuted: false };
}

export function inspectRecursiveSourceClosure(files) {
  const byPath = new Map();
  for (const file of files) {
    assert.ok(!byPath.has(file.path), 'Duplicate declaration path');
    byPath.set(file.path, file);
  }
  const graphs = [], blockers = [];
  const block = (code, path) => blockers.push({ code, inputSha256: hash(path) });
  for (const file of files) {
    const name = basename(file.path), directory = dirname(file.path);
    if (['pom.xml', 'pnpm-lock.yaml', 'yarn.lock', 'npm-shrinkwrap.json'].includes(name)) {
      block('unsupported-dependency-schema', file.path);
    }
    if (name !== 'package.json') continue;
    const lockName = posix.join(directory, 'package-lock.json');
    if (!byPath.has(lockName)) {
      block('missing-exact-lockfile', file.path);
      continue;
    }
    if (['pnpm-lock.yaml', 'yarn.lock', 'npm-shrinkwrap.json']
      .some(other => byPath.has(posix.join(directory, other)))) {
      block('ambiguous-lockfile-selection', file.path);
      continue;
    }
    try {
      const graph = inspectPackageLockClosure(file.data, byPath.get(lockName).data);
      graphs.push({ manifestSha256: hash(file.data), lockSha256: hash(byPath.get(lockName).data), ...graph });
    } catch {
      block('invalid-or-unsupported-lock-input', file.path);
    }
  }
  for (const file of files) if (basename(file.path) === 'package-lock.json'
    && !byPath.has(posix.join(dirname(file.path), 'package.json'))) block('orphan-lockfile', file.path);
  if (!graphs.length && !blockers.length) block('missing-supported-dependency-input', '');
  return { graphs, blockers,
    graphResolved: graphs.length > 0 && !blockers.length && graphs.every(graph => graph.graphResolved),
    recursiveSourceAndLicenseClosure: false, sourceAuthenticityAccepted: false,
    licenseLegalReviewAccepted: false, repositoryScriptsExecuted: false };
}

export function summarizeRecursiveSourceClosure(closure) {
  const nodes = closure.graphs.flatMap(graph => graph.nodes);
  const publicProvenance = ({ integrity, ...evidence }) => ({
    ...evidence, integrityDeclarationSha256: hash(encode(integrity)),
  });
  return { graphs: closure.graphs.length, visitedPackages: nodes.length,
    dependencyEdges: closure.graphs.reduce((sum, graph) => sum + graph.edges.length, 0),
    graphResolved: closure.graphResolved, recursiveSourceAndLicenseClosure: false,
    declaredLicenses: nodes.filter(node => typeof node.license.declared === 'string').length,
    sourceRevisionsBound: nodes.filter(node => node.provenance.exactRepositoryRevisionBound).length,
    graphFingerprints: closure.graphs.map(graph => graph.graphFingerprint),
    blockerCodes: [...new Set([...closure.blockers, ...closure.graphs.flatMap(graph => graph.blockers)]
      .map(blocker => blocker.code))].sort(),
    packageVerdicts: closure.graphs.flatMap(graph => graph.nodes.map(node => ({
      nodeSha256: hash(encode([graph.lockSha256, node.path])),
      declaredLicenseSha256: hash(encode(node.license.declared)),
      licenseVerdict: node.license.verdict, licenseAndNoticeBytesBound: false,
      legalReviewAccepted: false, provenance: publicProvenance(node.provenance),
    }))),
    verdictsFingerprint: hash(encode(nodes.map(node => ({ path: node.path,
      license: node.license, provenance: node.provenance })))) };
}

export function validateInstalledSnapshotManifest(data, entry, checkout) {
  const value = parseUnambiguousJson(data);
  assert.ok(object(value));
  assert.deepEqual(Object.keys(value).sort(), ['catalogId', 'contract', 'installedSourcePath',
    'repository', 'revision', 'tree'].sort(), 'Unsupported installed source snapshot schema');
  assert.equal(value.contract, 'k01-installed-source-snapshot-v1');
  assert.equal(value.catalogId, entry.catalogId);
  assert.equal(value.repository, entry.repository);
  assert.equal(value.revision, checkout.revision, 'Installed snapshot revision differs');
  assert.equal(value.tree, checkout.tree, 'Installed snapshot source tree differs');
  assert.equal(checkout.fullCurrentSourceBytesRevalidated, true, 'Complete current tracked source required');
  assert.equal(checkout.clean, true, 'Clean source checkout required');
  return value;
}
