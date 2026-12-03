#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { PinnedDirectories, readPinnedFile } from './native-candidate-files.mjs';
import { parseMavenPom } from './k01-maven-source-closure.mjs';
import { parseUnambiguousJson } from './k01-recursive-source-closure.mjs';

const workspaceDefault = resolve(import.meta.dirname, '..');
const hash = value => createHash('sha256').update(value).digest('hex');
const fp = value => hash(JSON.stringify(value));
const safe = value => typeof value === 'string' && value.length > 0 && !value.startsWith('/')
  && !/[\0\r\n\\:]/.test(value) && value.split('/').every(part => part && part !== '.' && part !== '..');
const inside = (path, root) => path === root || path.startsWith(`${root}/`);
const digest = value => /^[a-f0-9]{64}$/.test(value ?? '');
const gav = value => `${value.groupId}:${value.artifactId}:${value.version}`;
const same = (left, right) => gav(left) === gav(right);
function need(value, code) { if (!value) throw Object.assign(new Error(code), { auditCode: code }); }
export const EXACT_PLATFORM_TARGETS = Object.freeze([
  'ibiz-plugin-cloud', 'ibiz-plugin-redis', 'ibiz-plugin-mybatisplus-spring-boot-starter',
  'ibiz-plugin-zookeeper', 'ibiz-plugin-poi', 'ibiz-plugin-liquibase',
].map(artifactId => Object.freeze({ groupId: 'net.ibizsys.plugin', artifactId, version: '8.1.0.336' })));
const packageSnapshots = [
  'backend-source-package-20261006-02de4370-a999-4cd4-a4f2-82126b6533a0',
  'backend-source-package-20261006-a7206abb-4e1d-4eb2-8b4c-b2bc49f78a00',
  'backend-source-package-20261006-r2', 'backend-source-package-20261006-r3',
  'backend-source-package-20261006-reactor-bind-20261006',
  'backend-source-package-acceptance-20261114-r1', 'backend-source-package-acceptance-20261114-r2',
  'backend-source-package-acceptance-20261114-r3', 'backend-source-package-config-registry-20261111-r1',
  'backend-source-package-current-20261022', 'backend-source-package-current-20261022-r2',
  'backend-source-package-current-20261103-route-refresh', 'backend-source-package-current-20261107-r1',
  'backend-source-package-current-20261107-r2', 'backend-source-package-current-20261107-r3',
  'backend-source-package-current-20261107-r4', 'backend-source-package-current-20261109-r2',
  'backend-source-package-current-20261109-r3', 'backend-source-package-current-20261109-r4',
  'backend-source-package-registry-20261111-r1', 'd01-backend-source-package-20261006-1742',
  'model-context-source-package-20261115-r1', 'native-shell-source-package-20261118-r1',
];
export const AIBIZ_REPOSITORY_ROOTS = Object.freeze([
  '.artifacts/backend-refresh-build-repo-20261109-r1',
  '.artifacts/backend-refresh-test-deps-20261109-r1/repository',
  '.artifacts/maven-repository-current-20261107-r1',
  ...packageSnapshots.map(name => `.artifacts/${name}/repository`),
]);
export const OWNED_RUNTIME_ARCHIVES = Object.freeze([
  { receiptPath: '.artifacts/modeling-baseline-source-images-20261115-r1/report.json',
    component: 'allinone', path: '.artifacts/modeling-baseline-source-images-20261115-r1/allinone-context/ibiz-ebsx-allinone-rt.jar',
    bytes: 461923515, sha256: '5c63b8039db942358dfa940aaf602bb5fb28cb6198c75262460c1e66eef8634b' },
  { receiptPath: '.artifacts/modeling-baseline-source-images-20261115-r1/report.json',
    component: 'provider', path: '.artifacts/modeling-baseline-source-images-20261115-r1/provider-context/ibizservicerunner-provider.jar',
    bytes: 280422157, sha256: '155892c08795d080234dd8aca7022b7baf0b8f5831e97b298e0ad4f6fa4aed59' },
]);

export function parseMavenProperties(data) {
  need(data.length <= 65536, 'properties-byte-budget-exceeded');
  const result = Object.create(null);
  for (const raw of data.toString('latin1').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^[#!]/.test(line)) continue;
    need(!line.includes('\\'), 'unsupported-properties-escape-or-continuation');
    const match = /^([^:=\s]+)\s*(?:[:=]\s*|\s+)(.*)$/.exec(line);
    need(match && !Object.hasOwn(result, match[1]), 'ambiguous-properties-field');
    result[match[1]] = match[2].trim();
  }
  need(Object.keys(result).sort().join(',') === 'artifactId,groupId,version',
    'unsupported-properties-fields');
  for (const name of ['groupId', 'artifactId', 'version']) {
    need(/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(result[name]), 'invalid-properties-coordinate');
  }
  return { groupId: result.groupId, artifactId: result.artifactId, version: result.version };
}

function expand(value, properties, active = []) {
  need(typeof value === 'string' && value.length < 16384 && active.length < 64,
    'unresolved-pom-coordinate');
  const resolved = value.replace(/\$\{([^{}]+)\}/g, (_, name) => {
    need(properties.has(name) && !active.includes(name), 'unresolved-or-cyclic-pom-property');
    return expand(properties.get(name), properties, [...active, name]);
  });
  need(!resolved.includes('${') && resolved.length < 16384, 'unsupported-pom-property');
  return resolved;
}

// An inherited group/version requires an actual parent POM. A parent coordinate
// declaration alone cannot prove which original bytes supplied inherited values.
export function inspectPomIdentity(data, { parentData } = {}) {
  const model = parseMavenPom(data), properties = new Map(model.properties);
  let parent = null;
  if (parentData) {
    need(model.parent, 'unexpected-parent-input');
    parent = inspectPomIdentity(parentData);
    for (const [name, value] of Object.entries(parent.properties)) {
      if (!properties.has(name)) properties.set(name, value);
    }
    const declared = Object.fromEntries(['groupId', 'artifactId', 'version']
      .map(name => [name, expand(model.parent[name], properties)]));
    need(same(declared, parent.coordinate), 'parent-coordinate-mismatch');
    for (const name of ['groupId', 'artifactId', 'version']) {
      properties.set(`project.parent.${name}`, parent.coordinate[name]);
      properties.set(`parent.${name}`, parent.coordinate[name]);
    }
  }
  const result = { groupId: model.groupId ?? parent?.coordinate.groupId,
    artifactId: model.artifactId, version: model.version ?? parent?.coordinate.version };
  for (const [name, value] of Object.entries(result)) {
    properties.set(`project.${name}`, value);
    properties.set(`pom.${name}`, value);
  }
  const coordinate = Object.fromEntries(Object.entries(result)
    .map(([name, value]) => [name, expand(value, properties)]));
  need(Object.values(coordinate).every(value => /^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(value))
    && !/SNAPSHOT|^(?:LATEST|RELEASE)$/i.test(coordinate.version), 'unsupported-pom-coordinate');
  return { coordinate, ownCoordinateFields: { groupId: model.groupId, artifactId: model.artifactId,
    version: model.version }, parentDeclaration: model.parent, parentInputVerified: Boolean(parent),
    properties: Object.fromEntries(model.properties), licenseDeclarations: model.licenses,
    hasProfiles: model.profiles.length > 0,
    dependencyDeclarationSha256: fp(model.dependencies),
    sourceRevisionBound: false, sourceTreeBound: false, authenticityAccepted: false,
    licenseCompletenessAccepted: false };
}

const zipReader = String.raw`
import base64, hashlib, io, json, re, resource, stat, sys, zipfile
resource.setrlimit(resource.RLIMIT_AS, (384 * 1024**2, 384 * 1024**2))
targets = json.loads(sys.argv[1])
names = set(row["artifactId"] for row in targets)
LIMIT = 32 * 1024**2
total_selected = 0
def need(ok, code):
    if not ok: raise ValueError(code)
def member(archive, info, maximum):
    need(info.file_size <= maximum, "selected-entry-byte-budget")
    data = archive.read(info)
    need(len(data) == info.file_size, "entry-length-mismatch")
    return data
def inspect(archive, nested=False):
    global total_selected
    infos = archive.infolist()
    need(0 < len(infos) <= 50000, "archive-entry-count-budget")
    seen, expanded, selected, relevant = set(), 0, [], []
    manifest = None
    for info in infos:
        name = info.filename
        need(name == info.orig_filename and name and not name.startswith("/") and "\\" not in name and "\x00" not in name
             and not any(ord(char) < 32 for char in name)
             and all(part and part not in (".", "..") and ":" not in part
                     for part in name.rstrip("/").split("/")), "unsafe-archive-entry")
        need(name not in seen, "duplicate-archive-entry")
        seen.add(name)
        need(not stat.S_ISLNK(info.external_attr >> 16) and not info.flag_bits & 1,
             "symlink-or-encrypted-entry")
        need(info.compress_type in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED),
             "unsupported-archive-compression")
        expanded += info.file_size
        need(expanded <= 2 * 1024**3 and info.file_size <= 512 * 1024**2,
             "archive-expanded-byte-budget")
        if info.is_dir(): continue
        is_manifest = name == "META-INF/MANIFEST.MF"
        metadata = re.fullmatch(r"META-INF/maven/[^/]+/[^/]+/pom\.(xml|properties)", name)
        license = re.search(r"(^|/)(LICENSE|NOTICE|COPYING)([._-][^/]*)?$", name, re.I)
        source = nested and name.endswith((".java", ".groovy", ".kt", ".scala"))
        revision = name in ("META-INF/git.properties", "git.properties")
        if is_manifest or metadata or license or source or revision:
            maximum = 512 * 1024 if (metadata and name.endswith("/pom.xml")) or source or license else 65536
            data = member(archive, info, maximum)
            total_selected += len(data)
            need(total_selected <= 64 * 1024**2, "selected-total-byte-budget")
            row = {"entry": name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(),
                   "scope": "maven-metadata" if metadata else "archive-license-candidate" if license
                            else "source-file" if source else "declared-revision-metadata" if revision
                            else "archive-manifest"}
            if metadata: row["base64"] = base64.b64encode(data).decode("ascii")
            if is_manifest: manifest = row["sha256"]
            if revision:
                pairs = {}
                for line in data.decode("iso-8859-1").splitlines():
                    if not line.strip() or line.lstrip().startswith(("#", "!")): continue
                    match = re.fullmatch(r"\s*([^:=\s]+)\s*[:=]\s*(.*?)\s*", line)
                    need(match and match[1] not in pairs and "\\" not in line,
                         "ambiguous-revision-properties")
                    pairs[match[1]] = match[2]
                commit = pairs.get("git.commit.id", pairs.get("git.commit.id.full"))
                row["declaredCommit"] = commit if commit and re.fullmatch(r"[a-f0-9]{40}", commit) else None
            selected.append(row)
        if not nested and name.endswith(".jar"):
            filename = name.rsplit("/", 1)[-1]
            if any(re.fullmatch(re.escape(artifact) + r"-[0-9][A-Za-z0-9._-]*\.jar", filename)
                   for artifact in names):
                data = member(archive, info, LIMIT)
                total_selected += len(data)
                need(total_selected <= 64 * 1024**2, "selected-total-byte-budget")
                with zipfile.ZipFile(io.BytesIO(data)) as inner:
                    detail = inspect(inner, True)
                relevant.append({"entry": name, "bytes": len(data),
                                 "sha256": hashlib.sha256(data).hexdigest(), **detail})
    return {"entryCount": len(infos), "expandedBytes": expanded, "manifestSha256": manifest,
            "selected": selected, "nested": relevant}
with zipfile.ZipFile("/proc/self/fd/3") as archive:
    result = inspect(archive, sys.argv[2] == "true")
    result["archiveParserPeakRssKiB"] = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    json.dump(result, sys.stdout)
`;

export function inspectExactInputArchive(path, { expectedSha256, nested = false, python = '/usr/bin/python3' } = {}) {
  const pins = new PinnedDirectories();
  let fd;
  try {
    const parent = pins.open(dirname(resolve(path))), entry = pins.entry(parent, basename(path));
    const before = fs.lstatSync(entry), signature = value =>
      [value.dev, value.ino, value.size, value.mtimeMs, value.ctimeMs];
    need(before.isFile() && !before.isSymbolicLink() && before.size > 0 && before.size <= 1024 ** 3,
      'unsafe-or-oversized-archive');
    fd = fs.openSync(entry, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    need(fp(signature(before)) === fp(signature(fs.fstatSync(fd))), 'archive-open-identity-changed');
    const fileHash = () => {
      const value = createHash('sha256'), buffer = Buffer.alloc(1024 ** 2);
      let offset = 0, count;
      while ((count = fs.readSync(fd, buffer, 0, buffer.length, offset)) > 0) {
        offset += count;
        value.update(buffer.subarray(0, count));
      }
      need(offset === before.size, 'archive-length-changed');
      return value.digest('hex');
    };
    const sha256 = fileHash();
    need(!expectedSha256 || (digest(expectedSha256) && sha256 === expectedSha256),
      'archive-digest-mismatch');
    const executable = fs.realpathSync(python);
    const executableBytes = readPinnedFile(pins, pins.open(dirname(executable)), basename(executable)).data;
    const parsed = spawnSync(python, ['-I', '-c', zipReader, JSON.stringify(EXACT_PLATFORM_TARGETS),
      nested ? 'true' : 'false'], { stdio: ['ignore', 'pipe', 'pipe', fd],
      encoding: 'utf8', timeout: 30000, maxBuffer: 12 * 1024 ** 2 });
    need(!parsed.error && !parsed.signal && parsed.status === 0, 'invalid-or-unsupported-archive');
    need(fileHash() === sha256 && fp(signature(fs.fstatSync(fd))) === fp(signature(before))
      && fp(signature(fs.lstatSync(entry))) === fp(signature(before)), 'archive-input-changed');
    pins.verify(parent);
    need(hash(readPinnedFile(pins, pins.open(dirname(executable)), basename(executable)).data)
      === hash(executableBytes) && fs.realpathSync(python) === executable, 'archive-parser-executable-changed');
    return { bytes: before.size, sha256, ...parseUnambiguousJson(Buffer.from(parsed.stdout)),
      archiveContentRevalidated: 'selected-entry-crc-and-sha256-not-all-payloads',
      parser: { program: python, executableSha256: hash(executableBytes),
        parserSha256: hash(zipReader), processAsLimitMiB: 384 } };
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
    pins.close();
  }
}

export function locateExactPlatformInputs({ workspace = workspaceDefault,
  repositoryRoots = AIBIZ_REPOSITORY_ROOTS, includeUserMavenCache = true,
  runtimeArchives = OWNED_RUNTIME_ARCHIVES, outputPath } = {}) {
  workspace = resolve(workspace);
  need(repositoryRoots.length <= 40 && repositoryRoots.every(path => safe(path) && path.startsWith('.artifacts/')),
    'explicit-aibiz-repository-roots-required');
  need(runtimeArchives.length <= 4, 'runtime-archive-count-budget');
  need(!outputPath || (safe(outputPath) && /^\.artifacts\/k01-exact-platform-inputs-[A-Za-z0-9-]+$/.test(outputPath)),
    'private-output-root-required');
  const pins = new PinnedDirectories(), inputs = new Map(), probes = [], archives = [], candidates = [], blockers = [];
  const directoryChecks = [], parentCandidates = new Map();
  const block = (code, context) => blockers.push({ code, contextSha256: fp(context) });
  const read = absolute => {
    const { data } = readPinnedFile(pins, pins.open(dirname(absolute)), basename(absolute));
    need(data.length <= 2 * 1024 ** 2, 'input-byte-budget');
    const item = { path: absolute, bytes: data.length, sha256: hash(data) };
    need(inputs.size < 2000, 'input-count-budget');
    if (inputs.has(absolute)) need(fp(inputs.get(absolute)) === fp(item), 'input-changed');
    inputs.set(absolute, item);
    return data;
  };
  const probe = absolute => {
    const parts = absolute.slice(1).split('/');
    let parent = pins.open('/');
    for (const [index, part] of parts.entries()) {
      let info;
      try { info = fs.lstatSync(pins.entry(parent, part)); }
      catch (error) {
        if (error.code === 'ENOENT') return { status: 'missing', missingComponentSha256: hash(join(parent.path, part)) };
        throw error;
      }
      need(!info.isSymbolicLink(), 'symlink-input-component');
      if (index < parts.length - 1) {
        need(info.isDirectory(), 'nondirectory-input-component');
        parent = pins.open(join(parent.path, part));
      } else return { status: 'present', directory: info.isDirectory(), file: info.isFile(), bytes: info.size };
    }
  };
  const check = (path, run) => {
    try { return run(); }
    catch (error) { block(error.auditCode ?? 'unreadable-input', path); return null; }
  };
  const parentFor = model => {
    if (!model.parent) return undefined;
    if (model.groupId !== null && model.version !== null) return undefined;
    const props = model.properties;
    const declared = Object.fromEntries(['groupId', 'artifactId', 'version']
      .map(name => [name, expand(model.parent[name], props)]));
    need(Object.values(declared).every(value => /^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(value)),
      'unsupported-parent-coordinate');
    const matches = [];
    for (const root of repositoryRoots) {
      const path = join(workspace, root, declared.groupId.replaceAll('.', '/'), declared.artifactId,
        declared.version, `${declared.artifactId}-${declared.version}.pom`);
      const present = probe(path);
      directoryChecks.push({ absolute: path, before: present });
      if (present.status === 'present') matches.push({ path, data: read(path) });
    }
    const originals = new Map(matches.map(row => [hash(row.data), row.data]));
    need(originals.size <= 1, 'ambiguous-parent-originals');
    if (originals.size) {
      parentCandidates.set(gav(declared), [...originals.keys()][0]);
      return [...originals.values()][0];
    }
    return undefined;
  };
  const addPom = (data, origin, target, metadata = null) => {
    const result = check(origin, () => {
      const model = parseMavenPom(data), identity = inspectPomIdentity(data, { parentData: parentFor(model) });
      if (metadata) need(same(metadata, identity.coordinate), 'pom-properties-coordinate-mismatch');
      need(same(identity.coordinate, target), 'original-coordinate-does-not-match-target');
      return identity;
    });
    candidates.push({ target, origin, pomSha256: hash(data), pomBytes: data.length,
      identity: result, status: result ? 'exact-identity-pom-observed' : 'rejected-or-unproven-pom',
      data: result ? data : null });
  };
  const inspectMetadata = (detail, origin, artifactHint = null) => {
    const pairs = new Map();
    for (const row of detail.selected.filter(row => row.scope === 'maven-metadata')) {
      const match = /^META-INF\/maven\/([^/]+)\/([^/]+)\/pom\.(xml|properties)$/.exec(row.entry);
      const data = Buffer.from(row.base64, 'base64');
      need(data.length === row.bytes && hash(data) === row.sha256, 'embedded-entry-binding-mismatch');
      const key = `${match[1]}:${match[2]}`, pair = pairs.get(key) ?? {};
      pair[match[3]] = { row, data };
      pairs.set(key, pair);
    }
    const observed = [];
    for (const [key, pair] of pairs) {
      if (!EXACT_PLATFORM_TARGETS.some(target => key === `${target.groupId}:${target.artifactId}`)
        && !EXACT_PLATFORM_TARGETS.some(target => artifactHint?.startsWith(`${target.artifactId}-`))) continue;
      const verdict = check(origin, () => {
        need(pair.xml && pair.properties, 'embedded-maven-pair-missing');
        const coordinate = parseMavenProperties(pair.properties.data), [group, artifact] = key.split(':');
        need(coordinate.groupId === group && coordinate.artifactId === artifact, 'metadata-path-coordinate-mismatch');
        const target = EXACT_PLATFORM_TARGETS.find(target => same(target, coordinate));
        if (target) addPom(pair.xml.data, `${origin}!${pair.xml.row.entry}`, target, coordinate);
        return { coordinate, target: Boolean(target),
          pomSha256: pair.xml.row.sha256, propertiesSha256: pair.properties.row.sha256,
          exactTargetPomIdentityVerified: target ? Boolean(candidates.at(-1)?.identity) : false,
          verdict: target ? 'exact-coordinate-embedded-metadata' : 'different-coordinate-never-substituted' };
      });
      if (verdict) observed.push(verdict);
    }
    return observed;
  };
  let publishedOutput = null;
  try {
    const roots = repositoryRoots.map(root => ({ root: join(workspace, root), kind: 'aibiz-artifact-repository' }));
    if (includeUserMavenCache) roots.push({ root: join(homedir(), '.m2/repository'), kind: 'current-user-maven-six-named-paths-only' });
    for (const root of roots) for (const target of EXACT_PLATFORM_TARGETS) {
      const path = join(root.root, 'net/ibizsys/plugin', target.artifactId, target.version);
      const result = check(path, () => probe(path));
      const observation = { rootKind: root.kind, rootSha256: hash(root.root),
        target: gav(target), pathSha256: hash(path), ...(result ?? { status: 'blocked-input' }) };
      probes.push(observation);
      directoryChecks.push({ absolute: path, before: result });
      if (result?.status !== 'present') continue;
      check(path, () => {
        need(result.directory, 'coordinate-directory-not-directory');
        const parent = pins.open(path), names = fs.readdirSync(parent.access).sort();
        need(names.length <= 32, 'coordinate-directory-entry-budget');
        observation.membershipSha256 = fp(names);
        directoryChecks.at(-1).membershipSha256 = observation.membershipSha256;
        observation.memberCount = names.length;
        observation.entries = names.map(name => ({ nameSha256: hash(name), kind:
          name.endsWith('.pom') ? 'pom' : name.endsWith('.jar') ? 'jar' : 'other' }));
        for (const name of names) {
          need(safe(name) && !name.includes('/'), 'noncanonical-coordinate-entry');
          const file = join(path, name), info = fs.lstatSync(pins.entry(parent, name));
          need(!info.isSymbolicLink() && info.isFile(), 'nonregular-coordinate-entry');
          if (name === `${target.artifactId}-${target.version}.pom`) addPom(read(file), file, target);
          if (name.endsWith('.jar') && name.startsWith(`${target.artifactId}-${target.version}`)) {
            const archive = inspectExactInputArchive(file, { nested: true });
            archive.metadata = inspectMetadata(archive, file, name);
            archives.push({ origin: file, kind: 'exact-directory-archive', ...archive });
          }
        }
        need(fp(fs.readdirSync(parent.access).sort()) === observation.membershipSha256, 'coordinate-membership-changed');
      });
    }
    for (const archive of runtimeArchives) check(archive.path, () => {
      need(safe(archive.path) && archive.path.startsWith('.artifacts/') && safe(archive.receiptPath)
        && archive.receiptPath.startsWith('.artifacts/') && digest(archive.sha256),
      'owned-runtime-input-contract-required');
      const receiptBytes = read(join(workspace, archive.receiptPath)), receipt = parseUnambiguousJson(receiptBytes);
      need(receipt.contract === 'isolated-backend-source-images-v1' && receipt.workspace === workspace,
        'unsupported-runtime-receipt-provenance');
      const component = receipt.components.find(row => row.name === archive.component);
      need(component && component.context === dirname(join(workspace, archive.path)),
        'runtime-context-not-bound-by-receipt');
      const row = component.inventory.entries.find(row => row.path === basename(archive.path));
      need(row?.sha256 === archive.sha256 && row.bytes === archive.bytes, 'runtime-receipt-input-mismatch');
      const detail = inspectExactInputArchive(join(workspace, archive.path), { expectedSha256: archive.sha256 });
      need(detail.bytes === archive.bytes, 'runtime-receipt-size-mismatch');
      const metadata = [];
      for (const nested of detail.nested) {
        nested.metadata = inspectMetadata(nested, `${archive.path}!${nested.entry}`, basename(nested.entry));
        metadata.push(...nested.metadata);
      }
      archives.push({ origin: archive.path, kind: 'owned-runtime-receipt-bound', receiptSha256: hash(receiptBytes),
        ...detail, metadata });
    });
    for (const { absolute, before, membershipSha256 } of directoryChecks) check(absolute, () => {
      need(fp(probe(absolute)) === fp(before), 'searched-input-observation-changed');
      if (membershipSha256) need(fp(fs.readdirSync(pins.open(absolute).access).sort()) === membershipSha256,
        'searched-directory-membership-changed');
    });
    for (const path of inputs.keys()) read(path);
    const targets = EXACT_PLATFORM_TARGETS.map(target => {
      const rows = candidates.filter(row => same(row.target, target) && row.identity);
      const originals = [...new Set(rows.map(row => row.pomSha256))];
      const unproven = candidates.filter(row => same(row.target, target) && !row.identity);
      return { ...target, status: originals.length > 1 ? 'ambiguous-conflicting-original-poms'
        : originals.length === 1 && !unproven.length && !blockers.length ? 'unique-exact-original-pom-observed'
          : originals.length === 1 && !unproven.length ? 'exact-pom-search-inputs-blocked'
          : originals.length ? 'exact-pom-with-unresolved-competing-candidate' : 'no-exact-original-proven',
      distinctExactPomHashes: originals, rejectedOrUnprovenCandidates: unproven.length,
      sourceRevisionBound: false, sourceTreeBound: false, authenticityAccepted: false,
      licenseCompletenessAccepted: false };
    });
    for (const target of targets.filter(row => row.status !== 'unique-exact-original-pom-observed')) {
      block(target.status === 'ambiguous-conflicting-original-poms'
        ? 'ambiguous-exact-original-pom-input' : 'missing-or-unproven-exact-original-pom-input', gav(target));
    }
    if (outputPath) {
      const output = pins.open(join(workspace, outputPath), { create: true, exclusive: true });
      const objects = pins.open(join(output.path, 'objects'), { create: true });
      const artifactInputs = [];
      for (const target of targets.filter(row => row.status === 'unique-exact-original-pom-observed')) {
        const candidate = candidates.find(row => row.pomSha256 === target.distinctExactPomHashes[0] && same(row.target, target));
        const name = `${candidate.pomSha256}.pom`;
        if (!fs.existsSync(pins.entry(objects, name))) pins.write(objects, name, candidate.data);
        need(hash(readPinnedFile(pins, objects, name).data) === candidate.pomSha256,
          'published-private-pom-digest-mismatch');
        artifactInputs.push({ groupId: target.groupId, artifactId: target.artifactId, version: target.version,
          pomPath: `${outputPath}/objects/${name}`, sha256: candidate.pomSha256 });
      }
      const map = { contract: 'k01-exact-original-pom-input-map-v1', artifactInputs,
        sourceAuthenticityAccepted: false, sourceAndLicenseClosure: false };
      const mapBytes = Buffer.from(`${JSON.stringify(map, null, 2)}\n`);
      pins.write(output, 'input-map.private.json', mapBytes);
      need(hash(readPinnedFile(pins, output, 'input-map.private.json').data) === hash(mapBytes),
        'published-private-map-digest-mismatch');
      publishedOutput = { path: outputPath, inputMapPath: `${outputPath}/input-map.private.json`,
        inputMapSha256: hash(mapBytes), artifactInputs };
    }
    const cleanArchive = archive => ({ ...archive,
      selected: archive.selected.map(({ base64, ...row }) => row),
      nested: archive.nested.map(cleanArchive) });
    const fingerprintedArchive = ({ archiveParserPeakRssKiB, nested, ...archive }) => ({
      ...archive, nested: nested.map(fingerprintedArchive),
    });
    return { contract: 'k01-exact-platform-input-locator-v1', observedAt: new Date().toISOString(),
      targets, probes, inputs: [...inputs.values()], archives: archives.map(cleanArchive),
      candidates: candidates.map(({ data, ...row }) => row), blockers,
      parentInputsFingerprint: fp([...parentCandidates]), output: publishedOutput,
      uniqueExactGavs: targets.filter(row => row.status === 'unique-exact-original-pom-observed').length,
      searchedInputsFingerprint: fp({ probes, inputs: [...inputs.values()],
        archives: archives.map(cleanArchive).map(fingerprintedArchive) }),
      sourceAndLicenseClosure: false, fullK01Acceptance: false, fullD01Acceptance: false,
      topLevelItemsClosed: [], boundaries: { network: false, mavenOrPlugins: false, installs: false,
        sharedWrites: false, dockerOrServices: false, modernCoordinatesSubstituted: false,
        cachePresencePromotedToAuthenticity: false } };
  } finally { pins.close(); }
}

export function summarizeExactPlatformInputs(report) {
  const archiveSummary = archive => ({
    originSha256: hash(archive.origin ?? archive.entry), bytes: archive.bytes, sha256: archive.sha256,
    entryCount: archive.entryCount, manifestSha256: archive.manifestSha256,
    archiveParserPeakRssKiB: archive.archiveParserPeakRssKiB ?? null,
    receiptSha256: archive.receiptSha256 ?? null, parser: archive.parser ?? null,
    selected: archive.selected.map(row => ({ entrySha256: hash(row.entry), bytes: row.bytes,
      sha256: row.sha256, scope: row.scope, ...(row.scope === 'declared-revision-metadata'
        ? { declaredCommit: row.declaredCommit ?? null, revisionAuthenticatesSource: false } : {}) })),
    metadata: (archive.metadata ?? []).map(({ coordinate, ...row }) => ({ coordinateSha256: hash(gav(coordinate)), ...row })),
    nested: archive.nested.map(archiveSummary),
    sourceRevisionBound: false, sourceTreeBound: false, authenticityAccepted: false,
    licenseCompletenessAccepted: false,
  });
  return { contract: report.contract, observedAt: report.observedAt, targets: report.targets,
    probes: report.probes, inputs: report.inputs.map(({ path, ...row }) => ({ pathSha256: hash(path), ...row })),
    archives: report.archives.map(archiveSummary), blockers: report.blockers,
    uniqueExactGavs: report.uniqueExactGavs, candidates: report.candidates.map(row => ({
      target: gav(row.target), originSha256: hash(row.origin), pomSha256: row.pomSha256,
      pomBytes: row.pomBytes, status: row.status, identityVerified: Boolean(row.identity),
    })),
    searchedInputsFingerprint: report.searchedInputsFingerprint, parentInputsFingerprint: report.parentInputsFingerprint,
    output: report.output ? { inputMapSha256: report.output.inputMapSha256,
      artifactInputs: report.output.artifactInputs.length, privatePathPublished: false } : null,
    sourceAndLicenseClosure: false, fullK01Acceptance: false, fullD01Acceptance: false,
    topLevelItemsClosed: [], boundaries: report.boundaries };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ strict: true, allowPositionals: false, options: {
    workspace: { type: 'string' }, output: { type: 'string' },
  } });
  const report = locateExactPlatformInputs({ workspace: values.workspace,
    outputPath: values.output ?? `.artifacts/k01-exact-platform-inputs-${randomUUID()}` });
  process.stdout.write(`${JSON.stringify(summarizeExactPlatformInputs(report), null, 2)}\n`);
  process.exitCode = report.uniqueExactGavs === EXACT_PLATFORM_TARGETS.length ? 0 : 2;
}
