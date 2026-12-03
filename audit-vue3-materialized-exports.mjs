#!/usr/bin/env node
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import Module, { createRequire, syncBuiltinESMExports } from 'node:module';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { StringDecoder } from 'node:string_decoder';

const self = fileURLToPath(import.meta.url);
const workspace = basename(dirname(self)).startsWith('l02-materialized-export-audit-')
  ? resolve(dirname(self), '../..') : resolve(dirname(self), '..');
const nativeRead = fs.readFileSync.bind(fs), nativeOpen = fs.openSync.bind(fs);
const hash = value => createHash('sha256').update(value).digest('hex');
const read = file => nativeRead(file, 'utf8'), json = file => JSON.parse(read(file));
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let outputBudget = null;
const inside = (root, file) => {
  const part = relative(root, file);
  return part === '' || (!isAbsolute(part) && part !== '..' && !part.startsWith('..' + sep));
};
const label = node => node.name ?? node.value;
function fail(code, detail) { const error = new Error(`${code}: ${detail}`); error.code = code; throw error; }
function need(value, code, detail = '') { if (!value) fail(code, detail); }
function write(file, data) {
  if (outputBudget) {
    need(inside(outputBudget.root, file), 'WRITE_OUTSIDE_EXCLUSIVE_OUTPUT', file);
    const bytes = Buffer.byteLength(data);
    need(outputBudget.bytes + bytes <= LIMITS.output, 'TOTAL_OUTPUT_BYTE_BOUND', file);
    outputBudget.bytes += bytes;
    fs.appendFileSync(join(outputBudget.root, 'output-usage.private.jsonl'),
      JSON.stringify({ file: relative(outputBudget.root, file), bytes }) + '\n', { mode: 0o600 });
  }
  fs.mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, data, { flag: 'wx', mode: 0o600 });
}
function receipt(file, data) { write(file, JSON.stringify(data, null, 2) + '\n'); }
function setOutputBudget(root) {
  const file = join(root, 'output-usage.private.jsonl'); let bytes = 0;
  if (fs.existsSync(file)) {
    need(fs.statSync(file).size < 1024 ** 2, 'OUTPUT_USAGE_BOUND');
    for (const line of read(file).trim().split('\n').filter(Boolean)) bytes += JSON.parse(line).bytes;
  }
  outputBudget = { root, bytes };
}
export const LIMITS = Object.freeze({ modules: 4000, records: 16000, edges: 24000, perCode: 2 * 1024 ** 2,
  perMap: 8 * 1024 ** 2, manifest: 16 * 1024 ** 2, shard: 2 * 1024 ** 2, batch: 8,
  ledger: 16 * 1024 ** 2, output: 48 * 1024 ** 2, facts: 512 * 1024,
  mainHeap: 256, mainKiB: 448 * 1024, controller: 160 * 1024 ** 2, compile: 576 * 1024 ** 2,
  launcher: 32 * 1024 ** 2, aggregate: 768 * 1024 ** 2, childHeap: 128, childKiB: 256 * 1024,
  everyKiB: 512 * 1024, phaseMs: 570000, compileSeconds: 580, controllerSeconds: 590,
  maxResolvedNames: 200000, resolveSteps: 4000000 });
export const BASIS = Object.freeze({
  root: '.artifacts/l02-shared-components-linked-candidate-20261203-r5',
  builder: 'ad9448352f11ca158054596eda22ded5bc6262a07d13aaa10ec4748b80b0e706',
  manifest: '14a225d03b118db91a78459a06ff45ee95bad97b9763165b92a5f099b06caa4e',
  audit: 'cd38ec4ab5109d1fa862e0ababa0108cda0687fef9a3e09843f40bd511ca7567',
  checkpoint: 'a28f9dab37592df1ceb2c987e856c240bd7223f30cb0088aa170feaa27c141b2',
  modules: 1401, metadata: 19, publicNames: 194, styles: 264, providers: 38, checkpoints: 56,
});
export const FROZEN = Object.freeze({
  'scripts/probe-vue3-forwarding-maps.mjs': 'a921b77921d4de47344f5ff0645dee18d68e966597be8f9380eb837657ed8788',
  'scripts/tests/probe-vue3-forwarding-maps.test.mjs': '55e713d7bafc05034095d107baa9ea71475cbf37dfc4cb6fe6c3281da7165c59',
  'scripts/docs/L02-FORWARDING-MAPS-20261203.md': '455f68171af61b45af6bffd360bb5999970941cec60a62362e105ef0857dc926',
  'scripts/records/l02-forwarding-maps-20261203.json': 'bb5eb847e27ec4006dd74f75d67e386e7e3b357f64cb4be6c0f5e4e3fe67dfaf',
  'scripts/build-vue3-components-linked-candidate.mjs': 'ad9448352f11ca158054596eda22ded5bc6262a07d13aaa10ec4748b80b0e706',
});
export function pin(file, bound = LIMITS.manifest) {
  const real = fs.realpathSync(file);
  need(real === resolve(file), 'SYMLINK_INPUT_IDENTITY', file);
  const fd = nativeOpen(real, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const before = fs.fstatSync(fd); need(before.isFile() && before.size <= bound, 'INPUT_BYTE_BOUND', real);
    const buffer = Buffer.alloc(65536), digest = createHash('sha256'); let count, bytes = 0;
    while ((count = fs.readSync(fd, buffer, 0, buffer.length, null))) { digest.update(buffer.subarray(0, count)); bytes += count; }
    const after = fs.fstatSync(fd);
    need(bytes === before.size && after.size === before.size && after.ino === before.ino &&
      after.mtimeMs === before.mtimeMs, 'INPUT_CHANGED_DURING_HASH', real);
    return { file: real, bytes, sha256: digest.digest('hex') };
  } finally { fs.closeSync(fd); }
}
export function assertPin(expected, bound = LIMITS.manifest) {
  const actual = pin(expected.file, bound);
  need(actual.sha256 === expected.sha256 && (expected.bytes === undefined || actual.bytes === expected.bytes),
    'INPUT_PIN_DRIFT', expected.file); return actual;
}
export function verifyStyleContract(expectedStyles, audit, integration, track,
  { sourceRoots = 263, actualRoots = BASIS.styles } = {}) {
  const canonicalPath = file => typeof file === 'string' && file.length > 0 &&
    !file.includes('\0') && isAbsolute(file) && resolve(file) === file;
  const pinnedRecord = row => row && typeof row === 'object' && !Array.isArray(row) &&
    canonicalPath(row.file) && Number.isSafeInteger(row.bytes) && row.bytes >= 0 &&
    typeof row.sha256 === 'string' && /^[a-f0-9]{64}$/.test(row.sha256) &&
    typeof row.origin === 'string' && row.origin.length > 0;
  need(Number.isSafeInteger(sourceRoots) && sourceRoots > 0 &&
    Number.isSafeInteger(actualRoots) && actualRoots >= sourceRoots, 'STYLE_CONTRACT_COUNTS');
  need(Array.isArray(expectedStyles) && expectedStyles.every(canonicalPath), 'STYLE_EXPECTED_STRING_SCHEMA');
  const expected = new Set(expectedStyles);
  need(expected.size === expectedStyles.length, 'STYLE_EXPECTED_DUPLICATE');
  need(expected.size === sourceRoots, 'STYLE_EXPECTED_ROOT_COUNT');
  need(Array.isArray(audit?.styles) && audit.styles.every(pinnedRecord), 'STYLE_ACTUAL_PIN_SCHEMA');
  const actual = new Set(audit.styles.map(row => row.file));
  need(actual.size === audit.styles.length, 'STYLE_ACTUAL_DUPLICATE');
  need(actual.size === actualRoots && [...expected].every(file => actual.has(file)), 'STYLE_POLICY_COMPLETENESS');
  need(audit.stylesEager === true && audit.allRequired263SourceRootsPresent === true &&
    integration?.allRequiredStylesPresent === true, 'STYLE_POLICY_FLAGS');
  need(pinnedRecord(audit.theme) && equal(audit.styles, integration.styles) &&
    equal(audit.theme, integration.theme), 'STYLE_THEME_SUBSTITUTION');
  need(typeof track === 'function', 'STYLE_PIN_TRACKER_REQUIRED');
  for (const row of [...audit.styles, audit.theme]) {
    const checked = track(row);
    need(checked?.file === row.file && checked.bytes === row.bytes && checked.sha256 === row.sha256,
      'STYLE_TRACKED_PIN_DIFFERENCE', row.file);
  }
  return { sourceRoots: expected.size, actualRoots: actual.size,
    dependencyRoots: audit.styles.filter(row => !expected.has(row.file)).map(row => row.file),
    trackedPins: audit.styles.length + 1 };
}
export async function helpers() {
  for (const [file, expected] of Object.entries(FROZEN))
    need(pin(join(workspace, file)).sha256 === expected, 'FROZEN_DRIFT', file);
  const linked = await import(pathToFileURL(join(workspace, 'scripts/build-vue3-components-linked-candidate.mjs')));
  linked.assertFrozen();
  const support = await import(pathToFileURL(join(workspace, 'scripts/build-vue3-components-runtime-candidate.mjs')));
  return { linked, support };
}
export function freshRoot(file) {
  const root = resolve(file);
  need(dirname(root) === fs.realpathSync(join(workspace, '.artifacts')) &&
    /^l02-materialized-export-audit-[a-z0-9-]+$/.test(basename(root)), 'EXCLUSIVE_OUTPUT_PATH', root);
  need(!fs.existsSync(root), 'OUTPUT_NOT_FRESH', root);
  fs.mkdirSync(root, { mode: 0o700 }); return root;
}
export function writeIndex(output, name, values, batchSize = LIMITS.batch, keyOf = row => row.id) {
  need(/^[a-z][a-z0-9-]*$/.test(name) && values.length <= LIMITS.records, 'INDEX_BOUND', name);
  const keys = new Set(), shards = [];
  for (let start = 0; start < values.length; start += batchSize) {
    const rows = values.slice(start, start + batchSize).map((data, offset) => {
      const key = keyOf(data); need(typeof key === 'string' && !keys.has(key), 'DUPLICATE_INDEX_KEY', key); keys.add(key);
      return { index: start + offset, key, sha256: hash(JSON.stringify(data)), data };
    });
    const file = join(output, 'records', name, String(shards.length).padStart(5, '0') + '.json');
    const body = JSON.stringify(rows); need(Buffer.byteLength(body) <= LIMITS.shard, 'SHARD_BYTE_BOUND', name);
    write(file, body);
    shards.push({ ...pin(file, LIMITS.shard), start, count: rows.length });
  }
  return { name, count: values.length, batchSize, shards };
}
export function readBatch(output, index, batch) {
  need(/^[a-z][a-z0-9-]*$/.test(index.name) && index.count <= LIMITS.records &&
    index.batchSize > 0 && index.batchSize <= 32, 'INVALID_INDEX', index.name);
  need(index.shards.length === Math.ceil(index.count / index.batchSize), 'INDEX_COMPLETENESS', index.name);
  const shard = index.shards[batch];
  need(shard && shard.start === batch * index.batchSize &&
    shard.count === Math.min(index.batchSize, index.count - shard.start), 'SHARD_SEQUENCE', index.name);
  need(shard.file === join(output, 'records', index.name, String(batch).padStart(5, '0') + '.json'),
    'SHARD_PATH_SUBSTITUTION', shard.file);
  assertPin(shard, LIMITS.shard); const rows = json(shard.file);
  need(rows.length === shard.count, 'SHARD_COUNT', index.name);
  rows.forEach((row, offset) => {
    need(row.index === shard.start + offset && hash(JSON.stringify(row.data)) === row.sha256 &&
      typeof row.key === 'string', 'SHARD_RECORD_SUBSTITUTION', index.name);
  }); return rows;
}
export function* readIndex(output, index) {
  const keys = new Set(); let count = 0;
  for (let batch = 0; batch < index.shards.length; batch++) for (const row of readBatch(output, index, batch)) {
    need(!keys.has(row.key), 'DUPLICATE_INDEX_KEY', row.key); keys.add(row.key); count++; yield row;
  }
  need(count === index.count, 'INDEX_COMPLETENESS', index.name);
}
export const VERIFIED_SCHEMA = 'verified-export-audit-pin-partitions-v1';
export function planPinPartitions(count, recordsPerGroup = LIMITS.records) {
  need(Number.isSafeInteger(count) && count > 0 && count <= 50000 &&
    Number.isSafeInteger(recordsPerGroup) && recordsPerGroup > 0 && recordsPerGroup <= LIMITS.records,
  'PIN_PARTITION_BOUND');
  return Array.from({ length: Math.ceil(count / recordsPerGroup) }, (_, sequence) => ({
    sequence, label: 'origin-pins-' + String(sequence).padStart(5, '0'),
    start: sequence * recordsPerGroup, count: Math.min(recordsPerGroup, count - sequence * recordsPerGroup),
  }));
}
function pinDigest(rows, known = new Map()) {
  const digest = createHash('sha256');
  for (const row of rows) {
    need(row && typeof row.file === 'string' && isAbsolute(row.file) && resolve(row.file) === row.file &&
      Number.isSafeInteger(row.bytes) && row.bytes >= 0 && /^[a-f0-9]{64}$/.test(row.sha256) &&
      equal(Object.keys(row).sort(), ['bytes', 'file', 'sha256']), 'PARTITION_PIN_SCHEMA');
    const prior = known.get(row.file);
    need(!prior || (prior.bytes === row.bytes && prior.sha256 === row.sha256),
      'CONFLICTING_PARTITION_PIN', row.file);
    need(!prior, 'DUPLICATE_PARTITION_PIN', row.file); known.set(row.file, row);
    digest.update(JSON.stringify({ file: row.file, bytes: row.bytes, sha256: row.sha256 }) + '\n');
  }
  return digest.digest('hex');
}
export function writePinPartitions(output, values, ledger, recordsPerGroup = LIMITS.records) {
  const plan = planPinPartitions(values.length, recordsPerGroup), digest = pinDigest(values);
  need(ledger.records === values.length && ledger.pin.file === join(output, 'verified-inputs.private.jsonl') &&
    ledger.pin.sha256 === digest, 'PIN_PARTITION_LEDGER_BINDING');
  assertPin(ledger.pin, LIMITS.ledger);
  const groups = plan.map(group => {
    const rows = values.slice(group.start, group.start + group.count);
    const index = writeIndex(output, group.label, rows, 32, row => row.file);
    const file = join(output, 'pin-groups', String(group.sequence).padStart(5, '0') + '.json');
    receipt(file, { schema: 'verified-origin-pin-group-v1', ...group, recordsSha256: pinDigest(rows), index });
    return { ...group, header: pin(file, LIMITS.shard) };
  });
  return { schema: 'verified-origin-pin-partitions-v1', maxRecordsPerIndex: LIMITS.records,
    recordsPerGroup, count: values.length, recordsSha256: digest, ledger, groups };
}
export function readVerifiedPins(output, verified) {
  need(verified?.schema === VERIFIED_SCHEMA && !Object.hasOwn(verified, 'pinsIndex'),
    'VERIFIED_PIN_SCHEMA');
  const catalog = verified.pinPartitions, ledger = verified.ledger;
  need(catalog?.schema === 'verified-origin-pin-partitions-v1' && catalog.maxRecordsPerIndex === LIMITS.records,
    'PIN_PARTITION_SCHEMA');
  const plan = planPinPartitions(catalog.count, catalog.recordsPerGroup);
  need(equal(catalog.ledger, ledger) && ledger.records === catalog.count &&
    ledger.pin.file === join(output, 'verified-inputs.private.jsonl') &&
    catalog.recordsSha256 === ledger.pin.sha256, 'PIN_PARTITION_LEDGER_BINDING');
  need(Array.isArray(catalog.groups) && catalog.groups.length === plan.length, 'PIN_PARTITION_COMPLETENESS');
  const known = new Map(), digest = createHash('sha256');
  for (const group of plan) {
    const descriptor = catalog.groups[group.sequence];
    need(descriptor && group.sequence === descriptor.sequence && group.label === descriptor.label &&
      group.start === descriptor.start && group.count === descriptor.count, 'PIN_GROUP_SEQUENCE');
    need(descriptor.header?.file === join(output, 'pin-groups', String(group.sequence).padStart(5, '0') + '.json'),
      'PIN_GROUP_PATH');
    assertPin(descriptor.header, LIMITS.shard); const header = json(descriptor.header.file);
    need(header.schema === 'verified-origin-pin-group-v1' && header.sequence === group.sequence &&
      header.label === group.label && header.start === group.start && header.count === group.count &&
      header.index?.name === group.label && header.index.count === group.count && header.index.batchSize === 32,
    'PIN_GROUP_HEADER_SUBSTITUTION');
    const rows = [...readIndex(output, header.index)].map(row => {
      need(row.key === row.data.file, 'PIN_RECORD_KEY_SUBSTITUTION'); return row.data;
    });
    need(pinDigest(rows, known) === header.recordsSha256, 'PIN_GROUP_DIGEST');
    for (const row of rows) digest.update(JSON.stringify({ file: row.file, bytes: row.bytes, sha256: row.sha256 }) + '\n');
  }
  need(known.size === catalog.count && digest.digest('hex') === catalog.recordsSha256,
    'PIN_PARTITION_LEDGER_DIGEST');
  return known;
}
function partitionEvidence(verified, known) {
  return { schema: verified.pinPartitions.schema, records: known.size,
    recordsSha256: verified.pinPartitions.recordsSha256,
    groups: verified.pinPartitions.groups.map(row => row.header) };
}
function binding(output, manifest) {
  return { builder: manifest.builderSha256, manifest: pin(join(output, 'build-inputs.private.json')).sha256 };
}
export function checkpoint(output, manifest, name, data, inputs = []) {
  need(/^[a-z][a-z0-9-]+$/.test(name), 'CHECKPOINT_NAME', name);
  const file = join(output, 'checkpoints', name + '.json');
  receipt(file, { binding: binding(output, manifest), inputs, data });
  return pin(file);
}
export function readCheckpoint(output, manifest, name) {
  const file = join(output, 'checkpoints', name + '.json'), value = json(file);
  need(equal(value.binding, binding(output, manifest)), 'CHECKPOINT_BASIS_DRIFT', name);
  for (const row of value.inputs) assertPin(row);
  return { data: value.data, pin: pin(file) };
}
export function toolset(manifest) {
  const seals = new Map(manifest.files.map(row => [row.file, row])), used = new Map();
  const original = Module._resolveFilename, roots = [], denied = [];
  function inspect(file) {
    const real = fs.realpathSync(file), expected = seals.get(real);
    need(expected, 'UNSEALED_TOOL_INPUT', real);
    if (!used.has(real)) used.set(real, assertPin(expected, 32 * 1024 ** 2));
  }
  function load(name) {
    const row = manifest.toolEntries.find(row => row.name === name); need(row, 'UNPINNED_TOOL', name);
    need(assertPin({ file: row.entry, sha256: row.entrySha256 }).sha256 === row.entrySha256, 'TOOL_ENTRY_DRIFT', name);
    const req = createRequire(row.entry);
    Module._resolveFilename = function (specifier, parent, ...args) {
      const found = Reflect.apply(original, this, [specifier, parent, ...args]);
      if (!Module.isBuiltin(found)) {
        const file = fs.realpathSync(found);
        if (!seals.has(file)) {
          denied.push({ specifier, from: parent?.filename, file });
          const error = new Error(`UNSEALED_OPTIONAL_TOOL: ${file}`); error.code = 'MODULE_NOT_FOUND'; throw error;
        }
        inspect(file);
      }
      return found;
    };
    let value; try { value = req(row.entry); } finally { Module._resolveFilename = original; }
    roots.push(req.cache[row.entry]); return value;
  }
  const babel = load('@babel/core'), mapPackage = manifest.manifests.find(row => row.name === 'source-map-js');
  need(mapPackage, 'MISSING_SOURCE_MAP_TOOL');
  const entry = createRequire(mapPackage.file).resolve(mapPackage.root); inspect(entry);
  const req = createRequire(entry), maps = req(entry); roots.push(req.cache[entry]);
  function auditLoaded() {
    const visited = new Set();
    function visit(module) {
      if (!module || visited.has(module.id)) return; visited.add(module.id);
      inspect(module.filename); module.children.forEach(visit);
    }
    roots.forEach(visit); return [...used.values()];
  }
  auditLoaded();
  return { babel, SourceMapConsumer: maps.SourceMapConsumer, auditLoaded, denied,
    loadAdditional: load };
}

function structuralHash(babel, ast) {
  const digest = createHash('sha256'), ignored = new Set(['start', 'end', 'loc', 'extra', 'tokens',
    'comments', 'leadingComments', 'trailingComments', 'innerComments', 'errors']);
  function visit(value) {
    if (Array.isArray(value)) { digest.update('['); value.forEach(visit); digest.update(']'); return; }
    if (value && typeof value === 'object') {
      digest.update('{');
      for (const key of Object.keys(value).filter(key => !ignored.has(key)).sort()) {
        digest.update(JSON.stringify(key)); visit(value[key]);
      }
      digest.update('}'); return;
    }
    digest.update(JSON.stringify(value) ?? 'undefined');
  }
  visit(ast.program); return digest.digest('hex');
}
// The returned object contains only compact facts. No AST, scope or map consumer escapes.
export function extractFacts(babel, code, id, actualFile, resolveReference) {
  need(Buffer.byteLength(code) <= LIMITS.perCode, 'MODULE_BYTE_BOUND', actualFile);
  const findings = [], add = (code, detail, node) => findings.push({ code, detail, line: node?.loc?.start.line ?? null });
  let ast;
  try { ast = babel.parseSync(code, { filename: actualFile, configFile: false, babelrc: false, sourceType: 'module' }); }
  catch (error) { return { id, actualFile, imports: [], locals: [], explicit: [], stars: [], references: [],
    findings: [{ code: 'UNSUPPORTED_MODULE_PARSE', detail: error.message }], astHash: null }; }
  const imports = [], explicit = [], stars = [], references = [], locals = [], locations = [];
  let program;
  babel.traverse(ast, { Program(path) { program = path; } });
  for (const [name, value] of Object.entries(program.scope.bindings))
    if (!value.path.isImportSpecifier() && !value.path.isImportDefaultSpecifier() && !value.path.isImportNamespaceSpecifier())
      locals.push({ name, kind: value.kind, declarationType: value.path.type });
  const edgeByStart = new Map();
  function reference(path, source, kind) {
    try {
      const target = resolveReference(source.value, kind, path.node.start, references.length);
      need(target?.id, 'UNRESOLVED_RECORDED_EDGE', source.value);
      references.push({ kind, target: target.id, external: target.external === true });
      edgeByStart.set(path.node.start, target);
      source.value = target.external ? `provider:${target.id}` : `module:${target.id}`;
      if (source.extra) delete source.extra;
    } catch (error) { add(error.code ?? 'UNRESOLVED_RECORDED_EDGE', error.message, source); }
  }
  babel.traverse(ast, {
    ImportDeclaration(path) { reference(path, path.node.source, 'import'); },
    ExportNamedDeclaration(path) { if (path.node.source) reference(path, path.node.source, 'export'); },
    ExportAllDeclaration(path) { reference(path, path.node.source, 'export'); },
    CallExpression(path) {
      if (path.node.callee.type === 'Import') {
        if (path.node.arguments.length === 1 && path.node.arguments[0].type === 'StringLiteral')
          reference(path, path.node.arguments[0], 'dynamic');
        else add('NONLITERAL_DYNAMIC_IMPORT', 'runtime-dependent module reference', path.node);
      }
      if (path.node.callee.type === 'Identifier' && path.node.callee.name === 'require' && !path.scope.getBinding('require'))
        add('RESIDUAL_UNSHADOWED_REQUIRE', 'not a proven ESM input', path.node);
    },
    ReferencedIdentifier(path) {
      if (['module', 'exports'].includes(path.node.name) && !path.scope.getBinding(path.node.name))
        add('RESIDUAL_COMMONJS_GLOBAL', path.node.name, path.node);
    },
    AwaitExpression(path) { if (!path.getFunctionParent()) add('TOP_LEVEL_AWAIT_UNSUPPORTED', 'static slice', path.node); },
  });
  const outer = declaration => Object.keys(babel.types.getOuterBindingIdentifiers(declaration));
  for (const item of ast.program.body) {
    const target = edgeByStart.get(item.start);
    if (item.type === 'ImportDeclaration') {
      if (item.assertions?.length || item.attributes?.length) add('IMPORT_ATTRIBUTES_UNSUPPORTED', 'review required', item);
      if (!target) continue;
      for (const specifier of item.specifiers) imports.push({ local: specifier.local.name, target: target.id,
        external: target.external === true, imported: specifier.type === 'ImportDefaultSpecifier' ? 'default' :
          specifier.type === 'ImportNamespaceSpecifier' ? '*namespace*' : label(specifier.imported) });
    } else if (item.type === 'ExportAllDeclaration') {
      if (target) {
        stars.push({ target: target.id, external: target.external === true });
        if (target.external) add('PROVIDER_STAR_NAMES_UNVERIFIED', target.id, item);
      }
    } else if (item.type === 'ExportNamedDeclaration') {
      if (item.declaration) {
        if (!['FunctionDeclaration', 'ClassDeclaration', 'VariableDeclaration'].includes(item.declaration.type))
          add('UNSUPPORTED_EXPORT_DECLARATION', item.declaration.type, item);
        for (const name of outer(item.declaration)) explicit.push({ exported: name, local: name });
      }
      for (const specifier of item.specifiers) {
        const exported = label(specifier.exported);
        if (target) {
          if (!['ExportSpecifier', 'ExportNamespaceSpecifier'].includes(specifier.type))
            add('UNSUPPORTED_INDIRECT_EXPORT_FORM', specifier.type, specifier);
          else explicit.push({ exported, target: target.id, external: target.external === true,
            imported: specifier.type === 'ExportNamespaceSpecifier' ? '*namespace*' : label(specifier.local) });
        } else if (!item.source && specifier.type === 'ExportSpecifier')
          explicit.push({ exported, local: label(specifier.local) });
        else add('UNSUPPORTED_LOCAL_EXPORT_FORM', specifier.type, specifier);
      }
    } else if (item.type === 'ExportDefaultDeclaration') {
      const declared = ['FunctionDeclaration', 'ClassDeclaration'].includes(item.declaration.type) && item.declaration.id;
      if (declared) explicit.push({ exported: 'default', local: item.declaration.id.name });
      else {
        locals.push({ name: '*default*', kind: 'default-snapshot', declarationType: item.declaration.type });
        explicit.push({ exported: 'default', local: '*default*' });
      }
    } else if (item.type.startsWith('TS') || item.type.startsWith('Declare'))
      add('RAW_TYPE_SYNTAX_UNSUPPORTED', item.type, item);
    if (item.type.startsWith('Export')) locations.push({ line: item.loc.start.line, column: item.loc.start.column });
  }
  const seen = new Set();
  for (const item of explicit) {
    if (seen.has(item.exported)) add('DUPLICATE_EXPLICIT_EXPORT', item.exported); seen.add(item.exported);
    if (item.local && !locals.some(row => row.name === item.local) && !imports.some(row => row.local === item.local))
      add('UNKNOWN_LOCAL_BINDING', item.local);
  }
  return { id, actualFile, imports, locals, explicit, stars, references, findings, locations,
    astHash: structuralHash(babel, ast) };
}
export function resolveFacts(facts, entry, expectedNames) {
  const modules = new Map(); let steps = 0;
  for (const row of facts) {
    need(!modules.has(row.id), 'DUPLICATE_FACT_MODULE', row.id); modules.set(row.id, row);
  }
  need(modules.size <= LIMITS.modules && modules.has(entry), 'FACT_GRAPH_COMPLETENESS', entry);
  const findings = facts.flatMap(row => row.findings.map(finding => ({ id: row.id, ...finding })));
  for (const row of facts) for (const reference of row.references)
    if (!reference.external && !modules.has(reference.target))
      findings.push({ id: row.id, code: 'MISSING_INTERNAL_FACT_TARGET', target: reference.target });
  const names = new Map(facts.map(row => [row.id, new Set(row.explicit.map(item => item.exported))]));
  let changed = true;
  while (changed) {
    changed = false;
    for (const row of facts) for (const star of row.stars) if (!star.external && names.has(star.target))
      for (const name of names.get(star.target)) if (name !== 'default' && !names.get(row.id).has(name)) {
        need(++steps <= LIMITS.resolveSteps, 'RESOLVE_WORK_BOUND');
        names.get(row.id).add(name); changed = true;
      }
  }
  need([...names.values()].reduce((sum, row) => sum + row.size, 0) <= LIMITS.maxResolvedNames, 'RESOLVED_NAME_BOUND');
  function binding(id, name, visiting = new Set()) {
    need(++steps <= LIMITS.resolveSteps, 'RESOLVE_WORK_BOUND');
    const key = id + '\0' + name; if (visiting.has(key)) return null;
    const row = modules.get(id); if (!row) return { kind: 'unresolved', id, name };
    if (name === '*namespace*') return { kind: 'module-namespace', module: id };
    const next = new Set(visiting).add(key), explicit = row.explicit.find(item => item.exported === name);
    function target(value) {
      return value.external ? { kind: 'provider-unverified', provider: value.target, binding: value.imported } :
        binding(value.target, value.imported, next);
    }
    if (explicit) {
      if (!explicit.local) return target(explicit);
      const imported = row.imports.find(item => item.local === explicit.local);
      if (imported) return target(imported);
      const local = row.locals.find(item => item.name === explicit.local);
      return local ? { kind: local.kind === 'default-snapshot' ? 'default-snapshot' : 'local',
        module: id, binding: local.name } : { kind: 'unresolved', id, name };
    }
    if (name === 'default') return null;
    let found = null;
    for (const star of row.stars) {
      if (star.external) return { kind: 'provider-star-unknown', provider: star.target, name };
      const origin = binding(star.target, name, next);
      if (!origin) continue;
      if (origin.kind === 'ambiguous') return origin;
      if (found && !equal(found, origin)) return { kind: 'ambiguous', module: id, binding: name };
      found = origin;
    }
    return found;
  }
  const exports = [];
  for (const row of facts) {
    const bindings = [], ambiguous = [], unresolved = [];
    for (const name of [...names.get(row.id)].sort()) {
      const origin = binding(row.id, name);
      if (!origin || ['unresolved', 'provider-star-unknown'].includes(origin.kind)) unresolved.push({ name, origin });
      else if (origin.kind === 'ambiguous') ambiguous.push(name);
      else bindings.push({ name, origin });
    }
    for (const item of row.imports) {
      const origin = item.external ? { kind: 'provider-unverified' } : binding(item.target, item.imported);
      if (!origin || ['unresolved', 'ambiguous', 'provider-star-unknown'].includes(origin.kind))
        findings.push({ id: row.id, code: 'UNRESOLVED_IMPORTED_BINDING', imported: item });
    }
    for (const missing of unresolved) findings.push({ id: row.id, code: 'UNRESOLVED_EXPORTED_BINDING', ...missing });
    for (const explicit of row.explicit) if (ambiguous.includes(explicit.exported))
      findings.push({ id: row.id, code: 'AMBIGUOUS_EXPLICIT_EXPORT', name: explicit.exported });
    exports.push({ id: row.id, bindings, ambiguous, unresolved });
  }
  const barrel = exports.find(row => row.id === entry), namesActual = barrel.bindings.map(row => row.name);
  const sortedExpected = [...expectedNames].sort();
  need(new Set(sortedExpected).size === sortedExpected.length, 'EXPECTED_PUBLIC_NAMES_DUPLICATE');
  const publicDifference = { missing: sortedExpected.filter(name => !namesActual.includes(name)),
    extra: namesActual.filter(name => !sortedExpected.includes(name)),
    ambiguous: barrel.ambiguous.filter(name => sortedExpected.includes(name)),
    unresolved: barrel.unresolved };
  return { exports, barrel, publicDifference, omittedAmbiguousNames: barrel.ambiguous, findings,
    providerUnverified: facts.flatMap(row => [...row.imports, ...row.explicit].filter(item => item.external)
      .map(item => ({ id: row.id, provider: item.target, binding: item.imported }))),
    accepted: findings.length === 0 && Object.values(publicDifference).every(values => values.length === 0),
    steps };
}
export function compareResolutions(pre, post) {
  const differences = [];
  for (const before of pre.exports) {
    const after = post.exports.find(row => row.id === before.id);
    if (!after || !equal(before, after)) differences.push({ id: before.id, before, after: after ?? null });
  }
  for (const row of post.exports) if (!pre.exports.some(before => before.id === row.id))
    differences.push({ id: row.id, before: null, after: row });
  return { differences, accepted: differences.length === 0 && pre.accepted && post.accepted,
    staticOnly: true, compileAccepted: false, providerAccepted: false };
}

function normalizeMapSources(mapFile, map) {
  return map.sources.map(source => source.startsWith('file:') ? fileURLToPath(source) :
    resolve(dirname(mapFile), map.sourceRoot ?? '', source));
}
export function verifyMap(t, codePin, mapPin, known, locations = []) {
  if (!mapPin) return { present: false, sources: [], unmappedLocations: [], locations: [] };
  assertPin(mapPin, LIMITS.perMap); const map = json(mapPin.file);
  need(map.version === 3 && !map.sections && Array.isArray(map.sources), 'UNSUPPORTED_SOURCE_MAP', mapPin.file);
  need(map.sources.length === map.sourcesContent?.length, 'MAP_CONTENTS_MISSING', mapPin.file);
  const sources = normalizeMapSources(mapPin.file, map);
  const origins = sources.map((file, index) => {
    const expected = known.get(file); need(expected && fs.realpathSync(file) === file, 'UNSEALED_MAP_ORIGIN', file);
    need(typeof map.sourcesContent[index] === 'string' && hash(map.sourcesContent[index]) === expected.sha256,
      'MAP_CONTENT_SUBSTITUTION', file);
    return { file, sha256: expected.sha256 };
  });
  const consumer = new t.SourceMapConsumer(map), proved = [], unmapped = [];
  const sourceLines = new Map(sources.map((file, index) => [file, map.sourcesContent[index].split('\n')]));
  let segments = 0;
  consumer.eachMapping(segment => {
    need(++segments <= 500000, 'MAP_SEGMENT_BOUND', mapPin.file);
    if (segment.source === null) return;
    const source = segment.source.startsWith('file:') ? fileURLToPath(segment.source) :
      resolve(dirname(mapPin.file), segment.source);
    const lines = sourceLines.get(source);
    need(lines && segment.originalLine > 0 && segment.originalLine <= lines.length &&
      segment.originalColumn >= 0 && segment.originalColumn <= lines[segment.originalLine - 1].length,
    'MAP_SEGMENT_OUTSIDE_ORIGIN', mapPin.file);
  });
  for (const location of locations) {
    const origin = consumer.originalPositionFor(location);
    if (!origin.source) unmapped.push(location);
    else {
      const file = origin.source.startsWith('file:') ? fileURLToPath(origin.source) : resolve(dirname(mapPin.file), origin.source);
      need(known.has(file) && origin.line > 0 &&
        origin.line <= sourceLines.get(file)?.length, 'MAP_POSITION_OUTSIDE_ORIGIN', file);
      proved.push({ generated: location, file, line: origin.line, column: origin.column,
        contentsSha256: known.get(file).sha256 });
    }
  }
  return { present: true, pin: mapPin, code: codePin, sources: origins, locations: proved,
    unmappedLocations: unmapped, segmentsValidated: segments, emptySourcesAreGeneratedOnly: origins.length === 0 };
}
export function pairFacts(t, job, mapping, outputs, providers, known) {
  need(['module', 'bridge', 'style', 'json'].includes(job.kind), 'UNSUPPORTED_MATERIALIZATION_KIND', job.kind);
  for (const row of [job.original, job.code, job.map, job.after.output, job.after.map].filter(Boolean))
    assertPin(row, row === job.map || row === job.after.map ? LIMITS.perMap : LIMITS.perCode);
  if (job.kind === 'style') {
    need(read(job.after.output.file) === '', 'EXTRACTED_STYLE_MODULE_NOT_EMPTY', job.id);
    const fact = { id: job.id, actualFile: job.code.file, imports: [], locals: [], explicit: [], stars: [],
      references: [], findings: [], locations: [], astHash: hash('extracted-style-empty') };
    return { id: job.id, pre: fact, post: { ...fact, actualFile: job.after.output.file },
      styleInput: job.original, maps: { styleExtractionSeparate: true }, accepted: true };
  }
  if (job.kind === 'json') {
    const fact = { id: job.id, actualFile: job.code.file, imports: [], locals: [], explicit: [], stars: [],
      references: [], locations: [], astHash: null,
      findings: [{ code: 'JSON_PLUGIN_SEMANTICS_UNMEASURED', detail: job.code.file }] };
    return { id: job.id, pre: fact, post: { ...fact, actualFile: job.after.output.file }, accepted: false };
  }
  let cursor = 0;
  const pre = extractFacts(t.babel, read(job.code.file), job.id, job.code.file, (source, kind, start) => {
    const edge = job.edges[cursor++];
    need(edge && edge.source === source && edge.kind === kind && edge.start === start,
      'PRE_EDGE_SUBSTITUTION', `${job.id} ${source}`);
    if (edge.external) { need(providers.forward.has(source), 'UNKNOWN_PROVIDER', source); return { id: source, external: true }; }
    const destination = mapping.get(edge.to), id = outputs.get(destination);
    need(id, 'MISSING_EXACT_FACADE_OR_MODULE', edge.to); return { id, external: false };
  });
  if (cursor !== job.edges.length) pre.findings.push({ code: 'UNCONSUMED_PRE_EDGES', detail: job.id });
  cursor = 0;
  const post = extractFacts(t.babel, read(job.after.output.file), job.id, job.after.output.file, (source, kind) => {
    const edge = job.edges[cursor++];
    need(edge && edge.kind === kind, 'POST_EDGE_SEQUENCE', job.id);
    if (edge.external) {
      need(providers.reverse.get(source) === edge.source, 'POST_PROVIDER_SUBSTITUTION', source);
      return { id: edge.source, external: true };
    }
    const destination = resolve(dirname(job.after.output.file), source), expected = mapping.get(edge.to);
    need((source.startsWith('.') || isAbsolute(source)) && destination === expected && outputs.has(destination),
      'POST_TARGET_SUBSTITUTION', source);
    return { id: outputs.get(destination), external: false };
  });
  if (cursor !== job.edges.length) post.findings.push({ code: 'UNCONSUMED_POST_EDGES', detail: job.id });
  const preMap = verifyMap(t, job.code, job.map, known, pre.locations);
  const postMap = verifyMap(t, job.after.output, job.after.map, known, post.locations);
  const provenanceMapEqual = preMap.sources.every(row => postMap.sources.some(other =>
    row.file === other.file && row.sha256 === other.sha256));
  const digestSame = pre.astHash && pre.astHash === post.astHash;
  if (!digestSame) post.findings.push({ code: 'NON_SPECIFIER_AST_DIFFERENCE', detail: job.id });
  if (!provenanceMapEqual) post.findings.push({ code: 'PRE_POST_MAP_ORIGIN_DIFFERENCE', detail: job.id });
  return { id: job.id, originalIdentity: job.original.file, actualPreCode: job.code.file,
    actualPostCode: job.after.output.file, kind: job.kind, pre, post, maps: { pre: preMap, post: postMap },
    accepted: Boolean(digestSame && provenanceMapEqual && pre.findings.length === 0 && post.findings.length === 0) };
}

function image(support, pid = process.pid) {
  return support.parseStatus(read(`/proc/${pid}/status`), read(`/proc/${pid}/stat`),
    fs.readlinkSync(`/proc/${pid}/exe`), read(`/proc/${pid}/cmdline`), pid);
}
function progress(output, support, phase, detail = {}) {
  const current = image(support);
  need(current.rssKiB <= LIMITS.mainKiB && current.hwmKiB <= LIMITS.mainKiB, 'MAIN_MEMORY_BOUND', current);
  const file = join(output, 'phase-progress.private.jsonl');
  need(!fs.existsSync(file) || fs.statSync(file).size <= 4 * 1024 ** 2, 'PROGRESS_BOUND');
  fs.appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), phase, image: current, ...detail }) + '\n',
    { mode: 0o600 });
}
function ledger(output) {
  const seen = new Map(), file = join(output, 'verified-inputs.private.jsonl');
  return {
    add(expected, bound = 32 * 1024 ** 2) {
      const actual = assertPin(expected, bound), previous = seen.get(actual.file);
      need(!previous || previous.sha256 === actual.sha256, 'CONFLICTING_INPUT_SEAL', actual.file);
      if (!previous) {
        seen.set(actual.file, actual);
        fs.appendFileSync(file, JSON.stringify(actual) + '\n', { mode: 0o600 });
        need(seen.size <= 50000 && fs.statSync(file).size <= LIMITS.ledger, 'LEDGER_BOUND');
      }
      return actual;
    },
    pins: seen,
    finish() { return { pin: pin(file, LIMITS.ledger), records: seen.size }; },
  };
}
function r5Manifest(input) {
  need(fs.realpathSync(input) === join(workspace, BASIS.root), 'AUTHORITATIVE_R5_PATH', input);
  need(pin(join(input, 'build-inputs.private.json')).sha256 === BASIS.manifest, 'R5_MANIFEST_DRIFT');
  return json(join(input, 'build-inputs.private.json'));
}
export async function verifyRetained(output, manifest, h) {
  const input = manifest.auditInput, previous = r5Manifest(input), l = ledger(output);
  const add = (row, bound) => l.add(row, bound), existing = new Map([...previous.files, ...previous.sources].map(row => [row.file, row]));
  need(previous.files.length === 15970 && previous.sources.length === 4980, 'EXISTING_SEAL_COMPLETENESS');
  need(previous.builderSha256 === BASIS.builder, 'R5_BUILDER_IDENTITY');
  add({ file: join(input, 'executor.private.mjs'), sha256: BASIS.builder });
  add({ file: join(input, 'build-inputs.private.json'), sha256: BASIS.manifest });
  add({ file: join(input, 'plans/audit-complete.private.json'), sha256: BASIS.audit });
  add({ file: join(input, 'checkpoints/audit-complete.private.json'), sha256: BASIS.checkpoint });
  const basis = h.linked.loadBasis();
  need(equal(previous.external, basis.previous.external) &&
    equal(previous.files, basis.previous.files) && equal(previous.toolEntries, basis.previous.toolEntries) &&
    equal(previous.node, basis.previous.node) && equal(previous.guard, basis.previous.guard) &&
    previous.originalSourceEntry === basis.previous.sourceEntry &&
    previous.cachePairsSha256 === h.linked.BASIS.cachePairsSha256 &&
    previous.cacheRecords.length === 879, 'R11_R3_R5_BASIS_SUBSTITUTION');
  for (const row of [...basis.pins, ...previous.files, ...previous.sources, previous.node, previous.guard])
    add(row, row.file === previous.node.file ? 256 * 1024 ** 2 : 32 * 1024 ** 2);
  for (const [file, sha256] of Object.entries(FROZEN)) add({ file: join(workspace, file), sha256 });
  const explicitNewInputs = new Set([...Object.keys(FROZEN).map(file => join(workspace, file)),
    ...['audit-vue3-materialized-exports.mjs', 'tests/audit-vue3-materialized-exports.test.mjs',
      'docs/L02-MATERIALIZED-EXPORT-AUDIT-20261203.md', 'records/l02-materialized-export-audit-20261203.json']
      .map(file => join(workspace, 'scripts', file)), join(input, 'build-inputs.private.json')]);
  for (const row of manifest.sources) {
    need(existing.has(row.file) || explicitNewInputs.has(row.file), 'UNAPPROVED_NEW_INPUT_SCOPE', row.file);
    add(row);
  }
  function track(row) {
    need(existing.has(row.file) || inside(input, row.file), 'REFERENCED_INPUT_OUTSIDE_BASIS', row.file);
    if (existing.has(row.file)) need(existing.get(row.file).sha256 === row.sha256, 'SEALED_INPUT_SUBSTITUTION', row.file);
    return add(row);
  }
  let checkpoints = 0;
  function retained(name) {
    const value = h.linked.readCheckpoint(input, previous, name); checkpoints++;
    track(pin(join(input, 'checkpoints', name + '.private.json'))); track(value.pin);
    const saved = json(join(input, 'checkpoints', name + '.private.json'));
    for (const row of saved.inputs) track(row);
    return value;
  }
  const audit = retained('audit-complete'), integration = retained('integration');
  const discovery = retained('discovery'), exported = retained('public-exports');
  need(audit.data.moduleIndex.count === BASIS.modules && audit.data.metadataIndex.count === BASIS.metadata &&
    exported.data.expectedExports.length === BASIS.publicNames && audit.data.styles.length === BASIS.styles &&
    equal(audit.data.expectedExports, exported.data.expectedExports) &&
    equal(audit.data.exactExternals, previous.external) && previous.external.length === BASIS.providers,
  'COMPLETE_RETAINED_COUNTS_OR_PUBLIC_POLICY');
  need(audit.data.originalEntry === integration.data.originalEntry &&
    integration.data.originalEntry === previous.originalSourceEntry &&
    audit.data.entry === integration.data.entry && discovery.data.entry === integration.data.originalEntry &&
    equal(audit.data.providers, [...providers(previous.external).reverse]), 'RETAINED_ENTRY_OR_PROVIDER_MAPPING');
  const redirects = new Map(), bridgeInputs = new Map();
  for (let index = 0; index < discovery.data.bridgeJobs.length; index++) {
    const bridge = retained('bridge-' + String(index).padStart(5, '0'));
    track(bridge.data.detail);
    for (const row of bridge.data.chunks) {
      track(row.code); track(row.map); need(!bridgeInputs.has(row.file), 'DUPLICATE_CJS_BRIDGE_MODULE', row.file);
      bridgeInputs.set(row.file, row);
    }
    for (const [source, target] of bridge.data.redirects) {
      need(!redirects.has(source), 'DUPLICATE_CJS_REDIRECT', source);
      need(bridge.data.chunks.some(row => row.file === target), 'MISSING_REAL_CJS_FACADE', target);
      redirects.set(source, target);
    }
  }
  for (let batch = 0; batch < integration.data.index.shards.length; batch++)
    retained('materialized-' + String(batch).padStart(5, '0'));
  need(checkpoints === BASIS.checkpoints, 'CHECKPOINT_COMPLETENESS', checkpoints);
  function rows(index, keyOf = row => row.data.file) {
    for (const row of index.shards) track(row);
    const values = [...h.linked.readRecords(input, index)];
    values.forEach(row => need(row.key === keyOf(row), 'INDEX_KEY_DATA_SUBSTITUTION', row.key));
    return values;
  }
  const targetRows = rows(integration.data.mapping), mapping = new Map(targetRows.map(row =>
    [row.data.file, row.data.destination]));
  need(mapping.size === targetRows.length, 'DUPLICATE_TARGET_MAPPING');
  const graphNodes = rows(discovery.data.nodes), resolutions = rows(discovery.data.resolutions, row => String(row.index))
    .map(row => row.data);
  const expectedMapping = new Set([...graphNodes.map(row => row.data.file), ...bridgeInputs.keys()]);
  need(mapping.size === expectedMapping.size && [...mapping.keys()].every(file => expectedMapping.has(file)),
    'MAPPING_INVENTORY_SUBSTITUTION');
  for (const [source, target] of redirects) need(mapping.get(source) === mapping.get(target),
    'CJS_REDIRECT_IDENTITY_DIFFERENCE', source);
  need(mapping.get(integration.data.originalEntry) === integration.data.entry, 'ACTUAL_ORIGINAL_BARREL_MAPPING');
  const plans = rows(integration.data.index), modules = rows(audit.data.moduleIndex, row => row.data.output.file);
  const metadata = rows(audit.data.metadataIndex, row => row.data.output.file);
  const after = new Map([...modules, ...metadata].map(row => [row.data.key, row.data]));
  need(after.size === plans.length && plans.length === BASIS.modules + BASIS.metadata, 'PRE_POST_INDEX_COMPLETENESS');
  const outputs = new Map(), jobs = [], destinations = new Set();
  const cached = new Map(basis.cached.records.map(row => [row.file, row]));
  for (const row of plans) {
    const plan = row.data, completed = after.get(row.key);
    need(completed && completed.planSha256 === row.sha256 && completed.index === row.index &&
      completed.kind === plan.kind && equal(completed.original, plan.original) &&
      completed.output.file === plan.destination, 'MATERIALIZED_RECORD_SUBSTITUTION', row.key);
    need(!destinations.has(plan.destination), 'DUPLICATE_MATERIALIZED_DESTINATION', plan.destination);
    destinations.add(plan.destination);
    for (const expected of [plan.original, plan.code, plan.map, completed.output, completed.map].filter(Boolean)) track(expected);
    if (plan.kind === 'metadata') {
      need(plan.code.sha256 === completed.output.sha256, 'METADATA_BYTES_CHANGED', plan.file); continue;
    }
    const cache = cached.get(plan.file);
    if (cache) need(plan.code.sha256 === cache.code.sha256 && plan.map?.sha256 === cache.map.sha256 &&
      plan.original.sha256 === cache.sourceSha256, 'CACHED_PREPASS_PAIR_SUBSTITUTION', plan.file);
    need(mapping.get(plan.file) === plan.destination && !outputs.has(plan.destination),
      'MODULE_MAPPING_IDENTITY_DIFFERENCE', plan.file); outputs.set(plan.destination, plan.file);
    if (plan.kind === 'bridge') need(bridgeInputs.get(plan.file)?.code.sha256 === plan.code.sha256,
      'UNKNOWN_BRIDGE_CODE', plan.file);
    for (const edge of plan.edges) {
      if (edge.external) need(previous.external.includes(edge.source), 'UNLISTED_PROVIDER', edge.source);
      else {
        need(mapping.has(edge.to), 'MISSING_RECORDED_TARGET', edge.to);
        if (plan.kind !== 'bridge') need(resolutions.some(value => value.importer === plan.file &&
          value.specifier === edge.source && value.id === edge.to && value.browser === false),
        'ORIGINAL_RESOLUTION_SUBSTITUTION', `${plan.file} ${edge.source}`);
      }
    }
    jobs.push({ id: plan.file, kind: plan.kind, original: plan.original, code: plan.code, map: plan.map,
      edges: plan.edges, after: completed });
  }
  need(jobs.length === BASIS.modules, 'MODULE_JOB_COMPLETENESS');
  const jobIds = new Set(jobs.map(job => job.id));
  for (const file of mapping.keys())
    need(jobIds.has(file) || redirects.has(file), 'UNREVIEWED_MAPPING_ALIAS', file);
  for (const [source, target] of redirects)
    need(!jobIds.has(source) && jobIds.has(target) && bridgeInputs.has(target),
      'CJS_FACADE_IDENTITY_NOT_UNIQUE', source);
  verifyStyleContract(previous.expectedStyles, audit.data, integration.data, track);
  const jobIndex = writeIndex(output, 'module-jobs', jobs);
  const mappingIndex = writeIndex(output, 'target-mapping', [...mapping].map(([id, target]) => ({ id, target })));
  const ledgerPin = l.finish();
  const pinPartitions = writePinPartitions(output, [...l.pins.values()], ledgerPin);
  const data = { schema: VERIFIED_SCHEMA, jobIndex, mappingIndex, pinPartitions, ledger: ledgerPin,
    expectedNames: audit.data.expectedExports,
    entry: integration.data.originalEntry, postEntry: integration.data.entry, providers: previous.external,
    cjsRedirects: [...redirects], styles: audit.data.styles, theme: audit.data.theme,
    originalBasis: { manifest: BASIS.manifest, audit: BASIS.audit, checkpoints }, staticOnly: true };
  readVerifiedPins(output, data);
  checkpoint(output, manifest, 'verified', data,
    [audit.pin, integration.pin, exported.pin, ledgerPin.pin, ...pinPartitions.groups.map(row => row.header)]);
  return data;
}
function providers(values) {
  const forward = new Map(values.map(value => [value, 'aibiz-parity-provider:' + hash(value)]));
  return { forward, reverse: new Map([...forward].map(([a, b]) => [b, a])) };
}
export function extractBatch(output, manifest, verified, batch, t) {
  const mapping = new Map([...readIndex(output, verified.mappingIndex)].map(row => [row.data.id, row.data.target]));
  const known = readVerifiedPins(output, verified);
  const jobs = readBatch(output, verified.jobIndex, batch);
  const outputs = new Map([...readIndex(output, verified.jobIndex)].map(row => [row.data.after.output.file, row.data.id]));
  const rows = [], moduleReceipts = [];
  for (const envelope of jobs) {
    const job = envelope.data; let facts;
    try {
      facts = pairFacts(t, job, mapping, outputs, providers(verified.providers), known);
      need(Buffer.byteLength(JSON.stringify(facts)) <= LIMITS.facts, 'COMPACT_FACT_BYTE_BOUND', job.id);
    }
    catch (error) {
      const failed = { id: job.id, actualFile: job.code.file, imports: [], locals: [], explicit: [], stars: [],
        references: [], findings: [{ code: error.code ?? 'FACT_EXTRACTION_FAILURE', detail: error.message }], astHash: null };
      facts = { id: job.id, pre: failed, post: { ...failed, actualFile: job.after.output.file }, accepted: false };
    }
    const moduleFile = join(output, 'module-facts', String(envelope.index).padStart(5, '0') + '.json');
    receipt(moduleFile, { binding: binding(output, manifest), jobSha256: envelope.sha256,
      jobIndex: envelope.index, facts });
    moduleReceipts.push(pin(moduleFile));
    const progressFile = join(output, 'fact-progress.private.jsonl');
    need(!fs.existsSync(progressFile) || fs.statSync(progressFile).size < 4 * 1024 ** 2, 'FACT_PROGRESS_BOUND');
    fs.appendFileSync(progressFile, JSON.stringify({ at: new Date().toISOString(), batch, index: envelope.index,
      id: job.id, before: job.code, after: job.after.output, accepted: facts.accepted, receipt: moduleReceipts.at(-1) }) +
      '\n', { mode: 0o600 });
    rows.push(facts);
  }
  const index = writeIndex(output, 'facts-' + String(batch).padStart(5, '0'), rows);
  checkpoint(output, manifest, 'facts-' + String(batch).padStart(5, '0'), { index, batch },
    [verified.jobIndex.shards[batch], ...index.shards, ...moduleReceipts]);
  return rows;
}
export function finishFacts(output, manifest, verified) {
  const originPins = partitionEvidence(verified, readVerifiedPins(output, verified));
  const pre = [], post = [], pairDifferences = [], factInputs = [];
  for (let batch = 0; batch < verified.jobIndex.shards.length; batch++) {
    const saved = readCheckpoint(output, manifest, 'facts-' + String(batch).padStart(5, '0'));
    factInputs.push(saved.pin);
    const expected = readBatch(output, verified.jobIndex, batch);
    const actual = [...readIndex(output, saved.data.index)];
    need(actual.length === expected.length && saved.data.batch === batch, 'FACT_BATCH_COMPLETENESS');
    actual.forEach((row, index) => {
      need(row.data.id === expected[index].data.id, 'FACT_IDENTITY_SUBSTITUTION', row.data.id);
      pre.push(row.data.pre); post.push(row.data.post);
      if (!row.data.accepted) pairDifferences.push({ id: row.data.id,
        pre: row.data.pre.findings, post: row.data.post.findings });
    });
  }
  need(pre.length === verified.jobIndex.count && new Set(pre.map(row => row.id)).size === pre.length,
    'FACT_MODULE_COMPLETENESS');
  const before = resolveFacts(pre, verified.entry, verified.expectedNames);
  const after = resolveFacts(post, verified.entry, verified.expectedNames);
  const comparison = compareResolutions(before, after);
  const inputStable = rehashLedger(output, verified.ledger);
  const result = { status: 'STATIC_EXPORT_AUDIT_ONLY', staticOnly: true,
    staticProofComplete: comparison.accepted && pairDifferences.length === 0,
    compileAccepted: false, successfulCompilation: false, browserAcceptance: false, providerAcceptance: false, adopted: false,
    requiredModules: verified.jobIndex.count, before, after, comparison, pairDifferences,
    verifiedInputs: inputStable, originPins, facts: factInputs,
    ...(comparison.accepted && pairDifferences.length === 0 ? {} :
      { failure: { code: 'STATIC_EXPORT_PROOF_INCOMPLETE', message: 'Required static proof has unsupported or differing facts' } }) };
  receipt(join(output, 'static-export-result.private.json'), result);
  receipt(join(output, 'compile-result.private.json'), { status: result.status, staticOnly: true,
    staticProofComplete: result.staticProofComplete, compileAccepted: false, successfulCompilation: false,
    browserAcceptance: false, providerAcceptance: false, adopted: false,
    result: pin(join(output, 'static-export-result.private.json')), ...(result.failure ? { failure: result.failure } : {}) });
  return result;
}
export function rehashLedger(output, expected = null) {
  const file = join(output, 'verified-inputs.private.jsonl');
  if (!fs.existsSync(file)) return { stable: true, records: 0, verifiedSetComplete: false };
  if (expected) assertPin(expected.pin, LIMITS.ledger);
  need(fs.statSync(file).size <= LIMITS.ledger, 'LEDGER_BOUND');
  const fd = nativeOpen(file, 'r'), buffer = Buffer.alloc(65536), seen = new Set(), decoder = new StringDecoder('utf8');
  let tail = '', count, records = 0;
  try {
    while ((count = fs.readSync(fd, buffer, 0, buffer.length, null))) {
      tail += decoder.write(buffer.subarray(0, count));
      const lines = tail.split('\n'); tail = lines.pop();
      for (const line of lines) {
        const row = JSON.parse(line); need(!seen.has(row.file), 'DUPLICATE_LEDGER_INPUT', row.file); seen.add(row.file);
        assertPin(row, 256 * 1024 ** 2); records++;
      }
    }
    tail += decoder.end(); need(tail === '', 'PARTIAL_LEDGER_LINE');
    if (expected) need(records === expected.records, 'LEDGER_COMPLETENESS');
  } finally { fs.closeSync(fd); }
  return { stable: true, records, ledger: pin(file, LIMITS.ledger), verifiedSetComplete: Boolean(expected) };
}
function loadManifest(output) {
  const manifest = json(join(output, 'build-inputs.private.json'));
  need(manifest.output === output && manifest.mode === 'compile' && manifest.auditMode === 'STATIC_EXPORT_AUDIT_ONLY',
    'AUDIT_MANIFEST_IDENTITY');
  assertPin({ file: join(output, 'executor.private.mjs'), sha256: manifest.builderSha256 });
  return manifest;
}
export function auditReadInspector(manifest, extraPins = []) {
  const pins = new Map();
  for (const row of [...manifest.files, ...manifest.sources, ...extraPins, manifest.node, manifest.guard]) {
    const prior = pins.get(row.file);
    need(!prior || (prior.sha256 === row.sha256 &&
      (prior.bytes === undefined || row.bytes === undefined || prior.bytes === row.bytes)),
    'AUDIT_GUARD_PIN_CONFLICT', row.file);
    pins.set(row.file, row);
  }
  return file => {
    if (file instanceof URL) file = fileURLToPath(file);
    if (typeof file !== 'string' || file.startsWith('/proc/') || file.startsWith('/sys/')) return;
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return;
    const real = fs.realpathSync(file); if (inside(manifest.output, real)) return;
    const expected = pins.get(real); need(expected, 'UNSEALED_AUDIT_READ', real);
    assertPin(expected, real === manifest.node.file ? 256 * 1024 ** 2 : 32 * 1024 ** 2);
  };
}
export function installAuditGuards(manifest, extraPins = []) {
  const inspect = auditReadInspector(manifest, extraPins);
  fs.readFileSync = (file, ...args) => { inspect(file); return nativeRead(file, ...args); };
  fs.openSync = (file, ...args) => { inspect(file); return nativeOpen(file, ...args); };
  for (const extension of ['.js', '.json', '.node']) {
    const before = Module._extensions[extension];
    Module._extensions[extension] = (module, file) => { inspect(file); return before(module, file); };
  }
  denyAuditChildren();
  syncBuiltinESMExports();
}
function denyAuditChildren() {
  const deny = () => fail('NO_AUDIT_CHILD_OR_WORKER');
  for (const key of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) childProcess[key] = deny;
  createRequire(import.meta.url)('node:worker_threads').Worker = class { constructor() { deny(); } };
  syncBuiltinESMExports();
}
function isolated(manifest, support) {
  return support.validateSandbox(read('/proc/self/status'), read('/proc/self/mountinfo'),
    Object.fromEntries(['net', 'mnt', 'pid'].map(name => [name, fs.readlinkSync(`/proc/self/ns/${name}`)])),
    manifest, read('/proc/net/route'), support.networkInterfacesFromProc(read('/proc/net/dev')));
}
function execPhase(output, manifest, phase) {
  process.execve(manifest.node.file, [manifest.node.file, '--max-old-space-size=256',
    join(output, 'executor.private.mjs'), '--phase', phase, '--phase-output', output], process.env);
}
export async function phaseMain(output, phase) {
  const h = await helpers(), manifest = loadManifest(output), current = image(h.support);
  setOutputBudget(output);
  need(process.execArgv.includes('--max-old-space-size=256'), 'MAIN_HEAP_CONTRACT');
  const deadline = json(join(output, 'deadline.private.json')).deadlineAt;
  need(Date.now() < deadline, 'AUDIT_DEADLINE'); isolated(manifest, h.support); denyAuditChildren();
  const report = { phase, binding: binding(output, manifest), startedAt: new Date().toISOString(), ok: false };
  let next;
  try {
    progress(output, h.support, phase, { event: 'start' });
    if (phase === 'verify') {
      // Only authenticated structured references are followed by this bootstrap verifier.
      await verifyRetained(output, manifest, h); next = 'extract-00000';
    } else {
      const saved = readCheckpoint(output, manifest, 'verified'), verified = saved.data;
      const extra = [...readVerifiedPins(output, verified).values()];
      installAuditGuards(manifest, extra);
      if (/^extract-\d{5}$/.test(phase)) {
        const batch = Number(phase.slice(8)), t = toolset(manifest);
        const rows = extractBatch(output, manifest, verified, batch, t);
        report.findings = rows.flatMap(row => [...row.pre.findings, ...row.post.findings]);
        report.loadedToolFiles = t.auditLoaded();
        next = batch + 1 < verified.jobIndex.shards.length ? 'extract-' + String(batch + 1).padStart(5, '0') : 'resolve';
      } else if (phase === 'resolve') {
        const result = finishFacts(output, manifest, verified);
        if (!result.staticProofComplete) process.exitCode = 1;
      } else fail('UNKNOWN_AUDIT_PHASE', phase);
    }
    need(Date.now() < deadline, 'AUDIT_DEADLINE');
    report.ok = true;
  } catch (error) {
    report.failure = { code: error.code ?? 'AUDIT_PHASE_FAILURE', message: error.message, stack: error.stack };
    if (!fs.existsSync(join(output, 'compile-result.private.json'))) receipt(join(output, 'compile-result.private.json'),
      { status: 'STATIC_EXPORT_AUDIT_FAILED', staticOnly: true, compileAccepted: false, phase, failure: report.failure });
    process.exitCode = 1;
  } finally {
    report.image = image(h.support); report.finishedAt = new Date().toISOString();
    progress(output, h.support, phase, { event: 'finish', ok: report.ok });
    receipt(join(output, 'receipts', phase + '.json'), report);
  }
  need(current.startTicks === report.image.startTicks, 'MAIN_IDENTITY_DRIFT');
  if (report.ok && next) execPhase(output, manifest, next);
}
async function inner(output) {
  const h = await helpers(), manifest = loadManifest(output), isolation = isolated(manifest, h.support);
  receipt(join(output, 'sandbox-ready.private.json'), { isolation, image: image(h.support) });
  const end = Date.now() + 12000;
  while (!fs.existsSync(join(output, 'compile-gate.private.json'))) {
    need(Date.now() < end, 'AUDIT_GATE_TIMEOUT'); await new Promise(done => setTimeout(done, 20));
  }
  const gate = json(join(output, 'compile-gate.private.json'));
  need(gate.memoryMax === LIMITS.compile && gate.memorySwapMax === 0, 'HARD_CGROUP_GATE');
  execPhase(output, manifest, 'verify');
}
export function controllerArguments(output, manifest) {
  return ['--user', `--unit=${manifest.controllerUnit}`, '--wait', '--pipe', '--collect',
    `--property=MemoryMax=${LIMITS.controller}`, '--property=MemorySwapMax=0', '--property=TasksMax=48',
    '--property=LimitCORE=0', '--property=KillMode=control-group', '--property=TimeoutStopSec=5',
    '--property=RuntimeMaxSec=590', manifest.node.file, '--max-old-space-size=96',
    join(output, 'executor.private.mjs'), '--controller', output];
}
export function violationEvidence(images) {
  return images.map(row => {
    const main = row.main === true || (basename(row.exe ?? '') === 'node' &&
      (row.cmdline?.includes('--phase') || row.cmdline?.includes('--inner')));
    return { ...row, capKiB: main ? LIMITS.mainKiB : LIMITS.everyKiB };
  }).filter(row => row.rssKiB > row.capKiB || row.hwmKiB > row.capKiB)
    .map(row => ({ ...row, observedViolatingSample: true }));
}
async function auditControl(output) {
  const h = await helpers(), manifest = loadManifest(output);
  let extraFailure = null;
  const timer = setInterval(() => {
    if (fs.existsSync(join(output, 'observed-violation.private.json'))) return;
    const gate = join(output, 'compile-gate.private.json');
    if (!fs.existsSync(gate)) return;
    try {
      const group = json(gate).compileGroup;
      need(basename(group) === manifest.compileUnit && group.startsWith('/sys/fs/cgroup/'), 'EXACT_MONITOR_GROUP');
      const images = read(join(group, 'cgroup.procs')).trim().split(/\s+/).filter(Boolean).map(Number)
        .map(pid => { try { return image(h.support, pid); } catch (error) {
          if (!['ENOENT', 'ESRCH'].includes(error.code)) throw error; return null;
        } }).filter(Boolean);
      const violating = violationEvidence(images);
      if (violating.length) receipt(join(output, 'observed-violation.private.json'),
        { at: new Date().toISOString(), violating, supplementalObservationOnly: true });
    } catch (error) {
      if (error.code !== 'ENOENT') extraFailure = { code: error.code, message: error.message };
    }
  }, 20);
  let result;
  try { result = await h.linked.linkedControl(output); } finally { clearInterval(timer); }
  const status = { compileAccepted: false, staticOnly: true, originalLinkedReport: pin(join(output, 'linked-controller-result.private.json')),
    resourceViolation: result.resourceViolation, primaryFailure: result.primaryFailure,
    violatingSampleSerialized: fs.existsSync(join(output, 'observed-violation.private.json')), extraInspectionFailure: extraFailure };
  receipt(join(output, 'audit-controller-result.private.json'), status);
  if (extraFailure) process.exitCode = 1;
  return status;
}
export function completeFinalization(output, cleanup, stability, originPins = null) {
  need(cleanup.allOwnedUnitsProcessesExited === true && cleanup.compileAccepted === false,
    'OWNED_CLEANUP_NOT_PROVEN');
  need(stability.stable === true, 'AUDIT_INPUT_STABILITY_NOT_PROVEN');
  const report = { status: 'STATIC_AUDIT_CLEANUP_VERIFIED', compileAccepted: false, staticOnly: true,
    cleanup: pin(join(output, 'final.private.json')), inputStability: stability, originPins,
    completeStaticResult: fs.existsSync(join(output, 'static-export-result.private.json')) ?
      pin(join(output, 'static-export-result.private.json')) : null,
    originalCompileStatus: cleanup.compileStatus, allOwnedUnitsProcessesExited: true };
  receipt(join(output, 'audit-final.private.json'), report); return report;
}
export function finalizeAuditInputs(output, verified = null) {
  const originPins = verified ? partitionEvidence(verified, readVerifiedPins(output, verified)) : null;
  return { stability: rehashLedger(output, verified?.ledger ?? null), originPins };
}
export async function finalize(output) {
  const h = await helpers(), manifest = loadManifest(output), result = await h.linked.linkedFinalize(output);
  try {
    const verified = fs.existsSync(join(output, 'checkpoints/verified.json')) ?
      readCheckpoint(output, manifest, 'verified').data : null;
    const { stability, originPins } = finalizeAuditInputs(output, verified);
    return completeFinalization(output, result, stability, originPins);
  } catch (error) {
    receipt(join(output, 'audit-final-failure.private.json'), { compileAccepted: false,
      failure: { code: error.code, message: error.message }, cleanup: pin(join(output, 'final.private.json')) }); throw error;
  }
}
export async function prepare(output, input) {
  const h = await helpers(), directory = freshRoot(output), startedAt = new Date().toISOString();
  setOutputBudget(directory);
  try {
    const previous = r5Manifest(input), id = randomUUID().replaceAll('-', '');
    for (const part of ['empty', 'tmp', 'receipts', 'source/components/ibiz-next-vue3'])
      fs.mkdirSync(join(directory, part), { recursive: true, mode: 0o700 });
    write(join(directory, 'executor.private.mjs'), nativeRead(self));
    const planFile = join(workspace, h.linked.BASIS.plan);
    assertPin({ file: planFile, sha256: h.linked.BASIS.planSha256 });
    write(join(directory, 'r11-plan.private.json'), nativeRead(planFile));
    const fixed = Object.entries(FROZEN).map(([file, sha256]) => assertPin({ file: join(workspace, file), sha256 }));
    for (const file of ['audit-vue3-materialized-exports.mjs', 'tests/audit-vue3-materialized-exports.test.mjs',
      'docs/L02-MATERIALIZED-EXPORT-AUDIT-20261203.md', 'records/l02-materialized-export-audit-20261203.json'])
      fixed.push(pin(join(workspace, 'scripts', file)));
    fixed.push(pin(join(input, 'build-inputs.private.json')));
    const manifest = { ...previous, output: directory, workspace, mode: 'compile', auditMode: 'STATIC_EXPORT_AUDIT_ONLY',
      auditInput: input, sources: [...previous.sources, ...fixed], builderSha256: pin(join(directory, 'executor.private.mjs')).sha256,
      compileUnit: `aibiz-l02-export-audit-${id}.service`, controllerUnit: `aibiz-l02-export-audit-controller-${id}.service`,
      launcherImage: image(h.support), outerNamespaces: Object.fromEntries(['net', 'mnt', 'pid']
        .map(name => [name, fs.readlinkSync(`/proc/self/ns/${name}`)])) };
    receipt(join(directory, 'build-inputs.private.json'), manifest);
    receipt(join(directory, 'deadline.private.json'), { deadlineAt: Date.now() + LIMITS.phaseMs });
    receipt(join(directory, 'preparation.private.json'), { status: 'STATIC_AUDIT_PREPARED_NOT_EXECUTED',
      startedAt, finishedAt: new Date().toISOString(), compileAccepted: false,
      manifest: pin(join(directory, 'build-inputs.private.json')), copiedCandidateModules: 0 });
    return manifest;
  } catch (error) {
    receipt(join(directory, 'preparation-failure.private.json'), { compileAccepted: false, startedAt,
      failure: { code: error.code, message: error.message } }); throw error;
  }
}
async function launch(output, input) {
  const manifest = await prepare(output, input), args = controllerArguments(output, manifest);
  receipt(join(output, 'controller-command.private.json'), { executable: '/usr/bin/systemd-run', args });
  process.execve('/usr/bin/systemd-run', ['/usr/bin/systemd-run', ...args], {
    PATH: process.env.PATH, LANG: 'C.UTF-8', XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR ?? `/run/user/${process.getuid()}`,
    DBUS_SESSION_BUS_ADDRESS: process.env.DBUS_SESSION_BUS_ADDRESS ?? `unix:path=/run/user/${process.getuid()}/bus`,
  });
}
if (process.argv[1] && resolve(process.argv[1]) === self) {
  try {
    const { values } = parseArgs({ options: { execute: { type: 'boolean' }, output: { type: 'string' },
      input: { type: 'string' }, finalize: { type: 'string' }, controller: { type: 'string' },
      inner: { type: 'string' }, phase: { type: 'string' }, 'phase-output': { type: 'string' } } });
    if (values.controller) await auditControl(resolve(values.controller));
    else if (values.inner) await inner(resolve(values.inner));
    else if (values.phase) await phaseMain(resolve(values['phase-output']), values.phase);
    else if (values.finalize) console.log(JSON.stringify(await finalize(resolve(values.finalize))));
    else {
      need(values.execute && values.input && values.output, 'EXPLICIT_EXECUTION_REQUIRED', '--execute --input --output');
      await launch(resolve(values.output), resolve(values.input));
    }
  } catch (error) { console.error(error.stack); process.exitCode = 1; }
}
