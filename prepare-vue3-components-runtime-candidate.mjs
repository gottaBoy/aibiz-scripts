#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { builtinModules, createRequire } from 'node:module';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const SOURCE_COMMIT = '5f5b5c4b831e11c27a6bfefb58f070241ca29429';
export const FILTER_COMMIT = 'fc676e034f83bf680aae79f5d7eed8bbcb6ee41f';
export const SOURCE_REVISIONS = Object.freeze({
  pagination: SOURCE_COMMIT,
  'pagination-filter': FILTER_COMMIT,
});
export const SOURCE_ENTRY = 'components/ibiz-next-vue3/src/index.ts';
export const FILTER_CHANGED_INPUTS = Object.freeze([
  'components/ibiz-next-vue3/src/control/search-bar/filter-tree/filter-tree.scss',
  'components/ibiz-next-vue3/src/control/search-bar/search-bar.tsx',
]);
export const NAMED_INPUTS = Object.freeze(['file-saver', 'xlsx', 'jspdf', 'modern-screenshot',
  'snabbdom', 'monaco-editor', '@monaco-editor/loader', '@amap/amap-jsapi-loader', 'nprogress',
  'sortablejs', '@ibiz/model-core']);
export const LIMITS = Object.freeze({
  sourceFiles: 1600, sourceBytes: 12 * 1024 ** 2, sourceModuleBytes: 256 * 1024,
  graphModules: 3000, dependencyModuleBytes: 2 * 1024 ** 2, dependencyGraphBytes: 32 * 1024 ** 2,
  packages: 256, packageFiles: 16000, packageBytes: 192 * 1024 ** 2,
  fileBytes: 32 * 1024 ** 2, metadataBytes: 2 * 1024 ** 2,
});
const workspaceDefault = resolve(import.meta.dirname, '..');
const component = 'components/ibiz-next-vue3';
const sha = value => createHash('sha256').update(value).digest('hex');
const inside = (root, file) => { const path = relative(root, file); return path === '' || (!path.startsWith(`..${sep}`) && path !== '..' && !isAbsolute(path)); };
const builtins = new Set(builtinModules.flatMap(name => [name, `node:${name}`]));
const codeExtensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);
const styleExtensions = new Set(['.css', '.scss', '.sass']);
const gitEnv = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
function executableDigest(file) {
  const real = fs.realpathSync(file), descriptor = fs.openSync(real, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const before = fs.fstatSync(descriptor);
    assert.ok(before.isFile() && before.size <= 256 * 1024 ** 2, 'Node executable bound exceeded');
    const digest = createHash('sha256'), chunk = Buffer.alloc(64 * 1024);
    let count;
    while ((count = fs.readSync(descriptor, chunk, 0, chunk.length, null)) > 0) digest.update(chunk.subarray(0, count));
    const after = fs.fstatSync(descriptor);
    assert.equal(after.size, before.size); assert.equal(after.mtimeMs, before.mtimeMs);
    return digest.digest('hex');
  } finally { fs.closeSync(descriptor); }
}
function git(repo, args, options = {}) {
  return execFileSync('git', ['--no-pager', '-C', repo, ...args], {
    env: { ...gitEnv(), GIT_OPTIONAL_LOCKS: '0' }, maxBuffer: 24 * 1024 ** 2, ...options,
  });
}
export function safeInput(file, allowedRoots, maxBytes = LIMITS.fileBytes) {
  assert.ok(allowedRoots.some(root => inside(resolve(root), resolve(file))), 'Lexical input outside approved roots');
  const real = fs.realpathSync(file);
  assert.ok(allowedRoots.some(root => inside(fs.realpathSync(root), real)), 'Symlink input escapes approved roots');
  const descriptor = fs.openSync(real, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const opened = fs.realpathSync(`/proc/self/fd/${descriptor}`);
    assert.ok(allowedRoots.some(root => inside(fs.realpathSync(root), opened)), 'Opened descriptor escapes approved roots');
    const stat = fs.fstatSync(descriptor);
    assert.ok(stat.isFile() && stat.size <= maxBytes, 'Input file size/type bound exceeded');
    const bytes = fs.readFileSync(descriptor);
    const after = fs.fstatSync(descriptor);
    assert.equal(after.size, stat.size); assert.equal(after.mtimeMs, stat.mtimeMs);
    assert.equal(bytes.length, stat.size);
    return { real, bytes, sha256: sha(bytes), size: bytes.length };
  } finally { fs.closeSync(descriptor); }
}
function packageName(specifier) {
  assert.ok(!specifier.includes('\\') && !specifier.includes('\0'), 'Malformed module specifier');
  return specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0];
}
export function sourceAnalysis(ts, text, file = 'input.ts') {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : file.endsWith('.jsx') ? ts.ScriptKind.JSX :
      /\.[cm]?js$/.test(file) ? ts.ScriptKind.JS : ts.ScriptKind.TS);
  assert.equal(source.parseDiagnostics.length, 0, `Unsupported syntax: ${file}`);
  const references = [], hazards = [], imports = [];
  const typePosition = node => {
    for (let current = node.parent; current; current = current.parent) {
      if (ts.isTypeNode(current)) return true;
      if (ts.isExpression(current) && !ts.isPropertyAccessExpression(current) &&
          !ts.isIdentifier(current) && !ts.isQualifiedName(current)) return false;
    }
    return false;
  };
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement)) {
      assert.ok(ts.isStringLiteral(statement.moduleSpecifier));
      const clause = statement.importClause, local = [];
      if (clause?.name) local.push(clause.name.text);
      const named = clause?.namedBindings;
      if (named && ts.isNamespaceImport(named)) local.push(named.name.text);
      if (named && ts.isNamedImports(named)) local.push(...named.elements.filter(item => !item.isTypeOnly).map(item => item.name.text));
      imports.push({ statement, clause, local, specifier: statement.moduleSpecifier.text,
        explicitType: !!clause?.isTypeOnly || !!(named && ts.isNamedImports(named) && named.elements.length &&
          named.elements.every(item => item.isTypeOnly)) });
    } else if (ts.isExportDeclaration(statement) && statement.moduleSpecifier) {
      references.push({ specifier: statement.moduleSpecifier.text,
        kind: statement.isTypeOnly ? 'explicit-type' : 'export', line: source.getLineAndCharacterOfPosition(statement.getStart()).line + 1 });
    }
  }
  const valueUses = new Set();
  const walk = node => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isIdentifier(node) && !typePosition(node)) valueUses.add(node.text);
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
      references.push({ specifier: node.argument.literal.text, kind: 'explicit-type',
        line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1 });
    }
    if (ts.isCallExpression(node)) {
      const name = node.expression.getText(source);
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword || name === 'require') {
        const literal = node.arguments.length === 1 && ts.isStringLiteralLike(node.arguments[0]);
        if (literal) references.push({ specifier: node.arguments[0].text,
          kind: name === 'require' ? 'require' : 'dynamic-import',
          line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1 });
        else hazards.push({ kind: 'nonliteral-module-reference', expression: name,
          line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1 });
      }
      if (['eval', 'Function', 'importScripts', 'fetch'].includes(name) ||
          /\.createObjectURL$|\.createElement$|\.open$|\.addModule$/.test(name)) {
        hazards.push({ kind: 'runtime-loader-or-io', expression: name,
          line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1 });
      }
    }
    if (ts.isNewExpression(node) && ['Worker', 'SharedWorker', 'URL', 'Function', 'XMLHttpRequest'].includes(node.expression.getText(source))) {
      hazards.push({ kind: 'runtime-asset-or-code', expression: node.expression.getText(source),
        line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1 });
    }
    ts.forEachChild(node, walk);
  };
  walk(source);
  for (const item of imports) references.push({
    specifier: item.specifier, kind: item.explicitType ? 'explicit-type' :
      item.clause && item.local.length && !item.local.some(name => valueUses.has(name)) ? 'type-position-only-candidate' : 'import',
    line: source.getLineAndCharacterOfPosition(item.statement.getStart()).line + 1,
  });
  const publicExports = source.statements.filter(node => ts.isExportDeclaration(node)).map(node => ({
    from: node.moduleSpecifier?.text ?? null, typeOnly: !!node.isTypeOnly,
    names: node.exportClause && ts.isNamedExports(node.exportClause)
      ? node.exportClause.elements.map(item => item.name.text) : ['*'],
  }));
  return { references, hazards, publicExports };
}

export function configuredExternal(ts, config) {
  const source = ts.createSourceFile('ibiz.config.ts', config, ts.ScriptTarget.Latest, true);
  const matches = [];
  const visit = node => {
    if (ts.isPropertyAssignment(node) && node.name.getText(source) === 'external') matches.push(node.initializer);
    ts.forEachChild(node, visit);
  };
  visit(source);
  assert.equal(matches.length, 1);
  assert.ok(ts.isArrayLiteralExpression(matches[0]));
  const result = matches[0].elements.map(node => { assert.ok(ts.isStringLiteral(node)); return node.text; });
  assert.equal(new Set(result).size, result.length);
  return result;
}

export function readImmutableSources(repo, commit = SOURCE_COMMIT) {
  assert.match(commit, /^[a-f0-9]{40}$/);
  assert.ok(Object.values(SOURCE_REVISIONS).includes(commit), 'Source commit is not an approved named revision');
  assert.equal(git(repo, ['rev-parse', `${commit}^{commit}`], { encoding: 'utf8' }).trim(), commit);
  const scopes = [`${component}/src`, `${component}/ibiz.config.ts`, `${component}/package.json`,
    `${component}/tsconfig.json`, 'package.json', 'pnpm-lock.yaml', 'LICENSE',
    'patches/@amap__amap-jsapi-loader@1.0.1.patch', 'packages/theme', `${component}/public`];
  const rows = git(repo, ['ls-tree', '-r', '-z', '--long', commit, '--', ...scopes])
    .toString().split('\0').filter(Boolean).map(line => {
      const match = line.match(/^(\d{6}) blob ([a-f0-9]{40})\s+(\d+)\t(.+)$/);
      assert.ok(match); assert.equal(match[1], '100644', 'Non-regular source input');
      return { path: match[4], mode: match[1], gitOid: match[2], bytes: Number(match[3]) };
    });
  assert.ok(rows.length && rows.length <= LIMITS.sourceFiles);
  assert.ok(rows.reduce((sum, row) => sum + row.bytes, 0) <= LIMITS.sourceBytes);
  const batch = git(repo, ['cat-file', '--batch'], { input: rows.map(row => row.gitOid).join('\n') + '\n' });
  const contents = new Map(); let offset = 0;
  for (const row of rows) {
    const end = batch.indexOf(10, offset); assert.ok(end > offset);
    assert.equal(batch.subarray(offset, end).toString(), `${row.gitOid} blob ${row.bytes}`);
    const bytes = batch.subarray(end + 1, end + 1 + row.bytes);
    assert.equal(bytes.length, row.bytes);
    assert.equal(createHash('sha1').update(`blob ${row.bytes}\0`).update(bytes).digest('hex'), row.gitOid);
    row.sha256 = sha(bytes); contents.set(row.path, bytes.toString('utf8'));
    offset = end + 1 + row.bytes; assert.equal(batch[offset++], 10);
  }
  assert.equal(offset, batch.length);
  return { commit, scopes, rows, contents, fingerprint: sha(JSON.stringify(rows)) };
}

export function selectSourceRevision(name = 'pagination') {
  assert.ok(Object.hasOwn(SOURCE_REVISIONS, name), 'Unknown source revision; choose pagination or pagination-filter');
  return { name, commit: SOURCE_REVISIONS[name] };
}
export function compareSourceInputs(baseline, selected, expectedPaths = []) {
  assert.equal(baseline.length, selected.length, 'Selected revision adds or removes scoped inputs');
  const byPath = new Map(baseline.map(row => [row.path, row]));
  assert.equal(byPath.size, baseline.length, 'Duplicate baseline input path');
  assert.equal(new Set(selected.map(row => row.path)).size, selected.length, 'Duplicate selected input path');
  const changes = [];
  for (const row of selected) {
    const prior = byPath.get(row.path);
    assert.ok(prior, 'Selected revision changes scoped input paths');
    if (JSON.stringify(prior) !== JSON.stringify(row)) changes.push({ path: row.path, before: prior, after: row });
  }
  changes.sort((a, b) => a.path.localeCompare(b.path));
  assert.deepEqual(changes.map(row => row.path), [...expectedPaths].sort(),
    'Selected revision has unexpected scoped source changes');
  return changes;
}

export function parseLock(yaml, bytes) {
  const document = yaml.parseDocument(bytes.toString(), { uniqueKeys: true, maxAliasCount: 0 });
  assert.equal(document.errors.length, 0, 'Invalid or duplicate lockfile mapping');
  const lock = document.toJS({ maxAliasCount: 0 });
  assert.equal(String(lock.lockfileVersion), '6.0', 'Unsupported pnpm lock schema');
  assert.ok(lock.packages && (lock.importers || lock.dependencies || lock.devDependencies));
  return lock;
}
export function matchLockPackage(lock, name, version) {
  const candidates = Object.entries(lock.packages).filter(([key]) =>
    key === `/${name}@${version}` || key.startsWith(`/${name}@${version}(`));
  return candidates.map(([key, value]) => ({ key, ...value }));
}
export function lockVersionMatches(reference, name, version) {
  if (typeof reference !== 'string') return false;
  if (reference.startsWith('/')) reference = reference.slice(1);
  return [version, `${name}@${version}`].some(value => reference === value || reference.startsWith(`${value}(`));
}
export function validatePackageIdentity(requestedName, manifest, declaredRange = null) {
  assert.ok(typeof manifest.name === 'string' && typeof manifest.version === 'string', 'Missing installed package identity');
  if (manifest.name === requestedName) return;
  const alias = declaredRange?.match(/^npm:(@[^/]+\/[^@]+|[^@]+)@(.+)$/);
  assert.ok(alias && alias[1] === manifest.name, 'Unproven package alias or name mismatch');
}
export function styleAnalysis(postcssScss, valueParser, text, file) {
  const ast = postcssScss.parse(text, { from: file }), references = [], assets = [];
  ast.walkAtRules(rule => {
    if (!['import', 'use', 'forward'].includes(rule.name)) return;
    const tokens = valueParser(rule.params).nodes.filter(node => !['space', 'comment'].includes(node.type));
    assert.ok(tokens[0]?.type === 'string' && tokens[0].value && !/[#$]/.test(tokens[0].value),
      'Unsupported dynamic or unquoted style reference');
    assert.ok(rule.name !== 'import' || tokens.length === 1, 'Multiple or conditional style import unsupported');
    references.push({ path: file, kind: rule.name, specifier: tokens[0].value, params: rule.params,
      line: rule.source.start.line });
  });
  ast.walkDecls(declaration => valueParser(declaration.value).walk(node => {
    if (node.type !== 'function' || node.value.toLowerCase() !== 'url') return;
    const tokens = node.nodes.filter(token => !['space', 'comment'].includes(token.type));
    assert.ok(tokens.length === 1 && ['string', 'word'].includes(tokens[0].type) &&
      !/[#$]/.test(tokens[0].value), 'Unsupported dynamic style URL');
    assets.push({ path: file, specifier: tokens[0].value, line: declaration.source.start.line,
      verdict: 'ASSET_BYTES_AND_SERVING_UNPROVEN' });
  }));
  return { references, assets };
}
export function chooseEntry(manifest, specifier, mode = 'default') {
  const subpath = specifier === manifest.name ? '.' : `.${specifier.slice(manifest.name.length)}`;
  const evidence = { specifier, mode, browserMap: typeof manifest.browser === 'object' ? manifest.browser : null };
  if (manifest.exports) {
    let target = manifest.exports;
    if (target && typeof target === 'object' && !Array.isArray(target) && Object.keys(target).some(key => key.startsWith('.'))) {
      if (Object.hasOwn(target, subpath)) target = target[subpath];
      else return { ...evidence, unsupported: 'unmatched-package-exports-subpath' };
    } else if (subpath !== '.') return { ...evidence, unsupported: 'package-root-only-exports' };
    const conditions = new Set(['import', 'default', 'module', ...(mode === 'browser' ? ['browser'] : [])]);
    while (target && typeof target === 'object' && !Array.isArray(target)) {
      const keys = Object.keys(target).filter(key => conditions.has(key));
      if (!keys.length) return { ...evidence, unsupported: 'unresolved-package-export-condition' };
      target = target[keys[0]];
    }
    if (typeof target !== 'string' || !target.startsWith('./')) return { ...evidence, unsupported: 'unsupported-package-export-target' };
    return { ...evidence, field: 'exports', target };
  }
  if (subpath !== '.') return { ...evidence, field: 'subpath', target: subpath };
  const keys = mode === 'browser' ? ['browser', 'module', 'main'] : ['module', 'main'];
  for (const key of keys) if (typeof manifest[key] === 'string') return { ...evidence, field: key, target: manifest[key] };
  return { ...evidence, field: 'index-fallback', target: './index.js' };
}

function fileCandidate(root, target) {
  assert.ok(typeof target === 'string' && !isAbsolute(target) && !target.includes('\\'));
  const base = resolve(root, target);
  assert.ok(inside(root, base), 'Package entry escapes package root');
  const candidates = codeExtensions.has(extname(base)) || styleExtensions.has(extname(base)) || extname(base) === '.json'
    ? [base] : [base, ...['.mjs', '.js', '.cjs', '.ts', '.tsx', '.json'].map(suffix => base + suffix),
    ...['index.ts', 'index.tsx', 'index.js', 'index.mjs', 'index.cjs'].map(file => join(base, file))];
  return candidates.find(file => { try { return fs.statSync(file).isFile(); } catch (error) { if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false; throw error; } });
}
function manifestPath(name, from, allowedRoots) {
  const requireFrom = createRequire(from);
  let candidate;
  try { candidate = requireFrom.resolve(`${name}/package.json`); }
  catch (error) {
    if (!['ERR_PACKAGE_PATH_NOT_EXPORTED', 'MODULE_NOT_FOUND'].includes(error.code)) throw error;
    const entry = requireFrom.resolve(name);
    let current = dirname(entry);
    for (let depth = 0; depth < 12; depth += 1, current = dirname(current)) {
      const file = join(current, 'package.json');
      if (fs.existsSync(file)) {
        const input = safeInput(file, allowedRoots, LIMITS.metadataBytes);
        if (JSON.parse(input.bytes).name === name) { candidate = file; break; }
      }
    }
  }
  assert.ok(candidate, `No exact local manifest for ${name}`);
  return safeInput(candidate, allowedRoots, LIMITS.metadataBytes);
}
export function inventoryPackage(root, allowedRoots, budget, { allFiles = true } = {}) {
  const files = [], queue = [root];
  while (queue.length) {
    const directory = queue.pop();
    for (const item of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (item.name === 'node_modules' || item.name === '.git') continue;
      const path = join(directory, item.name), local = relative(root, path);
      assert.ok(!item.isSymbolicLink(), 'Symlink within package inventory is unsupported');
      if (item.isDirectory()) { assert.ok(queue.length < 4096); queue.push(path); }
      else if (item.isFile() && (allFiles || /(^|\/)(?:package\.json|licen[cs]e[^/]*|notice[^/]*|thirdpartynotices[^/]*|copying[^/]*)$/i.test(local))) {
        const stat = fs.statSync(path);
        assert.ok(budget.files + 1 <= LIMITS.packageFiles && budget.bytes + stat.size <= LIMITS.packageBytes,
          'Package inventory aggregate bound exceeded');
        const input = safeInput(path, allowedRoots);
        budget.files += 1; budget.bytes += input.size;
        files.push({ path: local, bytes: input.size, sha256: input.sha256 });
      }
    }
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { files, fingerprint: sha(JSON.stringify(files)), bytes: files.reduce((sum, row) => sum + row.bytes, 0) };
}

export function prepareVue3ComponentsRuntimeCandidate({ workspace = workspaceDefault, sourceRevision = 'pagination' } = {}) {
  const selection = selectSourceRevision(sourceRevision);
  const repo = join(workspace, 'ibiz-app-hub'), app = join(workspace, 'plm-web');
  const allowedRoots = [join(repo, 'node_modules'), join(app, 'node_modules'), join(repo, 'models/model-core')];
  const componentPackage = join(repo, component, 'package.json');
  const componentRequire = createRequire(componentPackage), rootRequire = createRequire(join(repo, 'package.json'));
  const tsPath = fs.realpathSync(componentRequire.resolve('typescript'));
  const ts = createRequire(tsPath)(tsPath);
  const cliEntry = fs.realpathSync(componentRequire.resolve('@ibiz-template/cli'));
  const cliRequire = createRequire(cliEntry);
  const yamlPath = cliRequire.resolve('yaml'), yaml = createRequire(yamlPath)(yamlPath);
  const sources = readImmutableSources(repo, selection.commit);
  const proposalRoot = join(workspace, '.artifacts/l01-customer-grid-native-20261203-r1');
  const proposalInput = safeInput(join(proposalRoot, 'runtime-proposal.private.json'), [proposalRoot], LIMITS.metadataBytes);
  const oldManifestInput = safeInput(join(proposalRoot, 'proposed-runtime-manifest.private.json'), [proposalRoot], LIMITS.metadataBytes);
  assert.equal(proposalInput.sha256, '822ab9547acb676946550f60ff898285879b98f69946b95cbd58dcd34a57be17');
  assert.equal(oldManifestInput.sha256, 'e97fd1161b79ba2ef1b0cae8d7efa91edee85589454ed83f482aaf752773cb19');
  const oldManifest = JSON.parse(oldManifestInput.bytes);
  assert.equal(oldManifest.commit, SOURCE_COMMIT);
  const baselineRows = selection.commit === SOURCE_COMMIT ? sources.rows : readImmutableSources(repo, SOURCE_COMMIT).rows;
  for (const old of oldManifest.inputs) assert.deepEqual(baselineRows.find(row => row.path === old.path), old,
    'Prior proposal source input differs from exact immutable blob');
  const sourceChanges = compareSourceInputs(baselineRows, sources.rows,
    selection.commit === SOURCE_COMMIT ? [] : FILTER_CHANGED_INPUTS);
  const originalLock = parseLock(yaml, Buffer.from(sources.contents.get('pnpm-lock.yaml')));
  const installedLockInput = safeInput(join(repo, 'pnpm-lock.yaml'), [repo], LIMITS.metadataBytes);
  const installedLock = parseLock(yaml, installedLockInput.bytes);
  const appLockInput = safeInput(join(app, 'pnpm-lock.yaml'), [app], LIMITS.metadataBytes);
  const appLock = parseLock(yaml, appLockInput.bytes);
  const originalComponent = JSON.parse(sources.contents.get(`${component}/package.json`));
  const external = configuredExternal(ts, sources.contents.get(`${component}/ibiz.config.ts`));
  const blockers = [], blockerKeys = new Set(), packages = new Map(), packageBudget = { files: 0, bytes: 0 };
  const block = (code, detail) => {
    const key = JSON.stringify([code, detail]); if (blockerKeys.has(key)) return;
    assert.ok(blockers.length < 4000, 'Blocker detail bound exceeded');
    blockerKeys.add(key); blockers.push({ code, ...detail });
  };
  if (installedLockInput.sha256 !== sources.rows.find(row => row.path === 'pnpm-lock.yaml').sha256)
    block('WORKTREE_LOCK_DIFFERS_FROM_IMMUTABLE_INPUT', {});
  function addPackage(name, from, category = 'dependency', declaredRange = null) {
    let input;
    try { input = manifestPath(name, fs.realpathSync(from), allowedRoots); }
    catch (error) { block('LOCAL_PACKAGE_UNRESOLVED', { name, category, reason: error.message }); return null; }
    const manifest = JSON.parse(input.bytes), root = dirname(input.real);
    try { validatePackageIdentity(name, manifest, declaredRange); }
    catch (error) {
      block('UNPROVEN_PACKAGE_ALIAS_OR_NAME_MISMATCH', { name, actualName: manifest.name, declaredRange }); return null;
    }
    const request = { requestedName: name, declaredRange, category };
    if (packages.has(input.real)) {
      const existing = packages.get(input.real);
      assert.equal(existing.manifestSha256, input.sha256, 'Cached package manifest changed during inspection');
      if (!existing.requests.some(row => JSON.stringify(row) === JSON.stringify(request))) existing.requests.push(request);
      if (!existing.categories.includes(category)) existing.categories.push(category);
      if (category.startsWith('tool') && !existing.fullInventory) {
        try {
          existing.inventory = inventoryPackage(existing.root, allowedRoots, packageBudget);
          existing.fullInventory = true;
        } catch (error) { block('PACKAGE_INVENTORY_UNSUPPORTED_OR_BOUND', { name, version: existing.version, reason: error.message }); }
      }
      return existing;
    }
    if (packages.size >= LIMITS.packages) {
      block('PACKAGE_COUNT_BOUND', { name, category }); return null;
    }
    const lockCandidates = matchLockPackage(originalLock, manifest.name, manifest.version);
    const alternateLocalLockCandidates = matchLockPackage(appLock, manifest.name, manifest.version);
    const record = { name: manifest.name, requestedName: name, declaredRange, version: manifest.version, root, manifestPath: input.real,
      manifestSha256: input.sha256, categories: [category], requests: [request], manifest, lockCandidates,
      alternateLocalLockCandidates,
      declaredLicense: manifest.license ?? manifest.licenses ?? null, provenanceVerdict: 'LOCAL_BYTES_PINNED_NOT_AUTHENTICATED',
      licenseVerdict: 'DECLARATION_AND_NOTICES_PINNED_REVIEW_INCOMPLETE' };
    packages.set(input.real, record);
    if (!lockCandidates.length && !alternateLocalLockCandidates.length && name !== '@ibiz/model-core')
      block('NO_PINNED_LOCK_PACKAGE', { name, version: manifest.version, category });
    record.lockScope = lockCandidates.length ? 'IMMUTABLE_COMPONENT_REPOSITORY_LOCK' :
      alternateLocalLockCandidates.length ? 'EXPLICIT_LOCAL_APPLICATION_LOCK_BYTES_ONLY' : 'UNPROVEN';
    if (lockCandidates.length > 1) block('AMBIGUOUS_LOCK_PEER_VARIANTS', { name, version: manifest.version, variants: lockCandidates.map(row => row.key) });
    if (!record.declaredLicense) block('MISSING_DECLARED_LICENSE', { name, version: manifest.version });
    try {
      record.inventory = inventoryPackage(root, allowedRoots, packageBudget, {
        allFiles: category.startsWith('tool') || name === 'monaco-editor',
      });
      record.fullInventory = category.startsWith('tool') || name === 'monaco-editor';
      record.licenseFiles = record.inventory.files.filter(row => /(^|\/)(?:licen[cs]e|notice|thirdpartynotices|copying)/i.test(row.path));
      if (!record.licenseFiles.length) block('MISSING_LOCAL_LICENSE_NOTICE_FILE', { name, version: manifest.version });
    } catch (error) { block('PACKAGE_INVENTORY_UNSUPPORTED_OR_BOUND', { name, version: manifest.version, reason: error.message }); }
    return record;
  }
  const sourceGraph = [], sourceStyles = [], sourceAssets = [], sourceBare = [], sourceHazards = [];
  const queue = [SOURCE_ENTRY], visited = new Set();
  const sourceResolve = (from, specifier) => {
    const path = resolve('/', dirname(from), specifier).slice(1);
    if (!path.startsWith(`${component}/src/`)) return null;
    const candidates = codeExtensions.has(extname(path)) || styleExtensions.has(extname(path)) || extname(path) === '.json'
      ? [path] : [path, ...['.ts', '.tsx', '.js', '.mjs', '.json', '/index.ts', '/index.tsx', '/index.js'].map(suffix => path + suffix)];
    return candidates.find(candidate => sources.contents.has(candidate)) ?? null;
  };
  while (queue.length) {
    const path = queue.shift(); if (visited.has(path)) continue; visited.add(path);
    const text = sources.contents.get(path), row = sources.rows.find(item => item.path === path);
    assert.ok(row && row.bytes <= LIMITS.sourceModuleBytes);
    if (styleExtensions.has(extname(path))) { sourceStyles.push(row); continue; }
    if (!codeExtensions.has(extname(path))) { sourceAssets.push(row); continue; }
    const analysis = sourceAnalysis(ts, text, path);
    sourceGraph.push({ ...row, analysis });
    sourceHazards.push(...analysis.hazards.map(value => ({ path, ...value })));
    for (const ref of analysis.references) {
      const typeOnly = ['explicit-type', 'type-position-only-candidate'].includes(ref.kind);
      if (ref.specifier.startsWith('.')) {
        const resolved = sourceResolve(path, ref.specifier);
        if (!resolved) block('SOURCE_RELATIVE_REFERENCE_UNRESOLVED', { path, ...ref });
        else queue.push(resolved);
      } else {
        const edge = { from: path, ...ref, exactExternal: external.includes(ref.specifier) };
        sourceBare.push(edge);
        if (!typeOnly && !edge.exactExternal && !NAMED_INPUTS.includes(packageName(ref.specifier)))
          block('ADDITIONAL_NONEXTERNAL_SOURCE_IMPORT', edge);
      }
    }
  }
  if (sourceHazards.length) block('SOURCE_RUNTIME_LOADING_OR_IO_REQUIRES_REVIEW', { occurrences: sourceHazards.length });
  const themeInputs = sources.rows.filter(row => row.path.startsWith('packages/theme/'));
  const themeStyles = themeInputs.filter(row => styleExtensions.has(extname(row.path)));
  assert.ok(themeStyles.some(row => row.path === 'packages/theme/style/global.scss'));
  const namedPackages = NAMED_INPUTS.map(name => {
    const record = addPackage(name, componentPackage);
    if (!record) return { name, resolved: false };
    const importer = originalLock.importers[component]?.dependencies?.[name];
    const liveImporter = installedLock.importers[component]?.dependencies?.[name];
    const defaultEntry = chooseEntry(record.manifest, name), browserEntry = chooseEntry(record.manifest, name, 'browser');
    const entries = [defaultEntry, browserEntry].map(selection => {
      let file;
      try { file = !selection.unsupported && fileCandidate(record.root, selection.target); }
      catch (error) { selection.unsupported = error.message; }
      if (!file) return { ...selection, resolved: false };
      const input = safeInput(file, allowedRoots);
      return { ...selection, resolved: true, file: input.real, sha256: input.sha256, bytes: input.size };
    });
    const uses = sourceBare.filter(row => packageName(row.specifier) === name);
    if (defaultEntry.target !== browserEntry.target || defaultEntry.unsupported || browserEntry.unsupported || defaultEntry.browserMap)
      block('BROWSER_RESOLUTION_DIFFERS_OR_HAS_ALIASES', { name, defaultEntry, browserEntry });
    if (name !== '@ibiz/model-core' && (!lockVersionMatches(importer?.version, record.name, record.version) ||
        !lockVersionMatches(liveImporter?.version, record.name, record.version))) {
      block('NAMED_IMPORTER_VERSION_BINDING_MISMATCH', { name, installedVersion: record.version,
        immutableReference: importer?.version ?? null, liveReference: liveImporter?.version ?? null });
    }
    if (entries.some(row => !row.resolved)) block('NAMED_ENTRY_UNRESOLVED', { name, entries });
    return { name, version: record.version, resolved: true, manifestSha256: record.manifestSha256,
      originalSpecifier: originalComponent.dependencies?.[name] ?? null, importer, liveImporter, entries,
      references: uses, runtimeReferences: uses.filter(row => !['explicit-type', 'type-position-only-candidate'].includes(row.kind)).length,
      typeOnlyEliminationVerdict: uses.length && uses.every(row => ['explicit-type', 'type-position-only-candidate'].includes(row.kind))
        ? 'ALL_OBSERVED_USES_TYPE_POSITION_ONLY_TRANSFORM_NOT_RUN' : 'VALUE_OR_SIDE_EFFECT_REFERENCE_PRESENT',
      license: record.declaredLicense, licenseVerdict: record.licenseVerdict };
  });
  const dependencyGraph = [], dependencyHazards = [], moduleVisited = new Set(), moduleQueue = [];
  function enqueue(specifier, from) {
    if (external.includes(specifier)) return;
    if (builtins.has(specifier)) { block('NODE_BUILTIN_REQUIRES_BROWSER_DECISION', { specifier }); return; }
    const record = addPackage(packageName(specifier), from);
    if (!record) return;
    const selection = chooseEntry(record.manifest, specifier);
    if (selection.unsupported) { block('PACKAGE_ENTRY_SCHEMA_UNSUPPORTED', { name: record.name, selection }); return; }
    let file;
    try { file = fileCandidate(record.root, selection.target); }
    catch (error) { block('PACKAGE_ENTRY_ESCAPE_OR_UNSUPPORTED', { name: record.name, reason: error.message }); return; }
    if (!file) { block('DEPENDENCY_ENTRY_MISSING', { name: record.name, selection }); return; }
    moduleQueue.push({ file, package: record.manifestPath });
  }
  for (const edge of sourceBare) if (!edge.exactExternal && !['explicit-type', 'type-position-only-candidate'].includes(edge.kind))
    enqueue(edge.specifier, componentPackage);
  let graphBytes = 0;
  while (moduleQueue.length) {
    const item = moduleQueue.shift(), path = fs.realpathSync(item.file);
    if (moduleVisited.has(path)) continue;
    moduleVisited.add(path); assert.ok(moduleVisited.size <= LIMITS.graphModules, 'Dependency graph module bound exceeded');
    const input = safeInput(path, allowedRoots);
    const row = { file: path, package: item.package, bytes: input.size, sha256: input.sha256 };
    graphBytes += input.size; assert.ok(graphBytes <= LIMITS.dependencyGraphBytes);
    dependencyGraph.push(row);
    if (styleExtensions.has(extname(path))) { row.kind = 'style'; block('THIRD_PARTY_STYLE_TRANSFORM_REQUIRED', { file: path }); continue; }
    if (extname(path) === '.json') { JSON.parse(input.bytes); row.kind = 'json'; continue; }
    if (!codeExtensions.has(extname(path))) { row.kind = 'asset'; block('DEPENDENCY_ASSET_REQUIRES_LOADER', { file: path }); continue; }
    if (input.size > LIMITS.dependencyModuleBytes) { block('DEPENDENCY_PER_MODULE_SCAN_BOUND', { file: path, bytes: input.size }); continue; }
    let analysis;
    try { analysis = sourceAnalysis(ts, input.bytes.toString(), path); }
    catch (error) { block('DEPENDENCY_SYNTAX_UNSUPPORTED', { file: path, reason: error.message }); continue; }
    row.references = analysis.references;
    dependencyHazards.push(...analysis.hazards.map(value => ({ file: path, ...value })));
    for (const ref of analysis.references) {
      if (['explicit-type', 'type-position-only-candidate'].includes(ref.kind)) continue;
      if (ref.specifier.startsWith('.')) {
        const record = packages.get(item.package);
        let target;
        try { target = fileCandidate(record.root, relative(record.root, resolve(dirname(path), ref.specifier))); }
        catch (error) { block('DEPENDENCY_RELATIVE_ESCAPE', { file: path, specifier: ref.specifier }); continue; }
        if (!target) block('DEPENDENCY_RELATIVE_MISSING', { file: path, ...ref });
        else moduleQueue.push({ file: target, package: item.package });
      } else enqueue(ref.specifier, path);
    }
  }
  if (dependencyHazards.length) block('DEPENDENCY_DYNAMIC_ASSET_OR_IO_REQUIRES_REVIEW', { occurrences: dependencyHazards.length });
  // Full package inventories pin tool implementation bytes without importing or executing build plugins.
  const jsxManifest = join(app, 'node_modules/.pnpm/@vue+babel-plugin-jsx@1.1.5_@babel+core@7.23.2/node_modules/@vue/babel-plugin-jsx/package.json');
  const tools = [
    ['typescript', tsPath], ['yaml', yamlPath], ['rollup', rootRequire.resolve('rollup')],
    ['esbuild', rootRequire.resolve('esbuild')], ['@rollup/plugin-commonjs', rootRequire.resolve('@rollup/plugin-commonjs')],
    ['@rollup/plugin-node-resolve', rootRequire.resolve('@rollup/plugin-node-resolve')],
    ['@ibiz-template/cli', cliEntry], ['@ibiz-template/cli-core', cliRequire.resolve('@ibiz-template/cli-core')],
    ['postcss-scss', rootRequire.resolve('postcss-scss')],
    ['@rollup/plugin-json', createRequire(cliRequire.resolve('@ibiz-template/cli-core')).resolve('@rollup/plugin-json')],
    ['@vue/babel-plugin-jsx', createRequire(jsxManifest).resolve('@vue/babel-plugin-jsx')],
    ['@babel/core', createRequire(fs.realpathSync(jsxManifest)).resolve('@babel/core')],
    ['sass', rootRequire.resolve('sass')],
    ['rollup-plugin-scss', createRequire(cliRequire.resolve('@ibiz-template/cli-core')).resolve('rollup-plugin-scss')],
    ['postcss-value-parser', createRequire(cliRequire.resolve('@ibiz-template/cli-core')).resolve('postcss-value-parser')],
  ];
  const toolRecords = [];
  for (const [name, entry] of tools) {
    const record = addPackage(name, entry, 'tool');
    const input = safeInput(entry, allowedRoots);
    toolRecords.push({ name, version: record?.version, entry: input.real, entrySha256: input.sha256,
      manifestPath: record?.manifestPath, packageInventoryFingerprint: record?.inventory?.fingerprint });
  }
  const dependencyMetadata = [], metadataQueue = [...packages.values()], metadataSeen = new Set();
  while (metadataQueue.length) {
    const record = metadataQueue.shift(); if (metadataSeen.has(record.manifestPath)) continue; metadataSeen.add(record.manifestPath);
    if (['@ibiz-template/cli', '@ibiz-template/cli-core'].includes(record.name)) {
      record.dependencyTraversal = 'REFERENCE_RULES_ONLY_NOT_EXECUTED_BY_PROPOSED_BOUNDED_BUILDER';
      continue;
    }
    for (const kind of ['dependencies', 'optionalDependencies']) for (const [name, range] of Object.entries(record.manifest[kind] ?? {})) {
      const resolved = addPackage(name, record.manifestPath, record.categories.some(value => value.startsWith('tool'))
        ? 'tool-transitive' : 'declared-transitive', range);
      const candidates = record.lockCandidates.length ? record.lockCandidates : record.alternateLocalLockCandidates;
      const expected = candidates.length === 1 ? (candidates[0][kind]?.[name] ?? candidates[0].dependencies?.[name]) : null;
      if (resolved && candidates.length === 1 && !lockVersionMatches(expected, resolved.name, resolved.version))
        block('TRANSITIVE_LOCK_VERSION_BINDING_UNPROVEN', { from: record.manifestPath, name,
          installedVersion: resolved.version, lockedReference: expected ?? null });
      dependencyMetadata.push({ from: record.manifestPath, name, range, kind,
        resolved: resolved?.manifestPath ?? null, version: resolved?.version ?? null,
        lockedReference: expected ?? null, lockVersionMatches: !!resolved && lockVersionMatches(expected, resolved.name, resolved.version) });
      if (resolved && !metadataSeen.has(resolved.manifestPath)) metadataQueue.push(resolved);
    }
  }
  const cliCore = packages.get(toolRecords.find(row => row.name === '@ibiz-template/cli-core')?.manifestPath);
  const cliRules = ['dist/rollup/base-option/base-option.js', 'dist/rollup/bundle-option/bundle-option.js'].map(path => {
    const input = safeInput(join(cliCore.root, path), allowedRoots);
    return { path, sha256: input.sha256, bytes: input.size };
  });
  const modelCore = packages.values().find(record => record.name === '@ibiz/model-core');
  if (modelCore) block('TYPE_ONLY_ERASURE_AND_WORKSPACE_MODEL_AUTHENTICITY_UNPROVEN', { name: '@ibiz/model-core',
    observedRuntimeReferences: namedPackages.find(row => row.name === '@ibiz/model-core').runtimeReferences });
  block('TOOL_TRANSFORM_PARITY_NOT_EXECUTED', { originalCli: 'Vue JSX + nodeResolve default + CommonJS + esbuild + Babel/env + SCSS + terser',
    proposedCandidate: 'bounded original-entry SystemJS only; no declaration/full-package build; exact per-module child transform executor requires review' });
  block('CSS_CLOSURE_NOT_COMPILED_OR_SERVED', { directStyles: sourceStyles.length,
    rule: 'Do not silently drop styles or reuse CSS after later filter changes without exact reviewed style provenance' });
  block('PACKAGE_BYTE_HASHES_ARE_NOT_TARBALL_AUTHENTICATION_OR_LICENSE_COMPLETENESS', {});
  block('PATCHED_AMAP_PRISTINE_AND_APPLIED_PATCH_COMPARISON_UNPROVEN', {
    patch: originalLock.patchedDependencies?.['@amap/amap-jsapi-loader@1.0.1'] ?? null,
    installedEntrySha256: namedPackages.find(row => row.name === '@amap/amap-jsapi-loader')?.entries?.[0]?.sha256,
  });
  const postcssScssPath = rootRequire.resolve('postcss-scss');
  const postcssScss = createRequire(postcssScssPath)(postcssScssPath);
  const valueParserPath = toolRecords.find(row => row.name === 'postcss-value-parser').entry;
  const valueParser = createRequire(valueParserPath)(valueParserPath);
  const styleReferences = [], styleAssets = [];
  for (const input of [...sourceStyles, ...themeStyles]) {
    try {
      const result = styleAnalysis(postcssScss, valueParser, sources.contents.get(input.path), input.path);
      styleAssets.push(...result.assets);
      for (const ref of result.references) {
        if (/^sass:(color|list|map|math|meta|selector|string)$/.test(ref.specifier)) {
          styleReferences.push({ ...ref, resolved: 'PINNED_SASS_IMPLEMENTATION_BUILTIN',
            packageInventoryFingerprint: toolRecords.find(row => row.name === 'sass').packageInventoryFingerprint,
            verdict: 'BUILTIN_IMPLEMENTATION_PINNED_NOT_COMPILED' });
          continue;
        }
        const base = resolve('/', dirname(input.path), ref.specifier).slice(1);
        const variants = [base, base + '.scss', join(dirname(base), `_${base.split('/').at(-1)}.scss`)];
        const local = !isAbsolute(ref.specifier) && !ref.specifier.includes(':') && !ref.specifier.startsWith('~');
        const targets = local ? [...new Set(variants.filter(path => sources.contents.has(path)))] : [];
        const target = targets.length === 1 ? targets[0] : null;
        styleReferences.push({ ...ref, resolved: target ?? null,
          sha256: target ? sources.rows.find(row => row.path === target).sha256 : null,
          verdict: target ? 'IMMUTABLE_STYLE_INPUT_PINNED_NOT_COMPILED' : 'STYLE_REFERENCE_UNRESOLVED' });
        if (!target) block('STYLE_REFERENCE_UNRESOLVED_OR_AMBIGUOUS', { ...ref, candidates: targets });
      }
    } catch (error) { block('STYLE_PARSER_UNSUPPORTED', { path: input.path, reason: error.message }); }
  }
  if (styleAssets.length) block('STYLE_URL_ASSET_BYTES_AND_SERVING_UNPROVEN', { occurrences: styleAssets.length });
  const styleParser = safeInput(postcssScssPath, allowedRoots);
  const runtimeLoaders = sourceGraph.flatMap(row => [...sources.contents.get(row.path).matchAll(/(?:https?:\/\/[^\s'"`<>]+|monaco-editor@0\.52\.2\/min\/vs)/g)]
    .map(match => ({ path: row.path, value: match[0], verdict: 'RUNTIME_LOCATION_NOT_FETCHED_OR_AUTHENTICATED' })));
  const entries = sourceGraph.find(row => row.path === SOURCE_ENTRY)?.analysis.publicExports ?? [];
  const packageRecords = [...packages.values()].map(({ manifest, ...record }) => ({
    ...record, declaredDependencies: manifest.dependencies ?? {}, optionalDependencies: manifest.optionalDependencies ?? {},
    peerDependencies: manifest.peerDependencies ?? {}, exports: manifest.exports ?? null,
    browser: manifest.browser ?? null, scriptsNotExecuted: true,
  }));
  const plan = {
    contract: 'vue3-components-original-entry-local-closure-plan-v1', sourceCommit: selection.commit, sourceEntry: SOURCE_ENTRY,
    sourceSelection: { ...selection, defaultRevision: 'pagination', revisions: SOURCE_REVISIONS,
      baselineCommit: SOURCE_COMMIT, changedInputs: sourceChanges,
      dirtyWorktreeOverlaysAllowed: false, cssFromAnotherRevisionAllowed: false },
    readOnlyInspection: true, buildExecuted: false, compileAuthorized: false,
    priorProposalComparison: { proposalSha256: proposalInput.sha256, manifestSha256: oldManifestInput.sha256,
      baselineCommit: SOURCE_COMMIT, exactBaselinePriorInputSubsetVerified: oldManifest.inputs.length,
      selectedPriorInputSubsetUnchanged: oldManifest.inputs.length -
        sourceChanges.filter(row => oldManifest.inputs.some(old => old.path === row.path)).length,
      selectedChangesFromBaseline: sourceChanges.length, historicalRuntimeOrClosurePromoted: false },
    source: { scopes: sources.scopes, inputs: sources.rows, fingerprint: sources.fingerprint,
      graphIncludesTypeOnlyUpperBound: true,
      runtimeCandidateGraph: sourceGraph, directStyles: sourceStyles, assets: sourceAssets,
      bareReferences: sourceBare, runtimeHazards: sourceHazards, entryExportDeclarations: entries,
      styleReferences, runtimeLocations: runtimeLoaders },
    externalPolicy: { values: external, matching: 'exact original strings, no prefix promotion',
      originalCliForwardedDirectlyToRollup: true, originalNodeResolveBrowserOption: false,
      originalNodeResolveExtensions: ['.cjs', '.mjs', '.js', '.ts'], cliRules,
      everyNonexternalSourceBareReferenceEnumerated: true },
    namedPackages, packages: packageRecords, declaredDependencyEdges: dependencyMetadata,
    dependencyGraph: { inputs: dependencyGraph, bytes: graphBytes, hazards: dependencyHazards,
      resolutionScope: 'static module/main plus supported exports/import/default; browser alternatives retained as blockers' },
    tools: toolRecords, styleParser: { file: styleParser.real, sha256: styleParser.sha256, parsingOnly: true },
    styleClosure: {
      themePackage: { sourceCommit: selection.commit, inputs: themeInputs,
        fingerprint: sha(JSON.stringify(themeInputs)) },
      prefixContract: 'Original config injects @import of packages/theme/style/global.scss through the component workspace dependency',
      prefixEntry: themeStyles.find(row => row.path === 'packages/theme/style/global.scss'),
      references: styleReferences, urlAssets: styleAssets,
      publicCopyInputs: sources.rows.filter(row => row.path.startsWith(`${component}/public/`)),
      status: 'THEME_AND_SOURCE_STYLE_BYTES_PINNED_SASS_EXECUTION_AND_ASSET_SERVING_UNPROVEN',
    },
    localLock: { file: installedLockInput.real, sha256: installedLockInput.sha256, schema: '6.0' },
    applicationToolLock: { file: appLockInput.real, sha256: appLockInput.sha256, schema: '6.0',
      provenance: 'CURRENT_LOCAL_BYTES_PINNED_NOT_AN_IMMUTABLE_COMPONENT_SOURCE_INPUT' },
    platform: { node: process.version, platform: process.platform, arch: process.arch,
      glibcVersionRuntime: process.report.getReport().header.glibcVersionRuntime,
      nodeExecutableSha256: executableDigest(process.execPath) },
    budget: { limits: LIMITS, inventory: packageBudget, build: {
      mainNodeOldSpaceMiB: 256, transformChildOldSpaceMiB: 128, maxTransformChildren: 1,
      mainRssCapMiB: 448, childRssCapMiB: 256, aggregateRssCapMiB: 768,
      perProcessRssCapMiB: 512, originalOneGiBAggregateProposalApproved: false,
      noParallelBuildServerBrowser: true, enforcement: 'poll owned PID/starttime/exe current-image RSS+VmHWM; abort and retain receipt on any bound',
    } },
    builderPlan: {
      status: 'BLOCKED_PENDING_INPUT_AND_TRANSFORM_REVIEW', outputFormat: 'system', entry: SOURCE_ENTRY,
      preserveEntryAndReachableExports: true, inventedOrSingleComponentExportsAllowed: false,
      externalChangesAllowed: false, sourcemap: true, minification: false,
      outputs: 'one fresh private System.register output collection plus exact source/module/style/tool manifests',
      executionCommandTemplate: 'node --max-old-space-size=256 <pinned-rollup/dist/bin/rollup> --config <fresh-private/approved-original-entry.config.mjs> --input <pinned-source-export>/components/ibiz-next-vue3/src/index.ts --format system --dir <fresh-private/output> --entryFileNames index.system.js --sourcemap',
      exactRollupBin: (() => {
        const tool = packages.get(toolRecords.find(row => row.name === 'rollup').manifestPath);
        const input = safeInput(join(tool.root, 'dist/bin/rollup'), allowedRoots);
        return { file: input.real, sha256: input.sha256 };
      })(),
      transformChildContract: {
        maximumConcurrentChildren: 1,
        orderPerModule: ['direct pinned esbuild native executable: TS/TSX to ESNext with JSX preserved, no bundle',
          'after native child exits, pinned Node+Babel JSX transform in one child, configFile:false/babelrc:false, ion-* custom element predicate'],
        dynamicChildSpawningByTransformDisallowed: true,
        sourceModuleByteLimit: LIMITS.sourceModuleBytes,
        thirdPartyModuleByteLimit: LIMITS.dependencyModuleBytes,
        note: 'No such config/transform executor is generated or run in this read-only delivery; it requires review before compilation',
      },
      commandIsExecutableInThisDelivery: false,
      stages: ['verify commit blobs/local package/tool byte hashes', 'export only pinned source inputs to a fresh private source root',
        'review exact resolver/browser/type/asset/style blockers', 'one sequential transform child per module with content-addressed private cache',
        'Rollup original src/index.ts with exact configured externals and reviewed CommonJS/JSON/JSX/TS/style handlers',
        'verify System.register imports/export set and output fingerprints, exit all build children',
        'separate authorized source-server selection may load original @ibiz-template/vue3-components namespace only from complete reviewed output collection'],
      rollback: 'stop only owned build/server tree using exact identity; remove private override selection and return to default real dependency; never overwrite shared dist/node_modules',
      laterFilterCommitPolicy: 'new explicit immutable source input and separate manifest; dirty worktree overlays forbidden',
    },
    blockers, verification: { declaredLicenseScopesPreserved: true, unknownsNotPromoted: true,
      currentNodePeakRssKiB: Number(fs.readFileSync('/proc/self/status', 'utf8').match(/^VmHWM:\s+(\d+) kB$/m)?.[1]),
      nodeVersion: process.version, sourceFingerprint: sources.fingerprint,
      dependencyInputFingerprint: sha(JSON.stringify(dependencyGraph.map(({ file, sha256 }) => ({ file, sha256 })))),
      packageInventoryFingerprint: sha(JSON.stringify(packageRecords.map(record => ({ name: record.name, version: record.version,
        manifestSha256: record.manifestSha256, inventory: record.inventory?.fingerprint })))),
    },
  };
  assert.ok(plan.verification.currentNodePeakRssKiB > 0 && plan.verification.currentNodePeakRssKiB < 512 * 1024,
    'Planner process-image RSS limit exceeded');
  // Detect changes across this inspection as well as changes during individual reads.
  const verifyInput = (file, digest) => assert.equal(safeInput(file, allowedRoots).sha256, digest, 'Local closure input changed during inspection');
  for (const record of packageRecords) {
    verifyInput(record.manifestPath, record.manifestSha256);
    for (const input of record.inventory?.files ?? []) verifyInput(join(record.root, input.path), input.sha256);
  }
  for (const input of dependencyGraph) verifyInput(input.file, input.sha256);
  for (const input of namedPackages.flatMap(record => record.entries ?? []).filter(row => row.resolved))
    verifyInput(input.file, input.sha256);
  assert.equal(safeInput(installedLockInput.real, [repo], LIMITS.metadataBytes).sha256, installedLockInput.sha256);
  assert.equal(safeInput(appLockInput.real, [app], LIMITS.metadataBytes).sha256, appLockInput.sha256);
  assert.equal(executableDigest(process.execPath), plan.platform.nodeExecutableSha256);
  plan.verification.allRecordedLocalInputsRehashedAfterInspection = true;
  plan.verification.currentNodePeakRssKiB = Number(fs.readFileSync('/proc/self/status', 'utf8').match(/^VmHWM:\s+(\d+) kB$/m)?.[1]);
  assert.ok(plan.verification.currentNodePeakRssKiB < 512 * 1024, 'Final planner process-image RSS limit exceeded');
  return plan;
}

export function sanitizedClosureSummary(plan) {
  return {
    contract: plan.contract, sourceCommit: plan.sourceCommit, entry: plan.sourceEntry,
    sourceRevision: plan.sourceSelection?.name ?? null,
    baselineComparison: plan.priorProposalComparison ?? null,
    changedSourceInputs: plan.sourceSelection?.changedInputs ?? [],
    sourceInputs: plan.source.inputs.length, sourceFingerprint: plan.source.fingerprint,
    codeModules: plan.source.runtimeCandidateGraph.length,
    codeBytes: plan.source.runtimeCandidateGraph.reduce((sum, row) => sum + row.bytes, 0),
    styles: plan.source.directStyles.length,
    styleBytes: plan.source.directStyles.reduce((sum, row) => sum + row.bytes, 0),
    exactExternalCount: plan.externalPolicy.values.length,
    namedPackages: plan.namedPackages.map(row => ({ name: row.name, version: row.version ?? null,
      resolved: row.resolved, runtimeReferences: row.runtimeReferences, typeOnlyEliminationVerdict: row.typeOnlyEliminationVerdict,
      entries: row.entries?.map(({ mode, field, target, sha256, bytes, resolved, unsupported }) =>
        ({ mode, field, target, sha256, bytes, resolved, unsupported })),
      license: row.license ?? null, licenseVerdict: row.licenseVerdict })),
    packages: plan.packages.length, dependencyModules: plan.dependencyGraph.inputs.length,
    dependencyBytes: plan.dependencyGraph.bytes, packageInventory: plan.budget.inventory,
    packageInventoryFingerprint: plan.verification.packageInventoryFingerprint,
    dependencyInputFingerprint: plan.verification.dependencyInputFingerprint,
    immutableThemeFingerprint: plan.styleClosure?.themePackage.fingerprint ?? null,
    themeInputs: plan.styleClosure?.themePackage.inputs.length ?? 0,
    styleReferences: plan.styleClosure?.references.length ?? 0,
    unresolvedStyleReferences: plan.styleClosure?.references.filter(row => row.verdict === 'STYLE_REFERENCE_UNRESOLVED').length ?? 0,
    unprovenStyleAssets: plan.styleClosure?.urlAssets.length ?? 0,
    locks: { component: plan.localLock?.sha256 ?? null, applicationTools: plan.applicationToolLock?.sha256 ?? null },
    platform: plan.platform ?? null,
    tools: plan.tools.map(({ name, version, entrySha256, packageInventoryFingerprint }) =>
      ({ name, version, entrySha256, packageInventoryFingerprint })),
    blockerCounts: Object.fromEntries([...new Set(plan.blockers.map(row => row.code))].sort()
      .map(code => [code, plan.blockers.filter(row => row.code === code).length])),
    budget: plan.budget.build, measuredNodePeakRssKiB: plan.verification.currentNodePeakRssKiB,
    buildExecuted: false, compileAuthorized: false, parentGateClosed: false,
    fullPrivatePlanSha256: sha(JSON.stringify(plan)),
  };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ strict: true, options: {
    'private-output': { type: 'string' }, 'source-revision': { type: 'string', default: 'pagination' },
  } });
  const plan = prepareVue3ComponentsRuntimeCandidate({ sourceRevision: values['source-revision'] });
  const summary = sanitizedClosureSummary(plan);
  const serializedPlan = `${JSON.stringify(plan, null, 2)}\n`;
  JSON.stringify(summary);
  summary.receiptSerializationPeakRssKiB = Number(fs.readFileSync('/proc/self/status', 'utf8')
    .match(/^VmHWM:\s+(\d+) kB$/m)?.[1]);
  assert.ok(summary.receiptSerializationPeakRssKiB > 0 && summary.receiptSerializationPeakRssKiB < 512 * 1024,
    'Planner receipt serialization process-image RSS limit exceeded');
  if (values['private-output']) {
    const directory = resolve(values['private-output']), root = join(workspaceDefault, '.artifacts');
    assert.ok(inside(root, directory) && dirname(directory) === root &&
      directory.split(sep).at(-1).startsWith('l02-shared-components-closure-'), 'Fresh owned private output required');
    assert.ok(!fs.existsSync(directory), 'Private output already exists');
    fs.mkdirSync(directory, { mode: 0o700 });
    fs.writeFileSync(join(directory, 'closure.private.json'), serializedPlan, { flag: 'wx', mode: 0o600 });
    fs.writeFileSync(join(directory, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  }
  console.log(JSON.stringify(summary, null, 2));
}
