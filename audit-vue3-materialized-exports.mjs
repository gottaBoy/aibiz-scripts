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
import { deflateRawSync, inflateRawSync } from 'node:zlib';

const self = fileURLToPath(import.meta.url);
const workspace = basename(dirname(self)).startsWith('l02-materialized-export-audit-')
  ? resolve(dirname(self), '../..') : resolve(dirname(self), '..');
const nativeRead = fs.readFileSync.bind(fs), nativeOpen = fs.openSync.bind(fs);
const hash = value => createHash('sha256').update(value).digest('hex');
const read = file => nativeRead(file, 'utf8'), json = file => JSON.parse(read(file));
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let outputBudget = null;
let activeComparisonPhase = null, activeComparisonReuse = null;
const manifestComparisonRules = new WeakMap();
const inside = (root, file) => {
  const part = relative(root, file);
  return part === '' || (!isAbsolute(part) && part !== '..' && !part.startsWith('..' + sep));
};
const label = node => node.name ?? node.value;
function fail(code, detail) { const error = new Error(`${code}: ${detail}`); error.code = code; throw error; }
function need(value, code, detail = '') { if (!value) fail(code, detail); }
export function reserveRegularOutput(budget, file, bytes, recordFailure = () => {}) {
  if (budget.bytes + bytes > LIMITS.output) {
    if (!budget.firstFailure) {
      budget.firstFailure = { code: 'TOTAL_OUTPUT_BYTE_BOUND', file, used: budget.bytes,
        requested: bytes, limit: LIMITS.output };
      recordFailure(budget.firstFailure);
    }
    fail('TOTAL_OUTPUT_BYTE_BOUND', JSON.stringify(budget.firstFailure));
  }
  budget.bytes += bytes;
}
function write(file, data) {
  if (outputBudget) {
    need(inside(outputBudget.root, file), 'WRITE_OUTSIDE_EXCLUSIVE_OUTPUT', file);
    const bytes = Buffer.byteLength(data);
    reserveRegularOutput(outputBudget, file, bytes, failure => {
      const progressFile = join(outputBudget.root, 'phase-progress.private.jsonl');
      const line = JSON.stringify({ at: new Date().toISOString(), phase: 'output-bound',
        event: 'first-output-bound', failure }) + '\n';
      try {
        if ((!fs.existsSync(progressFile) ? 0 : fs.statSync(progressFile).size) + Buffer.byteLength(line) <= 4 * 1024 ** 2)
          fs.appendFileSync(progressFile, line, { mode: 0o600 });
        else failure.progressLogFull = true;
      } catch (error) { failure.progressLogFailure = error.message; }
    });
    fs.appendFileSync(join(outputBudget.root, 'output-usage.private.jsonl'),
      JSON.stringify({ file: relative(outputBudget.root, file), bytes }) + '\n', { mode: 0o600 });
  }
  fs.mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, data, { flag: 'wx', mode: 0o600 });
}
export function serializeReceipt(data, bound = LIMITS.manifest, code = 'RECEIPT_BYTE_BOUND') {
  const text = JSON.stringify(data) + '\n';
  need(Buffer.byteLength(text) <= bound, code);
  return text;
}
function receipt(file, data, bound = LIMITS.manifest, code = 'RECEIPT_BYTE_BOUND') {
  write(file, serializeReceipt(data, bound, code));
}
export function setOutputBudget(root) {
  const previous = outputBudget;
  const file = join(root, 'output-usage.private.jsonl'); let bytes = 0;
  if (fs.existsSync(file)) {
    need(fs.statSync(file).size < 1024 ** 2, 'OUTPUT_USAGE_BOUND');
    for (const line of read(file).trim().split('\n').filter(Boolean)) bytes += JSON.parse(line).bytes;
  }
  outputBudget = { root, bytes };
  return () => { outputBudget = previous; };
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
export const REUSE_R2 = Object.freeze({
  root: join(workspace, '.artifacts/l02-materialized-export-audit-20261203-r2'), count: 84,
  pins: {
    'executor.private.mjs': '467685707b997d31afb1270d44b5033bdb8ceedbd3d91a0e6d120c638e3ff64b',
    'build-inputs.private.json': 'c5c5a020d692c5cc3147d00a7b2f0497d6dc0f4092d23c98bd4800f5c9ff2513',
    'checkpoints/verified.json': '072a5e4878005b4bc76ffe30e406608e3bce706209cf4638345b1acea8a57b28',
    'fact-progress.private.jsonl': 'c1e216d4deaafd65757d8c91ffcdff618eacf0c7d9e4f6a8c0ae4f1b8e6eabf0',
  },
  batchReceipts: [
    '8e57116075fffe080cc04e42e4897d6f8de44167641b75e9db3b7b29f8d49768',
    '27d3ab655bc3cf55e8bd17a750c859ad58bff00d99678cafe8abf5918ebbf522',
    'd0681b3afaed74a018c80bcd988d834c7db8536b3ee1193e898645f057d0d6db',
    '466663cfdbf17f960fe53df565adef54109a9bc8dbca75246f762396f8c62adb',
    'a91024519bf0d3ca0fdc83c644855da8be552ee24564c04afd77b3dee64491f2',
    'de123886f0dafa658880e1ba871470b5ce30ded013c89947155d68f4a7d685a5',
    'c38521d6b62d2b43750c312ca52d51fbbe8ad4369bc839aab7ae67ca4aa7d151',
    'c095c8ea4d66734e3d6277cf832f1f0bc2f63165dd0721da21cb87299894023c',
    '050e4276ebb50c9938133bfa346c0f4659140f3f477301db3089a548070ead13',
    'ac88b86cf438bf0a188c23a7699f1d402e9c36a8bcd4c09fb2c044be385fee61',
  ],
});
export const AST_FORENSIC = Object.freeze({
  root: join(workspace, '.artifacts/l02-materialized-export-audit-20261203-job84-r1'),
  index: 84, traceBytes: 6 * 1024 ** 2, pageBytes: 256 * 1024, recordBytes: 64 * 1024,
  depth: 256, pathBytes: 4096, differences: 128, records: 750000,
  pins: {
    'executor.private.mjs': '082681614eca25a4cb9750af951582d75dffdd79c4cbcb2b88338889f24f984e',
    'build-inputs.private.json': '72d34003309b87ec3cb6febdd142d6445471617be29130894e19367d2396e012',
    'checkpoints/verified.json': '186d582d092f837ab747cd89e74e5702cb2bed5aa47db7eb78a2ed49aab408a2',
    'checkpoints/large-00084-pair.json': '4d82bd64616afe5cc0b80c13ab441017b76ccdabb1f36f7292c3480261d7cd91',
    'audit-final.private.json': 'd357000087b892362deacee59819e803da7f572a8a615f37c483346cf9e3f91b',
    'phase-terminal.private.json': '47f75b52cbb96f59408a8fa30cd2a9606bcf96d3bfd7952820ce2dac191ad06a',
  },
});
export const AST_REFINEMENT = Object.freeze({ rounds: 64, children: 32, objectKeys: 64 });
export const CANONICAL_PAGES = Object.freeze({ work: 750000, pageBytes: 256 * 1024, pages: 64,
  cursorBytes: 64 * 1024, sideBytes: 6 * 1024 ** 2 });
export const IF_BLOCK_RULE = Object.freeze({ version: 'strict-if-consequent-block-v1',
  schema: 'strict-module-if-comparison-v1', observations: 128, risks: 16, work: 750000 });
export const IF_LABEL_RULE = Object.freeze({ ...IF_BLOCK_RULE, version: 'strict-if-consequent-outer-label-v2',
  schema: 'strict-module-if-comparison-v2' });
export const ORDERED_AND_RULE = Object.freeze({
  version: 'strict-if-ordered-numeric-member-and-v3', schema: 'strict-module-ordered-and-v1',
  domain: 'ordered-strict-numeric-this-member-and-v1', observations: 128, leaves: 128,
});
export const V3_STREAM_REFERENCE = Object.freeze({
  index: 84,
  root: join(workspace, '.artifacts/l02-materialized-export-audit-20261203-job84-comparison-r5'),
  viewRoot: join(workspace, '.artifacts/l02-materialized-export-audit-20261203-job84-v2-view-r1'),
  hashes: { pre: '56fb18acfb2a9b38ef3aa4e1b1734a182aa36dfc8b9389f13200ebe425bb9abd',
    post: '2dfaa5fa0c7e96f0a92ab7f174b7372e19247935635aa8de86442873203733a6' },
  bytes: 4838183,
  pins: {
    'executor.private.mjs': '4d724b2effb02f798209558593e946939867abb71cbcae1a4a9696ffe1f474f5',
    'build-inputs.private.json': '50d3440e5036be494df4de6d197f6a2f004d12d8f795f996e9283cc3627ba898',
    'checkpoints/verified.json': 'dbb5a9c27cefcc779873f7342768f362e5b7de91d37de08715f18bf45d166aea',
    'checkpoints/reference-00084.json': 'd1f3807ccc48154a85eb67dafa4ed3672025f9a3091feb82274e58ed337cd0dc',
    'checkpoints/large-00084-pre.json': '2aa46f33f59631c3e78cd6850d79d607fcd407ce922c6e4023129e4bfeb9767d',
    'checkpoints/large-00084-post.json': '9b5ed983505ceee5d5780495da92bb723257df1e25f2a7eb4486d7e4a63402cb',
    'checkpoints/large-00084-pre-map.json': '7ae1a43a4baabd1d4c0a2b38a11f55ce5587e765e9d2ad9af483faee50b72422',
    'checkpoints/large-00084-post-map.json': '84f672163a16e7974065c80d452a2881812f2fe152f1d5b65020d478c4269be7',
    'checkpoints/large-00084-pair.json': '26296caaa5f0f60fb3774386698ae9f531042b796f1980127328d3e04fcaf833',
    'module-facts/00084.json': 'e944dd4a33d28de602a45dfee356fb8486b3ca62a35096a17ff3edb1514365ac',
    'phase-terminal.private.json': '174c73549da18b24d9a68ecbd99408949d62a9fbd2ba15c50f5c6c8eb2f3fbec',
    'final.private.json': 'e71e7fd4dbd976d73c0f49a57d789689699c4df13199b41d96db564828257279',
    'audit-final.private.json': 'bd3fc69c32c84801383276ec1bb121127eb5a5eb1a17bf20a7cb438d32b12f0d',
  },
  viewPins: {
    'executor.private.mjs': 'd0e7c90d2fce659ff03754eee5455eb2101f09c4b64722129a24d0a50a017f55',
    'build-inputs.private.json': 'b4b611fe90e28cd84b0638855f62b83a8ecfd66f280836dd72db555ccff92eb8',
    'checkpoints/verified.json': '89529e6b68738eab1dd58544996e5e0318c1253d4c21b88755a4e749afd16cf6',
    'checkpoints/comparison-view-basis.json': 'afc420929f4f6760dc5a5105b405ef18622d472a51f91b00c9a6111c80599ddf',
    'checkpoints/page-assemble-pre.json': 'ce990c0fe0f41460cd8c77fa6ec93dae8bd872d5821acca63b07fcc8bde05f29',
    'checkpoints/page-assemble-post.json': 'a26d3d9e9f3d3d239f70bb701adcceb823b213e33f53697063fa04da321cd152',
    'checkpoints/page-proof.json': 'c1276e9e5dc05dc4a815afd3270129caf48189c881c7e745c4148df5bf53eaa1',
    'phase-terminal.private.json': '129d8c43a3904cc9431606841fa6d851af8cf3904b5ffc74e4d9c3c9a48fadc0',
    'audit-final.private.json': '686d3199409cb6a77adfb5cf0c5a6776c872781a44d2bc5b0c8cd14460117f70',
  },
});
export const V3_STREAM_PHASES = Object.freeze(['verify', 'page-pre-00', 'page-post-00', 'page-assemble-pre',
  'page-assemble-post', 'page-compare', 'page-locate-pre', 'page-locate-post', 'page-proof']);
export const COMPARISON_VIEW_REFERENCE = Object.freeze({
  root: join(workspace, '.artifacts/l02-materialized-export-audit-20261203-job84-comparison-r3'), index: 84,
  rule: { version: 'strict-if-consequent-outer-label-v2',
    implementationSha256: '05f0ab777be3f8a12b34672adef1714357671372c28b2a47c909860ea79f0e7a' },
  hashes: { pre: '1a15b9f7f365597a6c0d4aca67a3bb59fe6b60a07ed4232a75a5189ab7744aeb',
    post: '3b2dc479aa4f80216e8085bc071af7a4155aa54abf8c1d6eae27d6a1fd56f926' },
  rawHashes: { pre: 'aafddb74812b4cb2b2d10249a0d7f45126ee8417fba12e56e3c51530ae0423ad',
    post: '612f93d88c8245611c74284c6256c35e81a9f5ea8b83a60fc1aca5673b99ede4' },
  pins: {
    'executor.private.mjs': '1adc99b2f7a538fc32b934f3b17492209cbdbb48424171a953bcab7442a8fd8f',
    'build-inputs.private.json': 'd59613009a6727e5340c82692a63e938293d457d60bd55bdf9d6d15b0365be9e',
    'checkpoints/verified.json': 'fff152486e6ae4b516c8e05494d18f8877fc7125ca6bf4b57caa4dab36723114',
    'checkpoints/large-00084-pre.json': '33bbb65143231648cd33ff6390239f5c56e15f0cc395ae45c608faee10ee440b',
    'checkpoints/large-00084-post.json': 'de3bf1baa5c3f8baa334c58b586f589865c58af958ea0688c96b29d4c56bc1a0',
    'checkpoints/large-00084-pre-map.json': '8a42faaac4de7192ada67b0ae38f60ad471f0884e1278630d9b4a79261f5b2ff',
    'checkpoints/large-00084-post-map.json': '17b207a8b11b6ec2733cdc7769098b82b7e13088c12e1eb97576b385cd084620',
    'checkpoints/large-00084-pair.json': 'fa0b799cb09a62c1aa29c6994fcba9be7451eb68f12c08ca8125cf92414dc5c3',
    'module-facts/00084.json': '65c6ed5e1e8ce3dba12d31bd185bada14a3ee08647b156eb6228eac09a5c15fc',
    'phase-terminal.private.json': '655dd724eab0c75485ca9626ca84d0bbb43b09609af61ae22ba16df3b00ba8fa',
    'final.private.json': '738733f33e2266ec6c0279c9c3a398ab0806e461e0934ddae62d4838fe904cf3',
    'audit-final.private.json': 'e66261454f3ed24ac4750c53505077933f1cf62cc4c1ca7b6ee854f5c1b1ccfc',
  },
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
    receipt(file, { schema: 'verified-origin-pin-group-v1', ...group, recordsSha256: pinDigest(rows), index }, LIMITS.shard);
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
export function checkpoint(output, manifest, name, data, inputs = [], bound = LIMITS.manifest) {
  need(/^[a-z][a-z0-9-]+$/.test(name), 'CHECKPOINT_NAME', name);
  const file = join(output, 'checkpoints', name + '.json');
  receipt(file, { binding: binding(output, manifest), inputs, data }, bound, 'CHECKPOINT_BYTE_BOUND');
  return pin(file, bound);
}
export function readCheckpoint(output, manifest, name, bound = LIMITS.manifest) {
  const file = join(output, 'checkpoints', name + '.json'), actual = pin(file, bound), value = json(file);
  need(equal(value.binding, binding(output, manifest)), 'CHECKPOINT_BASIS_DRIFT', name);
  for (const row of value.inputs) assertPin(row);
  return { data: value.data, pin: actual };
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
export function writeStructuralTrace(output, side, ast, expectedHash, limits = AST_FORENSIC) {
  need(['pre', 'post'].includes(side), 'AST_TRACE_SIDE');
  const ignored = new Set(['start', 'end', 'loc', 'extra', 'tokens',
    'comments', 'leadingComments', 'trailingComments', 'innerComments', 'errors']);
  const digest = createHash('sha256'), pages = [];
  let text = '', pendingBytes = 0, bytes = 0, records = 0;
  function flush() {
    if (!text) return;
    const file = join(output, 'ast-traces', side, String(pages.length).padStart(5, '0') + '.jsonl');
    write(file, text); pages.push(pin(file, limits.pageBytes)); text = ''; pendingBytes = 0;
  }
  function emit(row, token) {
    const line = JSON.stringify(row) + '\n', size = Buffer.byteLength(line);
    need(size <= limits.recordBytes && size <= limits.pageBytes, 'AST_TRACE_RECORD_BOUND');
    need(++records <= limits.records && bytes + size <= limits.traceBytes, 'AST_TRACE_BYTE_BOUND');
    if (pendingBytes + size > limits.pageBytes) flush();
    text += line; pendingBytes += size; bytes += size; digest.update(token);
  }
  function visit(value, depth) {
    need(depth <= limits.depth, 'AST_TRACE_DEPTH_BOUND');
    if (Array.isArray(value)) {
      emit(['['], '['); value.forEach(item => visit(item, depth + 1)); emit([']'], ']'); return;
    }
    if (value && typeof value === 'object') {
      emit(['{', value.type ?? null, value.loc ? { start: value.loc.start, end: value.loc.end } : null], '{');
      for (const key of Object.keys(value).filter(key => !ignored.has(key)).sort()) {
        emit(['k', key], JSON.stringify(key)); visit(value[key], depth + 1);
      }
      emit(['}'], '}'); return;
    }
    const token = JSON.stringify(value) ?? 'undefined'; emit(['v', token], token);
  }
  visit(ast.program, 0); flush();
  const canonicalSha256 = digest.digest('hex');
  need(canonicalSha256 === expectedHash, 'AST_TRACE_HASH_DIFFERENCE');
  return { schema: 'canonical-structural-trace-v1', side, bytes, records, canonicalSha256, pages,
    limits: { traceBytes: limits.traceBytes, pageBytes: limits.pageBytes, recordBytes: limits.recordBytes,
      depth: limits.depth, pathBytes: limits.pathBytes, differences: limits.differences, records: limits.records } };
}
function* structuralTraceEvents(trace, limits) {
  need(trace.schema === 'canonical-structural-trace-v1' && trace.pages.length <= 64 &&
    trace.bytes <= limits.traceBytes && trace.records <= limits.records, 'AST_TRACE_DESCRIPTOR_BOUND');
  const digest = createHash('sha256'), stack = [];
  let records = 0, bytes = 0, root = false;
  function position() {
    const parent = stack.at(-1);
    if (!parent) { need(!root, 'AST_TRACE_ROOT'); root = true; return []; }
    const key = parent.array ? parent.index++ : parent.key;
    need(key !== undefined, 'AST_TRACE_KEY'); parent.key = undefined;
    const path = [...parent.path, key];
    need(path.length <= limits.depth && Buffer.byteLength(JSON.stringify(path)) <= limits.pathBytes,
      'AST_TRACE_PATH_BOUND');
    return path;
  }
  for (const [index, page] of trace.pages.entries()) {
    need(basename(page.file) === String(index).padStart(5, '0') + '.jsonl', 'AST_TRACE_PAGE_ORDER');
    assertPin(page, limits.pageBytes); const text = read(page.file); bytes += Buffer.byteLength(text);
    need(bytes <= limits.traceBytes && text.endsWith('\n'), 'AST_TRACE_PAGE_BOUND');
    for (const line of text.slice(0, -1).split('\n')) {
      need(Buffer.byteLength(line + '\n') <= limits.recordBytes && ++records <= limits.records,
        'AST_TRACE_RECORD_BOUND');
      const row = JSON.parse(line), kind = row[0];
      if (kind === 'k') {
        need(stack.length && !stack.at(-1).array && typeof row[1] === 'string', 'AST_TRACE_KEY');
        stack.at(-1).key = row[1]; digest.update(JSON.stringify(row[1])); continue;
      }
      if (kind === '}' || kind === ']') {
        need(stack.length && stack.at(-1).array === (kind === ']'), 'AST_TRACE_CLOSE');
        stack.pop(); digest.update(kind); continue;
      }
      need(kind === '{' || kind === '[' || (kind === 'v' && typeof row[1] === 'string'), 'AST_TRACE_TOKEN');
      const path = position(), ancestor = [...stack].reverse().find(row => row.nodeKind);
      const token = kind === 'v' ? row[1] : kind;
      const event = { path, token, nodeKind: kind === '{' ? row[1] : ancestor?.nodeKind ?? null,
        location: kind === '{' ? row[2] : ancestor?.location ?? null };
      digest.update(token);
      if (kind !== 'v') stack.push({ path, array: kind === '[', index: 0, key: undefined,
        nodeKind: kind === '{' ? row[1] : null, location: kind === '{' ? row[2] : null });
      yield event;
    }
  }
  need(root && !stack.length && bytes === trace.bytes && records === trace.records &&
    digest.digest('hex') === trace.canonicalSha256, 'AST_TRACE_REPLAY_HASH');
}
function compareTracePaths(a, b) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] === b[i]) continue;
    need(typeof a[i] === typeof b[i], 'AST_TRACE_PATH_TYPE');
    return a[i] < b[i] ? -1 : 1;
  }
  return a.length - b.length;
}
export function compareStructuralTraces(pre, post, limits = AST_FORENSIC, onDifference = () => {}) {
  const before = structuralTraceEvents(pre, limits), after = structuralTraceEvents(post, limits);
  const differences = []; let left = before.next(), right = after.next(), compared = 0;
  while (!left.done || !right.done) {
    const order = left.done ? 1 : right.done ? -1 : compareTracePaths(left.value.path, right.value.path);
    if (order || left.value?.token !== right.value?.token) {
      need(differences.length < limits.differences, 'AST_DIFFERENCE_RECORD_BOUND');
      const row = { path: order > 0 ? right.value.path : left.value.path,
        before: order > 0 ? null : left.value, after: order < 0 ? null : right.value };
      need(Buffer.byteLength(JSON.stringify(row)) <= limits.recordBytes, 'AST_DIFFERENCE_VALUE_BOUND');
      differences.push(row); onDifference(row, differences.length);
    }
    need(++compared <= 2 * limits.records, 'AST_TRACE_COMPARE_BOUND');
    if (order <= 0) left = before.next();
    if (order >= 0) right = after.next();
  }
  return { diagnostic: true, staticProofComplete: false, compileAccepted: false,
    preHash: pre.canonicalSha256, postHash: post.canonicalSha256, differences, complete: true, compared,
    classification: 'Evidence only; no semantic normalization or acceptance change' };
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
function assertJobPins(job) {
  for (const row of [job.original, job.code, job.map, job.after.output, job.after.map].filter(Boolean))
    assertPin(row, row === job.map || row === job.after.map ? LIMITS.perMap : LIMITS.perCode);
}
export function extractSide(t, job, side, mapping, outputs, providers) {
  need(side === 'pre' || side === 'post', 'FACT_SIDE');
  let cursor = 0;
  const fact = side === 'pre' ? extractFacts(t.babel, read(job.code.file), job.id, job.code.file, (source, kind, start) => {
    const edge = job.edges[cursor++];
    need(edge && edge.source === source && edge.kind === kind && edge.start === start,
      'PRE_EDGE_SUBSTITUTION', `${job.id} ${source}`);
    if (edge.external) { need(providers.forward.has(source), 'UNKNOWN_PROVIDER', source); return { id: source, external: true }; }
    const destination = mapping.get(edge.to), id = outputs.get(destination);
    need(id, 'MISSING_EXACT_FACADE_OR_MODULE', edge.to); return { id, external: false };
  }) : extractFacts(t.babel, read(job.after.output.file), job.id, job.after.output.file, (source, kind) => {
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
  if (cursor !== job.edges.length) fact.findings.push({
    code: side === 'pre' ? 'UNCONSUMED_PRE_EDGES' : 'UNCONSUMED_POST_EDGES', detail: job.id });
  return fact;
}
function comparePair(job, pre, post, preMap, postMap) {
  const provenanceMapEqual = preMap.sources.every(row => postMap.sources.some(other =>
    row.file === other.file && row.sha256 === other.sha256));
  const digestSame = pre.astHash && pre.astHash === post.astHash;
  if (!digestSame) post.findings.push({ code: 'NON_SPECIFIER_AST_DIFFERENCE', detail: job.id });
  if (!provenanceMapEqual) post.findings.push({ code: 'PRE_POST_MAP_ORIGIN_DIFFERENCE', detail: job.id });
  return { id: job.id, originalIdentity: job.original.file, actualPreCode: job.code.file,
    actualPostCode: job.after.output.file, kind: job.kind, pre, post, maps: { pre: preMap, post: postMap },
    accepted: Boolean(digestSame && provenanceMapEqual && pre.findings.length === 0 && post.findings.length === 0) };
}
function comparisonBudget() {
  const metrics = { work: 0, observerCallbacks: 0, eligibilityVisits: 0,
    valueVisits: 0, keyVisits: 0, largeScalarBlocks: 0, canonicalUpdates: 0 };
  return { metrics, charge(key, amount = 1) {
    metrics[key] += amount; metrics.work += amount;
    need(metrics.work <= IF_BLOCK_RULE.work, 'IF_COMPARISON_WORK_BOUND');
  } };
}
function comparisonPath(path) {
  const result = [];
  let current = path;
  for (; current && !current.isProgram(); current = current.parentPath) {
    need(current.parentPath, 'IF_COMPARISON_PROGRAM_PATH');
    if (current.listKey) result.unshift(current.listKey, current.key);
    else result.unshift(current.key);
  }
  need(current?.isProgram(), 'IF_COMPARISON_PROGRAM_PATH');
  need(result.length <= AST_FORENSIC.depth && Buffer.byteLength(JSON.stringify(result)) <= AST_FORENSIC.pathBytes,
    'IF_COMPARISON_PATH_BOUND');
  return result;
}
const preservedLabelTargets = ['BlockStatement', 'IfStatement', 'LabeledStatement', 'SwitchStatement',
  'TryStatement', 'ForStatement', 'ForInStatement', 'ForOfStatement', 'WhileStatement', 'DoWhileStatement'];
const loopTargets = ['ForStatement', 'ForInStatement', 'ForOfStatement', 'WhileStatement', 'DoWhileStatement'];
function comparisonRuleDefinition(version) {
  need([IF_BLOCK_RULE.version, IF_LABEL_RULE.version].includes(version), 'IF_COMPARISON_RULE_SUBSTITUTION');
  return version === IF_LABEL_RULE.version ? IF_LABEL_RULE : IF_BLOCK_RULE;
}
function comparisonRuleMatches(rule) {
  return rule && [IF_BLOCK_RULE.version, IF_LABEL_RULE.version].includes(rule.version) &&
    equal(rule, ifBlockRuleBinding(rule.version));
}
function outerLabelContext(path, ancestors, completions, budget) {
  const region = path.getFunctionParent() ?? path.findParent(parent => parent.isProgram());
  need(region, 'IF_COMPARISON_CONTROL_REGION');
  const regionPath = comparisonPath(region);
  budget.charge('eligibilityVisits', regionPath.length + 1);
  const definitions = ancestors.map(ancestor => {
    const definitionPath = comparisonPath(ancestor), target = ancestor.get('body');
    budget.charge('eligibilityVisits', definitionPath.length + 1);
    return { name: ancestor.node.label.name, definitionPath, targetPath: [...definitionPath, 'body'],
      targetType: target.node.type, location: ancestor.node.loc?.start ?? null,
      targetLocation: target.node.loc?.start ?? null };
  });
  return { schema: 'preserved-outer-label-context-v1', wrapperUnlabelled: true,
    sameFunctionRegion: true, region: { path: regionPath, type: region.node.type },
    targetDefinitionsRemainInWholeTree: true, definitions, completions };
}
function validOuterLabelContext(checks, actualPath) {
  const context = checks.outerLabelContext;
  if (!checks.labelledAncestors.length) return context === null;
  if (!context || context.schema !== 'preserved-outer-label-context-v1' || !context.wrapperUnlabelled ||
    !context.sameFunctionRegion || !context.targetDefinitionsRemainInWholeTree ||
    !Array.isArray(context.definitions) || context.definitions.length !== checks.labelledAncestors.length ||
    context.definitions.length > IF_BLOCK_RULE.risks || !Array.isArray(context.completions) ||
    context.completions.length > IF_BLOCK_RULE.risks) return false;
  const validPath = value => Array.isArray(value) && value.length <= AST_FORENSIC.depth &&
    value.every(key => typeof key === 'string' || (Number.isInteger(key) && key >= 0)) &&
    Buffer.byteLength(JSON.stringify(value)) <= AST_FORENSIC.pathBytes;
  const prefix = (a, b) => validPath(a) && validPath(b) && a.length < b.length && equal(a, b.slice(0, a.length));
  const region = context.region;
  if (!region || !['Program', 'FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression',
    'ObjectMethod', 'ClassMethod', 'ClassPrivateMethod'].includes(region.type) || !prefix(region.path, actualPath)) return false;
  const names = new Set();
  const position = value => value && Number.isSafeInteger(value.line) && value.line >= 1 &&
    Number.isSafeInteger(value.column) && value.column >= 0 && Number.isSafeInteger(value.index) &&
    value.index >= 0 && value.index <= LIMITS.perCode;
  for (const [i, definition] of context.definitions.entries()) {
    if (typeof definition.name !== 'string' || !definition.name.length ||
      Buffer.byteLength(definition.name) > AST_FORENSIC.pathBytes ||
      definition.name !== checks.labelledAncestors[i] || names.has(definition.name) ||
      !prefix(region.path, definition.definitionPath) ||
      !equal(definition.targetPath, [...definition.definitionPath, 'body']) ||
      !prefix(definition.targetPath, actualPath) || !preservedLabelTargets.includes(definition.targetType) ||
      !position(definition.location) || !position(definition.targetLocation))
      return false;
    names.add(definition.name);
  }
  for (const completion of context.completions) {
    if (!prefix(actualPath, completion.path) || !prefix(completion.targetPath, completion.path) ||
      completion.label !== null || completion.sameFunctionRegion !== true) return false;
    if (completion.type === 'BreakStatement') {
      if (![...loopTargets, 'SwitchStatement'].includes(completion.targetType)) return false;
    } else if (completion.type === 'ContinueStatement') {
      if (!loopTargets.includes(completion.targetType)) return false;
    } else if (completion.type === 'ReturnStatement' || completion.type === 'ThrowStatement') {
      if (!equal(completion.targetPath, region.path) || completion.targetType !== region.type ||
        (completion.type === 'ReturnStatement' && region.type === 'Program')) return false;
    } else return false;
  }
  return true;
}
function comparisonObserver(ast, budget, version = IF_BLOCK_RULE.version) {
  const rule = comparisonRuleDefinition(version);
  const observations = [], eligible = new Map(), moduleRisks = [];
  const unmodifiedShapes = { directNonSingleIf: 0, sampledNonSingleIf: 0 };
  const strictModule = ast?.program.sourceType === 'module';
  function risk(code, path) {
    need(moduleRisks.length < IF_BLOCK_RULE.risks, 'IF_COMPARISON_RISK_BOUND');
    moduleRisks.push({ code, path: comparisonPath(path), type: path.node.type, location: path.node.loc?.start ?? null });
  }
  const visitor = {
    ReferencedIdentifier(path) {
      budget.charge('observerCallbacks');
      if (path.node.name === 'eval' && !path.scope.getBinding('eval')) risk('UNSHADOWED_EVAL_REFERENCE', path);
    },
    WithStatement(path) { budget.charge('observerCallbacks'); risk('WITH_CONTEXT_UNPROVED', path); },
    BlockStatement(path) {
      budget.charge('observerCallbacks');
      const node = path.node, direct = path.parentPath?.isIfStatement() && path.key === 'consequent';
      const singleIf = node.body.length === 1 && node.body[0].type === 'IfStatement';
      if (!direct && !singleIf) return;
      if (!singleIf) {
        unmodifiedShapes.directNonSingleIf++;
        if (unmodifiedShapes.sampledNonSingleIf >= IF_BLOCK_RULE.risks) return;
        unmodifiedShapes.sampledNonSingleIf++;
      }
      need(observations.length < IF_BLOCK_RULE.observations, 'IF_COMPARISON_OBSERVATION_BOUND');
      const ownedScope = path.scope?.block === node;
      const measuredBindings = ownedScope && singleIf, names = measuredBindings ? Object.keys(path.scope.bindings) : [];
      need(names.length <= IF_BLOCK_RULE.observations, 'IF_COMPARISON_BINDING_BOUND');
      budget.charge('eligibilityVisits', names.length);
      const bindings = names.map(name => ({ name, kind: path.scope.bindings[name].kind,
        declarationType: path.scope.bindings[name].path.type }));
      const labels = [], labelPaths = [];
      for (let ancestor = path.parentPath; ancestor && !ancestor.isFunction() && !ancestor.isProgram(); ancestor = ancestor.parentPath) {
        budget.charge('eligibilityVisits');
        if (ancestor.isLabeledStatement()) { labels.push(ancestor.node.label.name); labelPaths.push(ancestor); }
      }
      const innerRisks = [], completions = [];
      if (direct && singleIf) path.traverse({
        enter(child) {
          budget.charge('eligibilityVisits');
          if ((child.isVariableDeclaration() && child.node.kind !== 'var') ||
            child.isFunctionDeclaration() || child.isClassDeclaration() || child.isLabeledStatement() ||
            ((child.isBreakStatement() || child.isContinueStatement()) && child.node.label)) {
            need(innerRisks.length < IF_BLOCK_RULE.risks, 'IF_COMPARISON_RISK_BOUND');
            innerRisks.push({ type: child.node.type, kind: child.node.kind ?? null, path: comparisonPath(child) });
          }
          if (rule.version === IF_LABEL_RULE.version && labels.length && !child.node.label &&
            ['BreakStatement', 'ContinueStatement', 'ReturnStatement', 'ThrowStatement'].includes(child.node.type)) {
            need(completions.length < IF_BLOCK_RULE.risks, 'IF_COMPARISON_RISK_BOUND');
            const type = child.node.type;
            let target = child.parentPath;
            for (; target; target = target.parentPath) {
              budget.charge('eligibilityVisits');
              if (target.isFunction() || target.isProgram() ||
                (type === 'BreakStatement' && target.isSwitchStatement()) ||
                (['BreakStatement', 'ContinueStatement'].includes(type) && target.isLoop())) break;
            }
            const region = child.getFunctionParent() ?? child.findParent(parent => parent.isProgram());
            const childPath = comparisonPath(child), targetPath = comparisonPath(target);
            budget.charge('eligibilityVisits', 2 * childPath.length + targetPath.length + 1);
            completions.push({ type, path: childPath, label: null,
              targetPath, targetType: target.node.type,
              sameFunctionRegion: region === (path.getFunctionParent() ?? path.findParent(parent => parent.isProgram())) });
          }
          if (child.isFunction() || child.isClass()) child.skip();
        },
      });
      const checks = { strictModule, strictPath: typeof path.isInStrictMode === 'function' && path.isInStrictMode(),
        directConsequent: Boolean(direct), bodyCount: node.body.length, innerType: node.body[0]?.type ?? null,
        canonicalBlockKeys: Object.keys(node).filter(key => !astIgnored.has(key)).sort(),
        directives: node.directives?.length ?? 0, ownedBlockScope: ownedScope,
        ownBindingsMeasured: measuredBindings, ownBindings: bindings,
        labelledAncestors: labels, innerRisks };
      if (rule.version === IF_LABEL_RULE.version) {
        need(labelPaths.length <= IF_BLOCK_RULE.risks, 'IF_COMPARISON_RISK_BOUND');
        checks.outerLabelContext = labels.length && direct && singleIf && !innerRisks.length ?
          outerLabelContext(path, labelPaths, completions, budget) : null;
      }
      const reasons = [];
      if (!checks.strictModule || !checks.strictPath) reasons.push('STRICT_ES_MODULE_REQUIRED');
      if (!checks.directConsequent) reasons.push('NOT_DIRECT_IF_CONSEQUENT');
      if (!singleIf) reasons.push('BODY_NOT_SINGLE_IF');
      if (checks.directives) reasons.push('BLOCK_DIRECTIVES');
      if (!checks.ownedBlockScope || !checks.ownBindingsMeasured || checks.ownBindings.length)
        reasons.push('OWN_BINDINGS_OR_SCOPE_UNPROVED');
      if (checks.labelledAncestors.length &&
        (rule.version !== IF_LABEL_RULE.version || !validOuterLabelContext(checks, comparisonPath(path))))
        reasons.push(rule.version === IF_LABEL_RULE.version ? 'OUTER_LABEL_CONTEXT_UNPROVED' : 'LABELLED_ANCESTOR');
      if (checks.innerRisks.length) reasons.push('DECLARATION_OR_LABEL_REGION_UNPROVED');
      if (!node.loc || !node.body[0]?.loc) reasons.push('SOURCE_LOCATION_UNPROVED');
      if (!checks.canonicalBlockKeys.every(key => ['type', 'body', 'directives'].includes(key)))
        reasons.push('EXTRA_BLOCK_FIELDS');
      const row = { actualPath: comparisonPath(path), innerPath: [...comparisonPath(path), 'body', 0],
        nodeType: node.type, location: node.loc ? { start: node.loc.start, end: node.loc.end } : null,
        innerLocation: singleIf && node.body[0].loc ? { start: node.body[0].loc.start, end: node.body[0].loc.end } : null,
        checks, reasons, eligible: reasons.length === 0 };
      observations.push(row); if (row.eligible) eligible.set(node, row);
    },
  };
  return { version, strictModule, observations, eligible, moduleRisks, unmodifiedShapes, visitor };
}
export function ifBlockRuleBinding(version = IF_BLOCK_RULE.version) {
  const rule = comparisonRuleDefinition(version);
  return { version, implementationSha256: hash(JSON.stringify({
    rule, ignored: [...astIgnored], budget: comparisonBudget.toString(),
    path: comparisonPath.toString(), observer: comparisonObserver.toString(),
    targets: preservedLabelTargets, loops: loopTargets, definition: comparisonRuleDefinition.toString(),
    context: outerLabelContext.toString(), contextValidation: validOuterLabelContext.toString(),
    ruleValidation: comparisonRuleMatches.toString(),
    digest: ifBlockComparisonDigest.toString(), validation: validateIfComparison.toString(),
    extraction: extractComparisonSide.toString(), pairing: compareIfGrammarPair.toString(),
    pairValidation: validateComparisonPair.toString(), smallPair: pairComparisonFacts.toString(),
  })) };
}
export function ifBlockComparisonDigest(babel, ast, rawHash, actualFile, observed = null, budget = comparisonBudget(),
  rule = ifBlockRuleBinding()) {
  need(comparisonRuleMatches(rule), 'IF_COMPARISON_RULE_SUBSTITUTION');
  const definition = comparisonRuleDefinition(rule.version);
  const state = observed ?? comparisonObserver(ast, budget, rule.version);
  need(state.version === rule.version, 'IF_COMPARISON_RULE_SUBSTITUTION');
  if (!observed) babel.traverse(ast, state.visitor);
  const refusals = [...(!state.strictModule ? [{ code: 'STRICT_ES_MODULE_REQUIRED' }] : []),
    ...state.moduleRisks];
  const digest = createHash('sha256'), wrappers = [];
  function update(text) { budget.metrics.canonicalUpdates++; digest.update(text); }
  function visit(value, actualPath, logicalPath, depth) {
    budget.charge('valueVisits'); need(depth <= AST_FORENSIC.depth, 'IF_COMPARISON_DEPTH_BOUND');
    if (state.eligible.has(value)) {
      const row = state.eligible.get(value);
      need(equal(row.actualPath, actualPath), 'IF_COMPARISON_PATH_DIFFERENCE');
      wrappers.push({ ...row, comparisonPath: logicalPath, actualFile });
      visit(value.body[0], [...actualPath, 'body', 0], logicalPath, depth + 1); return;
    }
    if (Array.isArray(value)) {
      update('['); value.forEach((child, i) => visit(child, [...actualPath, i], [...logicalPath, i], depth + 1)); update(']');
    } else if (value && typeof value === 'object') {
      const keys = Object.keys(value).filter(key => !astIgnored.has(key)).sort();
      need(keys.length <= AST_REFINEMENT.objectKeys, 'IF_COMPARISON_KEY_BOUND'); update('{');
      for (const key of keys) {
        budget.charge('keyVisits'); update(JSON.stringify(key));
        visit(value[key], [...actualPath, key], [...logicalPath, key], depth + 1);
      }
      update('}');
    } else {
      const text = JSON.stringify(value) ?? 'undefined';
      budget.charge('largeScalarBlocks', Math.max(0, Math.ceil(Buffer.byteLength(text) / 64) - 1)); update(text);
    }
  }
  let actualDigest = null;
  if (!refusals.length) {
    update(rule.version + '\0'); visit(ast.program, [], [], 0); actualDigest = digest.digest('hex');
  }
  const data = { schema: definition.schema, rule, rawHash, actualFile,
    strictModule: state.strictModule, applicable: refusals.length === 0, digest: actualDigest,
    wrapperCount: wrappers.length, wrappers, observations: state.observations,
    unmodifiedShapes: state.unmodifiedShapes, refusals, metrics: budget.metrics };
  return { ...data, proofSha256: hash(JSON.stringify(data)) };
}
export function extractComparisonSide(t, job, side, mapping, outputs, providerSet, rule = ifBlockRuleBinding()) {
  need(comparisonRuleMatches(rule), 'IF_COMPARISON_RULE_SUBSTITUTION');
  const definition = comparisonRuleDefinition(rule.version);
  let ast = null, observed = null, parseCalls = 0, traversalCalls = 0;
  const budget = comparisonBudget(), babel = { ...t.babel,
    parseSync(...args) { need(++parseCalls === 1, 'IF_COMPARISON_SECOND_PARSE');
      ast = t.babel.parseSync(...args); observed = comparisonObserver(ast, budget, rule.version); return ast; },
    traverse(tree, visitor, ...args) {
      traversalCalls++;
      if (traversalCalls !== 1) return t.babel.traverse(tree, visitor, ...args);
      const composed = { ...visitor };
      for (const [key, fn] of Object.entries(observed.visitor)) {
        const prior = composed[key];
        composed[key] = path => { if (typeof prior === 'function') prior(path); fn(path); };
      }
      return t.babel.traverse(tree, composed, ...args);
    },
  };
  const facts = extractSide({ ...t, babel }, job, side, mapping, outputs, providerSet);
  if (ast) facts.ifComparison = ifBlockComparisonDigest(t.babel, ast, facts.astHash, facts.actualFile, observed, budget, rule);
  else {
    const data = { schema: definition.schema, rule, rawHash: facts.astHash,
      actualFile: facts.actualFile, strictModule: false, applicable: false, digest: null, wrapperCount: 0,
      wrappers: [], observations: [], unmodifiedShapes: { directNonSingleIf: 0, sampledNonSingleIf: 0 },
      refusals: [{ code: 'NO_PARSED_STRICT_MODULE' }], metrics: budget.metrics };
    facts.ifComparison = { ...data, proofSha256: hash(JSON.stringify(data)) };
  }
  facts.ifComparisonExecution = { parseCalls, rawTraversalCalls: traversalCalls };
  return facts;
}
export function validateIfComparison(fact, rule = ifBlockRuleBinding()) {
  const proof = fact.ifComparison;
  need(comparisonRuleMatches(rule) && proof && proof.schema === comparisonRuleDefinition(rule.version).schema && equal(proof.rule, rule) &&
    proof.rawHash === fact.astHash && proof.actualFile === fact.actualFile, 'IF_COMPARISON_BINDING');
  const { proofSha256, ...data } = proof;
  need(proofSha256 === hash(JSON.stringify(data)), 'IF_COMPARISON_PROOF_HASH');
  const workKeys = ['observerCallbacks', 'eligibilityVisits', 'valueVisits', 'keyVisits', 'largeScalarBlocks'];
  need([...workKeys, 'work', 'canonicalUpdates'].every(key => Number.isSafeInteger(proof.metrics[key]) && proof.metrics[key] >= 0) &&
    workKeys.reduce((sum, key) => sum + proof.metrics[key], 0) === proof.metrics.work &&
    proof.metrics.work <= IF_BLOCK_RULE.work && proof.observations.length <= IF_BLOCK_RULE.observations &&
    proof.wrapperCount === proof.wrappers.length, 'IF_COMPARISON_BOUND');
  if (!proof.applicable) { need(proof.digest === null && proof.refusals.length > 0, 'IF_COMPARISON_REFUSAL'); return proof; }
  need(proof.strictModule && proof.refusals.length === 0 && /^[a-f0-9]{64}$/.test(proof.digest), 'IF_COMPARISON_APPLICABILITY');
  const keys = new Set();
  for (const row of proof.wrappers) {
    const c = row.checks, key = JSON.stringify(row.actualPath);
    const positions = [row.location?.start, row.location?.end, row.innerLocation?.start, row.innerLocation?.end];
    need(!keys.has(key) && row.actualPath.at(-1) === 'consequent' && row.nodeType === 'BlockStatement' &&
      equal(row.innerPath, [...row.actualPath, 'body', 0]) && row.actualFile === fact.actualFile &&
      row.eligible && row.reasons.length === 0 && c.strictModule && c.strictPath && c.directConsequent &&
      c.bodyCount === 1 && c.innerType === 'IfStatement' && c.directives === 0 && c.ownedBlockScope && c.ownBindingsMeasured &&
      c.ownBindings.length === 0 && c.innerRisks.length === 0 &&
      (rule.version === IF_LABEL_RULE.version ? validOuterLabelContext(c, row.actualPath) : c.labelledAncestors.length === 0) &&
      c.canonicalBlockKeys.every(key => ['type', 'body', 'directives'].includes(key)) &&
      positions.every(position => position && Number.isSafeInteger(position.line) && position.line >= 1 &&
        Number.isSafeInteger(position.column) && position.column >= 0 &&
        Number.isSafeInteger(position.index) && position.index >= 0 && position.index <= LIMITS.perCode) &&
      proof.observations.some(candidate => equal(candidate.actualPath, row.actualPath) &&
        equal(candidate.checks, row.checks) && candidate.eligible), 'IF_COMPARISON_ELIGIBILITY');
    keys.add(key);
    const logical = [];
    for (let i = 0; i < row.actualPath.length; i++) {
      logical.push(row.actualPath[i]);
      if (proof.wrappers.some(parent => equal(parent.actualPath, row.actualPath.slice(0, i + 1))) &&
        row.actualPath[i + 1] === 'body' && row.actualPath[i + 2] === 0) i += 2;
    }
    need(equal(logical, row.comparisonPath), 'IF_COMPARISON_LOGICAL_PATH');
  }
  need(proof.wrappers.length === proof.observations.filter(row => row.eligible).length, 'IF_COMPARISON_WRAPPER_COMPLETENESS');
  return proof;
}
export function compareIfGrammarPair(job, pre, post, preMap, postMap, rule = ifBlockRuleBinding()) {
  const before = validateIfComparison(pre, rule), after = validateIfComparison(post, rule);
  const raw = comparePair(job, { ...pre, findings: [...pre.findings] }, { ...post, findings: [...post.findings] }, preMap, postMap);
  const rawControl = { accepted: raw.accepted, preHash: pre.astHash, postHash: post.astHash,
    preFindings: raw.pre.findings, postFindings: raw.post.findings };
  const mapEqual = preMap.sources.every(row => postMap.sources.some(other =>
    row.file === other.file && row.sha256 === other.sha256));
  const grammarEqual = before.applicable && after.applicable && before.digest === after.digest;
  const accepted = raw.accepted || Boolean(grammarEqual && mapEqual && !pre.findings.length && !post.findings.length);
  return { ...raw, pre, post, accepted, rawControl,
    comparisonDecision: { rule, mode: raw.accepted ? 'RAW_EQUALITY' : grammarEqual ? 'GRAMMAR_DIGEST_EQUALITY' : 'REFUSED',
      grammarEqual, accepted, rawMismatchRetained: pre.astHash !== post.astHash,
      preDigest: before.digest, postDigest: after.digest,
      wrapperCounts: { pre: before.wrapperCount, post: after.wrapperCount }, staticOnly: true, compileAccepted: false } };
}
function validateComparisonPair(facts, rule) {
  need(comparisonRuleMatches(rule), 'IF_COMPARISON_RULE_SUBSTITUTION');
  need(facts.pre.ifComparison && facts.post.ifComparison && facts.rawControl && facts.comparisonDecision,
    'IF_COMPARISON_PROOFS_REQUIRED');
  const pre = validateIfComparison(facts.pre, rule), post = validateIfComparison(facts.post, rule);
  need(facts.rawControl && facts.comparisonDecision && equal(facts.comparisonDecision.rule, rule) &&
    facts.rawControl.preHash === facts.pre.astHash && facts.rawControl.postHash === facts.post.astHash,
  'IF_COMPARISON_PAIR_BINDING');
  const grammar = pre.applicable && post.applicable && pre.digest === post.digest;
  const mapEqual = facts.maps.pre.sources.every(row => facts.maps.post.sources.some(other =>
    row.file === other.file && row.sha256 === other.sha256));
  const rawEqual = Boolean(facts.pre.astHash && facts.pre.astHash === facts.post.astHash);
  const rawAccepted = rawEqual && mapEqual && !facts.pre.findings.length && !facts.post.findings.length;
  const accepted = rawAccepted || Boolean(grammar && mapEqual && !facts.pre.findings.length && !facts.post.findings.length);
  const expectedRaw = [...facts.post.findings];
  if (!rawEqual) expectedRaw.push({ code: 'NON_SPECIFIER_AST_DIFFERENCE', detail: facts.id });
  if (!mapEqual) expectedRaw.push({ code: 'PRE_POST_MAP_ORIGIN_DIFFERENCE', detail: facts.id });
  need(facts.comparisonDecision.grammarEqual === grammar &&
    facts.comparisonDecision.preDigest === pre.digest && facts.comparisonDecision.postDigest === post.digest &&
    facts.rawControl.accepted === rawAccepted && equal(facts.rawControl.preFindings, facts.pre.findings) &&
    equal(facts.rawControl.postFindings, expectedRaw) && facts.accepted === accepted &&
    equal(facts.comparisonDecision.wrapperCounts, { pre: pre.wrapperCount, post: post.wrapperCount }) &&
    facts.comparisonDecision.mode === (rawAccepted ? 'RAW_EQUALITY' : grammar ? 'GRAMMAR_DIGEST_EQUALITY' : 'REFUSED') &&
    facts.comparisonDecision.accepted === accepted, 'IF_COMPARISON_PAIR_DECISION');
  if (facts.pre.astHash !== facts.post.astHash)
    need(facts.rawControl.postFindings.some(row => row.code === 'NON_SPECIFIER_AST_DIFFERENCE'),
      'IF_COMPARISON_RAW_CONTROL_MISSING');
}
export function pairFacts(t, job, mapping, outputs, providers, known) {
  need(['module', 'bridge', 'style', 'json'].includes(job.kind), 'UNSUPPORTED_MATERIALIZATION_KIND', job.kind);
  assertJobPins(job);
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
  const pre = extractSide(t, job, 'pre', mapping, outputs, providers);
  const post = extractSide(t, job, 'post', mapping, outputs, providers);
  const preMap = verifyMap(t, job.code, job.map, known, pre.locations);
  const postMap = verifyMap(t, job.after.output, job.after.map, known, post.locations);
  return comparePair(job, pre, post, preMap, postMap);
}
export function pairComparisonFacts(t, job, mapping, outputs, providerSet, known, rule = ifBlockRuleBinding()) {
  if (job.kind === 'style' || job.kind === 'json') return pairFacts(t, job, mapping, outputs, providerSet, known);
  need(['module', 'bridge'].includes(job.kind), 'UNSUPPORTED_MATERIALIZATION_KIND');
  assertJobPins(job);
  const pre = extractComparisonSide(t, job, 'pre', mapping, outputs, providerSet, rule);
  const post = extractComparisonSide(t, job, 'post', mapping, outputs, providerSet, rule);
  return compareIfGrammarPair(job, pre, post, verifyMap(t, job.code, job.map, known, pre.locations),
    verifyMap(t, job.after.output, job.after.map, known, post.locations), rule);
}

export function orderedAndRuleBinding() {
  return { ...ORDERED_AND_RULE, baseRule: ifBlockRuleBinding(IF_LABEL_RULE.version),
    implementationSha256: hash(JSON.stringify({
      rule: ORDERED_AND_RULE, ignored: [...astIgnored], keys: orderedAndKeys.toString(),
      spine: orderedAndSpine.toString(), digest: orderedAndDigest.toString(),
      extraction: extractOrderedAndSide.toString(), validation: validateOrderedAndProof.toString(),
      pair: compareOrderedAndPair.toString(), pairValidation: validateOrderedAndPair.toString(),
      evidence: validateOrderedAndEvidence.toString(),
      work: canonicalWork.toString(),
      options: validateOrderedAndOptions.toString(),
      basis: readOrderedAndBasis.toString(), stage: runOrderedAndStage.toString(),
    })) };
}
function orderedAndKeys(value, work) {
  const keys = Object.keys(value).filter(key => !astIgnored.has(key)).sort();
  work.charge('eligibilityFieldVisits', keys.length);
  need(keys.length <= AST_REFINEMENT.objectKeys, 'ORDERED_AND_KEY_BOUND');
  return keys;
}
function orderedAndSpine(node, actualPath, work) {
  const leaves = [], spine = []; let reason = null;
  function exact(value, keys) {
    return value && typeof value === 'object' && !Array.isArray(value) &&
      equal(orderedAndKeys(value, work), keys);
  }
  function visit(value, path, depth) {
    work.charge('andEligibilityVisits');
    need(depth <= AST_FORENSIC.depth, 'ORDERED_AND_DEPTH_BOUND');
    if (reason) return;
    if (value?.type === 'LogicalExpression' && value.operator === '&&') {
      if (!exact(value, ['left', 'operator', 'right', 'type'])) { reason = 'UNKNOWN_SPINE_FIELDS'; return; }
      if (!value.loc) { reason = 'NO_SOURCE_LOCATION'; return; }
      spine.push({ actualPath: path, location: { start: value.loc.start, end: value.loc.end } });
      visit(value.left, [...path, 'left'], depth + 1); visit(value.right, [...path, 'right'], depth + 1);
      return;
    }
    const literal = value?.left, member = value?.right;
    if (!exact(value, ['left', 'operator', 'right', 'type']) ||
      value.type !== 'BinaryExpression' || value.operator !== '===' ||
      !exact(literal, ['type', 'value']) || literal.type !== 'NumericLiteral' ||
      !Number.isFinite(literal.value) ||
      !member || member.type !== 'MemberExpression' || member.computed !== false ||
      (Object.hasOwn(member, 'optional') && member.optional !== false) ||
      !equal(orderedAndKeys(member, work), Object.hasOwn(member, 'optional') ?
        ['computed', 'object', 'optional', 'property', 'type'] : ['computed', 'object', 'property', 'type']) ||
      !exact(member.object, ['type']) || member.object.type !== 'ThisExpression' ||
      !exact(member.property, ['name', 'type']) || member.property.type !== 'Identifier' ||
      typeof member.property.name !== 'string' || !value.loc) {
      reason = 'LEAF_OUTSIDE_NUMERIC_THIS_MEMBER_EQUALITY'; return;
    }
    if (leaves.length >= ORDERED_AND_RULE.leaves) { reason = 'LEAF_COUNT_UNSUPPORTED'; return; }
    leaves.push({ node: value, actualPath: path, location: { start: value.loc.start, end: value.loc.end } });
  }
  visit(node, actualPath, 0);
  return { eligible: !reason && leaves.length >= 2, reason, leaves, spine };
}
export function orderedAndDigest(ast, fact, observed, work = canonicalWork()) {
  const rule = orderedAndRuleBinding(), base = validateIfComparison(fact, rule.baseRule);
  const refusals = [...(!observed.strictModule ? [{ code: 'STRICT_ES_MODULE_REQUIRED' }] : []), ...observed.moduleRisks];
  const chains = [], wrappers = [], unsupported = {};
  const digest = createHash('sha256'); let bytes = 0, updates = 0, activeLeaf = null, leafBytes = 0;
  function update(text) {
    const n = Buffer.byteLength(text), next = bytes + n;
    work.charge('wholeDigestByteBlocks', Math.floor(next / 64) - Math.floor(bytes / 64));
    digest.update(text); bytes = next; updates++;
    if (activeLeaf) {
      const nextLeaf = leafBytes + n;
      work.charge('leafDigestByteBlocks', Math.floor(nextLeaf / 64) - Math.floor(leafBytes / 64));
      activeLeaf.update(text); leafBytes = nextLeaf;
    }
  }
  function visit(value, actualPath, logicalPath, depth, blocked = false) {
    need(depth <= AST_FORENSIC.depth && Buffer.byteLength(JSON.stringify(actualPath)) <= AST_FORENSIC.pathBytes &&
      Buffer.byteLength(JSON.stringify(logicalPath)) <= AST_FORENSIC.pathBytes, 'ORDERED_AND_PATH_BOUND');
    if (observed.eligible.has(value)) {
      const row = observed.eligible.get(value);
      need(equal(row.actualPath, actualPath), 'ORDERED_AND_WRAPPER_PATH');
      wrappers.push({ actualPath, comparisonPath: logicalPath });
      visit(value.body[0], [...actualPath, 'body', 0], logicalPath, depth + 1, blocked); return;
    }
    if (!blocked && value?.type === 'LogicalExpression') {
      const candidate = value.operator === '&&' ? orderedAndSpine(value, actualPath, work) :
        { eligible: false, reason: 'MIXED_OR_OTHER_LOGICAL_OPERATOR' };
      if (candidate.eligible) {
        need(chains.length + observed.observations.length < ORDERED_AND_RULE.observations &&
          chains.reduce((sum, row) => sum + row.leaves.length, 0) + candidate.leaves.length <= ORDERED_AND_RULE.leaves,
        'ORDERED_AND_OBSERVATION_BOUND');
        const row = { actualPath, comparisonPath: logicalPath, location: { start: value.loc.start, end: value.loc.end },
          spine: candidate.spine, leaves: [], checks: { strictModule: true, operator: '&&',
            exactSpineFields: ['left', 'operator', 'right', 'type'], numericLiteralLeft: true,
            strictEquality: true, thisMemberRight: true, computed: false, optionalAbsentOrFalse: true,
            orderedOccurrencesPreserved: true, unknownFieldsOmitted: false } };
        chains.push(row); update('@' + ORDERED_AND_RULE.domain + '[');
        for (const [index, leaf] of candidate.leaves.entries()) {
          const comparisonPath = [...logicalPath, 'orderedLeaves', index];
          activeLeaf = createHash('sha256'); leafBytes = 0;
          visit(leaf.node, leaf.actualPath, comparisonPath, depth + 1, true);
          if (leafBytes % 64) work.charge('leafDigestByteBlocks');
          const sha256 = activeLeaf.digest('hex'); activeLeaf = null;
          row.leaves.push({ actualPath: leaf.actualPath, comparisonPath, location: leaf.location,
            sha256, canonicalBytes: leafBytes });
        }
        update(']'); return;
      }
      unsupported[candidate.reason] = (unsupported[candidate.reason] ?? 0) + 1;
      blocked = true;
    }
    if (Array.isArray(value)) {
      work.charge('containerVisits'); update('[');
      value.forEach((child, index) => { work.charge('arrayEntryVisits');
        visit(child, [...actualPath, index], [...logicalPath, index], depth + 1, blocked); });
      update(']');
    } else if (value && typeof value === 'object') {
      work.charge('containerVisits');
      const keys = Object.keys(value).filter(key => !astIgnored.has(key)).sort();
      need(keys.length <= AST_REFINEMENT.objectKeys, 'ORDERED_AND_KEY_BOUND'); update('{');
      for (const key of keys) {
        work.charge('fieldVisits'); update(JSON.stringify(key));
        visit(value[key], [...actualPath, key], [...logicalPath, key], depth + 1, blocked);
      }
      update('}');
    } else update(JSON.stringify(value) ?? 'undefined');
  }
  let result = null;
  if (!refusals.length) {
    update(ORDERED_AND_RULE.version + '\0'); visit(ast.program, [], [], 0);
    if (bytes % 64) work.charge('wholeDigestByteBlocks');
    result = digest.digest('hex');
  }
  work.charge('proofDigestReservedByteBlocks', LIMITS.facts / 64);
  const data = { schema: ORDERED_AND_RULE.schema, rule, rawHash: fact.astHash, actualFile: fact.actualFile,
    baseProofSha256: base.proofSha256, baseDigest: base.digest, retainedEvidence: fact.retainedV2,
    applicable: !refusals.length, strictModule: observed.strictModule, digest: result,
    bytes, canonicalUpdates: updates, chains, chainCount: chains.length, wrappers, unsupported, refusals,
    work: { used: work.used, limit: work.max, categories: { ...work.categories } } };
  return { ...data, proofSha256: hash(JSON.stringify(data)) };
}
export function extractOrderedAndSide(t, job, side, mapping, outputs, providerSet, retained, work = canonicalWork()) {
  const rule = orderedAndRuleBinding(), reference = retained.fact;
  validateIfComparison(reference, rule.baseRule);
  assertJobPins(job);
  const source = side === 'pre' ? job.code : job.after.output;
  need(reference.actualFile === source.file && ['file', 'bytes', 'sha256'].every(key => retained.code[key] === source[key]),
    'ORDERED_AND_REFERENCE_SOURCE');
  let ast = null, observed = null, parseCalls = 0, traversals = 0;
  const baseBudget = comparisonBudget(), charge = baseBudget.charge;
  baseBudget.charge = (key, amount = 1) => { charge(key, amount); work.charge('v2Eligibility.' + key, amount); };
  const babel = { ...t.babel,
    parseSync(...args) {
      need(++parseCalls === 1, 'ORDERED_AND_SECOND_PARSE');
      ast = t.babel.parseSync(...args); observed = comparisonObserver(ast, baseBudget, IF_LABEL_RULE.version); return ast;
    },
    traverse(tree, visitor, ...args) {
      if (++traversals !== 1) return t.babel.traverse(tree, visitor, ...args);
      const composed = { ...visitor };
      for (const [key, fn] of Object.entries(observed.visitor)) {
        const prior = composed[key]; composed[key] = path => { if (typeof prior === 'function') prior(path); fn(path); };
      }
      return t.babel.traverse(tree, composed, ...args);
    },
  };
  const fact = extractSide({ ...t, babel }, job, side, mapping, outputs, providerSet);
  need(ast && fact.astHash === reference.astHash && equal(fact, Object.fromEntries(Object.entries(reference)
    .filter(([key]) => !['ifComparison', 'ifComparisonExecution'].includes(key)))), 'ORDERED_AND_RAW_REFERENCE');
  const original = reference.ifComparison;
  work.charge('retainedEligibilityDigestByteBlocks',
    Math.ceil(Buffer.byteLength(JSON.stringify(observed.observations)) / 64) +
    Math.ceil(Buffer.byteLength(JSON.stringify(original)) / 64));
  need(observed.strictModule === original.strictModule && equal(observed.observations, original.observations) &&
    equal(observed.unmodifiedShapes, original.unmodifiedShapes) &&
    equal(observed.moduleRisks, original.refusals.filter(row => row.code !== 'STRICT_ES_MODULE_REQUIRED')),
  'ORDERED_AND_BASE_ELIGIBILITY');
  fact.ifComparison = original;
  fact.ifComparisonExecution = { parseCalls, rawTraversalCalls: traversals, retainedV2Digest: true };
  fact.retainedV2 = retained.evidence;
  fact.orderedAndComparison = orderedAndDigest(ast, fact, observed, work);
  return fact;
}
export function validateOrderedAndProof(fact, rule = orderedAndRuleBinding()) {
  need(equal(rule, orderedAndRuleBinding()), 'ORDERED_AND_RULE_SUBSTITUTION');
  const base = validateIfComparison(fact, rule.baseRule), proof = fact.orderedAndComparison;
  need(proof && proof.schema === rule.schema && equal(proof.rule, rule) && proof.rawHash === fact.astHash &&
    proof.actualFile === fact.actualFile && proof.baseProofSha256 === base.proofSha256 &&
    proof.baseDigest === base.digest && fact.retainedV2 &&
    equal(proof.retainedEvidence, fact.retainedV2), 'ORDERED_AND_PROOF_REQUIRED');
  const { proofSha256, ...data } = proof;
  need(proofSha256 === hash(JSON.stringify(data)), 'ORDERED_AND_PROOF_HASH');
  need(proof.work.limit === CANONICAL_PAGES.work && Number.isSafeInteger(proof.work.used) &&
    proof.work.used <= CANONICAL_PAGES.work && Object.values(proof.work.categories).every(n => Number.isSafeInteger(n) && n >= 0) &&
    Object.values(proof.work.categories).reduce((sum, n) => sum + n, 0) === proof.work.used &&
    proof.chainCount === proof.chains.length && proof.chains.length + base.observations.length <= rule.observations &&
    proof.chains.reduce((sum, row) => sum + row.leaves.length, 0) <= rule.leaves &&
    equal(proof.wrappers, base.wrappers.map(row => ({ actualPath: row.actualPath, comparisonPath: row.comparisonPath }))),
  'ORDERED_AND_PROOF_BOUND');
  const validPath = path => Array.isArray(path) && path.length <= AST_FORENSIC.depth &&
    path.every(key => typeof key === 'string' || Number.isSafeInteger(key) && key >= 0) &&
    Buffer.byteLength(JSON.stringify(path)) <= AST_FORENSIC.pathBytes;
  const position = p => p && Number.isSafeInteger(p.index) && p.index >= 0 && p.index <= LIMITS.perCode &&
    Number.isSafeInteger(p.line) && p.line >= 1 && Number.isSafeInteger(p.column) && p.column >= 0;
  const seen = new Set();
  for (const chain of proof.chains) {
    const key = JSON.stringify(chain.actualPath);
    need(!seen.has(key) && validPath(chain.actualPath) && validPath(chain.comparisonPath) &&
      position(chain.location?.start) && position(chain.location?.end) &&
      chain.leaves.length >= 2 && chain.spine.length === chain.leaves.length - 1 &&
      equal(chain.checks, { strictModule: true, operator: '&&',
        exactSpineFields: ['left', 'operator', 'right', 'type'], numericLiteralLeft: true,
        strictEquality: true, thisMemberRight: true, computed: false, optionalAbsentOrFalse: true,
        orderedOccurrencesPreserved: true, unknownFieldsOmitted: false }), 'ORDERED_AND_ELIGIBILITY');
    seen.add(key);
    let prior = null;
    for (const [index, leaf] of chain.leaves.entries()) {
      need(validPath(leaf.actualPath) &&
        equal(leaf.actualPath.slice(0, chain.actualPath.length), chain.actualPath) &&
        leaf.actualPath.slice(chain.actualPath.length).every(key => key === 'left' || key === 'right') &&
        equal(leaf.comparisonPath, [...chain.comparisonPath, 'orderedLeaves', index]) &&
        position(leaf.location?.start) && position(leaf.location?.end) &&
        /^[a-f0-9]{64}$/.test(leaf.sha256) && Number.isSafeInteger(leaf.canonicalBytes) && leaf.canonicalBytes > 0 &&
        (!prior || leaf.location.start.index >= prior.location.end.index), 'ORDERED_AND_LEAF_ORDER');
      prior = leaf;
    }
  }
  if (proof.applicable) need(proof.strictModule && base.applicable && !proof.refusals.length &&
    /^[a-f0-9]{64}$/.test(proof.digest) && proof.bytes > 0, 'ORDERED_AND_APPLICABILITY');
  else need(proof.digest === null && proof.refusals.length > 0, 'ORDERED_AND_APPLICABILITY');
  return proof;
}
export function compareOrderedAndPair(job, pre, post, preMap, postMap, rule = orderedAndRuleBinding()) {
  const before = validateOrderedAndProof(pre, rule), after = validateOrderedAndProof(post, rule);
  const base = compareIfGrammarPair(job, pre, post, preMap, postMap, rule.baseRule);
  const equalDigest = before.applicable && after.applicable && before.digest === after.digest;
  const mapEqual = preMap.sources.every(row => postMap.sources.some(other => equal(row, other)));
  const tablesEqual = ['id', 'imports', 'locals', 'explicit', 'stars', 'references']
    .every(key => equal(pre[key], post[key]));
  const accepted = Boolean(equalDigest && mapEqual && tablesEqual && !pre.findings.length && !post.findings.length);
  return { ...base, accepted, orderedAndDecision: { rule, accepted, equalDigest, tablesEqual, mapEqual,
    mode: accepted ? 'ORDERED_AND_WHOLE_DIGEST_EQUALITY' : 'REFUSED',
    preDigest: before.digest, postDigest: after.digest, chainCounts: [before.chainCount, after.chainCount],
    originalV2DecisionRetained: true, staticOnly: true, compileAccepted: false } };
}
function validateOrderedAndPair(facts, rule) {
  validateComparisonPair({ ...facts, accepted: facts.comparisonDecision?.accepted }, rule.baseRule);
  const pre = validateOrderedAndProof(facts.pre, rule), post = validateOrderedAndProof(facts.post, rule);
  const expected = compareOrderedAndPair({ id: facts.id, kind: facts.kind,
    original: { file: facts.originalIdentity }, code: { file: facts.actualPreCode },
    after: { output: { file: facts.actualPostCode } } }, facts.pre, facts.post, facts.maps.pre, facts.maps.post, rule);
  need(equal(facts.orderedAndDecision, expected.orderedAndDecision) && facts.accepted === expected.accepted &&
    facts.rawControl && facts.comparisonDecision && pre && post, 'ORDERED_AND_PAIR_DECISION');
}
function readOrderedAndBasis(output, manifest, envelope, work) {
  need(equal(manifest.orderedAndRule, orderedAndRuleBinding()) &&
    equal(manifest.comparisonRule, manifest.orderedAndRule.baseRule), 'ORDERED_AND_RULE_SUBSTITUTION');
  const saved = readCheckpoint(output, manifest, 'ordered-and-basis', LIMITS.facts);
  anchoredComparisonProducer(output, manifest, 'verify', saved.data.producer, saved.pin);
  work.charge('referenceMetadataDigestByteBlocks', Math.ceil(saved.pin.bytes / 64));
  work.charge('referencePinDigestByteBlocks',
    saved.data.retained.inputs.reduce((sum, row) => sum + Math.ceil(row.bytes / 64), 0));
  need(saved.data.retained.jobIndex === envelope.index && saved.data.retained.jobSha256 === envelope.sha256 &&
    equal(saved.data.rule, manifest.orderedAndRule) && equal(saved.data.retained.rule, manifest.comparisonRule),
  'ORDERED_AND_BASIS');
  return saved;
}
function validateOrderedAndEvidence(output, manifest, verified, envelope, facts) {
  const basis = readOrderedAndBasis(output, manifest, envelope, canonicalWork());
  for (const side of ['pre', 'post']) {
    const fact = facts[side], original = basis.data.retained.sides[side];
    need(equal(fact.retainedV2, { basis: basis.pin, originalSide: original.checkpoint,
      producer: original.producer, start: original.start, proofSha256: original.ifComparison.proofSha256 }) &&
      equal(fact.ifComparison, original.ifComparison) && fact.astHash === original.astHash &&
      fact.actualFile === original.actualFile, 'ORDERED_AND_RETAINED_PROOF_SUBSTITUTION');
  }
  assertJobPins(envelope.data);
}
export function runOrderedAndStage(output, manifest, verified, index, side, t, observe = () => {}, producer = null) {
  need(largeSides.includes(side), 'LARGE_STAGE_SIDE');
  const name = `large-${String(index).padStart(5, '0')}-${side}`;
  need(!fs.existsSync(join(output, 'checkpoints', name + '.json')), 'DUPLICATE_LARGE_STAGE');
  const batch = Math.floor(index / verified.jobIndex.batchSize);
  const envelope = readBatch(output, verified.jobIndex, batch).find(row => row.index === index);
  need(envelope && !fs.existsSync(moduleFactPath(output, index)), 'LARGE_STAGE_JOB_OR_DUPLICATE');
  const context = extractionContext(output, manifest, verified, envelope), witness = comparisonWitness(output, manifest, false);
  need(producer?.phase === name && witness.phase === name && producer.sequence === witness.sequence,
    'IF_COMPARISON_ACTIVE_START_REQUIRED');
  producer = { phase: name, sequence: witness.sequence, start: witness.start };
  const work = canonicalWork(), basis = readOrderedAndBasis(output, manifest, envelope, work);
  const completed = [], data = {}, job = envelope.data;
  for (const previous of largeSides.slice(0, largeSides.indexOf(side))) {
    const phase = `large-${String(index).padStart(5, '0')}-${previous}`;
    const saved = readCheckpoint(output, manifest, phase, LIMITS.facts);
    need(equal(saved.data.context, context) && saved.data.side === previous &&
      equal(saved.data.previous, completed.map(row => row.pin)) &&
      saved.data.payloadSha256 === hash(JSON.stringify(saved.data.payload)), 'LARGE_STAGE_BINDING');
    anchoredComparisonProducer(output, manifest, phase, saved.data.producer, saved.pin);
    work.charge('stageMetadataDigestByteBlocks', Math.ceil(saved.pin.bytes / 64));
    completed.push(saved); data[previous] = saved.data.payload;
  }
  const { mapping, known, outputs } = extractionInputs(output, verified);
  assertJobPins(job);
  let payload;
  if (side === 'pre' || side === 'post') {
    const sealed = basis.data.retained.sides[side];
    const original = json(sealed.checkpoint.file);
    assertPin(sealed.checkpoint, LIMITS.facts);
    payload = extractOrderedAndSide(t, job, side, mapping, outputs, providers(verified.providers), {
      fact: original.data.payload, code: sealed.code,
      evidence: { basis: basis.pin, originalSide: sealed.checkpoint, producer: sealed.producer,
        start: sealed.start, proofSha256: sealed.ifComparison.proofSha256 },
    }, work);
  } else if (side === 'pre-map') payload = verifyMap(t, job.code, job.map, known, data.pre.locations);
  else if (side === 'post-map') payload = verifyMap(t, job.after.output, job.after.map, known, data.post.locations);
  else payload = compareOrderedAndPair(job, data.pre, data.post, data['pre-map'], data['post-map'], manifest.orderedAndRule);
  checkpoint(output, manifest, name, { context, side, producer, previous: completed.map(row => row.pin),
    payloadSha256: hash(JSON.stringify(payload)), payload },
  [verified.jobIndex.shards[batch], ...completed.map(row => row.pin)], LIMITS.facts);
  const saved = pin(join(output, 'checkpoints', name + '.json'));
  if (side === 'pair') storeModuleFact(output, manifest, verified, envelope, payload,
    [...completed.map(row => row.pin), saved], { staged: true });
  observe({ event: 'finish', index, side, receipt: saved, work: work.used });
  return { receipt: saved, facts: side === 'pair' ? payload : null,
    next: side === 'pair' ? null : `large-${String(index).padStart(5, '0')}-${largeSides[largeSides.indexOf(side) + 1]}` };
}
export function validateOrderedAndOptions(output, options) {
  need(!options.orderedAndComparison || (!options.astForensic && !options.astRefinement && !options.astPaged &&
    !options.comparisonView && !options.comparisonRule && options.diagnosticIndex === COMPARISON_VIEW_REFERENCE.index &&
    output === join(workspace, '.artifacts/l02-materialized-export-audit-20261203-job84-comparison-r4')),
  'EXACT_ORDERED_AND_OUTPUT_TARGET');
}
export function orderedReferenceProtocolBinding() {
  return { version: 'ordered-and-reference-partition-v1', rule: orderedAndRuleBinding(),
    implementationSha256: hash(JSON.stringify({
      work: partitionComparisonWork.toString(), failure: retainPartitionFailure.toString(),
      preparation: prepareOrderedReference.toString(), reading: readPreparedOrderedReference.toString(),
      stage: runPreparedOrderedStage.toString(), evidence: validatePreparedOrderedEvidence.toString(),
      options: validateOrderedReferenceOptions.toString(),
      context: extractionContext.toString(), manifest: assertManifestComparisonRule.toString(),
      readingFacts: readModuleFact.toString(), storingFacts: storeModuleFact.toString(),
      dispatch: dispatchAuditPhase.toString(), execution: executeAuditAttempt.toString(), phases: phaseLabel.source,
    })) };
}
function partitionComparisonWork(phase, maximum = CANONICAL_PAGES.work) {
  const work = canonicalWork(maximum), charge = work.charge.bind(work);
  work.charge = (kind, amount = 1) => {
    try { charge(kind, amount); }
    catch (error) {
      if (error.code === 'CANONICAL_WORK_BOUND') error.workFailure = {
        phase, used: work.used, limit: work.max, categories: { ...work.categories },
        rejected: { kind, amount }, completeProof: false, noContinuation: true,
      };
      throw error;
    }
  };
  return work;
}
function retainPartitionFailure(output, phase, error, work) {
  const data = { diagnostic: true, phase, failure: { code: error.code, message: error.message },
    work: error.workFailure ?? { phase, used: work.used, limit: work.max, categories: { ...work.categories } },
    completeProof: false, staticProofComplete: false, compileAccepted: false, next: null };
  try {
    const file = join(output, 'comparison-failures', `${phase}.json`);
    receipt(file, data, LIMITS.facts, 'COMPARISON_FAILURE_BYTE_BOUND');
    error.workFailure = { ...data.work, receipt: pin(file, LIMITS.facts) };
  } catch (recording) { error.diagnosticRecordingFailure = { code: recording.code, message: recording.message }; }
}
export function prepareOrderedReference(output, manifest, verified, index, maximum = CANONICAL_PAGES.work) {
  const phase = `reference-${String(index).padStart(5, '0')}`, work = partitionComparisonWork(phase, maximum);
  try {
    const batch = Math.floor(index / verified.jobIndex.batchSize);
    const envelope = readBatch(output, verified.jobIndex, batch).find(row => row.index === index);
    need(envelope, 'ORDERED_REFERENCE_JOB');
    const context = extractionContext(output, manifest, verified, envelope);
    need(equal(manifest.orderedReferenceProtocol, orderedReferenceProtocolBinding()), 'ORDERED_REFERENCE_PROTOCOL');
    const witness = comparisonWitness(output, manifest, false);
    need(witness.phase === phase, 'ORDERED_REFERENCE_ACTIVE_START');
    const full = readOrderedAndBasis(output, manifest, envelope, work);
    const inputs = new Map([[full.pin.file, full.pin],
      [verified.jobIndex.shards[batch].file, verified.jobIndex.shards[batch]]]);
    for (const source of [envelope.data.original, envelope.data.code, envelope.data.map,
      envelope.data.after.output, envelope.data.after.map].filter(Boolean)) inputs.set(source.file, assertPin(source));
    const sides = {};
    for (const side of ['pre', 'post']) {
      const sealed = full.data.retained.sides[side], sidePin = assertPin(sealed.checkpoint, LIMITS.facts);
      const fact = json(sidePin.file).data.payload;
      need(equal(fact.ifComparison, sealed.ifComparison) && fact.astHash === sealed.astHash &&
        fact.actualFile === sealed.code.file, 'ORDERED_REFERENCE_SIDE');
      validateIfComparison(fact, manifest.comparisonRule);
      const report = json(assertPin(sealed.producer).file), tools = assertPin(report.loadedToolFiles.manifest);
      for (const row of [sidePin, sealed.producer, sealed.start, tools]) {
        const actual = assertPin(row); inputs.set(actual.file, actual);
        work.charge('referenceSideDigestByteBlocks', Math.ceil(actual.bytes / 64));
      }
      const material = { fact, code: sealed.code, tools,
        evidence: { basis: full.pin, originalSide: sidePin, producer: sealed.producer,
          start: sealed.start, proofSha256: sealed.ifComparison.proofSha256 } };
      sides[side] = { material, sha256: hash(JSON.stringify(material)) };
    }
    work.charge('referenceReceiptDigestReservedByteBlocks', LIMITS.facts / 64);
    const data = { context, protocol: manifest.orderedReferenceProtocol, jobIndex: index,
      jobSha256: envelope.sha256, fullBasis: full.pin, sides,
      producer: { phase, sequence: witness.sequence, start: witness.start },
      work: { used: work.used, limit: work.max, categories: { ...work.categories } },
      heavyReferencePins: full.data.retained.inputs, heavyValidationComplete: true };
    const saved = checkpoint(output, manifest, phase, data, [...inputs.values()], LIMITS.facts);
    return { receipt: saved, next: `large-${String(index).padStart(5, '0')}-pre`, work: data.work };
  } catch (error) { retainPartitionFailure(output, phase, error, work); throw error; }
}
function readPreparedOrderedReference(output, manifest, verified, envelope, side, work) {
  need(equal(manifest.orderedReferenceProtocol, orderedReferenceProtocolBinding()), 'ORDERED_REFERENCE_PROTOCOL');
  const phase = `reference-${String(envelope.index).padStart(5, '0')}`;
  const saved = readCheckpoint(output, manifest, phase, LIMITS.facts), row = saved.data;
  anchoredComparisonProducer(output, manifest, phase, row.producer, saved.pin);
  work.charge('preparedReceiptDigestByteBlocks', Math.ceil(saved.pin.bytes / 64));
  const wrapper = json(saved.pin.file);
  work.charge('preparedInputPinDigestByteBlocks',
    wrapper.inputs.reduce((sum, pin) => sum + Math.ceil(pin.bytes / 64), 0));
  need(equal(row.context, extractionContext(output, manifest, verified, envelope)) &&
    equal(row.protocol, manifest.orderedReferenceProtocol) && row.jobIndex === envelope.index &&
    row.jobSha256 === envelope.sha256 && row.heavyValidationComplete === true &&
    row.work.limit === CANONICAL_PAGES.work && row.work.used <= row.work.limit &&
    Object.values(row.work.categories).reduce((sum, n) => sum + n, 0) === row.work.used,
  'ORDERED_REFERENCE_BINDING');
  const selected = row.sides[side], material = selected?.material;
  need(material && selected.sha256 === hash(JSON.stringify(material)) &&
    equal(material.evidence.basis, row.fullBasis) &&
    material.fact.actualFile === (side === 'pre' ? envelope.data.code.file : envelope.data.after.output.file) &&
    material.fact.ifComparison.proofSha256 === material.evidence.proofSha256,
  'ORDERED_REFERENCE_MATERIAL');
  assertJobPins(envelope.data);
  return { material, authorization: { protocol: row.protocol, receipt: saved.pin,
    producer: row.producer, side, materialSha256: selected.sha256 } };
}
function validatePreparedOrderedEvidence(output, manifest, verified, envelope, facts) {
  for (const side of ['pre', 'post']) {
    const prepared = readPreparedOrderedReference(output, manifest, verified, envelope, side,
      partitionComparisonWork(`validate-${side}`));
    need(equal(facts[side].referencePreparation, prepared.authorization), 'ORDERED_REFERENCE_FACT_AUTHORIZATION');
  }
}
export function runPreparedOrderedStage(output, manifest, verified, index, side, t, observe = () => {}, producer = null,
  maximum = CANONICAL_PAGES.work) {
  const name = `large-${String(index).padStart(5, '0')}-${side}`, work = partitionComparisonWork(name, maximum);
  try {
    need(largeSides.includes(side) && !fs.existsSync(join(output, 'checkpoints', name + '.json')), 'DUPLICATE_LARGE_STAGE');
    const batch = Math.floor(index / verified.jobIndex.batchSize);
    const envelope = readBatch(output, verified.jobIndex, batch).find(row => row.index === index);
    need(envelope && !fs.existsSync(moduleFactPath(output, index)), 'LARGE_STAGE_JOB_OR_DUPLICATE');
    const context = extractionContext(output, manifest, verified, envelope), witness = comparisonWitness(output, manifest, false);
    need(witness.phase === name && producer?.phase === name && producer.sequence === witness.sequence,
      'IF_COMPARISON_ACTIVE_START_REQUIRED');
    producer = { phase: name, sequence: witness.sequence, start: witness.start };
    const completed = [], data = {}, job = envelope.data;
    for (const previous of largeSides.slice(0, largeSides.indexOf(side))) {
      const phase = `large-${String(index).padStart(5, '0')}-${previous}`;
      const saved = readCheckpoint(output, manifest, phase, LIMITS.facts);
      need(equal(saved.data.context, context) && saved.data.side === previous &&
        equal(saved.data.previous, completed.map(row => row.pin)) &&
        saved.data.payloadSha256 === hash(JSON.stringify(saved.data.payload)), 'LARGE_STAGE_BINDING');
      anchoredComparisonProducer(output, manifest, phase, saved.data.producer, saved.pin);
      work.charge('stageMetadataDigestByteBlocks', Math.ceil(saved.pin.bytes / 64));
      completed.push(saved); data[previous] = saved.data.payload;
    }
    const { mapping, known, outputs } = extractionInputs(output, verified);
    assertJobPins(job); let payload;
    if (side === 'pre' || side === 'post') {
      const prepared = readPreparedOrderedReference(output, manifest, verified, envelope, side, work);
      payload = extractOrderedAndSide(t, job, side, mapping, outputs, providers(verified.providers), prepared.material, work);
      payload.referencePreparation = prepared.authorization;
    } else if (side === 'pre-map') payload = verifyMap(t, job.code, job.map, known, data.pre.locations);
    else if (side === 'post-map') payload = verifyMap(t, job.after.output, job.after.map, known, data.post.locations);
    else payload = compareOrderedAndPair(job, data.pre, data.post, data['pre-map'], data['post-map'], manifest.orderedAndRule);
    checkpoint(output, manifest, name, { context, side, producer, previous: completed.map(row => row.pin),
      payloadSha256: hash(JSON.stringify(payload)), payload },
    [verified.jobIndex.shards[batch], ...completed.map(row => row.pin)], LIMITS.facts);
    const saved = pin(join(output, 'checkpoints', name + '.json'));
    if (side === 'pair') storeModuleFact(output, manifest, verified, envelope, payload,
      [...completed.map(row => row.pin), saved], { staged: true });
    observe({ event: 'finish', index, side, receipt: saved, work: work.used });
    return { receipt: saved, facts: side === 'pair' ? payload : null,
      next: side === 'pair' ? null : `large-${String(index).padStart(5, '0')}-${largeSides[largeSides.indexOf(side) + 1]}` };
  } catch (error) { retainPartitionFailure(output, name, error, work); throw error; }
}
export function validateOrderedReferenceOptions(output, options) {
  need(!options.orderedReferencePartition || (!options.astForensic && !options.astRefinement && !options.astPaged &&
    !options.comparisonView && !options.comparisonRule && !options.orderedAndComparison &&
    options.diagnosticIndex === COMPARISON_VIEW_REFERENCE.index &&
    output === join(workspace, '.artifacts/l02-materialized-export-audit-20261203-job84-comparison-r5')),
  'EXACT_ORDERED_REFERENCE_OUTPUT_TARGET');
}
export function v3StreamBinding() {
  return { version: 'authenticated-v2-to-v3-stream-v1', rule: orderedAndRuleBinding(),
    view: comparisonViewBinding(), partition: orderedReferenceProtocolBinding(),
    implementationSha256: hash(JSON.stringify({
      version: 'authenticated-v2-to-v3-stream-v1',
      phases: V3_STREAM_PHASES, phaseValidation: validateV3StreamPhase.toString(),
      reference: V3_STREAM_REFERENCE, authentication: authenticateV3StreamBasis.toString(),
      tokens: prepareV3Tokens.toString(), reconstruction: reconstructV3Stream.toString(),
      offsets: mapV3Offset.toString(), stage: runV3StreamStage.toString(),
      reading: readV3Stage.toString(), context: v3StreamContext.toString(),
      oldCatalog: v3OldCatalog.toString(), overlay: overlayV3Buffers.toString(),
      comparison: compareV3Overlays.toString(), tokenReading: readV3Tokens.toString(), retained: v3TraceCharge.toString(),
      options: validateV3StreamOptions.toString(), recording: recordPhaseAttempt.toString(),
      verification: verifyRetained.toString(), main: phaseMain.toString(),
      arguments: parseAuditArguments.toString(), preparation: prepare.toString(),
    })) };
}
export function authenticateV3StreamBasis(envelope, collect = () => {}, spec = V3_STREAM_REFERENCE) {
  const inputs = new Map(), compact = new Map(), work = canonicalWork();
  function retain(expected, essential = false) {
    const prior = inputs.get(expected.file);
    if (prior) need(prior.sha256 === expected.sha256 &&
      (expected.bytes === undefined || prior.bytes === expected.bytes), 'V3_REFERENCE_CONFLICT');
    const actual = prior ?? assertPin(expected); inputs.set(actual.file, actual); collect(actual);
    if (!prior) work.charge('authenticatedInputDigestByteBlocks', Math.ceil(actual.bytes / 64));
    if (essential) compact.set(actual.file, actual);
    return actual;
  }
  function pinnedRoot(root, pins) {
    for (const [name, sha256] of Object.entries(pins)) retain({ file: join(root, name), sha256 });
    const manifest = json(join(root, 'build-inputs.private.json')), basis = {
      builder: pins['executor.private.mjs'], manifest: pins['build-inputs.private.json'] };
    need(manifest.builderSha256 === basis.builder, 'V3_REFERENCE_BUILDER');
    const terminal = json(join(root, 'phase-terminal.private.json'));
    const chain = phaseChainWithBasis(root, basis, terminal.tip, true);
    chain.entries.forEach(entry => { retain(entry.pin); retain(entry.start); });
    const finalized = json(join(root, 'audit-final.private.json'));
    const history = inspectPhaseHistory(root, manifest);
    need(equal(terminal.binding, basis) && equal(terminal.tip, chain.summary.tip) &&
      equal(finalized.phaseHistory.chain, chain.summary) && finalized.inputStability.stable &&
      history.integrity && history.complete && equal(history.chain, chain.summary) &&
      finalized.allOwnedUnitsProcessesExited && finalized.staticProofComplete === false &&
      finalized.compileAccepted === false, 'V3_REFERENCE_HISTORY_OR_CLEANUP');
    retain(finalized.cleanup);
    const tools = new Set(), seals = new Map(manifest.files.map(row => [row.file, row.sha256]));
    for (const entry of chain.entries) {
      const report = json(entry.pin.file), descriptor = report.loadedToolFiles;
      if (descriptor?.manifest && !tools.has(descriptor.manifest.file)) {
        const actual = retain(descriptor.manifest, true), rows = json(actual.file);
        need(rows.length === descriptor.count && rows.every(row => seals.get(row.file) === row.sha256),
          'V3_REFERENCE_TOOLS');
        rows.forEach(row => retain(row)); tools.add(actual.file);
      }
    }
    return { manifest, basis, chain };
  }
  need(envelope.index === spec.index && envelope.sha256 === hash(JSON.stringify(envelope.data)), 'V3_REFERENCE_JOB');
  const current = pinnedRoot(spec.root, spec.pins), old = pinnedRoot(spec.viewRoot, spec.viewPins);
  need(equal(current.manifest.orderedAndRule, orderedAndRuleBinding()) &&
    equal(current.manifest.orderedReferenceProtocol, orderedReferenceProtocolBinding()) &&
    equal(old.manifest.comparisonView, comparisonViewBinding()) &&
    current.chain.summary.count === 8 && current.chain.summary.terminalPhase === `large-${String(spec.index).padStart(5, '0')}-pair` &&
    current.chain.summary.terminalFailure?.code === 'DIAGNOSTIC_FACTS_REFUSED' &&
    old.chain.summary.terminalPhase === 'page-proof' && old.chain.summary.terminalOk &&
    old.chain.summary.terminalExitCode === 0, 'V3_REFERENCE_DECISIONS');
  const verified = json(join(spec.root, 'checkpoints/verified.json'));
  const batch = Math.floor(spec.index / verified.data.jobIndex.batchSize), shard = verified.data.jobIndex.shards[batch];
  retain(shard, true);
  const job = readBatch(spec.root, verified.data.jobIndex, batch).find(row => row.index === spec.index);
  need(job && job.sha256 === envelope.sha256 && equal(job.data, envelope.data), 'V3_REFERENCE_JOB');
  const oldVerified = json(join(spec.viewRoot, 'checkpoints/verified.json'));
  const oldBatch = Math.floor(spec.index / oldVerified.data.jobIndex.batchSize);
  retain(oldVerified.data.jobIndex.shards[oldBatch], true);
  const oldJob = readBatch(spec.viewRoot, oldVerified.data.jobIndex, oldBatch).find(row => row.index === spec.index);
  need(equal(oldVerified.binding, old.basis) && oldJob?.sha256 === envelope.sha256 &&
    equal(oldJob.data, envelope.data) && equal(oldVerified.data.providers, verified.data.providers),
  'V3_OLD_VERIFIED_JOB');
  for (const row of [job.data.original, job.data.code, job.data.map, job.data.after.output, job.data.after.map].filter(Boolean))
    retain(row, true);
  const moduleFile = join(spec.root, 'module-facts', String(spec.index).padStart(5, '0') + '.json');
  const module = json(moduleFile), facts = module.facts, prefix = `large-${String(spec.index).padStart(5, '0')}-`;
  validateOrderedAndPair(facts, current.manifest.orderedAndRule);
  need(!facts.accepted && facts.orderedAndDecision.mode === 'REFUSED' && !facts.orderedAndDecision.equalDigest &&
    facts.rawControl.accepted === false && facts.comparisonDecision.mode === 'REFUSED' &&
    module.factsSha256 === hash(JSON.stringify(facts)), 'V3_REFERENCE_REFUSAL_REQUIRED');
  const preparationPhase = `reference-${String(spec.index).padStart(5, '0')}`;
  const preparationPin = retain(pin(join(spec.root, 'checkpoints', preparationPhase + '.json')), true);
  const preparation = json(preparationPin.file).data, preparationEntry = current.chain.entries[2];
  need(preparationEntry.phase === preparationPhase && preparationEntry.ok &&
    equal(json(preparationEntry.pin.file).result, preparationPin) &&
    equal(preparation.producer, { phase: preparationPhase, sequence: 2, start: preparationEntry.start }) &&
    preparation.jobSha256 === envelope.sha256 && equal(preparation.protocol, current.manifest.orderedReferenceProtocol),
  'V3_REFERENCE_PREPARATION');
  const prior = [];
  for (const [index, side] of largeSides.entries()) {
    const phase = prefix + side, file = join(spec.root, 'checkpoints', phase + '.json');
    const actual = retain(pin(file, LIMITS.facts), true), row = json(file), entry = current.chain.entries[index + 3];
    const report = json(entry.pin.file);
    need(entry.phase === phase && entry.sequence === index + 3 &&
      (side === 'pair' ? !entry.ok && entry.exitCode === 1 : entry.ok && entry.exitCode === 0) &&
      equal(report.result, actual) && equal(row.binding, current.basis) &&
      equal(row.data.previous, prior) && row.data.side === side &&
      equal(row.data.producer, { phase, sequence: entry.sequence, start: entry.start }) &&
      row.data.context.jobIndex === spec.index && row.data.context.jobSha256 === envelope.sha256 &&
      row.data.payloadSha256 === hash(JSON.stringify(row.data.payload)), 'V3_REFERENCE_PRODUCER');
    const payload = side === 'pair' ? facts : side === 'pre' ? facts.pre : side === 'post' ? facts.post : facts.maps[side.slice(0, -4)];
    need(equal(payload, row.data.payload), 'V3_REFERENCE_PAYLOAD');
    prior.push(actual);
  }
  need(equal(module.inputs, prior) && module.provenance.staged, 'V3_REFERENCE_MODULE');
  need(equal(module.context, json(prior.at(-1).file).data.context), 'V3_REFERENCE_MODULE_CONTEXT');
  const oldBasisPin = retain(pin(join(spec.viewRoot, 'checkpoints/comparison-view-basis.json')), true);
  need(equal(json(old.chain.entries[0].pin.file).result, oldBasisPin), 'V3_OLD_VERIFY_RESULT');
  const oldBasis = json(oldBasisPin.file).data;
  const sides = {};
  for (const side of ['pre', 'post']) {
    const fact = facts[side], proof = validateOrderedAndProof(fact);
    need(proof.applicable && proof.digest === spec.hashes[side] && proof.bytes === spec.bytes &&
      proof.chainCount === 1 && equal(fact.ifComparison, oldBasis.sides[side].ifComparison) &&
      fact.astHash === oldBasis.rawHashes[side], 'V3_REFERENCE_SIDE');
    const material = preparation.sides[side];
    need(material.sha256 === hash(JSON.stringify(material.material)) &&
      equal(fact.referencePreparation, { protocol: preparation.protocol, receipt: preparationPin,
        producer: preparation.producer, side, materialSha256: material.sha256 }) &&
      equal(fact.retainedV2, material.material.evidence) &&
      equal(fact.ifComparison, material.material.fact.ifComparison), 'V3_REFERENCE_SIDE_PREPARATION');
    const phase = 'page-assemble-' + side, assemblyPin = retain(pin(join(spec.viewRoot, 'checkpoints', phase + '.json')), true);
    const assembly = json(assemblyPin.file), producer = old.chain.entries.find(entry => entry.phase === phase);
    need(producer?.ok && equal(json(producer.pin.file).result, assemblyPin) &&
      assembly.data.result.sha256 === fact.ifComparison.digest, 'V3_OLD_ASSEMBLY');
    const pages = [], pageTools = new Map(); let cursor = null, previous = null, retained = 0;
    for (const [index, expected] of assembly.data.catalog.entries()) {
      const actual = retain(expected), row = json(actual.file), data = row.data;
      const entry = old.chain.entries.find(entry => entry.phase === `page-${side}-${String(index).padStart(2, '0')}`);
      need(actual.file === join(spec.viewRoot, 'checkpoints', `page-${side}-${String(index).padStart(2, '0')}.json`) &&
        entry?.ok && entry.exitCode === 0 && equal(json(entry.pin.file).result, actual) &&
        equal(row.binding, old.basis) && data.side === side && data.index === index && data.parseCount === 1 &&
        equal(data.previous, previous) && (cursor ? equal(data.start, cursor) : data.start.bytes === 0 && data.start.tokens === 0) &&
        data.end.bytes === data.start.bytes + data.bytes && data.bytes > 0 && data.bytes <= CANONICAL_PAGES.pageBytes &&
        data.end.tokens === data.start.tokens + data.completedTokens &&
        data.context.jobSha256 === envelope.sha256 && equal(data.context.comparisonView, old.manifest.comparisonView) &&
        data.context.verified === spec.viewPins['checkpoints/verified.json'] &&
        data.encoding === 'deflate-raw-v1' && data.chunk.file === join(spec.viewRoot, 'canonical', side, String(index).padStart(2, '0') + '.deflate'),
      'V3_OLD_PAGE_CHAIN');
      const chunk = retain(data.chunk);
      const loaded = json(entry.pin.file).loadedToolFiles?.manifest;
      if (loaded) pageTools.set(loaded.file, loaded);
      retained += actual.bytes + chunk.bytes + entry.pin.bytes + entry.start.bytes;
      pages.push({ pin: actual, chunk, report: entry.pin, start: entry.start,
        startByte: data.start.bytes, endByte: data.end.bytes });
      cursor = data.end; previous = actual;
      need(!cursor.finished || index === assembly.data.catalog.length - 1, 'V3_OLD_EARLY_END');
    }
    need(cursor?.finished && cursor.bytes === assembly.data.result.bytes && pages.length <= CANONICAL_PAGES.pages,
      'V3_OLD_COMPLETE_ROOT');
    retained += [...pageTools.values()].reduce((sum, row) => sum + row.bytes, 0);
    sides[side] = { fact, code: side === 'pre' ? job.data.code : job.data.after.output, pages,
      oldResult: assembly.data.result, oldRetainedBytes: retained, expectedHash: proof.digest, expectedBytes: proof.bytes };
  }
  need(sides.pre.pages.length + sides.post.pages.length <= CANONICAL_PAGES.pages, 'V3_OLD_TOTAL_PAGE_BOUND');
  work.charge('basisReceiptDigestReservedByteBlocks', LIMITS.facts / 64);
  return { schema: 'authenticated-v3-stream-reference-v1', protocol: v3StreamBinding(), jobIndex: spec.index,
    jobSha256: envelope.sha256, sides, originalDecision: facts.orderedAndDecision,
    rawControl: facts.rawControl, v2Decision: facts.comparisonDecision, currentHistory: current.chain.summary,
    oldHistory: old.chain.summary, inputs: [...inputs.values()], compactInputs: [...compact.values()],
    work: { used: work.used, limit: work.max, categories: { ...work.categories } },
    diagnostic: true, staticProofComplete: false, compileAccepted: false };
}
export function prepareV3Tokens(t, side, work = canonicalWork()) {
  const fact = side.fact, proof = validateOrderedAndProof(fact), chain = proof.chains[0];
  need(proof.chainCount === 1 && chain.actualPath.length <= AST_FORENSIC.depth, 'V3_SINGLE_CHAIN_REQUIRED');
  const source = assertPin(side.code, LIMITS.perCode), fd = nativeOpen(source.file, 'r'), buffer = Buffer.alloc(65536);
  let bytes; try { bytes = fs.readSync(fd, buffer, 0, buffer.length, 0); } finally { fs.closeSync(fd); }
  work.charge('sourcePrefixByteBlocks', Math.ceil(bytes / 64));
  const prefix = buffer.subarray(0, bytes).toString('utf8'), start = chain.location.start.index, end = chain.location.end.index;
  need(start >= 0 && end > start && end <= prefix.length && end - start <= 65536, 'V3_BOUNDED_EXCERPT');
  const snippet = prefix.slice(start, end), code = 'const diagnostic=(' + snippet + ');';
  const ast = t.babel.parseSync(code, { configFile: false, babelrc: false, sourceType: 'module' });
  const node = ast.program.body[0]?.declarations?.[0]?.init, candidate = orderedAndSpine(node, [], work);
  need(candidate.eligible && candidate.leaves.length === chain.leaves.length, 'V3_TINY_CHAIN_ELIGIBILITY');
  function location(value) {
    return { line: chain.location.start.line + value.line - node.loc.start.line,
      column: value.line === node.loc.start.line ? chain.location.start.column + value.column - node.loc.start.column : value.column,
      index: start + value.index - node.loc.start.index };
  }
  const canonical = value => {
    const initial = initialCanonicalCursor(value, work);
    const page = emitCanonicalPage(value, initial, work, { ...CANONICAL_PAGES, pageBytes: 65536 });
    need(page.end.finished, 'V3_TINY_TOKEN_BOUND'); return page;
  };
  const oldPage = canonical(node), oldToken = oldPage.fragment, leaves = []; let newUpdates = 2;
  for (const [index, leaf] of candidate.leaves.entries()) {
    const expected = chain.leaves[index], page = canonical(leaf.node), token = page.fragment;
    work.charge('leafTokenDigestByteBlocks', Math.ceil(token.length / 64));
    need(equal([...chain.actualPath, ...leaf.actualPath], expected.actualPath) &&
      equal({ start: location(leaf.location.start), end: location(leaf.location.end) }, expected.location) &&
      token.length === expected.canonicalBytes && hash(token) === expected.sha256, 'V3_TINY_LEAF_PROOF');
    leaves.push(token); newUpdates += page.completedTokens;
  }
  need(equal(candidate.spine.map(row => ({ actualPath: [...chain.actualPath, ...row.actualPath],
    location: { start: location(row.location.start), end: location(row.location.end) } })), chain.spine), 'V3_TINY_SPINE_PROOF');
  const newToken = Buffer.concat([Buffer.from('@' + ORDERED_AND_RULE.domain + '['), ...leaves, Buffer.from(']')]);
  need(oldToken.length <= 65536 && newToken.length <= 65536, 'V3_TOKEN_BYTE_BOUND');
  work.charge('tokenDigestByteBlocks', Math.ceil((oldToken.length + newToken.length) / 64));
  return { oldToken, newToken, source, snippet, actualPath: chain.actualPath, comparisonPath: chain.comparisonPath,
    location: chain.location, proofSha256: proof.proofSha256, parseCount: 1,
    oldSha256: hash(oldToken), newSha256: hash(newToken), oldUpdates: oldPage.completedTokens, newUpdates,
    leafHashes: chain.leaves.map(row => row.sha256) };
}
export function reconstructV3Stream(chunks, tokens, expectedOld, expectedNew, emit = () => {}, work = canonicalWork()) {
  const oldPrefix = Buffer.from(IF_LABEL_RULE.version + '\0'), newPrefix = Buffer.from(ORDERED_AND_RULE.version + '\0');
  const oldToken = tokens.oldToken, newToken = tokens.newToken;
  need(Buffer.isBuffer(oldToken) && Buffer.isBuffer(newToken) && oldToken.length > 0 &&
    oldToken.length <= 65536 && newToken.length <= 65536, 'V3_TOKEN_BYTE_BOUND');
  const borders = new Uint32Array(oldToken.length);
  for (let i = 1, k = 0; i < oldToken.length; i++) {
    work.charge('tokenBorderVisits');
    while (k && oldToken[i] !== oldToken[k]) { work.charge('tokenBorderVisits'); k = borders[k - 1]; }
    if (oldToken[i] === oldToken[k]) k++;
    borders[i] = k;
  }
  need(borders.at(-1) === 0, 'V3_OVERLAPPING_TOKEN_UNSUPPORTED');
  const oldDigest = createHash('sha256'), newDigest = createHash('sha256');
  let oldBytes = 0, newBytes = 0, prefix = Buffer.alloc(0), pending = Buffer.alloc(0), consumed = 0, count = 0, replacement = null;
  function output(buffer) {
    if (!buffer.length) return;
    work.charge('newWholeDigestByteBlocks', Math.ceil((newBytes + buffer.length) / 64) - Math.ceil(newBytes / 64));
    newDigest.update(buffer); newBytes += buffer.length; emit(buffer);
  }
  function scan(buffer, final = false) {
    work.charge('replacementScanByteBlocks', Math.ceil(buffer.length / 64));
    let index;
    while ((index = buffer.indexOf(oldToken)) !== -1) {
      need(++count === 1, 'V3_DUPLICATE_CHAIN_TOKEN');
      output(buffer.subarray(0, index)); consumed += index;
      replacement = { oldStart: consumed, oldEnd: consumed + oldToken.length, newStart: newBytes,
        newEnd: newBytes + newToken.length };
      output(newToken); consumed += oldToken.length; buffer = buffer.subarray(index + oldToken.length);
    }
    const keep = final ? 0 : Math.min(oldToken.length - 1, buffer.length), n = buffer.length - keep;
    output(buffer.subarray(0, n)); consumed += n; pending = Buffer.from(buffer.subarray(n));
  }
  for (let buffer of chunks) {
    need(Buffer.isBuffer(buffer) && buffer.length <= CANONICAL_PAGES.pageBytes, 'V3_INPUT_CHUNK_BOUND');
    work.charge('oldWholeDigestByteBlocks', Math.ceil((oldBytes + buffer.length) / 64) - Math.ceil(oldBytes / 64));
    oldDigest.update(buffer); oldBytes += buffer.length;
    if (prefix.length < oldPrefix.length) {
      const n = Math.min(oldPrefix.length - prefix.length, buffer.length);
      prefix = Buffer.concat([prefix, buffer.subarray(0, n)]); buffer = buffer.subarray(n);
      if (prefix.length === oldPrefix.length) {
        need(prefix.equals(oldPrefix), 'V3_OLD_PREFIX'); consumed = oldPrefix.length; output(newPrefix);
      }
    }
    if (buffer.length) scan(Buffer.concat([pending, buffer]));
  }
  need(prefix.equals(oldPrefix), 'V3_OLD_PREFIX'); scan(pending, true);
  const oldHash = oldDigest.digest('hex'), newHash = newDigest.digest('hex');
  need(count === 1 && consumed === oldBytes, 'V3_MISSING_CHAIN_TOKEN');
  need(oldHash === expectedOld.sha256 && oldBytes === expectedOld.bytes, 'V3_OLD_WHOLE_DIGEST');
  need(newHash === expectedNew.sha256 && newBytes === expectedNew.bytes, 'V3_NEW_WHOLE_DIGEST');
  return { old: { sha256: oldHash, bytes: oldBytes }, result: { sha256: newHash, bytes: newBytes },
    mapping: { oldPrefixBytes: oldPrefix.length, newPrefixBytes: newPrefix.length, replacement, oldBytes, newBytes },
    replacements: count, completeCanonicalCoverage: true, completeDifferenceSet: false };
}
export function mapV3Offset(mapping, offset) {
  need(Number.isSafeInteger(offset) && offset >= 0 && offset <= mapping.newBytes, 'V3_OFFSET_BOUND');
  const r = mapping.replacement;
  if (offset === mapping.newBytes) return { kind: 'root-end', oldOffset: mapping.oldBytes };
  if (offset < mapping.newPrefixBytes) return { kind: 'prefix', relativeOffset: offset };
  if (offset >= r.newStart && offset < r.newEnd) return { kind: 'replacement', relativeOffset: offset - r.newStart };
  return { kind: 'unchanged', oldOffset: offset - (mapping.newPrefixBytes - mapping.oldPrefixBytes) -
    (offset >= r.newEnd ? (r.newEnd - r.newStart) - (r.oldEnd - r.oldStart) : 0) };
}
function v3StreamContext(output, manifest, verified, index = manifest.diagnosticIndex) {
  const actual = json(join(output, 'build-inputs.private.json'));
  need(equal(actual.v3StreamView, v3StreamBinding()) && equal(manifest.v3StreamView, actual.v3StreamView),
    'V3_STREAM_MODE_BINDING');
  const envelope = readBatch(output, verified.jobIndex,
    Math.floor(index / verified.jobIndex.batchSize)).find(row => row.index === index);
  need(envelope, 'V3_STREAM_JOB');
  return { ...extractionContext(output, manifest, verified, envelope), v3StreamView: manifest.v3StreamView };
}
function readV3Stage(output, context, name, work) {
  const actual = pin(join(output, 'checkpoints', name + '.json'), LIMITS.facts), row = json(actual.file);
  const producer = row.data.producer;
  need(producer?.phase === name && Number.isSafeInteger(producer.sequence), 'V3_STAGE_PRODUCER');
  const anchored = anchoredViewReport(output, context, name, producer.sequence, actual);
  need(equal(producer.start, anchored.start), 'V3_STAGE_PRODUCER_START');
  need(equal(row.binding, context.binding) && (name === 'v3-view-basis' || equal(row.data.context, context)),
    'V3_STAGE_CONTEXT');
  work.charge('v3CheckpointDigestByteBlocks', Math.ceil(actual.bytes / 64));
  return { pin: actual, data: row.data };
}
function v3OldCatalog(side, work) {
  return { pages: side.pages.map(expected => {
    const actual = assertPin(expected.pin, LIMITS.facts), row = json(actual.file);
    need(equal(row.data.chunk, expected.chunk), 'V3_OLD_CHUNK_SUBSTITUTION');
    assertPin(expected.chunk, CANONICAL_PAGES.pageBytes);
    work.charge('oldPageMetadataDigestByteBlocks', Math.ceil(actual.bytes / 64));
    work.charge('oldCompressedChunkDigestByteBlocks', Math.ceil(expected.chunk.bytes / 64));
    return { pin: actual, data: row.data };
  }), cursor: { bytes: side.oldResult.bytes } };
}
function readV3Tokens(descriptors, work) {
  return Object.fromEntries(['oldToken', 'newToken'].map(name => {
    const actual = assertPin(descriptors[name], 65536);
    work.charge('retainedTokenDigestByteBlocks', Math.ceil(actual.bytes / 64));
    return [name, nativeRead(actual.file)];
  }));
}
export function* overlayV3Buffers(chunks, tokens, mapping, work = canonicalWork()) {
  const oldPrefix = Buffer.from(IF_LABEL_RULE.version + '\0'), newPrefix = Buffer.from(ORDERED_AND_RULE.version + '\0');
  const r = mapping.replacement;
  need(Buffer.isBuffer(tokens.oldToken) && Buffer.isBuffer(tokens.newToken) && tokens.oldToken.length > 0 &&
    tokens.oldToken.length <= 65536 && tokens.newToken.length <= 65536 &&
    [mapping.oldBytes, mapping.newBytes, r.oldStart, r.oldEnd, r.newStart, r.newEnd]
      .every(n => Number.isSafeInteger(n) && n >= 0) &&
    r.oldEnd <= mapping.oldBytes && r.newEnd <= mapping.newBytes &&
    mapping.oldPrefixBytes === oldPrefix.length && mapping.newPrefixBytes === newPrefix.length &&
    r.oldStart >= oldPrefix.length && r.oldEnd === r.oldStart + tokens.oldToken.length &&
    r.newStart === r.oldStart + newPrefix.length - oldPrefix.length &&
    r.newEnd === r.newStart + tokens.newToken.length &&
    mapping.newBytes === mapping.oldBytes + newPrefix.length - oldPrefix.length + tokens.newToken.length - tokens.oldToken.length,
  'V3_OVERLAY_MAPPING');
  let offset = 0, prefix = Buffer.alloc(0), selected = Buffer.alloc(0), prefixDone = false, replacementDone = false;
  for (const buffer of chunks) {
    need(Buffer.isBuffer(buffer) && buffer.length <= CANONICAL_PAGES.pageBytes, 'V3_INPUT_CHUNK_BOUND');
    work.charge('overlayByteBlocks', Math.ceil(buffer.length / 64));
    let cursor = 0;
    while (cursor < buffer.length) {
      if (offset < oldPrefix.length) {
        const n = Math.min(oldPrefix.length - offset, buffer.length - cursor);
        prefix = Buffer.concat([prefix, buffer.subarray(cursor, cursor + n)]); cursor += n; offset += n;
        if (offset === oldPrefix.length) {
          need(prefix.equals(oldPrefix), 'V3_OVERLAY_PREFIX'); prefixDone = true; yield newPrefix;
        }
      } else if (offset < r.oldStart) {
        const n = Math.min(r.oldStart - offset, buffer.length - cursor);
        const part = buffer.subarray(cursor, cursor + n); cursor += n; offset += n; yield part;
      } else if (offset < r.oldEnd) {
        const n = Math.min(r.oldEnd - offset, buffer.length - cursor);
        selected = Buffer.concat([selected, buffer.subarray(cursor, cursor + n)]); cursor += n; offset += n;
        need(selected.length <= 65536, 'V3_TOKEN_BYTE_BOUND');
        if (offset === r.oldEnd) {
          need(selected.equals(tokens.oldToken), 'V3_OVERLAY_TOKEN'); replacementDone = true; yield tokens.newToken;
        }
      } else {
        const part = buffer.subarray(cursor); offset += part.length; cursor = buffer.length; yield part;
      }
    }
  }
  need(prefixDone && replacementDone && offset === mapping.oldBytes, 'V3_OVERLAY_COMPLETE');
}
function compareV3Overlays(iterators, hashes, work) {
  const a = iterators.pre, b = iterators.post;
  let left = a.next(), right = b.next(), ai = 0, bi = 0, offset = 0, first = null;
  try {
    while (!left.done || !right.done) {
      if (left.done || right.done) {
        first = { offset, preByte: left.done ? null : left.value[ai], postByte: right.done ? null : right.value[bi] }; break;
      }
      const n = Math.min(left.value.length - ai, right.value.length - bi);
      work.charge('overlayComparisonByteBlocks', Math.ceil(n / 64));
      const av = left.value.subarray(ai, ai + n), bv = right.value.subarray(bi, bi + n);
      if (!av.equals(bv)) {
        for (let i = 0; i < n; i++) {
          work.charge('overlayFirstDifferenceByteVisits');
          if (av[i] !== bv[i]) { first = { offset: offset + i, preByte: av[i], postByte: bv[i] }; break; }
        }
        break;
      }
      offset += n; ai += n; bi += n;
      if (ai === left.value.length) { left = a.next(); ai = 0; }
      if (bi === right.value.length) { right = b.next(); bi = 0; }
    }
  } finally { a.return(); b.return(); }
  need(first, 'V3_OVERLAY_IDENTICAL_STREAMS');
  return { hashes, first, wholeHashesFromSuccessfulReconstruction: true,
    comparisonStopsAtFirstDifference: true, completeCanonicalCoverage: true, completeDifferenceSet: false };
}
function v3TraceCharge(output, side, oldBytes, basisBytes, wrapperBytes) {
  let trace = 0, common = 0;
  for (const name of ['oldToken', 'newToken']) {
    const file = join(output, 'v3-tokens', `${side}-${name}.bin`);
    if (fs.existsSync(file)) trace += fs.statSync(file).size;
  }
  for (const entry of activeComparisonPhase?.entries ?? []) {
    common += entry.pin.bytes + entry.start.bytes;
    const report = json(entry.pin.file);
    if (report.result) common += report.result.bytes;
  }
  return canonicalRetainedBytes(oldBytes, trace, wrapperBytes, basisBytes, common);
}
export function runV3StreamStage(output, manifest, verified, phase, t, observe = () => {}, sequence = 0,
  maximum = CANONICAL_PAGES.work) {
  const work = partitionComparisonWork(phase, maximum), previous = activeComparisonPhase;
  const start = pin(phaseStartPath(output, sequence, phase)), started = json(start.file);
  activeComparisonPhase = createComparisonWitness(output, manifest, phase,
    { sequence, previous: started.previous }, start);
  try {
    const full = readCheckpoint(output, manifest, 'v3-view-basis', LIMITS.facts), basis = full.data;
    anchoredComparisonProducer(output, manifest, 'verify', basis.producer, full.pin);
    const context = v3StreamContext(output, manifest, verified, basis.jobIndex);
    need(equal(basis.protocol, manifest.v3StreamView) && basis.jobSha256 === context.jobSha256,
      'V3_STREAM_BASIS');
    work.charge('basisMetadataDigestByteBlocks', Math.ceil(full.pin.bytes / 64));
    work.charge('basisCompactInputDigestByteBlocks',
      basis.compactInputs.reduce((sum, row) => sum + Math.ceil(row.bytes / 64), 0));
    const inputs = [full.pin], data = { context, phase, producer: {
      phase, sequence, start: activeComparisonPhase.start } };
    let next = null;
    if (phase === 'page-pre-00' || phase === 'page-post-00') {
      const side = phase === 'page-pre-00' ? 'pre' : 'post';
      const tokens = prepareV3Tokens(t, basis.sides[side], work);
      const parts = {};
      for (const [name, bytes] of [['oldToken', tokens.oldToken], ['newToken', tokens.newToken]]) {
        const file = join(output, 'v3-tokens', `${side}-${name}.bin`);
        work.charge('tokenFileDigestByteBlocks', Math.ceil(bytes.length / 64));
        write(file, bytes); parts[name] = pin(file, 65536);
      }
      Object.assign(data, { side, tokens: { ...tokens, ...parts }, parseCount: 1 });
      next = side === 'pre' ? 'page-post-00' : 'page-assemble-pre';
    } else if (phase === 'page-assemble-pre' || phase === 'page-assemble-post') {
      const side = phase.endsWith('-pre') ? 'pre' : 'post';
      const tokenStage = readV3Stage(output, context, `page-${side}-00`, work);
      inputs.push(tokenStage.pin);
      const tokens = readV3Tokens(tokenStage.data.tokens, work);
      const catalog = v3OldCatalog(basis.sides[side], work);
      const rebuilt = reconstructV3Stream(canonicalBuffers(catalog, work), tokens, basis.sides[side].oldResult,
        { sha256: basis.sides[side].expectedHash, bytes: basis.sides[side].expectedBytes }, () => {}, work);
      const updates = basis.sides[side].oldResult.tokens - tokenStage.data.tokens.oldUpdates + tokenStage.data.tokens.newUpdates;
      need(updates === basis.sides[side].fact.orderedAndComparison.canonicalUpdates, 'V3_UPDATE_COUNT');
      rebuilt.result.canonicalUpdates = updates;
      Object.assign(data, rebuilt, { side, tokens: tokenStage.pin,
        retainedCharge: v3TraceCharge(output, side, basis.sides[side].oldRetainedBytes, full.pin.bytes, LIMITS.facts) });
      next = side === 'pre' ? 'page-assemble-post' : 'page-compare';
    } else if (phase === 'page-compare') {
      const pre = readV3Stage(output, context, 'page-assemble-pre', work);
      const post = readV3Stage(output, context, 'page-assemble-post', work);
      for (const [side, saved] of [['pre', pre], ['post', post]])
        need(saved.data.result.sha256 === basis.sides[side].expectedHash &&
          saved.data.old.sha256 === basis.sides[side].oldResult.sha256 && saved.data.replacements === 1,
        'V3_RECONSTRUCTION_REQUIRED');
      const iterators = {};
      for (const [side, rebuilt] of [['pre', pre], ['post', post]]) {
        const tokenStage = readV3Stage(output, context, `page-${side}-00`, work);
        need(equal(rebuilt.data.tokens, tokenStage.pin), 'V3_OVERLAY_TOKEN_PRODUCER');
        const tokens = readV3Tokens(tokenStage.data.tokens, work);
        const catalog = v3OldCatalog(basis.sides[side], work);
        // The complete reconstruction certified raw fragments; current compressed pins protect this replay.
        iterators[side] = overlayV3Buffers(canonicalBuffers(catalog, work, false), tokens, rebuilt.data.mapping, work);
        inputs.push(tokenStage.pin);
      }
      const result = compareV3Overlays(iterators, { pre: pre.data.result, post: post.data.result }, work);
      const mapped = { pre: mapV3Offset(pre.data.mapping, result.first.offset),
        post: mapV3Offset(post.data.mapping, result.first.offset) };
      need(mapped.pre.kind === 'unchanged' && mapped.post.kind === 'unchanged', 'V3_REPLACEMENT_LOCATOR_UNSUPPORTED');
      Object.assign(data, { result, mapped, reconstructions: { pre: pre.pin, post: post.pin } });
      inputs.push(pre.pin, post.pin); next = 'page-locate-pre';
    } else if (phase === 'page-locate-pre' || phase === 'page-locate-post') {
      const side = phase.endsWith('-pre') ? 'pre' : 'post', compared = readV3Stage(output, context, 'page-compare', work);
      const oldOffset = compared.data.mapped[side].oldOffset, descriptor = basis.sides[side].pages
        .find(row => oldOffset >= row.startByte && oldOffset < row.endByte);
      need(descriptor, 'V3_OLD_LOCATOR_PAGE');
      const saved = json(assertPin(descriptor.pin, LIMITS.facts).file).data;
      const { mapping, outputs } = extractionInputs(output, verified);
      const envelope = readBatch(output, verified.jobIndex,
        Math.floor(basis.jobIndex / verified.jobIndex.batchSize)).find(row => row.index === basis.jobIndex);
      const parsed = normalizedForensicAst(t, envelope.data, side, mapping, outputs, providers(verified.providers), work);
      const view = createComparisonView(parsed.ast.program, basis.sides[side].fact, parsed.codePin, work);
      const replay = emitComparisonPage(view, saved.start, work, { ...CANONICAL_PAGES, pageBytes: saved.bytes },
        oldOffset - saved.start.bytes);
      work.charge('selectedPageReplayDigestByteBlocks', Math.ceil(replay.bytes / 64));
      need(replay.bytes === saved.bytes && hash(replay.fragment) === saved.canonicalSha256 &&
        equal(replay.end, saved.end) && replay.event, 'V3_SELECTED_OLD_PAGE_REPLAY');
      const event = replay.event, actual = canonicalNode(parsed.ast.program, event.locationSourcePath, work);
      const owner = actual.value?.type && actual.value.loc ? actual.value : actual.owner;
      need(owner.type === event.nodeKind && equal({ start: owner.loc.start, end: owner.loc.end }, event.location),
        'V3_LOCATOR_SOURCE_LOCATION');
      const byte = Buffer.from(event.token)[oldOffset - event.tokenStart];
      need(byte === compared.data.result.first[side + 'Byte'], 'V3_LOCATOR_BYTE');
      Object.assign(data, { side, event, oldOffset, newOffset: compared.data.result.first.offset,
        mappedToken: { oldStart: event.tokenStart,
          newStart: compared.data.result.first.offset - (oldOffset - event.tokenStart), bytes: event.tokenBytes },
        selectedOldPage: descriptor, parseCount: parsed.parseCount, comparison: compared.pin,
        source: { pin: parsed.codePin, startUtf16: event.location.start.index,
          snippet: parsed.code.slice(event.location.start.index, event.location.start.index + 256) } });
      inputs.push(compared.pin, descriptor.pin); next = side === 'pre' ? 'page-locate-post' : 'page-proof';
    } else {
      need(phase === 'page-proof', 'V3_STREAM_PHASE');
      const compared = readV3Stage(output, context, 'page-compare', work);
      const pre = readV3Stage(output, context, 'page-locate-pre', work), post = readV3Stage(output, context, 'page-locate-post', work);
      need(pre.data.newOffset === compared.data.result.first.offset && post.data.newOffset === pre.data.newOffset &&
        equal(pre.data.comparison, compared.pin) && equal(post.data.comparison, compared.pin), 'V3_FIRST_FIELD_PROOF');
      for (const [side, located] of [['pre', pre], ['post', post]])
        need(located.data.oldOffset === compared.data.mapped[side].oldOffset &&
          Buffer.from(located.data.event.token)[located.data.oldOffset - located.data.event.tokenStart] ===
            compared.data.result.first[side + 'Byte'], 'V3_FIRST_FIELD_BYTE');
      data.proof = { actualWholeHashes: compared.data.result.hashes, firstByte: compared.data.result.first,
        before: pre.data, after: post.data, originalDecision: basis.originalDecision,
        completeCanonicalCoverage: true, completeDifferenceSet: false,
        classification: 'V3_RECONSTRUCTED_FIRST_FIELD_LOCATED', staticProofComplete: false, compileAccepted: false };
      inputs.push(compared.pin, pre.pin, post.pin);
    }
    work.charge('v3ReceiptDigestReservedByteBlocks', LIMITS.facts / 64);
    data.work = { used: work.used, limit: work.max, categories: { ...work.categories } };
    data.next = next;
    for (const side of ['pre', 'post'])
      v3TraceCharge(output, side, basis.sides[side].oldRetainedBytes, full.pin.bytes, LIMITS.facts);
    const receiptPin = checkpoint(output, manifest, phase, data, inputs, LIMITS.facts);
    observe({ event: 'finish', phase, receipt: receiptPin, work: work.used });
    return { receipt: receiptPin, next, data };
  } catch (error) { retainPartitionFailure(output, phase, error, work); throw error; }
  finally { activeComparisonPhase = previous; }
}
export function validateV3StreamOptions(output, options) {
  need(!options.v3StreamView || (!options.astPaged && !options.astForensic && !options.astRefinement &&
    !options.comparisonRule && !options.comparisonView && !options.orderedAndComparison && !options.orderedReferencePartition &&
    options.diagnosticIndex === V3_STREAM_REFERENCE.index &&
    output === join(workspace, '.artifacts/l02-materialized-export-audit-20261203-job84-v3-view-r1')),
  'EXACT_V3_STREAM_OUTPUT_TARGET');
}
export function validateV3StreamPhase(phase, sequence, next = undefined, ok = false) {
  const index = V3_STREAM_PHASES.indexOf(phase);
  need(index >= 0 && index === sequence, 'V3_DIAGNOSTIC_PHASE_ORDER');
  if (next !== undefined) need(next === (ok ? V3_STREAM_PHASES[index + 1] ?? null : null),
    'V3_DIAGNOSTIC_NEXT_PHASE');
}

export const ORDINARY_AND_RULE = Object.freeze({ version: 'strict-if-ordinary-and-v4',
  schema: 'strict-module-ordinary-and-v1', domain: 'ordinary-and-left-associated-ast-v1',
  observations: 128, leaves: 128, index: 84 });
export const ORDINARY_AND_PHASES = Object.freeze(['verify', 'reuse', 'reference-00084',
  'large-00084-pre', 'large-00084-post', 'large-00084-pre-map', 'large-00084-post-map', 'large-00084-pair']);
export function ordinaryAndBinding() {
  return { ...ORDINARY_AND_RULE, baseRule: ifBlockRuleBinding(IF_LABEL_RULE.version),
    retainedRule: orderedAndRuleBinding(), protocol: 'ordinary-and-reference-v1',
    implementationSha256: hash(JSON.stringify({ definition: ORDINARY_AND_RULE, ignored: [...astIgnored],
      phases: ORDINARY_AND_PHASES, reference: V3_STREAM_REFERENCE,
      functions: [ordinaryPath, ordinarySpine, ordinaryAndDigest, validateOrdinaryProof, extractOrdinarySide,
        compareOrdinaryPair, validateOrdinaryPair, ordinaryContext, ordinaryPhaseOrder, authenticateOrdinaryReference,
        prepareOrdinaryReference, readOrdinaryReference, ordinaryStage, storeOrdinaryFact, readOrdinaryFact,
        executeOrdinaryAttempt, ordinaryGuardInputs, ordinaryPhaseMain, parseOrdinaryArguments, validateOrdinaryOptions,
        prepareOrdinary, launchOrdinary, finalizeOrdinary, ordinaryInputStability].map(fn => fn.toString()) })) };
}
function ordinaryPath(path) {
  need(Array.isArray(path) && path.length <= AST_FORENSIC.depth &&
    path.every(key => typeof key === 'string' || Number.isSafeInteger(key) && key >= 0) &&
    Buffer.byteLength(JSON.stringify(path)) <= AST_FORENSIC.pathBytes, 'ORDINARY_AND_PATH_BOUND');
  return path;
}
function ordinarySpine(node, path, work) {
  const spine = [], leaves = []; let unsupported = null, changed = false;
  function visit(value, actualPath, depth) {
    work.charge('spineVisits'); ordinaryPath(actualPath);
    need(depth <= AST_FORENSIC.depth, 'ORDINARY_AND_DEPTH_BOUND');
    if (value?.type === 'LogicalExpression' && value.operator === '&&') {
      const keys = Object.keys(value).filter(key => !astIgnored.has(key)).sort();
      work.charge('spineFieldVisits', keys.length);
      if (!equal(keys, ['left', 'operator', 'right', 'type']) || !value.loc) {
        unsupported = 'UNKNOWN_SPINE_FIELDS_OR_LOCATION'; return;
      }
      need(spine.length < ORDINARY_AND_RULE.leaves, 'ORDINARY_AND_LEAF_BOUND');
      spine.push({ actualPath, location: { start: value.loc.start, end: value.loc.end } });
      if (value.right?.type === 'LogicalExpression' && value.right.operator === '&&') changed = true;
      visit(value.left, [...actualPath, 'left'], depth + 1);
      if (!unsupported) visit(value.right, [...actualPath, 'right'], depth + 1);
    } else {
      need(leaves.length < ORDINARY_AND_RULE.leaves, 'ORDINARY_AND_LEAF_BOUND');
      if (!value?.type || !value.loc) { unsupported = 'OPAQUE_LEAF_LOCATION_REQUIRED'; return; }
      leaves.push({ node: value, actualPath, location: { start: value.loc.start, end: value.loc.end } });
    }
  }
  visit(node, path, 0); return { spine, leaves, changed: changed && !unsupported, unsupported };
}
export function ordinaryAndDigest(ast, fact, observed, work = canonicalWork()) {
  const rule = ordinaryAndBinding(), base = validateIfComparison(fact, rule.baseRule);
  const digest = createHash('sha256'), changes = [], wrappers = [], unsupported = {};
  let bytes = 0, updates = 0, leafDigest = null, leafBytes = 0, leafTotal = 0, unchangedSpines = 0;
  const refusals = [...(!observed.strictModule ? [{ code: 'STRICT_ES_MODULE_REQUIRED' }] : []), ...observed.moduleRisks];
  function update(text) {
    const n = Buffer.byteLength(text);
    work.charge('wholeDigestByteBlocks', Math.floor((bytes + n) / 64) - Math.floor(bytes / 64));
    digest.update(text); bytes += n; updates++;
    if (leafDigest) {
      work.charge('leafDigestByteBlocks', Math.floor((leafBytes + n) / 64) - Math.floor(leafBytes / 64));
      leafDigest.update(text); leafBytes += n;
    }
  }
  function visit(value, actualPath, normalizedPath, depth, opaque = false) {
    ordinaryPath(actualPath); ordinaryPath(normalizedPath);
    need(depth <= AST_FORENSIC.depth, 'ORDINARY_AND_DEPTH_BOUND');
    if (observed.eligible.has(value)) {
      const original = observed.eligible.get(value);
      need(equal(original.actualPath, actualPath), 'ORDINARY_AND_WRAPPER_PATH');
      wrappers.push({ actualPath, normalizedPath });
      return visit(value.body[0], [...actualPath, 'body', 0], normalizedPath, depth + 1, opaque);
    }
    if (!opaque && value?.type === 'LogicalExpression' && value.operator === '&&') {
      const candidate = ordinarySpine(value, actualPath, work);
      if (candidate.unsupported) {
        unsupported[candidate.unsupported] = (unsupported[candidate.unsupported] ?? 0) + 1; opaque = true;
      } else if (!candidate.changed) {
        unchangedSpines++; opaque = true;
      } else {
        need(changes.length + base.observations.length + 1 <= rule.observations &&
          leafTotal + candidate.leaves.length <= rule.leaves, 'ORDINARY_AND_OBSERVATION_BOUND');
        leafTotal += candidate.leaves.length;
        const row = { actualPath, normalizedPath, location: { start: value.loc.start, end: value.loc.end },
          actualSpine: candidate.spine, normalizedSpine: [], leaves: [],
          checks: { ordinaryExactFields: ['left', 'operator', 'right', 'type'], operator: '&&',
            orderedOpaqueLeaves: true, nestedLeafNormalization: false, baseV2WrappersOnly: true,
            leftAssociatedAst: true, unknownFieldsOmitted: false } };
        changes.push(row);
        function emit(n, path, level) {
          ordinaryPath(path); need(level <= AST_FORENSIC.depth, 'ORDINARY_AND_DEPTH_BOUND');
          if (n === 1) {
            const leaf = candidate.leaves[row.leaves.length];
            leafDigest = createHash('sha256'); leafBytes = 0;
            visit(leaf.node, leaf.actualPath, path, level, true);
            if (leafBytes % 64) work.charge('leafDigestByteBlocks');
            row.leaves.push({ actualPath: leaf.actualPath, normalizedPath: path, location: leaf.location,
              sha256: leafDigest.digest('hex'), canonicalBytes: leafBytes }); leafDigest = null; return;
          }
          work.charge('normalizedSpineNodes'); work.charge('fieldVisits', 4);
          row.normalizedSpine.push({ normalizedPath: path, leafRange: [0, n - 1],
            sourceExtent: { start: candidate.leaves[0].location.start, end: candidate.leaves[n - 1].location.end } });
          update('{'); update('"left"'); emit(n - 1, [...path, 'left'], level + 1);
          update('"operator"'); update('"&&"'); update('"right"'); emit(1, [...path, 'right'], level + 1);
          update('"type"'); update('"LogicalExpression"'); update('}');
        }
        emit(candidate.leaves.length, normalizedPath, depth); return;
      }
    }
    if (Array.isArray(value)) {
      work.charge('containerVisits'); update('[');
      value.forEach((child, index) => { work.charge('arrayEntryVisits');
        visit(child, [...actualPath, index], [...normalizedPath, index], depth + 1, opaque); }); update(']');
    } else if (value && typeof value === 'object') {
      work.charge('containerVisits');
      const keys = Object.keys(value).filter(key => !astIgnored.has(key)).sort();
      need(keys.length <= AST_REFINEMENT.objectKeys, 'ORDINARY_AND_KEY_BOUND'); update('{');
      for (const key of keys) {
        work.charge('fieldVisits'); update(JSON.stringify(key));
        visit(value[key], [...actualPath, key], [...normalizedPath, key], depth + 1, opaque);
      }
      update('}');
    } else update(JSON.stringify(value) ?? 'undefined');
  }
  let result = null;
  if (!refusals.length) {
    update(rule.version + '\0'); visit(ast.program, [], [], 0);
    if (bytes % 64) work.charge('wholeDigestByteBlocks'); result = digest.digest('hex');
  }
  work.charge('proofDigestReservedByteBlocks', LIMITS.facts / 64);
  const data = { schema: rule.schema, rule, rawHash: fact.astHash, actualFile: fact.actualFile,
    baseProofSha256: base.proofSha256, baseDigest: base.digest, retainedV3: fact.retainedV3,
    applicable: !refusals.length, strictModule: observed.strictModule, digest: result, bytes,
    canonicalUpdates: updates, changes, transformationCount: changes.length, changedLeafCount: leafTotal,
    unchangedSpines, wrappers, unsupported, refusals,
    work: { used: work.used, limit: work.max, categories: { ...work.categories } } };
  return { ...data, proofSha256: hash(JSON.stringify(data)) };
}
export function validateOrdinaryProof(fact, rule = ordinaryAndBinding()) {
  need(equal(rule, ordinaryAndBinding()), 'ORDINARY_AND_RULE_REQUIRED');
  const base = validateIfComparison(fact, rule.baseRule), p = fact.ordinaryAndComparison;
  need(p && p.schema === rule.schema && equal(p.rule, rule) && p.rawHash === fact.astHash &&
    p.actualFile === fact.actualFile && p.baseProofSha256 === base.proofSha256 && p.baseDigest === base.digest &&
    fact.retainedV3 && equal(p.retainedV3, fact.retainedV3), 'ORDINARY_AND_PROOF_REQUIRED');
  validateOrderedAndProof({ ...fact, orderedAndComparison: fact.retainedV3.proof,
    retainedV2: fact.retainedV3.retainedV2 }, rule.retainedRule);
  const { proofSha256, ...data } = p;
  need(proofSha256 === hash(JSON.stringify(data)), 'ORDINARY_AND_PROOF_HASH');
  need(p.work.limit === CANONICAL_PAGES.work && Number.isSafeInteger(p.work.used) && p.work.used <= p.work.limit &&
    Object.values(p.work.categories).every(n => Number.isSafeInteger(n) && n >= 0) &&
    Object.values(p.work.categories).reduce((sum, n) => sum + n, 0) === p.work.used &&
    p.transformationCount === p.changes.length && p.changes.length + base.observations.length <= rule.observations &&
    p.changedLeafCount === p.changes.reduce((sum, row) => sum + row.leaves.length, 0) &&
    p.changedLeafCount <= rule.leaves &&
    equal(p.wrappers.map(row => row.actualPath), base.wrappers.map(row => row.actualPath)),
  'ORDINARY_AND_PROOF_BOUND');
  const seen = new Set(), position = value => value && Number.isSafeInteger(value.index) && value.index >= 0 &&
    value.index <= LIMITS.perCode && Number.isSafeInteger(value.line) && value.line >= 1 &&
    Number.isSafeInteger(value.column) && value.column >= 0;
  for (const row of p.changes) {
    ordinaryPath(row.actualPath); ordinaryPath(row.normalizedPath);
    const key = JSON.stringify(row.actualPath); need(!seen.has(key), 'ORDINARY_AND_DUPLICATE_CHANGE'); seen.add(key);
    need(row.leaves.length >= 3 && row.actualSpine.length === row.leaves.length - 1 &&
      row.normalizedSpine.length === row.actualSpine.length && position(row.location?.start) && position(row.location?.end) &&
      equal(row.checks, { ordinaryExactFields: ['left', 'operator', 'right', 'type'], operator: '&&',
        orderedOpaqueLeaves: true, nestedLeafNormalization: false, baseV2WrappersOnly: true,
        leftAssociatedAst: true, unknownFieldsOmitted: false }), 'ORDINARY_AND_ELIGIBILITY');
    const normalizedLeaves = [], normalizedSpine = [];
    function paths(n, path) {
      if (n === 1) { normalizedLeaves.push(path); return; }
      normalizedSpine.push({ normalizedPath: path, leafRange: [0, n - 1],
        sourceExtent: { start: row.leaves[0].location.start, end: row.leaves[n - 1].location.end } });
      paths(n - 1, [...path, 'left']); paths(1, [...path, 'right']);
    }
    paths(row.leaves.length, row.normalizedPath);
    need(equal(row.normalizedSpine, normalizedSpine), 'ORDINARY_AND_NORMALIZED_PATH');
    let previous = null; const actualLeaves = [];
    for (const [i, leaf] of row.leaves.entries()) {
      ordinaryPath(leaf.actualPath); ordinaryPath(leaf.normalizedPath);
      const suffix = leaf.actualPath.slice(row.actualPath.length);
      need(equal(leaf.actualPath.slice(0, row.actualPath.length), row.actualPath) && suffix.length &&
        suffix.every(k => k === 'left' || k === 'right') && equal(leaf.normalizedPath, normalizedLeaves[i]) &&
        position(leaf.location?.start) && position(leaf.location?.end) &&
        leaf.location.end.index > leaf.location.start.index && (!previous || leaf.location.start.index >= previous) &&
        /^[a-f0-9]{64}$/.test(leaf.sha256) && Number.isSafeInteger(leaf.canonicalBytes) && leaf.canonicalBytes > 0,
      'ORDINARY_AND_LEAF_ORDER');
      previous = leaf.location.end.index; actualLeaves.push(suffix);
    }
    const expectedSpine = []; let cursor = 0;
    function tree(path) {
      if (equal(actualLeaves[cursor], path)) { cursor++; return; }
      need(cursor < actualLeaves.length && path.length <= AST_FORENSIC.depth, 'ORDINARY_AND_ACTUAL_TREE');
      expectedSpine.push([...row.actualPath, ...path]); tree([...path, 'left']); tree([...path, 'right']);
    }
    tree([]);
    need(cursor === row.leaves.length && equal(row.actualSpine.map(s => s.actualPath), expectedSpine) &&
      row.actualSpine.every(s => position(s.location?.start) && position(s.location?.end)) &&
      actualLeaves.some(path => path.includes('right') && path.length > 1) &&
      !equal(actualLeaves, normalizedLeaves.map(path => path.slice(row.normalizedPath.length))),
    'ORDINARY_AND_ACTUAL_TREE');
  }
  if (p.applicable) need(base.applicable && p.strictModule && !p.refusals.length &&
    /^[a-f0-9]{64}$/.test(p.digest) && p.bytes > 0, 'ORDINARY_AND_APPLICABILITY');
  else need(p.digest === null && p.refusals.length, 'ORDINARY_AND_APPLICABILITY');
  return p;
}
export function extractOrdinarySide(t, job, side, mapping, outputs, providerSet, material, work = canonicalWork()) {
  const reference = material.fact, rule = ordinaryAndBinding();
  validateOrderedAndProof(reference, rule.retainedRule); assertJobPins(job);
  const source = side === 'pre' ? job.code : job.after.output;
  need(reference.actualFile === source.file && ['file', 'bytes', 'sha256'].every(k => material.code[k] === source[k]),
    'ORDINARY_AND_REFERENCE_SOURCE');
  let ast, observed, parseCalls = 0, traversals = 0;
  const budget = comparisonBudget(), charge = budget.charge;
  budget.charge = (kind, n = 1) => { charge(kind, n); work.charge('v2Eligibility.' + kind, n); };
  const babel = { ...t.babel,
    parseSync(...args) {
      need(++parseCalls === 1, 'ORDINARY_AND_SECOND_PARSE');
      ast = t.babel.parseSync(...args); observed = comparisonObserver(ast, budget, IF_LABEL_RULE.version); return ast;
    },
    traverse(tree, visitor, ...args) {
      if (++traversals !== 1) return t.babel.traverse(tree, visitor, ...args);
      const composed = { ...visitor };
      for (const [key, fn] of Object.entries(observed.visitor)) {
        const previous = composed[key]; composed[key] = path => { if (typeof previous === 'function') previous(path); fn(path); };
      }
      return t.babel.traverse(tree, composed, ...args);
    } };
  const fact = extractSide({ ...t, babel }, job, side, mapping, outputs, providerSet);
  const rawKeys = ['id', 'actualFile', 'imports', 'locals', 'explicit', 'stars', 'references', 'findings', 'locations', 'astHash'];
  need(ast && equal(fact, Object.fromEntries(rawKeys.map(key => [key, reference[key]]))), 'ORDINARY_AND_RAW_REFERENCE');
  const base = reference.ifComparison;
  work.charge('retainedEligibilityDigestByteBlocks',
    Math.ceil(Buffer.byteLength(JSON.stringify(base)) / 64) +
    Math.ceil(Buffer.byteLength(JSON.stringify(observed.observations)) / 64));
  need(observed.strictModule === base.strictModule && equal(observed.observations, base.observations) &&
    equal(observed.unmodifiedShapes, base.unmodifiedShapes) &&
    equal(observed.moduleRisks, base.refusals.filter(row => row.code !== 'STRICT_ES_MODULE_REQUIRED')),
  'ORDINARY_AND_BASE_ELIGIBILITY');
  fact.ifComparison = base;
  fact.retainedV3 = { evidence: material.evidence, proof: reference.orderedAndComparison,
    retainedV2: reference.retainedV2, referencePreparation: reference.referencePreparation };
  fact.ordinaryExecution = { parseCalls, rawTraversalCalls: traversals, retainedV2AndV3DigestsNotRecomputed: true };
  fact.ordinaryAndComparison = ordinaryAndDigest(ast, fact, observed, work); return fact;
}
export function compareOrdinaryPair(job, pre, post, preMap, postMap, rule = ordinaryAndBinding()) {
  const before = validateOrdinaryProof(pre, rule), after = validateOrdinaryProof(post, rule);
  const original = compareIfGrammarPair(job, pre, post, preMap, postMap, rule.baseRule);
  const equalDigest = before.applicable && after.applicable && before.digest === after.digest;
  const tablesEqual = ['id', 'imports', 'locals', 'explicit', 'stars', 'references'].every(k => equal(pre[k], post[k]));
  const mapEqual = preMap.sources.every(row => postMap.sources.some(other => equal(row, other)));
  const accepted = Boolean(equalDigest && tablesEqual && mapEqual && !pre.findings.length && !post.findings.length);
  return { ...original, accepted, ordinaryAndDecision: { rule, accepted, equalDigest, tablesEqual, mapEqual,
    mode: accepted ? 'ORDINARY_AND_WHOLE_DIGEST_EQUALITY' : 'REFUSED',
    preDigest: before.digest, postDigest: after.digest, changedSpines: [before.transformationCount, after.transformationCount],
    originalDecisionsRetained: true, staticProofComplete: false, compileAccepted: false } };
}
function validateOrdinaryPair(facts, rule) {
  need(facts.rawControl && facts.comparisonDecision && facts.ordinaryAndDecision, 'ORDINARY_AND_PAIR_REQUIRED');
  const expected = compareOrdinaryPair({ id: facts.id, kind: facts.kind, original: { file: facts.originalIdentity },
    code: { file: facts.actualPreCode }, after: { output: { file: facts.actualPostCode } } },
  facts.pre, facts.post, facts.maps.pre, facts.maps.post, rule);
  need(equal(facts, expected), 'ORDINARY_AND_PAIR_SUBSTITUTION');
}
function ordinaryContext(output, manifest, verified, envelope) {
  const actual = json(join(output, 'build-inputs.private.json'));
  need(equal(actual.ordinaryAndRule, ordinaryAndBinding()) && equal(actual.ordinaryAndRule, manifest.ordinaryAndRule) &&
    !manifest.orderedAndRule && !manifest.orderedReferenceProtocol && !manifest.v3StreamView &&
    !manifest.astPaged && equal(manifest.comparisonRule, manifest.ordinaryAndRule.baseRule),
  'ORDINARY_AND_MODE_REQUIRED');
  if (!verified) return { binding: binding(output, manifest), ordinaryAndRule: manifest.ordinaryAndRule };
  return { ...extractionContext(output, manifest, verified, envelope), ordinaryAndRule: manifest.ordinaryAndRule };
}
function ordinaryPhaseOrder(phase, sequence, index) {
  const phases = ['verify', 'reuse', `reference-${String(index).padStart(5, '0')}`,
    ...largeSides.map(side => `large-${String(index).padStart(5, '0')}-${side}`)];
  need(phases[sequence] === phase, 'ORDINARY_AND_PHASE_ORDER');
  return phases[sequence + 1] ?? null;
}
export function authenticateOrdinaryReference(envelope, collect = () => {}, spec = V3_STREAM_REFERENCE,
  work = canonicalWork()) {
  need(envelope.index === spec.index && envelope.sha256 === hash(JSON.stringify(envelope.data)), 'ORDINARY_REFERENCE_JOB');
  const inputs = new Map(), compact = new Map();
  function keep(expected, essential = false) {
    let actual = inputs.get(expected.file);
    if (actual) need(actual.sha256 === expected.sha256, 'ORDINARY_REFERENCE_CONFLICT');
    else {
      actual = assertPin(expected); inputs.set(actual.file, actual); collect(actual);
      work.charge('referenceInputDigestByteBlocks', Math.ceil(actual.bytes / 64));
    }
    if (essential) compact.set(actual.file, actual); return actual;
  }
  for (const [name, sha256] of Object.entries(spec.pins)) keep({ file: join(spec.root, name), sha256 });
  const oldManifest = json(join(spec.root, 'build-inputs.private.json'));
  const oldBinding = { builder: spec.pins['executor.private.mjs'], manifest: spec.pins['build-inputs.private.json'] };
  const terminal = json(join(spec.root, 'phase-terminal.private.json'));
  const chain = phaseChainWithBasis(spec.root, oldBinding, terminal.tip, true);
  const finalized = json(join(spec.root, 'audit-final.private.json'));
  need(equal(oldManifest.orderedReferenceProtocol, orderedReferenceProtocolBinding()) &&
    equal(oldManifest.orderedAndRule, orderedAndRuleBinding()) &&
    chain.entries.length === 8 && chain.summary.terminalPhase === `large-${String(spec.index).padStart(5, '0')}-pair` &&
    chain.summary.terminalFailure?.code === 'DIAGNOSTIC_FACTS_REFUSED' &&
    equal(finalized.phaseHistory.chain, chain.summary) && equal(inspectPhaseHistory(spec.root, oldManifest).chain, chain.summary) &&
    finalized.inputStability.stable && finalized.allOwnedUnitsProcessesExited &&
    finalized.staticProofComplete === false && finalized.compileAccepted === false, 'ORDINARY_REFERENCE_HISTORY');
  keep(finalized.cleanup);
  const seals = new Map(oldManifest.files.map(row => [row.file, row.sha256]));
  for (const entry of chain.entries) {
    keep(entry.pin); keep(entry.start);
    const tools = json(entry.pin.file).loadedToolFiles?.manifest;
    if (tools) {
      keep(tools);
      for (const row of json(tools.file)) {
        need(seals.get(row.file) === row.sha256, 'ORDINARY_REFERENCE_TOOL'); keep(row);
      }
    }
  }
  const verified = json(join(spec.root, 'checkpoints/verified.json')).data;
  const batch = Math.floor(spec.index / verified.jobIndex.batchSize);
  keep(verified.jobIndex.shards[batch], true);
  const originalJob = readBatch(spec.root, verified.jobIndex, batch).find(row => row.index === spec.index);
  need(equal(originalJob, envelope), 'ORDINARY_REFERENCE_JOB');
  const preparationPin = keep(pin(join(spec.root, 'checkpoints', `reference-${String(spec.index).padStart(5, '0')}.json`)));
  const preparation = json(preparationPin.file).data;
  need(equal(preparation.producer, { phase: chain.entries[2].phase, sequence: 2, start: chain.entries[2].start }) &&
    equal(json(chain.entries[2].pin.file).result, preparationPin), 'ORDINARY_REFERENCE_PREPARATION');
  keep(preparation.fullBasis);
  for (const row of preparation.heavyReferencePins) keep(row);
  const module = json(join(spec.root, 'module-facts', String(spec.index).padStart(5, '0') + '.json'));
  validateOrderedAndPair(module.facts, oldManifest.orderedAndRule);
  need(module.facts.accepted === false && module.facts.orderedAndDecision.mode === 'REFUSED' &&
    module.factsSha256 === hash(JSON.stringify(module.facts)), 'ORDINARY_REFERENCE_REFUSAL');
  const stages = [], sides = {};
  for (const [i, side] of largeSides.entries()) {
    const entry = chain.entries[i + 3], phase = `large-${String(spec.index).padStart(5, '0')}-${side}`;
    const saved = keep(pin(join(spec.root, 'checkpoints', phase + '.json')), side === 'pre' || side === 'post');
    const wrapper = json(saved.file), data = wrapper.data;
    need(entry.phase === phase && equal(json(entry.pin.file).result, saved) &&
      equal(data.producer, { phase, sequence: i + 3, start: entry.start }) &&
      equal(wrapper.binding, oldBinding) && data.context.jobSha256 === envelope.sha256 &&
      equal(data.previous, stages) && data.payloadSha256 === hash(JSON.stringify(data.payload)),
    'ORDINARY_REFERENCE_PRODUCER');
    stages.push(saved);
    if (side === 'pre' || side === 'post') {
      need(equal(module.facts[side], data.payload) &&
        equal(data.payload.ifComparison, preparation.sides[side].material.fact.ifComparison) &&
        data.payload.orderedAndComparison.digest === spec.hashes[side], 'ORDINARY_REFERENCE_SIDE');
      const code = side === 'pre' ? envelope.data.code : envelope.data.after.output;
      sides[side] = { fact: data.payload, code, evidence: { originalSide: saved, producer: entry.pin,
        start: entry.start, proofSha256: data.payload.orderedAndComparison.proofSha256 } };
    } else need(equal(data.payload, side === 'pair' ? module.facts :
      module.facts.maps[side === 'pre-map' ? 'pre' : 'post']), 'ORDINARY_REFERENCE_PAYLOAD');
  }
  need(equal(module.inputs, stages) && module.provenance.staged, 'ORDINARY_REFERENCE_MODULE');
  for (const row of [envelope.data.original, envelope.data.code, envelope.data.map,
    envelope.data.after.output, envelope.data.after.map].filter(Boolean)) keep(row, true);
  for (const side of ['pre', 'post']) {
    keep(sides[side].evidence.producer, true); keep(sides[side].evidence.start, true);
    const tools = json(sides[side].evidence.producer.file).loadedToolFiles.manifest; keep(tools, true);
  }
  work.charge('referenceReceiptDigestReservedByteBlocks', LIMITS.facts / 64);
  return { rule: ordinaryAndBinding(), jobIndex: envelope.index, jobSha256: envelope.sha256,
    sides, originalDecision: module.facts.orderedAndDecision, inputs: [...inputs.values()], compactInputs: [...compact.values()],
    oldHistory: chain.summary, work: { used: work.used, limit: work.max, categories: { ...work.categories } } };
}
export function prepareOrdinaryReference(output, manifest, verified, index, spec = V3_STREAM_REFERENCE,
  maximum = CANONICAL_PAGES.work) {
  const phase = `reference-${String(index).padStart(5, '0')}`, work = partitionComparisonWork(phase, maximum);
  try {
    const envelope = readBatch(output, verified.jobIndex, Math.floor(index / verified.jobIndex.batchSize)).find(r => r.index === index);
    const context = ordinaryContext(output, manifest, verified, envelope), witness = comparisonWitness(output, manifest, false);
    need(witness.phase === phase && witness.sequence === 2, 'ORDINARY_REFERENCE_ACTIVE_START');
    const verifyEntry = witness.entries[0], verifiedPin = pin(join(output, 'checkpoints/verified.json'));
    need(verifyEntry?.phase === 'verify' && verifyEntry.ok &&
      equal(json(verifyEntry.pin.file).result, verifiedPin), 'ORDINARY_CURRENT_VERIFY_RESULT');
    const supplement = join(output, 'ordinary-reference-inputs.private.jsonl');
    write(supplement, '');
    const seen = new Map();
    const data = authenticateOrdinaryReference(envelope, row => {
      const previous = seen.get(row.file);
      need(!previous || previous.sha256 === row.sha256, 'ORDINARY_REFERENCE_LEDGER');
      if (!previous) {
        seen.set(row.file, row);
        const text = JSON.stringify(row) + '\n';
        if (outputBudget) {
          need(outputBudget.root === output, 'WRITE_OUTSIDE_EXCLUSIVE_OUTPUT');
          reserveRegularOutput(outputBudget, supplement, Buffer.byteLength(text));
          fs.appendFileSync(join(output, 'output-usage.private.jsonl'),
            JSON.stringify({ file: relative(output, supplement), bytes: Buffer.byteLength(text) }) + '\n', { mode: 0o600 });
        }
        fs.appendFileSync(supplement, text, { mode: 0o600 });
        need(seen.size <= LIMITS.records && fs.statSync(supplement).size <= LIMITS.ledger, 'ORDINARY_REFERENCE_LEDGER_BOUND');
      }
    }, spec, work);
    data.context = context; data.producer = { phase, sequence: 2, start: witness.start };
    data.referenceLedger = { pin: pin(supplement, LIMITS.ledger), records: data.inputs.length };
    const result = checkpoint(output, manifest, phase, data, data.compactInputs, LIMITS.facts);
    return { receipt: result, next: `large-${String(index).padStart(5, '0')}-pre` };
  } catch (error) { retainPartitionFailure(output, phase, error, work); throw error; }
}
function readOrdinaryReference(output, manifest, verified, envelope, work, full = false) {
  const phase = `reference-${String(envelope.index).padStart(5, '0')}`;
  const saved = readCheckpoint(output, manifest, phase, LIMITS.facts);
  anchoredComparisonProducer(output, manifest, phase, saved.data.producer, saved.pin);
  const row = saved.data, wrapper = json(saved.pin.file);
  work.charge('referenceReceiptDigestByteBlocks', Math.ceil(saved.pin.bytes / 64));
  work.charge('compactInputDigestByteBlocks', wrapper.inputs.reduce((sum, p) => sum + Math.ceil(p.bytes / 64), 0));
  need(equal(row.context, ordinaryContext(output, manifest, verified, envelope)) &&
    equal(row.rule, manifest.ordinaryAndRule) && row.jobSha256 === envelope.sha256, 'ORDINARY_REFERENCE_BINDING');
  if (full) for (const input of row.inputs) {
    assertPin(input); work.charge('fullReferenceDigestByteBlocks', Math.ceil(input.bytes / 64));
  }
  return saved;
}
export function ordinaryStage(output, manifest, verified, index, side, t, maximum = CANONICAL_PAGES.work) {
  const phase = `large-${String(index).padStart(5, '0')}-${side}`, work = partitionComparisonWork(phase, maximum);
  try {
    need(largeSides.includes(side) && !fs.existsSync(join(output, 'checkpoints', phase + '.json')), 'ORDINARY_DUPLICATE_STAGE');
    const batch = Math.floor(index / verified.jobIndex.batchSize);
    const envelope = readBatch(output, verified.jobIndex, batch).find(r => r.index === index);
    const context = ordinaryContext(output, manifest, verified, envelope), witness = comparisonWitness(output, manifest, false);
    need(witness.phase === phase, 'ORDINARY_ACTIVE_START');
    const reference = readOrdinaryReference(output, manifest, verified, envelope, work);
    const completed = [], data = {};
    for (const prior of largeSides.slice(0, largeSides.indexOf(side))) {
      const previousPhase = `large-${String(index).padStart(5, '0')}-${prior}`;
      const saved = readCheckpoint(output, manifest, previousPhase, LIMITS.facts);
      need(equal(saved.data.context, context) && saved.data.side === prior &&
        equal(saved.data.previous, completed.map(r => r.pin)) &&
        saved.data.payloadSha256 === hash(JSON.stringify(saved.data.payload)), 'ORDINARY_PRIOR_STAGE');
      anchoredComparisonProducer(output, manifest, previousPhase, saved.data.producer, saved.pin);
      work.charge('stageMetadataDigestByteBlocks', Math.ceil(saved.pin.bytes / 64));
      completed.push(saved); data[prior] = saved.data.payload;
    }
    const { mapping, known, outputs } = extractionInputs(output, verified); assertJobPins(envelope.data);
    let payload;
    if (side === 'pre' || side === 'post') {
      payload = extractOrdinarySide(t, envelope.data, side, mapping, outputs, providers(verified.providers),
        reference.data.sides[side], work);
      payload.ordinaryPreparation = { receipt: reference.pin, producer: reference.data.producer,
        materialSha256: hash(JSON.stringify(reference.data.sides[side])), side };
    } else if (side === 'pre-map') payload = verifyMap(t, envelope.data.code, envelope.data.map, known, data.pre.locations);
    else if (side === 'post-map') payload = verifyMap(t, envelope.data.after.output, envelope.data.after.map, known, data.post.locations);
    else payload = compareOrdinaryPair(envelope.data, data.pre, data.post, data['pre-map'], data['post-map']);
    const publish = () => checkpoint(output, manifest, phase, { context, side, previous: completed.map(r => r.pin),
      producer: { phase, sequence: witness.sequence, start: witness.start },
      payloadSha256: hash(JSON.stringify(payload)), payload,
      work: { used: work.used, limit: work.max, categories: { ...work.categories } } },
    [verified.jobIndex.shards[batch], reference.pin, ...completed.map(r => r.pin)], LIMITS.facts);
    let result;
    if (side === 'pair') storeOrdinaryFact(output, manifest, verified, envelope, payload,
      completed.map(r => r.pin), false, work, () => { result = publish(); return result; });
    else result = publish();
    return { receipt: result, facts: side === 'pair' ? payload : null };
  } catch (error) { retainPartitionFailure(output, phase, error, work); throw error; }
}
export function storeOrdinaryFact(output, manifest, verified, envelope, facts, inputs, reading = false,
  work = canonicalWork(), publish = null) {
  const context = ordinaryContext(output, manifest, verified, envelope);
  validateOrdinaryPair(facts, manifest.ordinaryAndRule);
  const reference = readOrdinaryReference(output, manifest, verified, envelope, work, true);
  for (const side of ['pre', 'post']) {
    const original = reference.data.sides[side], current = facts[side];
    need(equal(current.retainedV3, { evidence: original.evidence, proof: original.fact.orderedAndComparison,
      retainedV2: original.fact.retainedV2, referencePreparation: original.fact.referencePreparation }) &&
      equal(current.ifComparison, original.fact.ifComparison) && current.astHash === original.fact.astHash &&
      equal(current.ordinaryPreparation, { receipt: reference.pin, producer: reference.data.producer,
        materialSha256: hash(JSON.stringify(original)), side }), 'ORDINARY_REFERENCE_FACT_SUBSTITUTION');
  }
  work.charge('pairReceiptDigestReservedByteBlocks', LIMITS.facts / 64);
  if (publish) {
    need(!reading && comparisonWitness(output, manifest, false).phase.endsWith('-pair'), 'ORDINARY_PAIR_PUBLICATION');
    inputs = [...inputs, publish()];
  }
  const prior = [];
  for (const side of largeSides) {
    const phase = `large-${String(envelope.index).padStart(5, '0')}-${side}`;
    const expected = inputs[prior.length], saved = assertPin(expected, LIMITS.facts), row = json(saved.file).data;
    need(saved.file === join(output, 'checkpoints', phase + '.json') && equal(row.context, context) &&
      equal(row.previous, prior) && row.side === side, 'ORDINARY_PAIRED_STAGE');
    anchoredComparisonProducer(output, manifest, phase, row.producer, saved, side === 'pair' && !reading);
    const payload = side === 'pair' ? facts : side === 'pre' || side === 'post' ? facts[side] : facts.maps[side.slice(0, -4)];
    need(equal(row.payload, payload) && row.payloadSha256 === hash(JSON.stringify(payload)), 'ORDINARY_PAIRED_PAYLOAD');
    prior.push(saved);
  }
  need(equal(inputs, prior), 'ORDINARY_PAIRED_INPUTS');
  const row = { context, facts, factsSha256: hash(JSON.stringify(facts)), inputs, provenance: { ordinaryProtocol: true } };
  if (!reading) receipt(moduleFactPath(output, envelope.index), row, LIMITS.facts, 'COMPACT_FACT_BYTE_BOUND');
  return row;
}
export function readOrdinaryFact(output, manifest, verified, envelope) {
  ordinaryContext(output, manifest, verified, envelope);
  const actual = pin(moduleFactPath(output, envelope.index), LIMITS.facts), row = json(actual.file);
  if (envelope.index < manifest.diagnosticIndex && !row.facts.ordinaryAndDecision)
    return readModuleFact(output, manifest, verified, envelope);
  const expected = storeOrdinaryFact(output, manifest, verified, envelope, row.facts, row.inputs, true);
  need(equal(expected, row), 'ORDINARY_STORED_FACT'); return { facts: row.facts, pin: actual };
}
export async function executeOrdinaryAttempt(output, manifest, phase, attempt, verified, t,
  { verify = verifyRetained, reuse = reuseVerifiedPrefix, reference = prepareOrdinaryReference,
    stage = ordinaryStage, deadline = Date.now() + LIMITS.phaseMs, observe = () => {} } = {}) {
  ordinaryContext(output, manifest, verified, verified ?
    readBatch(output, verified.jobIndex, Math.floor(manifest.diagnosticIndex / verified.jobIndex.batchSize))
      .find(r => r.index === manifest.diagnosticIndex) :
    { index: manifest.diagnosticIndex, data: {}, sha256: hash('{}') });
  const nextPhase = ordinaryPhaseOrder(phase, attempt.sequence, manifest.diagnosticIndex);
  attempt = normalizePhaseAttempt(output, manifest, phase, attempt);
  const start = beginPhaseAttempt(output, manifest, phase, attempt), previous = activeComparisonPhase;
  const report = { phase, startedAt: new Date().toISOString(), ok: false, exitCode: 1, diagnostic: true };
  let next = null, actual = null;
  try {
    activeComparisonPhase = createComparisonWitness(output, manifest, phase, attempt, start);
    need(Date.now() < deadline, 'AUDIT_DEADLINE'); observe({ event: 'start' });
    if (phase === 'verify') {
      await verify(output, manifest, await helpers());
      report.result = pin(join(output, 'checkpoints/verified.json'));
    }
    else if (phase === 'reuse') {
      await reuse(output, manifest, verified, t); report.result = pin(join(output, 'checkpoints/reuse-prefix.json'));
    } else if (phase.startsWith('reference-')) {
      report.result = reference(output, manifest, verified, manifest.diagnosticIndex).receipt;
    } else {
      const side = phase.slice(12), result = stage(output, manifest, verified, manifest.diagnosticIndex, side, t);
      report.result = result.receipt;
      if (side === 'pair' && !result.facts.accepted) fail('DIAGNOSTIC_FACTS_REFUSED');
    }
    report.loadedToolFiles = t ? recordToolSet(output, t) : null;
    need(Date.now() < deadline, 'AUDIT_DEADLINE'); report.ok = true; report.exitCode = 0; next = nextPhase;
  } catch (error) {
    report.failure = { code: error.code ?? 'ORDINARY_PHASE_FAILURE', message: error.message, stack: error.stack,
      ...(error.workFailure ? { workFailure: error.workFailure } : {}),
      ...(error.diagnosticRecordingFailure ? { diagnosticRecordingFailure: error.diagnosticRecordingFailure } : {}) };
  } finally { activeComparisonPhase = previous; }
  if (!report.ok || next === null) {
    try { receipt(join(output, 'compile-result.private.json'), { status: report.ok ? 'STATIC_EXPORT_AUDIT_ONLY' : 'STATIC_EXPORT_AUDIT_FAILED',
      diagnostic: true, staticProofComplete: false, compileAccepted: false, providerAcceptance: false,
      browserAcceptance: false, adopted: false, failure: report.failure ?? null, result: report.result ?? null }); }
    catch (error) { (report.recordingFailures ??= []).push({ code: error.code, message: error.message });
      report.ok = false; report.exitCode = 1; next = null; }
  }
  report.finishedAt = new Date().toISOString();
  try { report.image = observe({ event: 'finish', ok: report.ok }); }
  catch (error) { report.failure ??= { code: error.code, message: error.message }; report.ok = false; report.exitCode = 1; next = null; }
  actual = recordPhaseAttempt(output, manifest, phase, { ...attempt, start }, report, report.ok ? next : null);
  return { report, receipt: actual, next: report.ok ? next : null, exitCode: report.exitCode };
}
export function ordinaryGuardInputs(output, manifest, verified, attempt) {
  const file = join(output, 'ordinary-reference-inputs.private.jsonl');
  if (!fs.existsSync(file)) return [];
  const phase = `reference-${String(manifest.diagnosticIndex).padStart(5, '0')}`;
  const saved = readCheckpoint(output, manifest, phase, LIMITS.facts);
  const chain = phaseChainWithBasis(output, binding(output, manifest), attempt.previous, false);
  const entries = chain.entries.filter(entry => entry.phase === phase);
  need(entries.length === 1 && entries[0].sequence === 2 &&
    equal(json(entries[0].pin.file).result, saved.pin) &&
    equal(saved.data.producer, { phase, sequence: 2, start: entries[0].start }) &&
    equal(saved.data.rule, manifest.ordinaryAndRule), 'ORDINARY_GUARD_REFERENCE_PRODUCER');
  const actual = assertPin(saved.data.referenceLedger.pin, LIMITS.ledger);
  need(actual.file === file, 'ORDINARY_REFERENCE_LEDGER');
  const inputs = read(file).trim().split('\n').filter(Boolean).map(JSON.parse);
  need(equal(inputs, saved.data.inputs) && inputs.length === saved.data.referenceLedger.records,
    'ORDINARY_REFERENCE_LEDGER');
  return inputs;
}
export async function ordinaryPhaseMain(output, phase, attempt) {
  const h = await helpers(), manifest = loadManifest(output), current = image(h.support);
  setOutputBudget(output);
  need(process.execArgv.includes('--max-old-space-size=256'), 'MAIN_HEAP_CONTRACT');
  const deadline = json(join(output, 'deadline.private.json')).deadlineAt;
  need(Date.now() < deadline, 'AUDIT_DEADLINE'); isolated(manifest, h.support); denyAuditChildren();
  let verified = null, t = null;
  if (phase !== 'verify') {
    verified = readCheckpoint(output, manifest, 'verified').data;
    const extra = ordinaryGuardInputs(output, manifest, verified, attempt);
    installAuditGuards(manifest, [...readVerifiedPins(output, verified).values(), ...extra]);
    if (phase === 'reuse' || /^large-\d{5}-(?:pre|post|pre-map|post-map)$/.test(phase)) t = toolset(manifest);
  }
  const result = await executeOrdinaryAttempt(output, manifest, phase, attempt, verified, t,
    { deadline, observe: detail => progress(output, h.support, phase, detail) });
  if (result.report.image) need(current.startTicks === result.report.image.startTicks, 'MAIN_IDENTITY_DRIFT');
  process.exitCode = result.exitCode;
  if (result.next) execPhase(output, manifest, result.next, { sequence: attempt.sequence + 1, previous: result.receipt });
}
export function ordinaryInputStability(output, manifest, verified) {
  const primary = finalizeAuditInputs(output, verified);
  const name = `reference-${String(manifest.diagnosticIndex).padStart(5, '0')}`;
  const file = join(output, 'checkpoints', name + '.json');
  const ledgerFile = join(output, 'ordinary-reference-inputs.private.jsonl');
  const ledgerPin = fs.existsSync(ledgerFile) ? pin(ledgerFile, LIMITS.ledger) : null;
  const pins = ledgerPin ? read(ledgerFile).trim().split('\n').filter(Boolean).map(JSON.parse) : [];
  const seen = new Set();
  need(pins.length <= LIMITS.records, 'ORDINARY_REFERENCE_LEDGER_BOUND');
  for (const input of pins) {
    need(!seen.has(input.file), 'ORDINARY_REFERENCE_LEDGER'); seen.add(input.file); assertPin(input);
  }
  if (!fs.existsSync(file)) return { primary,
    reference: { stable: true, records: pins.length, complete: false, ledger: ledgerPin } };
  const saved = readCheckpoint(output, manifest, name, LIMITS.facts), row = saved.data;
  const envelope = readBatch(output, verified.jobIndex, Math.floor(manifest.diagnosticIndex / verified.jobIndex.batchSize))
    .find(r => r.index === manifest.diagnosticIndex);
  ordinaryContext(output, manifest, verified, envelope);
  anchoredComparisonProducer(output, manifest, name, row.producer, saved.pin);
  assertPin(row.referenceLedger.pin, LIMITS.ledger);
  need(equal(pins, row.inputs) && pins.length === row.referenceLedger.records, 'ORDINARY_REFERENCE_LEDGER');
  return { primary, reference: { stable: true, complete: true, records: pins.length, ledger: row.referenceLedger.pin } };
}
export async function finalizeOrdinary(output) {
  const manifest = loadManifest(output);
  need(equal(manifest.ordinaryAndRule, ordinaryAndBinding()), 'ORDINARY_AND_MODE_REQUIRED');
  let stage = 'generic-finalization', genericFinalizationCompleted = false, genericStatus = null;
  try {
    const cleanup = await finalize(output);
    genericFinalizationCompleted = true; genericStatus = cleanup.status;
    stage = 'verified-checkpoint-read';
    const verified = fs.existsSync(join(output, 'checkpoints/verified.json')) ?
      readCheckpoint(output, manifest, 'verified').data : null;
    stage = verified ? 'supplemental-input-validation' : 'partial-main-ledger-rehash';
    const inputs = verified ? ordinaryInputStability(output, manifest, verified) :
      { primary: { stability: rehashLedger(output) }, reference: { stable: true, complete: false, records: 0 } };
    stage = 'ordinary-success-receipt';
    const result = { cleanup: pin(join(output, 'audit-final.private.json')), inputs,
      originalCleanupStatus: cleanup.status, diagnostic: true, staticProofComplete: false, compileAccepted: false };
    receipt(join(output, 'ordinary-final.private.json'), result, LIMITS.facts, 'ORDINARY_FINAL_BYTE_BOUND'); return result;
  } catch (error) {
    const genericEvidence = [], recordingFailures = [];
    for (const name of ['final.private.json', 'audit-final.private.json', 'audit-final-failure.private.json',
      'linked-controller-result.private.json']) {
      const file = join(output, name), evidence = { file, exists: false }; genericEvidence.push(evidence);
      try {
        evidence.exists = fs.existsSync(file);
        if (evidence.exists) {
          evidence.pin = pin(file);
          const data = json(file);
          evidence.status = data.status ?? data.compileStatus ?? null;
          evidence.failureCode = data.failure?.code ?? data.primaryFailure?.code ?? null;
        }
      } catch (recording) {
        recordingFailures.push({ operation: 'generic-evidence', file, code: recording.code, message: recording.message });
      }
    }
    try {
      receipt(join(output, 'ordinary-final-failure.private.json'), {
        stage, genericFinalizationCompleted, genericStatus, genericEvidence,
        failure: { code: error.code, message: error.message }, recordingFailures,
        diagnostic: true, staticProofComplete: false, compileAccepted: false },
      LIMITS.facts, 'ORDINARY_FINAL_FAILURE_BYTE_BOUND');
    } catch (recording) {
      recordingFailures.push({ operation: 'ordinary-failure-receipt', code: recording.code, message: recording.message });
    }
    if (recordingFailures.length) {
      try { Object.defineProperty(error, 'ordinaryFinalizationRecordingFailures',
        { value: recordingFailures, configurable: true, enumerable: true }); }
      catch {
        try { console.error(JSON.stringify({ stage, primaryFailurePreserved: true, recordingFailures })); } catch {}
      }
    }
    throw error;
  }
}
export function parseOrdinaryArguments(args = process.argv.slice(2)) {
  const flag = '--ordinary-and-comparison', count = args.filter(arg => arg === flag).length;
  need(count <= 1, 'ORDINARY_CLI_DUPLICATE');
  return { ...parseAuditArguments(args.filter(arg => arg !== flag)), ordinaryAndComparison: count === 1 };
}
export function validateOrdinaryOptions(output, options) {
  need(options.ordinaryAndComparison && options.reuseAudit === REUSE_R2.root &&
    options.diagnosticIndex === ORDINARY_AND_RULE.index &&
    output === join(workspace, '.artifacts/l02-materialized-export-audit-20261203-job84-comparison-r6') &&
    Object.keys(options).every(k => ['ordinaryAndComparison', 'reuseAudit', 'diagnosticIndex'].includes(k)),
  'EXACT_ORDINARY_AND_OUTPUT_TARGET');
}
export async function prepareOrdinary(output, input, options) {
  validateOrdinaryOptions(output, options);
  const h = await helpers(), previous = r5Manifest(input), directory = freshRoot(output);
  setOutputBudget(directory);
  try {
    const id = randomUUID().replaceAll('-', '');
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
      auditInput: input, reuseAudit: options.reuseAudit, diagnosticIndex: options.diagnosticIndex,
      ordinaryAndRule: ordinaryAndBinding(), comparisonRule: ifBlockRuleBinding(IF_LABEL_RULE.version),
      sources: [...previous.sources, ...fixed], builderSha256: pin(join(directory, 'executor.private.mjs')).sha256,
      compileUnit: `aibiz-l02-export-audit-${id}.service`, controllerUnit: `aibiz-l02-export-audit-controller-${id}.service`,
      launcherImage: image(h.support), outerNamespaces: Object.fromEntries(['net', 'mnt', 'pid']
        .map(name => [name, fs.readlinkSync(`/proc/self/ns/${name}`)])) };
    receipt(join(directory, 'build-inputs.private.json'), manifest);
    receipt(join(directory, 'deadline.private.json'), { deadlineAt: Date.now() + LIMITS.phaseMs });
    receipt(join(directory, 'preparation.private.json'), { status: 'STATIC_AUDIT_PREPARED_NOT_EXECUTED',
      compileAccepted: false, manifest: pin(join(directory, 'build-inputs.private.json')), copiedCandidateModules: 0 });
    return manifest;
  } catch (error) {
    receipt(join(directory, 'preparation-failure.private.json'), { failure: { code: error.code, message: error.message } }); throw error;
  }
}
async function launchOrdinary(output, input, options) {
  const manifest = await prepareOrdinary(output, input, options), args = controllerArguments(output, manifest);
  receipt(join(output, 'controller-command.private.json'), { executable: '/usr/bin/systemd-run', args });
  process.execve('/usr/bin/systemd-run', ['/usr/bin/systemd-run', ...args], {
    PATH: process.env.PATH, LANG: 'C.UTF-8', XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR ?? `/run/user/${process.getuid()}`,
    DBUS_SESSION_BUS_ADDRESS: process.env.DBUS_SESSION_BUS_ADDRESS ?? `unix:path=/run/user/${process.getuid()}/bus`,
  });
}

export const CONTINUATION_REFERENCE = Object.freeze({
  root: join(workspace, '.artifacts/l02-materialized-export-audit-20261203-job84-comparison-r6'),
  known: 85, modules: 1401, publicNames: 194,
  pins: {
    'executor.private.mjs': 'e4bb096d58480feb76a77bdf9fd035e4f6f76d9c48fc74ffb086196b7de6275b',
    'build-inputs.private.json': '69c6c645f47c69beae5b02d303eceb94896d55108b70891e4801452592a47960',
    'checkpoints/verified.json': 'ca0bbc62d2a6e81709e090d55b21bf7200b04ce79484cf8a67745ed18a7a3132',
    'checkpoints/reuse-prefix.json': '9929535d6cf2b97909db681b3ae80d11a2867236e124931d0dde1d82a739ea0d',
    'checkpoints/reference-00084.json': 'e59998419438c811aced82610c27596c828c27a471f4a18d55c18bd96109fcd0',
    'checkpoints/large-00084-pre.json': '9eb9a917e6dee0e1c47d48ea27541333776bd88505371a92b8a8afa4cf3336c0',
    'checkpoints/large-00084-post.json': '1ad461071e80c206fb62729953e109bf14f0905090ebdaaafdb16904509b8c36',
    'checkpoints/large-00084-pre-map.json': 'c7506bcfcac3c76215cf697d8f3b87e53bd6ced5ca3154d99a60d6e24ad3b6bb',
    'checkpoints/large-00084-post-map.json': 'd2eafa4e63ddd6ee21cd0e45f81d8db6b9a67aa7174d8403711a9c0c9c1ecf21',
    'checkpoints/large-00084-pair.json': '10707245b2256f8974090c38490f86a911f72447cd7d4780fe8bb580680a9064',
    'module-facts/00084.json': 'ddc9d6c07bbef0b0b1251b6c966c4e81c708315051ecbd6e61445768456bf75f',
    'final.private.json': '3aa4d9206d3a6d336b0e95c5e4a72927c7bfdb459ee37146c5695c7704e7836b',
    'audit-final.private.json': '0c660a98eb7b549123d62ba4f6b1d6eeb836ff24bc72d462601e6efbcce0317d',
    'ordinary-final.private.json': '2566cf0499eef4bda818ff3cb09ff433eea97f3b0400057c524ef910a26cbbfd',
  },
  copies: join(workspace, '.artifacts/l02-comparison-r6-verification-20261204-1de72cc6'),
});
export const CONTINUATION_PREDECESSOR = Object.freeze({
  root: join(workspace, '.artifacts/l02-materialized-export-audit-20261204-continuation-r5-segment-00001'),
  protocolSha256: '9e4caabec205d7464ed87651113ee3343d2f8b402cdef89d173e96d510ee22c0',
  facts: 120, batches: 15, nextBatch: 15, nextSegment: 2, segment: 1,
  parent: Object.freeze({
    root: join(workspace, '.artifacts/l02-materialized-export-audit-20261204-continuation-r2'),
    protocolSha256: 'd16e38bd80c87e668b64cc03911594d326f6085c1c0684e068324a0401a5680b',
    executorSha256: 'e38e47f296e10d9d2d5be990a9dfbbc8e28d11a7a6e953091dce360e84adb4d3',
  }),
  pins: Object.freeze({
    'executor.private.mjs': '01775574639ee8035369ff322e7a6987962bf20756cfcb2737138320b456061c',
    'build-inputs.private.json': 'dd3ad02271cceb55db1a4bdcd46e0577129d1f0c1656cf74f114d7c0de507921',
    'checkpoints/continuation-basis.json': '0c2a0bfffca2539d1078bcaecead79144fe43906694b1a699edfbb40dd91bdfd',
    'continuation-final.private.json': '7e65be517a561702798af171223d648969d01cb49227a3bbc21f1cbbdb752471',
    'segment-state.private.json': '8b17d29a2f6b155a6da27b76dfd4c3c93aa26060c58e06c8926d9c547c2c68ef',
    'audit-final.private.json': '477cf489060e2a3b4d6dd5107ba0308a8421fc5fe8461af20c749296c5279e55',
    'final.private.json': '7040efa0b16ea27094cc0321561df8873b3c8066df3593eabcdf52e4c674d91a',
    'phase-terminal.private.json': '3b1cb06a7753a4877cd45821fb49473660390dbbb7c5ba0cb4ed7c1ee9fb3238',
    'checkpoints/extract-00014.json': '14419f055f2ff608ec0aeba001246996343904cd74f7ecc8453a82020ae649c6',
  }),
});
export const CONTINUATION_IF94 = Object.freeze({
  index: 94, kind: 'module',
  id: join(workspace, 'ibiz-app-hub/node_modules/.pnpm/svg-pathdata@6.0.3/node_modules/svg-pathdata/lib/SVGPathData.module.js'),
  jobSha256: 'b599c6451e42e0ffc0635c621f1fc921e2e99ef36d38a0edb87f44089317da5c',
  pre: Object.freeze({ bytes: 19080, sha256: 'f9b4a47d1c8c767f8fe715238867c482eb71f7426a814798f45db6761a37812c' }),
  post: Object.freeze({
    file: join(workspace, '.artifacts/l02-shared-components-linked-candidate-20261203-r5/materialized/packages/709f4f5f86f2d434dc861198/lib/SVGPathData.module.js'),
    bytes: 27275, sha256: 'aaba8a5eb312c8a8dd942ba589b074616ecc2828f59d27525996586a37fdf4ed',
  }),
  map: Object.freeze({ bytes: 71666, sha256: 'a2a8db144c3b112b74b8822dd6815e596693119bfcfc35e8cfe5f591d41d6a9d' }),
  rawPre: '1d705cb14ba7aee29921fa7bea41817caa3dac5f232373640d57d537078f14bc',
  rawPost: '25362f3b508509a369dab6ab7867daf12e16f1a56f84fc0e581104d91abb6a07',
});
const continuationRoot = join(workspace, '.artifacts/l02-materialized-export-audit-20261204-continuation-r6');
let continuationPredecessorReader = null;
export function continuationBinding() {
  return { version: 'heterogeneous-static-continuation-v6', known84Rule: ordinaryAndBinding(),
    ifBlock94: continuationIf94Binding(),
    rawUnseen: true, batchSize: 8, validationGroupBytes: 32 * 1024 ** 2, work: 750000,
    implementationSha256: hash(JSON.stringify({ reference: CONTINUATION_REFERENCE, target: continuationRoot,
      predecessor: CONTINUATION_PREDECESSOR, if94: CONTINUATION_IF94,
      functions: [continuationBindingDescription, continuationMergePins, planContinuation, continuationRuntimeIdentity,
        validateContinuationRuntime, continuationRuntimePredecessor, continuationReconstruct, continuationReconstructChecked,
        continuationStateRecord, continuationResume, continuationResumeChecked, continuationSeal,
        continuationHistoricalHistory, continuationAdmission, continuationExpectedReference,
        continuationConstructionRecipe, continuationPreparationReference, continuationPreparationPrevious,
        continuationOwnReadPins, continuationPredecessorClosure,
        continuationGuardAuthority, continuationPredecessorGuards, loadContinuationPredecessor, continuationPredecessorResume,
        continuationPredecessorSummary, continuationReadPredecessorFact, continuationPredecessorGate,
        continuationIf94Binding, continuationIf94Scope, continuationIf94Pins, continuationIf94Budget, continuationIf94ValidationWork,
        continuationIf94Validate, continuationIf94Pair, continuationStoreCurrent,
        continuationBasis, continuationState, continuationFactKey, continuationRawCheck, continuationTools, continuationInputs,
        continuationJob, continuationContext, continuationStageEvidence,
        continuationReadFact, continuationReadFactChecked, continuationStoreRaw, continuationExtract, continuationLarge, continuationResolve,
        executeContinuationAttempt, continuationPhaseMain, continuationRehash, finalizeContinuation,
        continuationResumeBatchPins, prepareContinuation, launchContinuation,
        parseContinuationArguments, validateContinuationOptions].map(fn => fn.toString()) })) };
}
function continuationBindingDescription() {
  return 'Exact archived-v5 public resume with its exact-r2 chain; complete compact preparation roles; exact94 and raw-only unseen facts';
}
export function continuationIf94Binding() {
  return { mode: 'IF_BLOCK94', version: 'exact-svgpathdata94-if-block-v1',
    rule: ifBlockRuleBinding(IF_BLOCK_RULE.version), specSha256: hash(JSON.stringify(CONTINUATION_IF94)) };
}
function continuationIf94Scope(envelope, work = null) {
  const spec = CONTINUATION_IF94, job = envelope.data;
  if (work) work.charge('if94JobMetadataBlocks', Math.ceil(Buffer.byteLength(JSON.stringify(job)) / 64));
  const samePin = (row, file, expected) => row?.file === file && row.bytes === expected.bytes && row.sha256 === expected.sha256;
  need(envelope.index === spec.index && envelope.key === spec.id && job?.id === spec.id && job.kind === spec.kind &&
    envelope.sha256 === spec.jobSha256 && hash(JSON.stringify(job)) === spec.jobSha256 &&
    samePin(job.original, spec.id, spec.pre) && samePin(job.code, spec.id, spec.pre) && job.map === null &&
    equal(job.edges, []) && job.after?.index === spec.index && job.after.key === spec.id && job.after.kind === spec.kind &&
    samePin(job.after.original, spec.id, spec.pre) && samePin(job.after.output, spec.post.file, spec.post) &&
    samePin(job.after.map, spec.post.file + '.map', spec.map), 'CONTINUATION_IF94_EXACT_JOB');
  return job;
}
function continuationIf94Pins(job, work) {
  for (const row of [job.original, job.code, job.map, job.after.output, job.after.map].filter(Boolean))
    work.charge('if94PinnedInputDigestBlocks', Math.ceil(row.bytes / 64));
  assertJobPins(job);
}
function continuationIf94Budget(work) {
  const metrics = { work: 0, observerCallbacks: 0, eligibilityVisits: 0,
    valueVisits: 0, keyVisits: 0, largeScalarBlocks: 0, canonicalUpdates: 0 };
  let updatesCharged = 0;
  const finish = () => {
    work.charge('if94CanonicalUpdates', metrics.canonicalUpdates - updatesCharged);
    updatesCharged = metrics.canonicalUpdates;
  };
  return { metrics, finish, charge(key, amount = 1) {
    finish(); work.charge('if94-' + key, amount);
    metrics[key] += amount; metrics.work += amount;
    need(metrics.work <= IF_BLOCK_RULE.work, 'IF_COMPARISON_WORK_BOUND');
  } };
}
function continuationIf94ValidationWork(facts, work) {
  function visit(value, depth = 0) {
    work.charge('if94ValidationValueVisits'); need(depth <= AST_FORENSIC.depth, 'CONTINUATION_IF94_PROOF_DEPTH');
    if (Array.isArray(value)) { for (const child of value) visit(child, depth + 1); }
    else if (value && typeof value === 'object') for (const key of Object.keys(value)) {
      work.charge('if94ValidationKeyVisits'); visit(value[key], depth + 1);
    } else if (typeof value === 'string') work.charge('if94ValidationScalarBlocks', Math.ceil(Buffer.byteLength(value) / 64));
  }
  visit(facts);
  for (const side of ['pre', 'post']) {
    const proof = facts[side]?.ifComparison;
    if (!proof?.wrappers || !proof.observations) continue;
    const paths = proof.wrappers.reduce((sum, row) => sum + (row.actualPath?.length ?? 0), 0);
    work.charge('if94ValidatorPathBound', proof.wrappers.length * (proof.observations.length + paths + 8));
    work.charge('if94ProofHashBlocks', Math.ceil(Buffer.byteLength(JSON.stringify(proof)) / 64));
  }
}
function continuationIf94Validate(envelope, facts, work = canonicalWork()) {
  const job = continuationIf94Scope(envelope, work), spec = CONTINUATION_IF94, comparison = continuationIf94Binding();
  continuationIf94Pins(job, work);
  continuationIf94ValidationWork(facts, work);
  need(equal(facts.ifBlock94, comparison) && !facts.ordinaryAndDecision &&
    !facts.pre.ordinaryAndComparison && !facts.post.ordinaryAndComparison &&
    facts.id === job.id && facts.originalIdentity === job.original.file && facts.kind === job.kind &&
    facts.actualPreCode === job.code.file && facts.actualPostCode === job.after.output.file &&
    facts.pre.id === job.id && facts.post.id === job.id &&
    facts.pre.actualFile === job.code.file && facts.post.actualFile === job.after.output.file &&
    facts.pre.astHash === spec.rawPre && facts.post.astHash === spec.rawPost &&
    facts.pre.ifComparison?.applicable === true && facts.post.ifComparison?.applicable === true,
  'CONTINUATION_IF94_PROOF_REQUIRED');
  need(facts.maps?.pre?.present === false && equal(facts.maps.pre.sources, []) &&
    equal(facts.maps.pre.unmappedLocations, []) && equal(facts.maps.pre.locations, []) && facts.maps.post?.present === true &&
    equal(facts.maps.post.pin, job.after.map) && equal(facts.maps.post.code, job.after.output) &&
    equal(facts.maps.post.sources, [{ file: job.original.file, sha256: job.original.sha256 }]) &&
    equal(facts.maps.post.unmappedLocations, []) &&
    Number.isSafeInteger(facts.maps.post.segmentsValidated) && facts.maps.post.segmentsValidated > 0 &&
    facts.maps.post.segmentsValidated <= 500000 &&
    Array.isArray(facts.maps.post.locations) && Array.isArray(facts.post.locations) &&
    facts.maps.post.locations.length === facts.post.locations.length &&
    facts.maps.post.locations.every((row, index) => equal(row.generated, facts.post.locations[index]) &&
      row.file === job.original.file && row.contentsSha256 === job.original.sha256 &&
      Number.isSafeInteger(row.line) && row.line > 0 && Number.isSafeInteger(row.column) && row.column >= 0),
  'CONTINUATION_IF94_MAP_REQUIRED');
  for (const key of ['imports', 'locals', 'explicit', 'stars', 'references'])
    need(Array.isArray(facts.pre[key]) && equal(facts.pre[key], facts.post[key]), 'CONTINUATION_IF94_TABLE_DIFFERENCE');
  need(equal(facts.pre.imports, []) && equal(facts.pre.stars, []) && equal(facts.pre.references, []),
    'CONTINUATION_IF94_UNEXPECTED_EDGE');
  const expected = compareIfGrammarPair(job, facts.pre, facts.post, facts.maps.pre, facts.maps.post, comparison.rule);
  need(expected.accepted && expected.comparisonDecision.mode === 'GRAMMAR_DIGEST_EQUALITY' &&
    facts.accepted === true && equal(facts.rawControl, expected.rawControl) &&
    facts.rawControl.accepted === false && equal(facts.comparisonDecision, expected.comparisonDecision) &&
    equal(facts.rawControl.postFindings, [{ code: 'NON_SPECIFIER_AST_DIFFERENCE', detail: job.id }]),
  'CONTINUATION_IF94_DECISION');
  return facts;
}
function continuationIf94Pair(t, envelope, inputs, providerSet, work) {
  const job = continuationIf94Scope(envelope, work), original = t.babel, parse = original.parseSync;
  continuationIf94Pins(job, work);
  const sides = {};
  for (const side of ['pre', 'post']) {
    let ast = null, parseCalls = 0;
    const babel = { types: original.types, traverse: original.traverse,
      parseSync(...args) { need(++parseCalls === 1, 'IF_COMPARISON_SECOND_PARSE');
        ast = Reflect.apply(parse, original, args); return ast; } };
    const facts = extractSide({ ...t, babel }, job, side, inputs.mapping, inputs.outputs, providerSet);
    need(ast && parseCalls === 1, 'CONTINUATION_IF94_PARSE_REQUIRED');
    const budget = continuationIf94Budget(work);
    facts.ifComparison = ifBlockComparisonDigest(babel, ast, facts.astHash, facts.actualFile, null, budget,
      ifBlockRuleBinding(IF_BLOCK_RULE.version));
    budget.finish();
    work.charge('if94ProofCreationHashBlocks', Math.ceil(Buffer.byteLength(JSON.stringify(facts.ifComparison)) / 64));
    sides[side] = facts;
  }
  continuationIf94ValidationWork({ pre: sides.pre, post: sides.post }, work);
  const facts = compareIfGrammarPair(job, sides.pre, sides.post,
    verifyMap(t, job.code, job.map, inputs.known, sides.pre.locations),
    verifyMap(t, job.after.output, job.after.map, inputs.known, sides.post.locations),
    ifBlockRuleBinding(IF_BLOCK_RULE.version));
  facts.ifBlock94 = continuationIf94Binding();
  return facts;
}
function continuationMergePins(rows) {
  const pins = new Map();
  for (const row of rows) {
    const previous = pins.get(row.file);
    need(!previous || previous.bytes === row.bytes && previous.sha256 === row.sha256, 'CONTINUATION_PIN_CONFLICT');
    pins.set(row.file, row);
  }
  return pins;
}
function continuationOwnReadPins(output, manifest, history, final) {
  const generic = json(assertPin(final.cleanup).file);
  need(history.integrity && history.complete && history.successfulTerminal &&
    history.terminal?.file === join(output, 'phase-terminal.private.json') &&
    equal(history.terminal, final.history.terminal) && equal(history.terminal, generic.phaseHistory.terminal),
  'CONTINUATION_PREDECESSOR_TERMINAL');
  const terminal = assertPin(history.terminal, LIMITS.facts);
  const executor = assertPin({ file: join(output, 'executor.private.mjs'), sha256: manifest.builderSha256 });
  return [terminal, executor];
}
export function continuationPredecessorClosure() {
  const spec = CONTINUATION_PREDECESSOR, pins = new Map();
  const keep = expected => {
    const actual = assertPin(expected, expected.file.endsWith('.jsonl') ? LIMITS.ledger : LIMITS.manifest);
    const previous = pins.get(actual.file);
    need(!previous || equal(previous, actual), 'CONTINUATION_PIN_CONFLICT');
    pins.set(actual.file, actual); return actual;
  };
  for (const [name, sha256] of Object.entries(spec.pins)) keep({ file: join(spec.root, name), sha256 });
  const manifest = json(join(spec.root, 'build-inputs.private.json'));
  const final = json(join(spec.root, 'continuation-final.private.json'));
  need(final.state?.file === join(spec.root, 'segment-state.private.json') &&
    final.cleanup?.file === join(spec.root, 'audit-final.private.json') &&
    json(assertPin(final.cleanup).file).cleanup?.file === join(spec.root, 'final.private.json'),
  'CONTINUATION_PREDECESSOR_CERTIFICATE_PATH');
  const state = json(assertPin(final.state).file), history = inspectPhaseHistory(spec.root, manifest);
  need(manifest.output === spec.root && manifest.builderSha256 === spec.pins['executor.private.mjs'] &&
    manifest.continuation.implementationSha256 === spec.protocolSha256 &&
    equal(final.protocol, manifest.continuation) && equal(final.history, history) &&
    final.segmentComplete && final.nativeSuccess && final.inputs.stable && final.inputs.complete &&
    !final.staticProofComplete && !final.compileAccepted &&
    state.facts.length === spec.facts && state.batches.length === spec.batches &&
    state.nextBatch === spec.nextBatch && state.nextSegment === spec.nextSegment &&
    final.nextBatch === spec.nextBatch && equal(state.protocol, manifest.continuation) &&
    (spec.segment === undefined || state.segment === spec.segment) &&
    equal(state.result, final.terminalResult), 'CONTINUATION_EXACT_PREDECESSOR');
  continuationOwnReadPins(spec.root, manifest, history, final).forEach(keep);
  const basisPin = keep({ file: join(spec.root, 'checkpoints/continuation-basis.json'),
    sha256: spec.pins['checkpoints/continuation-basis.json'] });
  const basis = json(basisPin.file).data;
  if (spec.parent) need(basis.predecessor?.root === spec.parent.root &&
    basis.predecessor.protocolSha256 === spec.parent.protocolSha256 &&
    basis.predecessor.executorSha256 === spec.parent.executorSha256 &&
    basis.priorResume?.root === spec.parent.root, 'CONTINUATION_PREDECESSOR_PARENT');
  keep(basis.ledger);
  // These are already declared input descriptors, never a directory inventory.
  const inherited = read(basis.ledger.file).trim().split('\n').filter(Boolean).map(JSON.parse);
  need(inherited.length === final.inputs.records && inherited.length <= 50000, 'CONTINUATION_PREDECESSOR_LEDGER');
  for (const row of manifest.sources) keep(row);
  keep(assertPin(json(assertPin(final.cleanup).file).cleanup));
  for (const entry of phaseChainWithBasis(spec.root, binding(spec.root, manifest), history.chain.tip, false).entries) {
    keep(entry.pin); keep(entry.start);
    const report = json(entry.pin.file); keep(report.result);
    if (report.loadedToolFiles?.manifest) keep(report.loadedToolFiles.manifest);
  }
  for (const fact of state.facts) {
    keep(fact.receipt);
    if (fact.result?.sha256) { keep(fact.result); keep(fact.manifestPin); }
  }
  continuationResumeBatchPins(state.batches, basis.knownFacts, state.facts, [...basis.priorOutputs, spec.root]).forEach(keep);
  const merged = continuationMergePins([...inherited, ...pins.values()]);
  return { spec, manifest, final, state, history, basis, pins: [...merged.values()], ownPins: [...pins.values()] };
}
function continuationGuardAuthority(closure) {
  const authority = structuredClone({ manifest: { files: closure.manifest.files, sources: closure.manifest.sources,
    node: closure.manifest.node, guard: closure.manifest.guard, output: continuationRoot }, pins: closure.pins });
  const seen = new WeakSet(); let visits = 0;
  function freeze(value, depth = 0) {
    need(depth <= AST_FORENSIC.depth && ++visits <= CANONICAL_PAGES.work, 'CONTINUATION_GUARD_AUTHORITY_BOUND');
    if (value && typeof value === 'object' && !seen.has(value)) {
      seen.add(value);
      for (const child of Object.values(value)) freeze(child, depth + 1);
      Object.freeze(value);
    }
    return value;
  }
  return freeze(authority);
}
function continuationPredecessorGuards(closure, operation) {
  const saved = { read: fs.readFileSync, open: fs.openSync, extensions: { ...Module._extensions },
    children: Object.fromEntries(['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']
      .map(key => [key, childProcess[key]])) };
  const workers = createRequire(import.meta.url)('node:worker_threads'), worker = workers.Worker;
  try {
    const authority = continuationGuardAuthority(closure);
    installAuditGuards(authority.manifest, authority.pins);
    return operation();
  } finally {
    fs.readFileSync = saved.read; fs.openSync = saved.open;
    Object.assign(Module._extensions, saved.extensions); Object.assign(childProcess, saved.children);
    workers.Worker = worker; syncBuiltinESMExports();
  }
}
export async function loadContinuationPredecessor(closure = null) {
  // The public caller cannot select a version: all closure pins are fixed here.
  const actual = continuationPredecessorClosure();
  if (closure) need(equal(closure, actual), 'CONTINUATION_PREDECESSOR_SUBSTITUTION');
  if (!continuationPredecessorReader) {
    // Import under the installed guard so the archived module's native aliases
    // retain the exact external read authority, including its own two inputs.
    const saved = { read: fs.readFileSync, open: fs.openSync, extensions: { ...Module._extensions } };
    const authority = continuationGuardAuthority(actual);
    const inspect = auditReadInspector(authority.manifest, authority.pins);
    try {
      fs.readFileSync = (file, ...args) => { inspect(file); return nativeRead(file, ...args); };
      fs.openSync = (file, ...args) => { inspect(file); return nativeOpen(file, ...args); };
      syncBuiltinESMExports();
      const reader = await import(pathToFileURL(join(actual.spec.root, 'executor.private.mjs')).href +
        '?exact-continuation-predecessor=' + actual.spec.pins['executor.private.mjs']);
      need(equal(reader.continuationBinding(), actual.manifest.continuation), 'CONTINUATION_PREDECESSOR_VERSION');
      if (actual.spec.parent) {
        const parent = reader.CONTINUATION_PREDECESSOR;
        need(parent?.root === actual.spec.parent.root && parent.protocolSha256 === actual.spec.parent.protocolSha256 &&
          parent.pins?.['executor.private.mjs'] === actual.spec.parent.executorSha256 &&
          typeof reader.loadContinuationPredecessor === 'function', 'CONTINUATION_PREDECESSOR_PARENT');
        const closed = await reader.loadContinuationPredecessor();
        need(equal(closed.spec, parent), 'CONTINUATION_PREDECESSOR_PARENT');
      }
      continuationPredecessorReader = reader;
    } finally {
      fs.readFileSync = saved.read; fs.openSync = saved.open;
      Object.assign(Module._extensions, saved.extensions); syncBuiltinESMExports();
    }
  }
  return actual;
}
function continuationPredecessorResume(expected) {
  const closure = continuationPredecessorClosure();
  need(continuationPredecessorReader, 'CONTINUATION_PREDECESSOR_READER_REQUIRED');
  const admitted = continuationPredecessorGuards(closure, () =>
    continuationPredecessorReader.continuationResume(closure.spec.root, expected));
  need(equal(admitted.state, closure.state) && equal(admitted.final, closure.final) &&
    equal(admitted.history, closure.history), 'CONTINUATION_PREDECESSOR_SUBSTITUTION');
  return admitted;
}
function continuationPredecessorSummary(admitted) {
  return { root: CONTINUATION_PREDECESSOR.root, protocolSha256: CONTINUATION_PREDECESSOR.protocolSha256,
    executorSha256: CONTINUATION_PREDECESSOR.pins['executor.private.mjs'],
    final: admitted.finalPin, state: admitted.statePin, terminal: admitted.history.terminal,
    terminalResult: admitted.terminalResult, reconstructionSha256: admitted.reconstructionSha256,
    factsSha256: hash(JSON.stringify(admitted.state.facts)), batchesSha256: hash(JSON.stringify(admitted.state.batches)),
    inputs: admitted.final.inputs, nextBatch: admitted.state.nextBatch, nextSegment: admitted.state.nextSegment };
}
function continuationReadPredecessorFact(basis, envelope, descriptor) {
  const spec = CONTINUATION_PREDECESSOR;
  need(continuationPredecessorReader && basis.predecessor?.root === spec.root &&
    basis.predecessor.protocolSha256 === spec.protocolSha256 &&
    envelope.index >= 85 && envelope.index < spec.facts, 'CONTINUATION_PREDECESSOR_FACT');
  const closure = continuationPredecessorClosure();
  need(equal(descriptor, closure.state.facts[envelope.index]) &&
    [...closure.basis.priorOutputs, spec.root].includes(descriptor.output), 'CONTINUATION_PREDECESSOR_FACT');
  // The old public fact reader applies its own old protocol, builder, job,
  // producer and raw gates. Its returned fact is never resealed as current.
  return continuationPredecessorReader.continuationReadFact(spec.root, closure.manifest,
    { ...closure.basis, facts: closure.state.facts, batches: closure.state.batches }, envelope, descriptor);
}
function continuationPredecessorGate(basis, entries) {
  if (!basis.predecessor) return;
  const reuse = entries.find(row => row.phase === 'reuse');
  need(reuse?.ok && reuse.exitCode === 0, 'CONTINUATION_PREDECESSOR_ADMISSION_REQUIRED');
  const report = json(assertPin(reuse.pin).file), result = json(assertPin(report.result, LIMITS.facts).file);
  need(equal(result.data.predecessor, basis.predecessor) && equal(result.data.facts, basis.knownFacts),
    'CONTINUATION_PREDECESSOR_ADMISSION_REQUIRED');
}
function continuationRuntimeIdentity() {
  const stat = read('/proc/self/stat'), status = read('/proc/self/status');
  return { pid: process.pid, exe: fs.readlinkSync('/proc/self/exe'),
    startTicks: stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19],
    rssKiB: Number(status.match(/^VmRSS:\s+(\d+)/m)?.[1]),
    hwmKiB: Number(status.match(/^VmHWM:\s+(\d+)/m)?.[1]),
    namespaces: Object.fromEntries(['net', 'mnt', 'pid'].map(name => [name, fs.readlinkSync(`/proc/self/ns/${name}`)])) };
}
export function validateContinuationRuntime(manifest, expected, {
  identity = continuationRuntimeIdentity, check = assertPin, now = Date.now,
} = {}) {
  need(equal(expected, manifest.node) && expected.bytes > 0 && expected.bytes <= 256 * 1024 ** 2 &&
    isAbsolute(expected.file) && /^[a-f0-9]{64}$/.test(expected.sha256), 'CONTINUATION_RUNTIME_ROLE');
  const before = identity(), started = now();
  const valid = row => row.exe === expected.file && Number.isSafeInteger(row.pid) && row.pid > 0 &&
    /^\d+$/.test(row.startTicks) && row.rssKiB <= LIMITS.mainKiB && row.hwmKiB <= LIMITS.mainKiB &&
    ['net', 'mnt', 'pid'].every(name => typeof row.namespaces[name] === 'string' &&
      manifest.outerNamespaces?.[name] && row.namespaces[name] !== manifest.outerNamespaces[name]);
  need(valid(before), 'CONTINUATION_RUNTIME_IDENTITY');
  const actual = check(expected, 256 * 1024 ** 2), after = identity();
  need(equal(actual, expected) && valid(after) && before.pid === after.pid && before.exe === after.exe &&
    before.startTicks === after.startTicks && equal(before.namespaces, after.namespaces), 'CONTINUATION_RUNTIME_DRIFT');
  return { role: 'EXACT_BASELINE_NODE_WHOLE_SHA256', expected, actual, bytesHashed: actual.bytes,
    startedAtMs: started, elapsedMs: now() - started, before, after,
    counterScope: 'baseline runtime trust-root streaming hash; outside added comparison-work counter',
    wholeHash: true, stable: true };
}
function continuationRuntimePredecessor(output, manifest, basis, entries) {
  if (!basis.plan.runtime) return;
  const entry = entries.find(row => row.phase === 'reference-99999');
  need(entry?.ok && entry.exitCode === 0 && entry.sequence === 1, 'CONTINUATION_RUNTIME_PREDECESSOR');
  const report = json(assertPin(entry.pin).file), result = json(assertPin(report.result, LIMITS.facts).file);
  need(!report.failure && equal(result.binding, binding(output, manifest)) &&
    equal(result.data.producer, { phase: entry.phase, sequence: entry.sequence, start: entry.start }) &&
    result.data.runtime?.wholeHash && result.data.runtime.stable &&
    equal(result.data.runtime.actual, manifest.node) && equal(basis.plan.runtime, manifest.node),
  'CONTINUATION_RUNTIME_PREDECESSOR');
}
export function planContinuation(envelopes, known = 85, segment = 0, inputs = [], {
  startBatch = Math.floor(known / 8), maxBatches = 1, runtime = null,
} = {}) {
  need(envelopes.length > 0 && envelopes.length <= LIMITS.modules && known >= 0 && known < envelopes.length &&
    Number.isInteger(segment) && segment >= 0, 'CONTINUATION_PLAN_BOUND');
  const ids = new Set();
  for (const [index, row] of envelopes.entries()) {
    need(row.index === index && row.sha256 === hash(JSON.stringify(row.data)) && !ids.has(row.data.id),
      'CONTINUATION_JOB_SEQUENCE'); ids.add(row.data.id);
  }
  need(Number.isSafeInteger(startBatch) && startBatch >= Math.floor(known / 8) &&
    Number.isSafeInteger(maxBatches) && maxBatches > 0 &&
    startBatch + maxBatches <= Math.ceil(envelopes.length / 8), 'CONTINUATION_SEGMENT_BOUND');
  const endBatch = startBatch + maxBatches - 1;
  const expected = envelopes.slice(startBatch * 8, Math.min(envelopes.length, (endBatch + 1) * 8));
  const remaining = expected.filter(row => row.index >= known);
  const groups = [], inputFiles = new Set(); let group = [], bytes = 0, start = 0;
  const close = () => {
    groups.push({ start, count: group.length, bytes, sha256: hash(JSON.stringify(group)) });
    start += group.length; group = []; bytes = 0;
  };
  const assets = [];
  for (const input of inputs) {
    need(isAbsolute(input.file) && !inputFiles.has(input.file) && Number.isSafeInteger(input.bytes) && input.bytes >= 0 &&
      /^[a-f0-9]{64}$/.test(input.sha256), 'CONTINUATION_INPUT_SCHEMA');
    inputFiles.add(input.file);
    if (runtime && input.file === runtime.file) {
      need(equal(input, runtime) && runtime.bytes <= 256 * 1024 ** 2, 'CONTINUATION_RUNTIME_ROLE');
      continue;
    }
    assets.push(input);
    need(input.bytes <= 32 * 1024 ** 2, 'CONTINUATION_VALIDATION_INPUT_BOUND');
    if (group.length && bytes + input.bytes > 32 * 1024 ** 2) close();
    group.push(input); bytes += input.bytes;
  }
  if (group.length) close();
  need(!runtime || inputFiles.has(runtime.file), 'CONTINUATION_RUNTIME_MISSING');
  need(groups.length < 99999, 'CONTINUATION_VALIDATION_GROUP_BOUND');
  const large = remaining.filter(row => extractionRoute(row.data).large);
  const actions = [];
  for (let batch = startBatch; batch <= endBatch; batch++) {
    for (const row of large.filter(row => Math.floor(row.index / 8) === batch))
      actions.push(...largeSides.map(side => ({ phase: `large-${String(row.index).padStart(5, '0')}-${side}`,
        index: row.index, side })));
    actions.push({ phase: `extract-${String(batch).padStart(5, '0')}`, batch });
  }
  const finalSegment = endBatch === Math.ceil(envelopes.length / 8) - 1;
  if (finalSegment) actions.push({ phase: 'resolve' });
  const payloadWorstCaseBytes = (large.length * 6 + remaining.length - large.length) * LIMITS.facts;
  const terminalReserveBytes = 2 * 1024 ** 2;
  const ledgerBytes = inputs.reduce((sum, row) => sum + Buffer.byteLength(JSON.stringify(row)) + 1, 0);
  need(ledgerBytes <= LIMITS.ledger, 'CONTINUATION_LEDGER_BOUND');
  need(payloadWorstCaseBytes + ledgerBytes + terminalReserveBytes < LIMITS.output, 'CONTINUATION_RANGE_OUTPUT_BOUND');
  need(actions.length + groups.length + 3 <= LIMITS.records, 'CONTINUATION_PHASE_BOUND');
  return { schema: 'static-continuation-plan-v2', jobs: envelopes.length, known,
    unprocessed: envelopes.length - known, segment, batch: startBatch, startBatch, endBatch, maxBatches,
    nextBatch: finalSegment ? null : endBatch + 1, runtime, assets: assets.length,
    expectedIndices: expected.map(row => row.index),
    newIndices: remaining.map(row => row.index), groups, actions, finalSegment,
    nextSegment: finalSegment ? null : segment + 1,
    phases: ['verify', ...(runtime ? ['reference-99999'] : []),
      ...groups.map((_, i) => `reference-${String(i).padStart(5, '0')}`), 'reuse', ...actions.map(row => row.phase)],
    large: large.map(row => ({ index: row.index, id: row.data.id, sizes: extractionRoute(row.data).sizes })),
    outputAdmission: { perRunBytes: LIMITS.output, maximumNewFacts: remaining.length,
      maximumStagePayloadBytes: large.length * 5 * LIMITS.facts,
      payloadWorstCaseBytes, terminalReserveBytes, deadlineMs: LIMITS.phaseMs,
      ledgerBytes,
      estimateIsNotActualFit: true }, staticProofComplete: false };
}
export function continuationSeal(spec = CONTINUATION_REFERENCE) {
  const retained = new Map(), add = expected => {
    const old = retained.get(expected.file);
    if (old) { need(old.sha256 === expected.sha256, 'CONTINUATION_PIN_CONFLICT'); return old; }
    const actual = pin(expected.file, expected.file.endsWith('.jsonl') ? LIMITS.ledger : LIMITS.manifest);
    need(actual.sha256 === expected.sha256 && (expected.bytes === undefined || actual.bytes === expected.bytes),
      'CONTINUATION_REFERENCE_PIN'); retained.set(actual.file, actual); return actual;
  };
  for (const [name, sha256] of Object.entries(spec.pins)) add({ file: join(spec.root, name), sha256 });
  const manifest = json(join(spec.root, 'build-inputs.private.json')), verified = json(join(spec.root, 'checkpoints/verified.json')).data;
  const generic = json(join(spec.root, 'audit-final.private.json')), ordinary = json(join(spec.root, 'ordinary-final.private.json'));
  const history = inspectPhaseHistory(spec.root, manifest);
  need(history.integrity && history.complete && history.successfulTerminal && history.chain.count === 8 &&
    history.chain.terminalPhase === `large-${String(spec.known - 1).padStart(5, '0')}-pair` &&
    equal(history, generic.phaseHistory) && generic.allOwnedUnitsProcessesExited &&
    generic.inputStability.stable && ordinary.inputs.primary.stability.stable &&
    ordinary.inputs.reference.stable && ordinary.inputs.reference.complete &&
    generic.staticProofComplete === false && ordinary.staticProofComplete === false &&
    generic.compileAccepted === false && ordinary.compileAccepted === false &&
    equal(manifest.ordinaryAndRule, ordinaryAndBinding()) &&
    verified.jobIndex.count === spec.modules && verified.expectedNames.length === spec.publicNames,
  'CONTINUATION_REFERENCE_FINAL');
  need(generic.phaseHistory.terminal?.file === join(spec.root, 'phase-terminal.private.json') &&
    equal(generic.phaseHistory.terminal, history.terminal), 'CONTINUATION_REFERENCE_TERMINAL');
  add(generic.phaseHistory.terminal);
  const chain = phaseChainWithBasis(spec.root, { builder: spec.pins['executor.private.mjs'],
    manifest: spec.pins['build-inputs.private.json'] }, history.chain.tip, false);
  for (const entry of chain.entries) {
    add(entry.pin); add(entry.start);
    const report = json(entry.pin.file);
    if (report.result) add(report.result);
    if (report.loadedToolFiles?.manifest) add(report.loadedToolFiles.manifest);
  }
  const knownPins = readVerifiedPins(spec.root, verified);
  for (const group of verified.pinPartitions.groups) {
    add(group.header); const index = json(group.header.file).index; index.shards.forEach(add);
  }
  for (const index of [verified.jobIndex, verified.mappingIndex]) index.shards.forEach(add);
  add(ordinary.inputs.primary.stability.ledger); add(ordinary.inputs.reference.ledger);
  const primary = read(ordinary.inputs.primary.stability.ledger.file).trim().split('\n').map(JSON.parse);
  const supplement = read(ordinary.inputs.reference.ledger.file).trim().split('\n').map(JSON.parse);
  need(primary.length === knownPins.size && ordinary.inputs.reference.records === supplement.length,
    'CONTINUATION_REFERENCE_LEDGER');
  const replacements = [], inputPins = new Map();
  for (const expected of [...primary, ...supplement, ...retained.values()]) {
    let selected = expected;
    const relativeFile = relative(workspace, expected.file);
    if (['scripts/audit-vue3-materialized-exports.mjs', 'scripts/tests/audit-vue3-materialized-exports.test.mjs',
      'scripts/docs/L02-MATERIALIZED-EXPORT-AUDIT-20261203.md', 'scripts/records/l02-materialized-export-audit-20261203.json']
      .includes(relativeFile)) {
      selected = { ...expected, file: join(spec.copies, relativeFile) };
      assertPin(selected); replacements.push({ original: expected, immutableCopy: selected });
    }
    const old = inputPins.get(selected.file);
    need(!old || old.sha256 === selected.sha256, 'CONTINUATION_PIN_CONFLICT');
    inputPins.set(selected.file, selected);
  }
  const jobs = [...readIndex(spec.root, verified.jobIndex)];
  need(jobs.length === spec.modules, 'CONTINUATION_JOB_COMPLETENESS');
  return { spec, verified, manifest, history, inputs: [...inputPins.values()], replacements,
    jobs, publicInventorySha256: hash(JSON.stringify(verified.expectedNames)), retainedPins: [...retained.values()] };
}
function continuationHistoricalHistory(frozen, seal) {
  const actual = frozen.inspectPhaseHistory(seal.spec.root, seal.manifest);
  if (!(actual.integrity && actual.complete && actual.successfulTerminal && equal(actual, seal.history))) {
    const error = new Error('CONTINUATION_HISTORICAL_HISTORY_REQUIRED');
    error.code = 'CONTINUATION_HISTORICAL_HISTORY_REQUIRED';
    error.continuationHistoricalFailure = { root: seal.spec.root, reason: actual.reason,
      code: actual.failure?.code ?? 'CONTINUATION_HISTORY_SUBSTITUTION',
      message: String(actual.failure?.message ?? 'Archived history differs from its authenticated certificate').slice(0, 1024),
      expectedTerminal: seal.history?.terminal ?? null, complete: false };
    throw error;
  }
}
export async function continuationAdmission(seal, readKnown = null) {
  const { spec, verified, manifest } = seal;
  const frozen = readKnown ? null : await import(pathToFileURL(join(spec.root, 'executor.private.mjs')));
  if (frozen) continuationHistoricalHistory(frozen, seal);
  const facts = [];
  for (let index = 0; index < spec.known; index++) {
    const envelope = seal.jobs[index];
    const saved = readKnown ? readKnown(envelope) : frozen.readOrdinaryFact(spec.root, manifest, verified, envelope);
    need(saved.facts.accepted && saved.facts.id === envelope.data.id, 'CONTINUATION_KNOWN_REFUSAL');
    if (index === spec.known - 1) {
      need(saved.facts.ordinaryAndDecision?.accepted &&
        saved.facts.ordinaryAndDecision.mode === 'ORDINARY_AND_WHOLE_DIGEST_EQUALITY' &&
        equal(saved.facts.ordinaryAndDecision.rule, ordinaryAndBinding()) &&
        saved.facts.rawControl?.accepted === false && saved.facts.comparisonDecision?.mode === 'REFUSED',
      'CONTINUATION_KNOWN84_PROOF_REQUIRED');
      validateOrdinaryPair(saved.facts, ordinaryAndBinding());
    } else need(!saved.facts.pre.ifComparison && !saved.facts.pre.ordinaryAndComparison &&
      saved.provenance?.comparisonReuse?.newDigestComputed === false &&
      saved.provenance.comparisonReuse.mode === 'LEGACY_RAW_EQUAL_ONLY', 'CONTINUATION_LEGACY_REQUIRED');
    facts.push({ index, id: envelope.data.id, jobSha256: envelope.sha256, receipt: saved.pin,
      payloadSha256: hash(JSON.stringify(saved.facts)), kind: index === spec.known - 1 ? 'R6_ORDINARY84' : 'R2_LEGACY_RAW' });
  }
  return facts;
}
export async function continuationExpectedReference() {
  const seal = continuationSeal(), knownFacts = await continuationAdmission(seal);
  // Finish this frame before predecessor loading/reconstruction retains more metadata.
  return { spec: seal.spec, verified: seal.verified, knownFacts,
    publicInventorySha256: seal.publicInventorySha256, manifest: { node: seal.manifest.node } };
}
function continuationBasis(output, manifest) {
  const actual = json(join(output, 'build-inputs.private.json'));
  need(equal(actual.continuation, continuationBinding()) && equal(actual.continuation, manifest.continuation),
    'CONTINUATION_MODE_REQUIRED');
  const checkpointFile = join(output, 'checkpoints/continuation-basis.json');
  const actualBasis = pin(checkpointFile), basis = json(checkpointFile);
  need(equal(basis.binding, binding(output, manifest)), 'CONTINUATION_BASIS');
  for (const input of basis.inputs) assertPin(input);
  need(hash(JSON.stringify(basis.data.plan)) === manifest.continuationPlanSha256, 'CONTINUATION_PLAN_SUBSTITUTION');
  const verifiedFile = phaseReportPath(output, 0, 'verify');
  if (fs.existsSync(verifiedFile)) {
    const report = json(verifiedFile), saved = json(assertPin(report.result, LIMITS.facts).file);
    need(report.ok && equal(saved.data.basis, actualBasis), 'CONTINUATION_VERIFY_BASIS');
  }
  return continuationState(output, manifest, basis.data);
}
function continuationStateRecord(manifest, basis, completed, result) {
  return { protocol: manifest.continuation, segment: basis.plan.segment, startBatch: basis.plan.startBatch,
    endBatch: basis.plan.endBatch, nextBatch: basis.plan.nextBatch, nextSegment: basis.plan.nextSegment,
    facts: completed.facts, batches: completed.batches, result, staticProofComplete: false, compileAccepted: false };
}
export function continuationReconstruct(output, manifest, { expected = null } = {}) {
  return continuationReconstructChecked(output, manifest, { expected });
}
function continuationReconstructChecked(output, manifest, {
  expected = null, seen = new Set(), validateFacts = true,
} = {}) {
  need(!seen.has(output) && seen.size < 176, 'CONTINUATION_RESUME_CYCLE'); seen.add(output);
  const history = inspectPhaseHistory(output, manifest);
  need(history.integrity && history.complete && history.successfulTerminal, 'CONTINUATION_RESUME_HISTORY');
  const wrapper = json(join(output, 'checkpoints/continuation-basis.json'));
  const basis = continuationBasis(output, manifest);
  const chain = phaseChainWithBasis(output, binding(output, manifest), history.chain.tip, false).entries;
  need(equal(chain.map(row => row.phase), basis.plan.phases) && chain.every(row => row.ok && row.exitCode === 0),
    'CONTINUATION_RESUME_PHASES');
  continuationPredecessorGate(basis, chain);
  if (expected) need(basis.referenceRoot === expected.spec.root &&
    equal(basis.referenceSpec, expected.spec) && equal(basis.verified, expected.verified) &&
    basis.publicInventorySha256 === expected.publicInventorySha256 &&
    equal(basis.knownFacts, expected.knownFacts) && equal(manifest.node, expected.manifest.node) &&
    equal(basis.plan.runtime, expected.manifest.node),
  'CONTINUATION_RESUME_REFERENCE');
  const planned = planContinuation([...readIndex(basis.referenceRoot, basis.verified.jobIndex)], basis.known,
    basis.plan.segment, read(basis.ledger.file).trim().split('\n').filter(Boolean).map(JSON.parse), {
      startBatch: basis.plan.startBatch, maxBatches: basis.plan.maxBatches, runtime: basis.plan.runtime });
  need(equal(planned, basis.plan) && basis.publicInventorySha256 === hash(JSON.stringify(basis.verified.expectedNames)),
    'CONTINUATION_RESUME_PLAN');
  if (wrapper.data.priorResume) {
    const prior = wrapper.data.priorResume;
    // The outer merged ledger rehashes all earlier inputs once. Rebuild each
    // earlier history, but validate the complete current fact frontier only once.
    const admitted = prior.root === CONTINUATION_PREDECESSOR.root ?
      continuationPredecessorResume(expected) :
      continuationResumeChecked(prior.root, expected, { seen, validateFacts: false, rehash: false });
    need(equal(prior.final, admitted.finalPin) && equal(wrapper.data.facts, admitted.state.facts) &&
      equal(wrapper.data.batches, admitted.state.batches) &&
      equal(wrapper.data.priorOutputs, [...admitted.basis.priorOutputs, prior.root]) &&
      basis.plan.startBatch === admitted.state.nextBatch &&
      basis.plan.segment === admitted.state.segment + 1, 'CONTINUATION_RESUME_BASELINE');
    if (prior.root === CONTINUATION_PREDECESSOR.root)
      need(equal(basis.predecessor, continuationPredecessorSummary(admitted)), 'CONTINUATION_PREDECESSOR_SUBSTITUTION');
    else need(equal(basis.predecessor, admitted.basis.predecessor), 'CONTINUATION_PREDECESSOR_SUBSTITUTION');
  } else {
    need(basis.plan.segment === 0 && basis.plan.startBatch === Math.floor(basis.known / 8) &&
      equal(wrapper.data.facts, basis.knownFacts) &&
      wrapper.data.batches.length === Math.floor(basis.known / 8) &&
      wrapper.data.batches.every((row, i) => row.batch === i && row.authenticatedPrefixOnly &&
        equal(row.references, basis.knownFacts.slice(i * 8, i * 8 + 8))) &&
      basis.priorOutputs.length === 0, 'CONTINUATION_RESUME_BASELINE');
  }
  continuationRuntimePredecessor(output, manifest, basis, chain);
  for (const entry of chain) {
    const report = json(entry.pin.file), saved = json(assertPin(report.result, LIMITS.facts).file);
    need(!report.failure && !report.recordingFailures?.length && equal(saved.binding, binding(output, manifest)) &&
      equal(saved.data.producer, { phase: entry.phase, sequence: entry.sequence, start: entry.start }),
    'CONTINUATION_RESUME_RESULT');
  }
  // One authenticated chain/catalog pass per output. Fact verification below
  // reuses these immutable producer descriptors within this reconstruction.
  const producerCache = new Map();
  for (const root of validateFacts ? [...basis.priorOutputs, output] : [output]) {
    const sourceManifest = root === output ? manifest : json(join(root, 'build-inputs.private.json'));
    const sourceHistory = root === output ? history : inspectPhaseHistory(root, sourceManifest);
    need(sourceHistory.integrity && sourceHistory.complete && sourceHistory.successfulTerminal,
      'CONTINUATION_RESUME_HISTORY');
    const entries = root === output ? chain :
      phaseChainWithBasis(root, binding(root, sourceManifest), sourceHistory.chain.tip, false).entries;
    const producers = new Map();
    for (const entry of entries) {
      const report = json(entry.pin.file); continuationTools(report);
      producers.set(entry.sequence, { ...entry, result: report.result });
    }
    producerCache.set(root, { manifest: sourceManifest, producers });
  }
  const end = Math.min(basis.verified.jobIndex.count, (basis.plan.endBatch + 1) * 8);
  need(basis.facts.length === end && basis.facts.every((row, index) => row?.index === index) &&
    basis.batches.length === basis.plan.endBatch + 1, 'CONTINUATION_RESUME_FRONTIER');
  const comparisonWork = canonicalWork();
  for (let batch = 0; batch < basis.batches.length; batch++) {
    const row = basis.batches[batch], jobs = readBatch(basis.referenceRoot, basis.verified.jobIndex, batch);
    need(row?.batch === batch && equal(row.references.map(continuationFactKey),
      jobs.map(job => continuationFactKey(basis.facts[job.index]))), 'CONTINUATION_RESUME_BATCH');
    if (!row.authenticatedPrefixOnly && (validateFacts || row.output === output)) {
      const sourceManifest = row.output === output ? manifest : json(assertPin(row.manifestPin).file);
      continuationStageEvidence(row.output, sourceManifest, row.producer, row.result, false, producerCache);
      const actual = json(assertPin(row.result, LIMITS.facts).file).data;
      need(actual.batchComplete && actual.batch === batch &&
        equal(actual.references.map(continuationFactKey), row.references.map(continuationFactKey)),
      'CONTINUATION_RESUME_BATCH');
    }
    if (validateFacts) for (const job of jobs)
      need(continuationReadFactChecked(output, manifest, basis, job, basis.facts[job.index], producerCache, comparisonWork).accepted,
        'CONTINUATION_RESUME_REFUSAL');
  }
  const tip = json(history.chain.tip.file), state = continuationStateRecord(manifest, basis, basis, tip.result);
  const statePin = pin(join(output, 'segment-state.private.json'));
  need(equal(json(statePin.file), state), 'CONTINUATION_RESUME_STATE');
  return { basis, history, state, statePin, terminalResult: tip.result,
    reconstructionSha256: hash(JSON.stringify({ state, history, basis: pin(join(output, 'checkpoints/continuation-basis.json')) })) };
}
export function continuationResume(output, expected = null) {
  return continuationResumeChecked(output, expected);
}
function continuationResumeChecked(output, expected = null, options = {}) {
  const manifest = json(join(output, 'build-inputs.private.json'));
  need(equal(manifest.continuation, continuationBinding()) && manifest.output === output &&
    manifest.builderSha256 === pin(self).sha256, 'CONTINUATION_MODE_REQUIRED');
  assertPin({ file: join(output, 'executor.private.mjs'), sha256: manifest.builderSha256 });
  const checked = continuationReconstructChecked(output, manifest, { expected, ...options });
  const finalPin = pin(join(output, 'continuation-final.private.json'), LIMITS.facts), final = json(finalPin.file);
  const genericPin = assertPin(final.cleanup), generic = json(genericPin.file);
  const ownedPin = assertPin(generic.cleanup), owned = json(ownedPin.file);
  need(final.segmentComplete && final.nativeSuccess && final.inputs.stable && final.inputs.complete &&
    equal(final.protocol, manifest.continuation) && final.compileAccepted === false &&
    equal(final.history, checked.history) && equal(final.state, checked.statePin) &&
    final.reconstructionSha256 === checked.reconstructionSha256 &&
    equal(final.terminalResult, checked.terminalResult) &&
    final.segment === checked.state.segment &&
    final.nextBatch === checked.state.nextBatch && final.nextSegment === checked.state.nextSegment &&
    generic.allOwnedUnitsProcessesExited && generic.inputStability.stable &&
    equal(generic.phaseHistory, checked.history) && owned.allOwnedUnitsProcessesExited &&
    owned.originalExecution?.closeObserved === true && owned.originalExecution.code === 0 &&
    !owned.primaryFailure && !owned.resourceViolation && !owned.originalCleanupFailure &&
    equal(final.nativeExecution, owned.originalExecution), 'CONTINUATION_RESUME_CERTIFICATE');
  if (options.rehash !== false) {
    const inputs = continuationRehash(output, manifest);
    need(equal(inputs, final.inputs), 'CONTINUATION_RESUME_INPUTS');
  } else need(equal(final.inputs.ledger, checked.basis.ledger), 'CONTINUATION_RESUME_INPUTS');
  return { ...checked, final, finalPin, manifest, genericPin, ownedPin };
}
function continuationFactKey(row) {
  return { index: row.index, id: row.id, kind: row.kind, jobSha256: row.jobSha256,
    receipt: row.receipt, payloadSha256: row.payloadSha256, output: row.output,
    resultFile: row.result?.file ?? row.resultFile, comparison: row.comparison ?? null };
}
function continuationJob(basis, index) {
  const envelope = readBatch(basis.referenceRoot, basis.verified.jobIndex,
    Math.floor(index / basis.verified.jobIndex.batchSize)).find(row => row.index === index);
  need(envelope && envelope.index === index, 'CONTINUATION_JOB'); return envelope;
}
function continuationInputs(basis) {
  const mapping = new Map([...readIndex(basis.referenceRoot, basis.verified.mappingIndex)].map(row => [row.data.id, row.data.target]));
  const jobs = [...readIndex(basis.referenceRoot, basis.verified.jobIndex)];
  const known = new Map(read(basis.ledger.file).trim().split('\n').filter(Boolean).map(line => {
    const row = JSON.parse(line); return [row.file, row]; }));
  for (const replacement of basis.replacements) known.set(replacement.original.file, replacement.original);
  return { mapping, known, outputs: new Map(jobs.map(row => [row.data.after.output.file, row.data.id])) };
}
function continuationContext(output, manifest, envelope, kind = 'RAW_NEW') {
  need(['RAW_NEW', 'IF_BLOCK94'].includes(kind), 'CONTINUATION_FACT_MODE');
  if (kind === 'IF_BLOCK94') continuationIf94Scope(envelope);
  else need(envelope.index !== CONTINUATION_IF94.index, 'CONTINUATION_IF94_MODE_REQUIRED');
  return { binding: binding(output, manifest), protocol: manifest.continuation,
    jobIndex: envelope.index, jobSha256: envelope.sha256, mode: kind === 'IF_BLOCK94' ? 'IF_BLOCK94' : 'RAW_ONLY',
    ...(kind === 'IF_BLOCK94' ? { comparison: continuationIf94Binding() } : {}) };
}
function continuationStageEvidence(output, manifest, producer, result, writing = false, cache = null) {
  const basis = binding(output, manifest);
  if (writing) {
    const witness = activeComparisonPhase;
    need(witness?.output === output && equal(witness.basis, basis) && witness.phase === producer.phase &&
      witness.sequence === producer.sequence && equal(witness.start, producer.start), 'CONTINUATION_ACTIVE_PRODUCER');
    return;
  }
  if (cache) {
    const saved = cache.get(output), entry = saved?.producers.get(producer.sequence);
    need(saved && equal(saved.manifest, manifest) && entry?.ok && entry.phase === producer.phase &&
      equal(entry.start, producer.start) && equal(entry.result, result), 'CONTINUATION_PRODUCER_RESULT');
    return;
  }
  const history = inspectPhaseHistory(output, manifest);
  const chain = activeComparisonPhase?.output === output ? activeComparisonPhase.entries :
    phaseChainWithBasis(output, basis, history.chain?.tip, true).entries;
  const matches = chain.filter(row => row.phase === producer.phase && row.sequence === producer.sequence);
  need(matches.length === 1 && matches[0].ok && equal(matches[0].start, producer.start) &&
    equal(json(assertPin(matches[0].pin).file).result, result), 'CONTINUATION_PRODUCER_RESULT');
  continuationTools(json(matches[0].pin.file));
}
function continuationTools(report) {
  const descriptor = report.loadedToolFiles;
  if (!descriptor) return;
  const actual = assertPin(descriptor.manifest, LIMITS.manifest), rows = json(actual.file);
  need(Array.isArray(rows) && rows.length === descriptor.count && rows.length <= 15970 &&
    rows.every(row => isAbsolute(row.file) && /^[a-f0-9]{64}$/.test(row.sha256) &&
      Number.isSafeInteger(row.bytes) && row.bytes >= 0), 'CONTINUATION_TOOL_CATALOG');
}
export function continuationReadFact(output, manifest, basis, envelope, descriptor, work = canonicalWork()) {
  return continuationReadFactChecked(output, manifest, basis, envelope, descriptor, null, work);
}
function continuationReadFactChecked(output, manifest, basis, envelope, descriptor, cache = null, work = canonicalWork()) {
  need(descriptor && descriptor.index === envelope.index && descriptor.jobSha256 === envelope.sha256 &&
    descriptor.id === envelope.data.id, 'CONTINUATION_FACT_IDENTITY');
  if (envelope.index >= basis.known && envelope.index < CONTINUATION_PREDECESSOR.facts &&
      basis.predecessor?.root === CONTINUATION_PREDECESSOR.root)
    return continuationReadPredecessorFact(basis, envelope, descriptor);
  const actual = assertPin(descriptor.receipt, LIMITS.facts), row = json(actual.file);
  if (['R2_LEGACY_RAW', 'R6_ORDINARY84'].includes(descriptor.kind)) {
    need(envelope.index < basis.known && actual.file === moduleFactPath(basis.knownRoot ?? basis.referenceRoot, envelope.index) &&
      descriptor.kind === (envelope.index === basis.known - 1 ? 'R6_ORDINARY84' : 'R2_LEGACY_RAW') &&
      equal(descriptor, basis.knownFacts[envelope.index]), 'CONTINUATION_FIXED_KNOWN_FACT');
    need(row.factsSha256 === descriptor.payloadSha256 && hash(JSON.stringify(row.facts)) === descriptor.payloadSha256 &&
      row.facts.accepted, 'CONTINUATION_KNOWN_PAYLOAD'); return row.facts;
  }
  need(['RAW_NEW', 'IF_BLOCK94'].includes(descriptor.kind) && envelope.index >= basis.known &&
    hash(JSON.stringify(row.payload)) === descriptor.payloadSha256 &&
    equal(row.context, continuationContext(descriptor.output, descriptor.manifest, envelope, descriptor.kind)),
    'CONTINUATION_CURRENT_FACT_BINDING');
  if (descriptor.kind === 'RAW_NEW') need(!descriptor.comparison && !row.payload.ifBlock94 &&
    !row.payload.rawControl && !row.payload.comparisonDecision &&
    !row.payload.ordinaryAndDecision && !row.payload.pre.ifComparison && !row.payload.post.ifComparison &&
    !row.payload.pre.ordinaryAndComparison && !row.payload.post.ordinaryAndComparison, 'CONTINUATION_RAW_ONLY');
  else need(equal(descriptor.comparison, continuationIf94Binding()), 'CONTINUATION_IF94_MODE_REQUIRED');
  need(descriptor.output === output || basis.priorOutputs.includes(descriptor.output), 'CONTINUATION_UNADMITTED_OUTPUT');
  need(descriptor.receipt.file === join(descriptor.output, 'new-facts', String(envelope.index).padStart(5, '0') + '.json') &&
    descriptor.manifestPin.file === join(descriptor.output, 'build-inputs.private.json'), 'CONTINUATION_FACT_PATH');
  const sourceManifest = json(assertPin(descriptor.manifestPin).file);
  need(descriptor.output !== output || equal(sourceManifest, manifest), 'CONTINUATION_CURRENT_MANIFEST');
  need(equal(sourceManifest.continuation, continuationBinding()) &&
    sourceManifest.builderSha256 === manifest.builderSha256 &&
    equal(descriptor.manifest, { builderSha256: sourceManifest.builderSha256, continuation: sourceManifest.continuation }),
  'CONTINUATION_FOREIGN_PROTOCOL');
  continuationStageEvidence(descriptor.output, sourceManifest, row.producer, descriptor.result, false, cache);
  const result = json(assertPin(descriptor.result, LIMITS.facts).file);
  need(equal(result.binding, binding(descriptor.output, sourceManifest)) &&
    equal(result.data.producer, row.producer) &&
    result.data.facts.some(item => equal(continuationFactKey(item), continuationFactKey(descriptor))),
    'CONTINUATION_FACT_RESULT');
  need(row.payload.id === envelope.data.id && row.payload.pre.actualFile === envelope.data.code.file &&
    row.payload.post.actualFile === envelope.data.after.output.file, 'CONTINUATION_SOURCE_SUBSTITUTION');
  if (descriptor.kind === 'IF_BLOCK94') {
    need(row.producer.phase === `extract-${String(Math.floor(CONTINUATION_IF94.index / 8)).padStart(5, '0')}`,
      'CONTINUATION_IF94_PRODUCER_PHASE');
    continuationIf94Validate(envelope, row.payload, work);
  } else continuationRawCheck(row.payload);
  return row.payload;
}
function continuationStoreRaw(output, manifest, envelope, facts, producer, resultFile) {
  need(envelope.index !== CONTINUATION_IF94.index && !facts.ifBlock94 && !facts.rawControl && !facts.comparisonDecision &&
    !facts.ordinaryAndDecision && !facts.pre.ifComparison && !facts.post.ifComparison &&
    !facts.pre.ordinaryAndComparison && !facts.post.ordinaryAndComparison, 'CONTINUATION_RAW_ONLY');
  return continuationStoreCurrent(output, manifest, envelope, facts, producer, resultFile, 'RAW_NEW');
}
function continuationStoreCurrent(output, manifest, envelope, facts, producer, resultFile, kind, work = canonicalWork()) {
  continuationStageEvidence(output, manifest, producer, null, true);
  need(resultFile === producer.phase &&
    (producer.phase === `extract-${String(Math.floor(envelope.index / 8)).padStart(5, '0')}` ||
      kind === 'RAW_NEW' && producer.phase === `large-${String(envelope.index).padStart(5, '0')}-pair`),
  'CONTINUATION_FACT_PRODUCER_PHASE');
  if (kind === 'IF_BLOCK94') continuationIf94Validate(envelope, facts, work);
  const file = join(output, 'new-facts', String(envelope.index).padStart(5, '0') + '.json');
  receipt(file, { context: continuationContext(output, manifest, envelope, kind), producer, payload: facts },
    LIMITS.facts, 'COMPACT_FACT_BYTE_BOUND');
  return { index: envelope.index, id: envelope.data.id, jobSha256: envelope.sha256, kind,
    ...(kind === 'IF_BLOCK94' ? { comparison: continuationIf94Binding() } : {}),
    receipt: pin(file, LIMITS.facts), payloadSha256: hash(JSON.stringify(facts)), output,
    manifest: { builderSha256: manifest.builderSha256, continuation: manifest.continuation },
    manifestPin: pin(join(output, 'build-inputs.private.json')), resultFile };
}
function continuationRawCheck(facts) {
  need(!facts.accepted || facts.pre.astHash && facts.pre.astHash === facts.post.astHash &&
    !facts.pre.findings.length && !facts.post.findings.length, 'CONTINUATION_RAW_ACCEPTANCE');
}
function continuationExtract(output, manifest, basis, action, producer, t, work = canonicalWork()) {
  const inputs = continuationInputs(basis), batchJobs = readBatch(basis.referenceRoot, basis.verified.jobIndex, action.batch);
  const descriptors = [...basis.facts], newRows = [];
  for (const envelope of batchJobs) {
    work.charge('batchJobVisits');
    if (descriptors[envelope.index]) continue;
    need(!extractionRoute(envelope.data).large, 'CONTINUATION_LARGE_STAGE_REQUIRED');
    if (envelope.index === CONTINUATION_IF94.index) {
      const facts = continuationIf94Pair(t, envelope, inputs, providers(basis.verified.providers), work);
      work.charge('if94FactDigestBlocks', Math.ceil(Buffer.byteLength(JSON.stringify(facts)) / 64));
      const descriptor = continuationStoreCurrent(output, manifest, envelope, facts, producer, producer.phase, 'IF_BLOCK94', work);
      descriptors[envelope.index] = descriptor; newRows.push(descriptor);
      continue;
    }
    let facts;
    try { facts = pairFacts(t, envelope.data, inputs.mapping, inputs.outputs, providers(basis.verified.providers), inputs.known); }
    catch (error) {
      const failed = { id: envelope.data.id, actualFile: envelope.data.code.file, imports: [], locals: [], explicit: [],
        stars: [], references: [], locations: [], astHash: null,
        findings: [{ code: error.code ?? 'FACT_EXTRACTION_FAILURE', detail: error.message }] };
      facts = { id: envelope.data.id, pre: failed, post: { ...failed, actualFile: envelope.data.after.output.file }, accepted: false };
    }
    continuationRawCheck(facts);
    work.charge('rawFactDigestBlocks', Math.ceil(Buffer.byteLength(JSON.stringify(facts)) / 64));
    const descriptor = continuationStoreRaw(output, manifest, envelope, facts, producer, producer.phase);
    descriptors[envelope.index] = descriptor; newRows.push(descriptor);
    if (!facts.accepted) return { facts: newRows, refused: envelope.index, batchComplete: false };
  }
  const references = batchJobs.map(envelope => {
    const descriptor = descriptors[envelope.index];
    need(descriptor?.index === envelope.index && descriptor.jobSha256 === envelope.sha256, 'CONTINUATION_BATCH_GAP');
    return descriptor;
  });
  return { facts: newRows, batch: action.batch, references, batchComplete: true };
}
function continuationLarge(output, manifest, basis, action, producer, t, work = canonicalWork()) {
  const envelope = continuationJob(basis, action.index), job = envelope.data;
  need(action.index >= basis.known && extractionRoute(job).large &&
    ['module', 'bridge'].includes(job.kind), 'CONTINUATION_LARGE_JOB');
  const inputs = continuationInputs(basis), data = {}, previous = [];
  for (const side of largeSides.slice(0, largeSides.indexOf(action.side))) {
    const descriptor = basis.stages.find(row => row.phase === `large-${String(action.index).padStart(5, '0')}-${side}`);
    need(descriptor && descriptor.output === output, 'CONTINUATION_LARGE_PREDECESSOR');
    const saved = json(assertPin(descriptor.result, LIMITS.facts).file);
    work.charge('largeStageMetadataDigestBlocks', Math.ceil(descriptor.result.bytes / 64));
    need(equal(saved.data.producer, descriptor.producer), 'CONTINUATION_LARGE_PRODUCER');
    continuationStageEvidence(output, manifest, descriptor.producer, descriptor.result);
    data[side] = saved.data.payload; previous.push(descriptor.result);
  }
  assertJobPins(job); let payload;
  if (action.side === 'pre' || action.side === 'post')
    payload = extractSide(t, job, action.side, inputs.mapping, inputs.outputs, providers(basis.verified.providers));
  else if (action.side === 'pre-map') payload = verifyMap(t, job.code, job.map, inputs.known, data.pre.locations);
  else if (action.side === 'post-map') payload = verifyMap(t, job.after.output, job.after.map, inputs.known, data.post.locations);
  else payload = comparePair(job, data.pre, data.post, data['pre-map'], data['post-map']);
  work.charge('largePayloadDigestBlocks', Math.ceil(Buffer.byteLength(JSON.stringify(payload)) / 64));
  if (action.side !== 'pair') return { payload, previous, facts: [] };
  continuationRawCheck(payload);
  const descriptor = continuationStoreRaw(output, manifest, envelope, payload, producer, producer.phase);
  return { payload, previous, facts: [descriptor], ...(payload.accepted ? {} : { refused: envelope.index }) };
}
export function continuationResolve(output, manifest, basis, work = canonicalWork()) {
  const before = [], after = [], receipts = [];
  need(basis.facts.length === basis.verified.jobIndex.count &&
    basis.batches.length === Math.ceil(basis.verified.jobIndex.count / 8), 'CONTINUATION_INCOMPLETE_GRAPH');
  for (let batch = 0; batch < basis.batches.length; batch++) {
    const row = basis.batches[batch], envelopes = readBatch(basis.referenceRoot, basis.verified.jobIndex, batch);
    need(row?.batch === batch && row.references.length === envelopes.length &&
      row.references.every((r, i) => equal(continuationFactKey(r), continuationFactKey(basis.facts[envelopes[i].index]))),
    'CONTINUATION_BATCH_COMPLETENESS');
    if (!row.authenticatedPrefixOnly) {
      const priorManifest = row.output === output ? manifest : json(assertPin(row.manifestPin).file);
      continuationStageEvidence(row.output, priorManifest, row.producer, row.result);
      const saved = json(assertPin(row.result, LIMITS.facts).file);
      need(saved.data.batchComplete && saved.data.batch === batch &&
        equal(saved.data.references.map(continuationFactKey), row.references.map(continuationFactKey)),
      'CONTINUATION_BATCH_COMPLETENESS');
    } else need((batch + 1) * 8 <= basis.known, 'CONTINUATION_PREFIX_BATCH');
  }
  for (const envelope of readIndex(basis.referenceRoot, basis.verified.jobIndex)) {
    const descriptor = basis.facts[envelope.index], facts = continuationReadFact(output, manifest, basis, envelope, descriptor, work);
    work.charge('factReadDigestBlocks', Math.ceil(descriptor.receipt.bytes / 64));
    need(facts.accepted, 'CONTINUATION_REFUSED_GRAPH');
    const compact = fact => Object.fromEntries(['id', 'imports', 'locals', 'explicit', 'stars', 'references', 'findings']
      .map(key => [key, fact[key]]));
    before.push(compact(facts.pre)); after.push(compact(facts.post)); receipts.push(descriptor.receipt);
  }
  const pre = resolveFacts(before, basis.verified.entry, basis.verified.expectedNames);
  const post = resolveFacts(after, basis.verified.entry, basis.verified.expectedNames);
  const comparison = compareResolutions(pre, post);
  need(basis.publicInventorySha256 === hash(JSON.stringify(basis.verified.expectedNames)), 'CONTINUATION_EXPECTED_NAMES');
  return { schema: 'continuation-static-candidate-v1', before: pre, after: post, comparison,
    requiredModules: before.length, publicInventorySha256: basis.publicInventorySha256,
    receipts, work: { used: work.used, limit: work.max, categories: work.categories },
    candidateComplete: comparison.accepted, staticProofComplete: false, compileAccepted: false };
}
export async function executeContinuationAttempt(output, manifest, phase, attempt, t,
  { admit = null, extract = continuationExtract, large = continuationLarge, resolveGraph = continuationResolve,
    runtime = validateContinuationRuntime,
    maximum = CANONICAL_PAGES.work, deadline = Date.now() + LIMITS.phaseMs, observe = () => {} } = {}) {
  need(Number.isInteger(maximum) && maximum > 0 && maximum <= CANONICAL_PAGES.work, 'CONTINUATION_WORK_LIMIT');
  const basis = continuationBasis(output, manifest);
  need(basis.plan.phases[attempt.sequence] === phase, 'CONTINUATION_PHASE_ORDER');
  attempt = normalizePhaseAttempt(output, manifest, phase, attempt);
  const start = beginPhaseAttempt(output, manifest, phase, attempt), previousWitness = activeComparisonPhase;
  const producer = { phase, sequence: attempt.sequence, start }, report = {
    phase, startedAt: new Date().toISOString(), ok: false, exitCode: 1 };
  let next = null, result = null, primary = null;
  const capture = (error, stage) => {
    report.ok = false; report.exitCode = 1; next = null;
    const detail = { stage, code: error.code ?? 'CONTINUATION_FAILURE', message: error.message,
      ...(error.workFailure ? { workFailure: error.workFailure } : {}),
      ...(error.continuationHistoricalFailure ? { historical: error.continuationHistoricalFailure } : {}) };
    if (!primary) { primary = error; report.failure = detail; }
    else (report.recordingFailures ??= []).push(detail);
  };
  const work = partitionComparisonWork(phase, maximum);
  try {
    activeComparisonPhase = createComparisonWitness(output, manifest, phase, attempt, start);
    need(Date.now() < deadline, 'AUDIT_DEADLINE'); observe({ event: 'start' });
    if (attempt.sequence > (basis.plan.runtime ? 1 : 0))
      continuationRuntimePredecessor(output, manifest, basis, activeComparisonPhase.entries);
    const reuseSequence = basis.plan.phases.indexOf('reuse');
    if (basis.predecessor && attempt.sequence > reuseSequence)
      continuationPredecessorGate(basis, activeComparisonPhase.entries);
    let data;
    if (phase === 'verify') data = { basis: pin(join(output, 'checkpoints/continuation-basis.json')),
      planSha256: hash(JSON.stringify(basis.plan)) };
    else if (phase === 'reference-99999' && basis.plan.runtime) {
      data = { runtime: runtime(manifest, basis.plan.runtime) };
      work.charge('runtimeEvidenceMetadataDigestBlocks', Math.ceil(Buffer.byteLength(JSON.stringify(data.runtime)) / 64));
    } else if (phase.startsWith('reference-')) {
      const group = Number(phase.slice(10));
      try {
        const ledgerRows = read(basis.ledger.file).trim().split('\n').map(JSON.parse)
          .filter(row => row.file !== basis.plan.runtime?.file);
        const expected = basis.plan.groups[group];
        need(expected && expected.bytes <= 32 * 1024 ** 2 && expected.start >= 0 && expected.count > 0,
          'CONTINUATION_INPUT_GROUP');
        const rows = ledgerRows.slice(expected.start, expected.start + expected.count), text = JSON.stringify(rows);
        work.charge('groupMetadataDigestBlocks', Math.ceil(Buffer.byteLength(text) / 64));
        need(rows.length === expected.count && hash(text) === expected.sha256 &&
          rows.reduce((sum, row) => sum + row.bytes, 0) === expected.bytes, 'CONTINUATION_INPUT_GROUP');
        for (const pin of rows) { assertPin(pin, 32 * 1024 ** 2); work.charge('inputValidationDigestBlocks', Math.ceil(pin.bytes / 64)); }
        data = { group, records: rows.length, work: { used: work.used, limit: work.max, categories: work.categories } };
      } catch (error) {
        try { retainPartitionFailure(output, phase, error, work); }
        catch (recording) { error.continuationRecordingFailure = { code: recording.code, message: recording.message }; }
        throw error;
      }
    } else if (phase === 'reuse') {
      const seal = { ...basis, spec: basis.referenceSpec, jobs: [...readIndex(basis.referenceRoot, basis.verified.jobIndex)],
        manifest: json(join(basis.referenceRoot, 'build-inputs.private.json')),
        history: basis.referenceHistory };
      data = { facts: admit ? await admit(seal) : await continuationAdmission(seal), knownOnly: true };
      need(equal(data.facts, basis.knownFacts), 'CONTINUATION_ADMISSION_DRIFT');
      if (basis.predecessor) {
        await loadContinuationPredecessor();
        const admitted = continuationPredecessorResume({ ...seal, knownFacts: basis.knownFacts });
        need(equal(continuationPredecessorSummary(admitted), basis.predecessor), 'CONTINUATION_PREDECESSOR_SUBSTITUTION');
        data.predecessor = basis.predecessor;
      }
    } else {
      const action = basis.plan.actions.find(row => row.phase === phase);
      need(action, 'CONTINUATION_ACTION');
      data = phase === 'resolve' ? resolveGraph(output, manifest, basis, work) :
        phase.startsWith('large-') ? large(output, manifest, basis, action, producer, t, work) :
          extract(output, manifest, basis, action, producer, t, work);
    }
    data.producer = producer;
    data.work = { used: work.used, limit: work.max, categories: { ...work.categories } };
    need(Date.now() < deadline, 'AUDIT_DEADLINE');
    if (data.facts) for (const descriptor of data.facts)
      if (['RAW_NEW', 'IF_BLOCK94'].includes(descriptor.kind)) descriptor.result = {
        file: join(output, 'checkpoints', phase + '.json') };
    result = checkpoint(output, manifest, phase, data, [], LIMITS.facts);
    // Result pins are linked by the successful producer, avoiding a circular self hash in facts.
    report.result = result;
    if (data.refused !== undefined || data.candidateComplete === false) fail('CONTINUATION_FACTS_REFUSED', data.refused);
    next = basis.plan.phases[attempt.sequence + 1] ?? null;
    if (!next) {
      const completed = continuationState(output, manifest, basis, { data, result, producer });
      receipt(join(output, 'segment-state.private.json'),
        continuationStateRecord(manifest, basis, completed, result), LIMITS.manifest);
    }
    report.ok = true; report.exitCode = 0;
  } catch (error) {
    capture(error, 'required-action');
    if (error.continuationRecordingFailure)
      (report.recordingFailures ??= []).push({ stage: 'input-failure-recording', ...error.continuationRecordingFailure });
    if (error.code === 'CANONICAL_WORK_BOUND' && !error.workFailure?.receipt)
      try { retainPartitionFailure(output, phase, error, work); }
      catch (recording) { capture(recording, 'work-failure-recording'); }
    if (error.workFailure) report.failure.workFailure = error.workFailure;
  } finally { activeComparisonPhase = previousWitness; }
  if (t) try { report.loadedToolFiles = recordToolSet(output, t); }
  catch (error) { capture(error, 'loaded-tool-recording'); }
  try { report.image = observe({ event: 'finish', ok: report.ok }); }
  catch (error) { capture(error, 'finish-observation'); }
  report.finishedAt = new Date().toISOString();
  if (!report.ok || !next) try { receipt(join(output, 'compile-result.private.json'), {
    status: report.ok ? 'STATIC_AUDIT_SEGMENT_PENDING_FINALIZATION' : 'STATIC_EXPORT_AUDIT_FAILED',
    staticProofComplete: false, compileAccepted: false, successfulCompilation: false,
    providerAcceptance: false, browserAcceptance: false, adopted: false, failure: report.failure ?? null }); }
  catch (error) { capture(error, 'compile-result-recording'); }
  let actual = null;
  try { actual = recordPhaseAttempt(output, manifest, phase, { ...attempt, start }, report, report.ok ? next : null); }
  catch (error) { capture(error, 'phase-report-recording'); }
  return { receipt: actual, report, next: report.ok ? next : null, exitCode: report.exitCode,
    ...(primary ? { primaryError: primary } : {}) };
}
function continuationState(output, manifest, data, pending = null) {
  const facts = [...data.facts], batches = [...data.batches], stages = [];
  let cursor = activeComparisonPhase?.output === output ? activeComparisonPhase.previous :
    inspectPhaseHistory(output, manifest).chain?.tip ?? null;
  const chain = cursor ? phaseChainWithBasis(output, binding(output, manifest), cursor, true).entries : [];
  const apply = (saved, result, phase) => {
    if (saved.facts) for (const descriptor of saved.facts) {
      if (['RAW_NEW', 'IF_BLOCK94'].includes(descriptor.kind)) {
        need(descriptor.result.file === result.file, 'CONTINUATION_FACT_RESULT');
        const checked = { ...descriptor, result }; facts[checked.index] = checked;
      }
    }
    if (saved.batchComplete) batches[saved.batch] = { batch: saved.batch, references: saved.references, result,
      output, manifestPin: pin(join(output, 'build-inputs.private.json')), producer: saved.producer };
    if (phase.startsWith('large-')) stages.push({ phase, output, result, producer: saved.producer });
  };
  for (const entry of chain) {
    const report = json(entry.pin.file);
    if (!entry.ok || !report.result) continue;
    const saved = json(assertPin(report.result, LIMITS.facts).file).data;
    apply(saved, report.result, entry.phase);
  }
  if (pending) apply(pending.data, pending.result, pending.producer.phase);
  return { ...data, facts, batches, stages };
}
export async function continuationPhaseMain(output, phase, attempt) {
  const h = await helpers(), manifest = loadManifest(output), current = image(h.support);
  setOutputBudget(output);
  need(process.execArgv.includes('--max-old-space-size=256'), 'MAIN_HEAP_CONTRACT');
  const deadline = json(join(output, 'deadline.private.json')).deadlineAt;
  need(Date.now() < deadline, 'AUDIT_DEADLINE'); isolated(manifest, h.support); denyAuditChildren();
  const basis = continuationBasis(output, manifest);
  const old = json(join(basis.referenceRoot, 'build-inputs.private.json'));
  const pins = read(basis.ledger.file).trim().split('\n').map(JSON.parse);
  installAuditGuards(manifest, pins);
  if (basis.predecessor && phase === 'resolve') await loadContinuationPredecessor();
  const t = /^extract-|^large-\d{5}-(?:pre|post|pre-map|post-map)$/.test(phase) ?
    toolset({ ...old, output, sources: manifest.sources }) : null;
  const result = await executeContinuationAttempt(output, manifest, phase, attempt, t,
    { deadline, observe: detail => progress(output, h.support, phase, detail) });
  need(Date.now() < deadline, 'AUDIT_DEADLINE');
  need(current.startTicks === image(h.support).startTicks, 'MAIN_IDENTITY_DRIFT');
  process.exitCode = result.exitCode;
  if (result.next) execPhase(output, manifest, result.next, { sequence: attempt.sequence + 1, previous: result.receipt });
}
export function continuationRehash(output, manifest) {
  const basis = continuationBasis(output, manifest);
  assertPin(basis.ledger, LIMITS.ledger);
  const pins = read(basis.ledger.file).trim().split('\n').map(JSON.parse), seen = new Set();
  need(pins.length <= 50000, 'CONTINUATION_LEDGER_BOUND');
  let checked = 0, checking = null;
  try {
    for (const pin of pins) {
      checking = pin; need(!seen.has(pin.file), 'CONTINUATION_DUPLICATE_INPUT');
      seen.add(pin.file); assertPin(pin, 256 * 1024 ** 2); checked++;
    }
  } catch (error) {
    error.continuationInputFailure = { ledger: basis.ledger, requiredRecords: pins.length, checkedRecords: checked,
      failedInput: checking, stable: false, complete: false };
    throw error;
  }
  const history = inspectPhaseHistory(output, manifest);
  if (history.chain) for (const entry of phaseChainWithBasis(output, binding(output, manifest), history.chain.tip, true).entries)
    continuationTools(json(entry.pin.file));
  need(!basis.plan.runtime || pins.filter(row => equal(row, basis.plan.runtime)).length === 1,
    'CONTINUATION_RUNTIME_MISSING');
  return { stable: true, complete: true, records: pins.length, ledger: basis.ledger,
    runtime: basis.plan.runtime ? { role: 'EXACT_BASELINE_NODE_WHOLE_SHA256', records: 1,
      bytesHashed: basis.plan.runtime.bytes, stable: true, expected: basis.plan.runtime } : null,
    assets: { records: pins.length - (basis.plan.runtime ? 1 : 0),
      bytesHashed: pins.reduce((sum, row) => sum + (row.file === basis.plan.runtime?.file ? 0 : row.bytes), 0) } };
}
export async function finalizeContinuation(output) {
  const manifest = loadManifest(output);
  need(equal(manifest.continuation, continuationBinding()), 'CONTINUATION_MODE_REQUIRED');
  let stage = 'generic-finalization';
  try {
    const generic = await finalize(output);
    const owned = json(assertPin(generic.cleanup).file);
    const nativeSuccess = generic.allOwnedUnitsProcessesExited && owned.allOwnedUnitsProcessesExited &&
      owned.originalExecution?.closeObserved === true && owned.originalExecution.code === 0 &&
      !owned.primaryFailure && !owned.resourceViolation && !owned.originalCleanupFailure;
    stage = 'continuation-input-stability';
    const inputs = continuationRehash(output, manifest), history = inspectPhaseHistory(output, manifest);
    need(history.integrity && history.complete, 'CONTINUATION_HISTORY_INCOMPLETE');
    stage = 'continuation-state-reconstruction';
    let reconstructed = null;
    if (history.successfulTerminal) {
      const expected = await continuationExpectedReference();
      if (json(join(output, 'checkpoints/continuation-basis.json')).data.predecessor)
        await loadContinuationPredecessor();
      reconstructed = continuationReconstruct(output, manifest, { expected });
    }
    const basis = continuationBasis(output, manifest), state = reconstructed?.state ?? null;
    const success = nativeSuccess && Boolean(reconstructed);
    let staticProofComplete = false, resolved = null;
    if (success && basis.plan.finalSegment) {
      resolved = assertPin(state.result, LIMITS.facts);
      const proof = json(resolved.file).data;
      staticProofComplete = history.chain.terminalPhase === 'resolve' &&
        proof.candidateComplete === true && proof.requiredModules === basis.verified.jobIndex.count &&
        proof.publicInventorySha256 === basis.publicInventorySha256 && inputs.stable && inputs.complete;
    }
    const result = { protocol: manifest.continuation, cleanup: pin(join(output, 'audit-final.private.json')),
      inputs, history, segment: basis.plan.segment, segmentComplete: Boolean(success),
      nativeSuccess: Boolean(nativeSuccess), nativeExecution: owned.originalExecution,
      originalPrimaryFailure: owned.primaryFailure ?? null, originalResourceViolation: owned.resourceViolation ?? null,
      nextSegment: success ? basis.plan.nextSegment : null, nextBatch: success ? basis.plan.nextBatch : null,
      state: reconstructed?.statePin ?? null, terminalResult: reconstructed?.terminalResult ?? null,
      reconstructionSha256: reconstructed?.reconstructionSha256 ?? null,
      resolved, staticProofComplete, compileAccepted: false, successfulCompilation: false,
      providerAcceptance: false, browserAcceptance: false, adopted: false };
    receipt(join(output, 'continuation-final.private.json'), result, LIMITS.facts); return result;
  } catch (error) {
    try { receipt(join(output, 'continuation-final-failure.private.json'), { stage,
      failure: { code: error.code, message: error.message },
      ...(error.continuationInputFailure ? { inputs: error.continuationInputFailure } : {}),
      genericCleanup: fs.existsSync(join(output, 'audit-final.private.json')) ?
        pin(join(output, 'audit-final.private.json')) : null, staticProofComplete: false, compileAccepted: false }, LIMITS.facts); }
    catch (recording) {
      try { Object.defineProperty(error, 'continuationRecordingFailure', { value: { code: recording.code, message: recording.message } }); } catch {}
    }
    throw error;
  }
}
export function validateContinuationOptions(output, options) {
  const segment = options.continuationSegment ?? 2;
  const start = options.continuationStartBatch ?? (segment === 2 ? CONTINUATION_PREDECESSOR.nextBatch : 10);
  const count = options.continuationMaxBatches ?? 1;
  need(options.staticContinuation && Number.isSafeInteger(segment) && segment >= 2 && segment < 176 &&
    Number.isSafeInteger(start) && start >= 10 && Number.isSafeInteger(count) && count > 0 && start + count <= 176 &&
    output === continuationRoot + '-segment-' + String(segment).padStart(5, '0') &&
    (segment === 2 ? options.continuationPrevious === CONTINUATION_PREDECESSOR.root &&
      start === CONTINUATION_PREDECESSOR.nextBatch :
      options.continuationPrevious === continuationRoot + '-segment-' + String(segment - 1).padStart(5, '0')) &&
    Object.keys(options).every(key => ['staticContinuation', 'continuationSegment', 'continuationPrevious',
      'continuationStartBatch', 'continuationMaxBatches'].includes(key)),
  'EXACT_CONTINUATION_TARGET');
}
export function parseContinuationArguments(args = process.argv.slice(2)) {
  const next = [], options = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--static-continuation') { need(!options.staticContinuation, 'CONTINUATION_DUPLICATE_FLAG'); options.staticContinuation = true; }
    else if (['--continuation-segment', '--continuation-previous', '--continuation-start-batch',
      '--continuation-max-batches'].includes(args[i])) {
      const key = { '--continuation-segment': 'continuationSegment', '--continuation-previous': 'continuationPrevious',
        '--continuation-start-batch': 'continuationStartBatch', '--continuation-max-batches': 'continuationMaxBatches' }[args[i]];
      need(options[key] === undefined && args[i + 1] !== undefined, 'CONTINUATION_ARGUMENT');
      options[key] = key === 'continuationPrevious' ? resolve(args[++i]) : Number(args[++i]);
    } else next.push(args[i]);
  }
  return { ...parseOrdinaryArguments(next), ...options };
}
function continuationConstructionRecipe(manifest) {
  // These fields are replaced by the new manifest after full seal/admission.
  const { files, sources, ...recipe } = manifest;
  for (const key of ['comparisonRule', 'ordinaryAndRule', 'orderedAndRule', 'orderedReferenceProtocol', 'v3StreamView',
    'diagnosticIndex', 'reuseAudit', 'astPaged', 'astForensic', 'astRefinement']) delete recipe[key];
  return recipe;
}
export async function continuationPreparationReference() {
  const seal = continuationSeal(), knownFacts = await continuationAdmission(seal);
  return {
    expected: { spec: seal.spec, verified: seal.verified, knownFacts,
      publicInventorySha256: seal.publicInventorySha256, manifest: { node: seal.manifest.node } },
    manifestRecipe: continuationConstructionRecipe(seal.manifest),
    inputs: seal.inputs, jobs: seal.jobs, replacements: seal.replacements,
    referencePins: seal.retainedPins, referenceHistory: seal.history,
  };
}
async function continuationPreparationPrevious(priorRoot, reference) {
  const extra = new Map();
  const keep = row => {
    const previous = extra.get(row.file);
    need(!previous || previous.bytes === row.bytes && previous.sha256 === row.sha256, 'CONTINUATION_PIN_CONFLICT');
    extra.set(row.file, row);
  };
  let admitted, predecessor = null;
  if (priorRoot === CONTINUATION_PREDECESSOR.root) {
    const closure = await loadContinuationPredecessor();
    admitted = continuationPredecessorResume(reference.expected);
    predecessor = continuationPredecessorSummary(admitted);
    closure.pins.forEach(keep);
  } else {
    if (json(join(priorRoot, 'checkpoints/continuation-basis.json')).data.predecessor)
      await loadContinuationPredecessor();
    admitted = continuationResume(priorRoot, reference.expected);
    predecessor = admitted.basis.predecessor ?? null;
  }
  const { finalPin, final, state, basis, manifest } = admitted;
  const priorOutputs = [...basis.priorOutputs, priorRoot];
  for (const row of [finalPin, final.state, final.cleanup, pin(join(priorRoot, 'build-inputs.private.json')),
    admitted.ownedPin, ...continuationOwnReadPins(priorRoot, manifest, admitted.history, final),
    basis.ledger, pin(join(priorRoot, 'checkpoints/continuation-basis.json'))]) keep(row);
  for (const line of read(basis.ledger.file).trim().split('\n')) keep(JSON.parse(line));
  manifest.sources.forEach(keep);
  for (const entry of phaseChainWithBasis(priorRoot, binding(priorRoot, manifest), final.history.chain.tip, false).entries) {
    keep(entry.pin); keep(entry.start);
    const report = json(entry.pin.file);
    if (report.result) keep(report.result);
    if (report.loadedToolFiles?.manifest) keep(report.loadedToolFiles.manifest);
  }
  for (const fact of state.facts) if (fact) {
    keep(fact.receipt);
    if (fact.result?.sha256) { keep(fact.result); keep(fact.manifestPin); }
  }
  continuationResumeBatchPins(state.batches, reference.expected.knownFacts, state.facts, priorOutputs).forEach(keep);
  return { facts: state.facts, batches: state.batches, nextBatch: state.nextBatch, nextSegment: final.nextSegment,
    priorOutputs, priorResume: { root: priorRoot, final: finalPin }, predecessor, extraPins: [...extra.values()] };
}
function continuationResumeBatchPins(batches, knownFacts, facts, outputs) {
  need(Array.isArray(batches) && batches.length <= Math.ceil(LIMITS.modules / 8),
    'CONTINUATION_RESUME_BATCH_PINS');
  const pins = [], prefixBatches = Math.floor(knownFacts.length / 8);
  for (let index = 0; index < batches.length; index++) {
    const row = batches[index];
    need(row && row.batch === index && Array.isArray(row.references), 'CONTINUATION_RESUME_BATCH_PINS');
    if (index < prefixBatches) {
      need(equal(row, { batch: index, references: knownFacts.slice(index * 8, index * 8 + 8),
        authenticatedPrefixOnly: true }), 'CONTINUATION_RESUME_PREFIX_BATCH');
      continue;
    }
    need(row.authenticatedPrefixOnly === undefined && outputs.includes(row.output) &&
      equal(row.references.map(continuationFactKey), facts.slice(index * 8, index * 8 + 8).map(continuationFactKey)),
    'CONTINUATION_RESUME_STAGED_BATCH');
    for (const [descriptor, file, bound] of [
      [row.result, join(row.output, 'checkpoints', `extract-${String(index).padStart(5, '0')}.json`), LIMITS.facts],
      [row.manifestPin, join(row.output, 'build-inputs.private.json'), LIMITS.manifest],
    ]) {
      need(descriptor?.file === file && isAbsolute(file) && resolve(file) === file &&
        Number.isSafeInteger(descriptor.bytes) && descriptor.bytes >= 0 && descriptor.bytes <= bound &&
        /^[a-f0-9]{64}$/.test(descriptor.sha256), 'CONTINUATION_RESUME_REQUIRED_BATCH_PIN');
      pins.push(assertPin(descriptor, bound));
    }
  }
  return pins;
}
export async function prepareContinuation(output, input, options) {
  validateContinuationOptions(output, options);
  need(input === join(workspace, BASIS.root), 'AUTHORITATIVE_R5_PATH');
  const reference = await continuationPreparationReference(), { expected } = reference;
  const knownFacts = expected.knownFacts;
  const segment = options.continuationSegment ?? 2;
  let facts = knownFacts, batches = [], priorOutputs = [], extra = [];
  let priorResume = null, predecessor = null, frontier = Math.floor(expected.spec.known / 8);
  if (segment > 0) {
    const prior = await continuationPreparationPrevious(options.continuationPrevious, reference);
    need(prior.nextSegment === segment && prior.nextBatch !== null, 'CONTINUATION_RESUME_CERTIFICATE');
    frontier = prior.nextBatch; facts = prior.facts; batches = prior.batches;
    priorOutputs = prior.priorOutputs; priorResume = prior.priorResume; predecessor = prior.predecessor;
    extra = prior.extraPins;
  } else {
    for (let batch = 0; batch < Math.floor(expected.spec.known / 8); batch++)
      batches[batch] = { batch, references: knownFacts.slice(batch * 8, batch * 8 + 8), authenticatedPrefixOnly: true };
  }
  const external = continuationMergePins([...reference.inputs, ...knownFacts.map(row => row.receipt), ...extra]);
  need((options.continuationStartBatch ?? frontier) === frontier, 'CONTINUATION_FRONTIER');
  const plan = planContinuation(reference.jobs, expected.spec.known, segment, [...external.values()], {
    startBatch: frontier, maxBatches: options.continuationMaxBatches ?? 1, runtime: expected.manifest.node });
  const directory = freshRoot(output), h = await helpers(); setOutputBudget(directory);
  for (const part of ['empty', 'tmp', 'receipts', 'source/components/ibiz-next-vue3'])
    fs.mkdirSync(join(output, part), { recursive: true, mode: 0o700 });
  write(join(output, 'executor.private.mjs'), nativeRead(self));
  const planFile = join(workspace, h.linked.BASIS.plan);
  assertPin({ file: planFile, sha256: h.linked.BASIS.planSha256 });
  write(join(output, 'r11-plan.private.json'), nativeRead(planFile));
  const snapshots = [];
  for (const file of ['audit-vue3-materialized-exports.mjs', 'tests/audit-vue3-materialized-exports.test.mjs',
    'docs/L02-MATERIALIZED-EXPORT-AUDIT-20261203.md', 'records/l02-materialized-export-audit-20261203.json']) {
    const target = join(output, 'reviewed-inputs', file); write(target, nativeRead(join(workspace, 'scripts', file))); snapshots.push(pin(target));
  }
  const ledgerFile = join(output, 'continuation-inputs.private.jsonl');
  write(ledgerFile, [...external.values()].map(row => JSON.stringify(row) + '\n').join(''));
  const ledgerPin = pin(ledgerFile, LIMITS.ledger);
  const id = randomUUID().replaceAll('-', '');
  const manifest = { ...reference.manifestRecipe, output, workspace, mode: 'compile', auditMode: 'STATIC_EXPORT_AUDIT_ONLY',
    continuation: continuationBinding(), continuationPlanSha256: hash(JSON.stringify(plan)),
    files: [], sources: [pin(join(expected.spec.root, 'build-inputs.private.json')), ...snapshots],
    builderSha256: pin(join(output, 'executor.private.mjs')).sha256,
    compileUnit: `aibiz-l02-export-audit-${id}.service`, controllerUnit: `aibiz-l02-export-audit-controller-${id}.service`,
    launcherImage: image(h.support), outerNamespaces: Object.fromEntries(['net', 'mnt', 'pid']
      .map(name => [name, fs.readlinkSync(`/proc/self/ns/${name}`)])) };
  receipt(join(output, 'build-inputs.private.json'), manifest);
  receipt(join(output, 'deadline.private.json'), { deadlineAt: Date.now() + LIMITS.phaseMs });
  checkpoint(output, manifest, 'continuation-basis', { referenceRoot: expected.spec.root, knownRoot: expected.spec.root,
    referenceSpec: expected.spec, verified: expected.verified, referencePins: reference.referencePins,
    referenceHistory: reference.referenceHistory, known: expected.spec.known, knownFacts,
    facts, batches, priorOutputs, priorResume, predecessor, replacements: reference.replacements, ledger: ledgerPin, plan,
    publicInventorySha256: expected.publicInventorySha256 }, [ledgerPin], LIMITS.manifest);
  return manifest;
}
async function launchContinuation(output, input, options) {
  const manifest = await prepareContinuation(output, input, options), args = controllerArguments(output, manifest);
  receipt(join(output, 'controller-command.private.json'), { executable: '/usr/bin/systemd-run', args });
  process.execve('/usr/bin/systemd-run', ['/usr/bin/systemd-run', ...args], {
    PATH: process.env.PATH, LANG: 'C.UTF-8', XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR ?? `/run/user/${process.getuid()}`,
    DBUS_SESSION_BUS_ADDRESS: process.env.DBUS_SESSION_BUS_ADDRESS ?? `unix:path=/run/user/${process.getuid()}/bus`,
  });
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
  return current;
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
  if (manifest.reuseAudit) {
    need(manifest.reuseAudit === REUSE_R2.root, 'UNAPPROVED_REUSE_ROOT');
    inspectReuseSource(REUSE_R2, row => add(row));
  }
  if (manifest.astForensic) {
    const basis = authenticateForensicBasis({ index: AST_FORENSIC.index,
      data: jobs[AST_FORENSIC.index], sha256: hash(JSON.stringify(jobs[AST_FORENSIC.index])) }, row => add(row));
    checkpoint(output, manifest, 'ast-forensic-basis', basis, basis.inputs, LIMITS.facts);
  }
  if (manifest.comparisonView) {
    const basis = authenticateComparisonViewBasis({ index: COMPARISON_VIEW_REFERENCE.index,
      data: jobs[COMPARISON_VIEW_REFERENCE.index], sha256: hash(JSON.stringify(jobs[COMPARISON_VIEW_REFERENCE.index])) },
    row => add(row));
    checkpoint(output, manifest, 'comparison-view-basis', basis, basis.inputs, LIMITS.facts);
  }
  if (manifest.orderedAndRule) {
    need(equal(manifest.orderedAndRule, orderedAndRuleBinding()), 'ORDERED_AND_RULE_SUBSTITUTION');
    const retained = authenticateComparisonViewBasis({ index: COMPARISON_VIEW_REFERENCE.index,
      data: jobs[COMPARISON_VIEW_REFERENCE.index], sha256: hash(JSON.stringify(jobs[COMPARISON_VIEW_REFERENCE.index])) },
    row => add(row));
    const witness = comparisonWitness(output, manifest, false);
    checkpoint(output, manifest, 'ordered-and-basis', { rule: manifest.orderedAndRule, retained,
      producer: { phase: witness.phase, sequence: witness.sequence, start: witness.start } }, retained.inputs, LIMITS.facts);
  }
  if (manifest.v3StreamView) {
    need(equal(manifest.v3StreamView, v3StreamBinding()), 'V3_STREAM_MODE_BINDING');
    const basis = authenticateV3StreamBasis({ index: V3_STREAM_REFERENCE.index,
      data: jobs[V3_STREAM_REFERENCE.index], sha256: hash(JSON.stringify(jobs[V3_STREAM_REFERENCE.index])) }, row => add(row));
    basis.producer = { phase: 'verify', sequence: 0, start: pin(phaseStartPath(output, 0, 'verify')) };
    checkpoint(output, manifest, 'v3-view-basis', basis, basis.compactInputs, LIMITS.facts);
  }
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
export const LARGE_ROUTE = Object.freeze({ code: 64 * 1024, map: 256 * 1024 });
const largeSides = ['pre', 'post', 'pre-map', 'post-map', 'pair'];
export function extractionRoute(job, limits = LARGE_ROUTE) {
  need(Number.isSafeInteger(limits.code) && limits.code > 0 && Number.isSafeInteger(limits.map) && limits.map > 0,
    'ROUTE_THRESHOLD');
  const sizes = { pre: job.code.bytes, post: job.after.output.bytes,
    preMap: job.map?.bytes ?? 0, postMap: job.after.map?.bytes ?? 0 };
  need(Object.values(sizes).every(value => Number.isSafeInteger(value) && value >= 0), 'ROUTE_PIN_SIZE');
  return { large: ['module', 'bridge'].includes(job.kind) &&
    (sizes.pre >= limits.code || sizes.post >= limits.code || sizes.preMap >= limits.map || sizes.postMap >= limits.map),
  sizes, limits };
}
export function semanticRevision() {
  return hash(JSON.stringify({ perCode: LIMITS.perCode, extract: extractFacts.toString(),
    structure: structuralHash.toString(), label: label.toString(), map: verifyMap.toString(),
    side: extractSide.toString(), comparison: comparePair.toString() }));
}
export function proveSemanticContract(t, oldProgram) {
  const names = ['extractFacts', 'structuralHash', 'verifyMap', 'label', 'LIMITS',
    'need', 'fail', 'hash', 'normalizeMapSources'], signatures = [];
  function signaturesFor(code) {
    const ast = t.babel.parseSync(code, { configFile: false, babelrc: false, sourceType: 'module' });
    return names.map(name => {
      let definition;
      for (let node of ast.program.body) {
        if (node.type === 'ExportNamedDeclaration') node = node.declaration ?? node;
        if (node.type === 'FunctionDeclaration' && node.id.name === name) definition = node;
        if (node.type === 'VariableDeclaration') {
          const item = node.declarations.find(row => row.id.type === 'Identifier' && row.id.name === name);
          if (item) definition = item;
        }
      }
      need(definition, 'SEMANTIC_DEFINITION_MISSING', name);
      return { name, sha256: structuralHash(t.babel, { program: definition }) };
    });
  }
  const old = signaturesFor(read(oldProgram)), current = signaturesFor(read(self));
  need(equal(old, current), 'EXTRACTOR_SEMANTIC_DRIFT');
  signatures.push(...old);
  return { revision: semanticRevision(), unchangedFunctions: signatures,
    oldProgram: pin(oldProgram), parser: '@babel/core from the authenticated existing tool seal',
    equivalence: 'Unchanged Babel facts/scoping/hash/map functions; side resolver and pair equivalence covered by pinned real fixtures' };
}
function assertManifestComparisonRule(output, manifest, manifestSha256) {
  let pinned = manifestComparisonRules.get(manifest);
  if (!pinned) {
    const file = join(output, 'build-inputs.private.json'), actual = json(file), sealed = pin(file);
    need(sealed.sha256 === manifestSha256, 'IF_COMPARISON_MANIFEST_DRIFT');
    pinned = { output, sha256: sealed.sha256, rule: JSON.stringify(actual.comparisonRule ?? null),
      view: JSON.stringify(actual.comparisonView ?? null), ordered: JSON.stringify(actual.orderedAndRule ?? null),
      reference: JSON.stringify(actual.orderedReferenceProtocol ?? null) };
    manifestComparisonRules.set(manifest, pinned);
  }
  need(pinned.output === output && pinned.sha256 === manifestSha256 &&
    pinned.rule === JSON.stringify(manifest.comparisonRule ?? null) &&
    pinned.view === JSON.stringify(manifest.comparisonView ?? null) &&
    pinned.ordered === JSON.stringify(manifest.orderedAndRule ?? null) &&
    pinned.reference === JSON.stringify(manifest.orderedReferenceProtocol ?? null), 'IF_COMPARISON_RULE_SUBSTITUTION');
}
function extractionContext(output, manifest, verified, envelope) {
  need(hash(JSON.stringify(envelope.data)) === envelope.sha256, 'JOB_ENVELOPE_DRIFT');
  const basis = binding(output, manifest); assertManifestComparisonRule(output, manifest, basis.manifest);
  if (manifest.comparisonRule) need(comparisonRuleMatches(manifest.comparisonRule), 'IF_COMPARISON_RULE_SUBSTITUTION');
  if (manifest.orderedAndRule) need(equal(manifest.orderedAndRule, orderedAndRuleBinding()) &&
    equal(manifest.comparisonRule, manifest.orderedAndRule.baseRule), 'ORDERED_AND_RULE_SUBSTITUTION');
  if (manifest.orderedReferenceProtocol) need(equal(manifest.orderedReferenceProtocol, orderedReferenceProtocolBinding()) &&
    equal(manifest.orderedAndRule, manifest.orderedReferenceProtocol.rule), 'ORDERED_REFERENCE_PROTOCOL');
  return { binding: basis, jobIndex: envelope.index, jobSha256: envelope.sha256,
    semantic: semanticRevision(), verified: pin(join(output, 'checkpoints/verified.json')).sha256,
    ...(manifest.comparisonRule ? { comparisonRule: manifest.comparisonRule } : {}),
    ...(manifest.comparisonView ? { comparisonView: manifest.comparisonView } : {}),
    ...(manifest.orderedAndRule ? { orderedAndRule: manifest.orderedAndRule } : {}),
    ...(manifest.orderedReferenceProtocol ? { orderedReferenceProtocol: manifest.orderedReferenceProtocol } : {}) };
}
function moduleFactPath(output, index) { return join(output, 'module-facts', String(index).padStart(5, '0') + '.json'); }
function createComparisonWitness(output, manifest, phase, attempt, start) {
  const basis = binding(output, manifest);
  assertManifestComparisonRule(output, manifest, basis.manifest);
  const checkedStart = checkPhaseStart(output, basis, { sequence: attempt.sequence, phase,
    previous: attempt.previous }, start);
  const entries = attempt.previous ? phaseChainWithBasis(output, basis, attempt.previous, false).entries : [];
  need(entries.length === attempt.sequence &&
    (!entries.length ? phase === 'verify' : entries.at(-1).nextPhase === phase), 'IF_COMPARISON_ACTIVE_CHAIN');
  return { output, basis, phase, sequence: attempt.sequence, start: checkedStart.pin,
    previous: attempt.previous, entries };
}
function comparisonWitness(output, manifest, allowTerminal = true) {
  const basis = binding(output, manifest);
  if (activeComparisonPhase) {
    const current = activeComparisonPhase;
    need(current.output === output && equal(current.basis, basis), 'IF_COMPARISON_ACTIVE_BASIS');
    checkPhaseStart(output, basis, current, current.start);
    return current;
  }
  need(allowTerminal, 'IF_COMPARISON_ACTIVE_START_REQUIRED');
  const history = inspectPhaseHistory(output, manifest);
  need(history.integrity && history.complete && history.chain && history.terminal,
    'IF_COMPARISON_AUTHENTICATED_CHAIN_REQUIRED');
  const chain = phaseChainWithBasis(output, basis, history.chain.tip, true);
  return { output, basis, phase: null, sequence: null, start: null, entries: chain.entries };
}
function anchoredComparisonProducer(output, manifest, expectedPhase, producer, result, writing = false) {
  const witness = comparisonWitness(output, manifest, !writing);
  need(producer?.phase === expectedPhase && Number.isSafeInteger(producer.sequence), 'IF_COMPARISON_STAGE_PRODUCER');
  if (writing) {
    need(witness.phase === expectedPhase && producer.sequence === witness.sequence &&
      equal(producer.start, witness.start), 'IF_COMPARISON_ACTIVE_START_REQUIRED');
    return { producer: { phase: witness.phase, sequence: witness.sequence, start: witness.start }, witness };
  }
  const matches = witness.entries.filter(row => row.phase === expectedPhase);
  need(matches.length === 1 && matches[0].sequence === producer.sequence &&
    equal(matches[0].start, producer.start), 'IF_COMPARISON_STAGE_SEAL');
  const entry = matches[0], actual = assertPin(entry.pin), report = json(actual.file);
  assertPin(entry.start);
  need(entry.ok && entry.exitCode === 0 && report.ok === true && report.exitCode === 0 &&
    report.schema === 'audit-phase-attempt-v2' && report.phase === expectedPhase &&
    report.sequence === entry.sequence && equal(report.binding, witness.basis) &&
    equal(report.start, entry.start) && equal(report.result, result), 'IF_COMPARISON_STAGE_SEAL');
  return { report: actual, start: entry.start, witness };
}
function comparisonPairEvidence(output, manifest, verified, envelope, facts, inputs, provenance, writing = false) {
  need(provenance?.staged === true, 'IF_COMPARISON_STAGED_FACT_REQUIRED');
  const phase = `large-${String(envelope.index).padStart(5, '0')}-pair`;
  const file = join(output, 'checkpoints', phase + '.json'), expected = inputs.find(row => row.file === file);
  need(expected, 'IF_COMPARISON_PAIR_RECEIPT_MISSING');
  const actual = assertPin(expected, LIMITS.facts), pair = json(file);
  need(equal(pair.binding, binding(output, manifest)) &&
    equal(pair.data.context, extractionContext(output, manifest, verified, envelope)) && pair.data.side === 'pair' &&
    equal(pair.data.payload, facts) && pair.data.payloadSha256 === hash(JSON.stringify(facts)),
  'IF_COMPARISON_PAIRED_FACT_SUBSTITUTION');
  anchoredComparisonProducer(output, manifest, phase, pair.data.producer, actual, writing);
  const prior = [];
  for (const side of ['pre', 'post', 'pre-map', 'post-map']) {
    const priorPhase = `large-${String(envelope.index).padStart(5, '0')}-${side}`;
    const pinRow = pair.data.previous[prior.length];
    need(pinRow?.file === join(output, 'checkpoints', priorPhase + '.json'), 'IF_COMPARISON_PRIOR_STAGE');
    const saved = assertPin(pinRow, LIMITS.facts), row = json(saved.file);
    need(equal(row.binding, pair.binding) && equal(row.data.context, pair.data.context) &&
      row.data.side === side && equal(row.data.previous, prior) &&
      row.data.payloadSha256 === hash(JSON.stringify(row.data.payload)), 'IF_COMPARISON_PRIOR_STAGE');
    anchoredComparisonProducer(output, manifest, priorPhase, row.data.producer, saved);
    const payload = side === 'pre' ? facts.pre : side === 'post' ? facts.post :
      side === 'pre-map' ? facts.maps.pre : facts.maps.post;
    need(equal(payload, row.data.payload), 'IF_COMPARISON_PAIRED_FACT_SUBSTITUTION');
    prior.push(saved);
  }
  need(equal(pair.data.previous, prior) && equal(inputs, [...prior, actual]), 'IF_COMPARISON_PRIOR_COMPLETENESS');
}
function legacyComparisonProvenance(rule, spec, contract, origin) {
  return { reused: true, sourceBuilder: spec.pins['executor.private.mjs'], contract,
    originallyCompleteBatch: Boolean(origin.completedBatch),
    comparisonReuse: { rule, mode: origin.accepted ? 'LEGACY_RAW_EQUAL_ONLY' : 'LEGACY_UNACCEPTED',
      newDigestComputed: false, sourceIndex: origin.index, sourceReceipt: origin.receipt } };
}
function validateLegacyComparisonFact(output, manifest, verified, envelope, facts, inputs, provenance, writing = false) {
  need(comparisonRuleMatches(manifest.comparisonRule), 'IF_COMPARISON_RULE_SUBSTITUTION');
  need(Number.isInteger(envelope.index) && envelope.index >= 0 && envelope.index < REUSE_R2.count,
    'IF_COMPARISON_LEGACY_PREFIX');
  need(!facts.pre.ifComparison && !facts.post.ifComparison && !facts.rawControl && !facts.comparisonDecision &&
    provenance?.reused === true && provenance.comparisonReuse?.newDigestComputed === false &&
    manifest.reuseAudit && Array.isArray(inputs) && inputs.length > 0,
  'IF_COMPARISON_AUTHENTICATED_LEGACY_REQUIRED');
  const witness = comparisonWitness(output, manifest, !writing);
  let catalog;
  if (writing) {
    catalog = activeComparisonReuse;
    need(catalog && catalog.output === output && catalog.witness === witness && witness.phase === 'reuse',
      'IF_COMPARISON_AUTHENTICATED_LEGACY_REQUIRED');
  } else {
    const file = join(output, 'checkpoints/reuse-prefix.json'), actual = pin(file), saved = json(file);
    need(equal(saved.binding, witness.basis) && saved.data.comparisonOrigins,
      'IF_COMPARISON_AUTHENTICATED_LEGACY_REQUIRED');
    const data = saved.data, seal = data.comparisonOrigins;
    anchoredComparisonProducer(output, manifest, 'reuse', seal.producer, actual);
    if (witness.legacyCatalog) {
      catalog = witness.legacyCatalog;
      need(equal(catalog.checkpoint, actual), 'IF_COMPARISON_LEGACY_CHECKPOINT_DRIFT');
    } else {
      const spec = seal.spec;
      need(spec?.root === manifest.reuseAudit && spec.root === data.source &&
        spec.count === data.count && spec.count > 0 && spec.count <= REUSE_R2.count &&
        spec.pins?.['executor.private.mjs'] === REUSE_R2.pins['executor.private.mjs'] &&
        (spec.root !== REUSE_R2.root || equal(spec, REUSE_R2)), 'IF_COMPARISON_LEGACY_SOURCE_BASIS');
      const allowed = new Map();
      for (const row of data.inputs) {
        need(!allowed.has(row.file), 'IF_COMPARISON_LEGACY_INPUT_DUPLICATE'); allowed.set(row.file, row);
      }
      for (const [name, sha256] of Object.entries(spec.pins)) {
        const expected = { file: join(spec.root, name), sha256 }, recorded = allowed.get(expected.file);
        need(recorded?.sha256 === sha256, 'IF_COMPARISON_LEGACY_SOURCE_BASIS'); assertPin(recorded);
      }
      const oldVerified = json(join(spec.root, 'checkpoints/verified.json'));
      const oldBasis = { builder: spec.pins['executor.private.mjs'], manifest: spec.pins['build-inputs.private.json'] };
      need(equal(oldVerified.binding, oldBasis) && seal.origins.length === spec.count &&
        seal.origins.every((row, index) => row.index === index), 'IF_COMPARISON_LEGACY_SOURCE_BASIS');
      const progressRows = read(join(spec.root, 'fact-progress.private.jsonl')).trim().split('\n').filter(Boolean).map(JSON.parse);
      need(progressRows.length === spec.count, 'IF_COMPARISON_LEGACY_PREFIX');
      catalog = { checkpoint: actual, spec, contract: data.contract, origins: seal.origins, allowed,
        oldVerified: oldVerified.data, oldBasis, progressRows };
      witness.legacyCatalog = catalog;
    }
  }
  const { spec, contract } = catalog, origin = catalog.origins[envelope.index];
  need(spec.root === manifest.reuseAudit && spec.count > envelope.index && origin?.index === envelope.index &&
    origin.jobSha256 === envelope.sha256 && contract.revision === semanticRevision() &&
    contract.oldProgram.sha256 === REUSE_R2.pins['executor.private.mjs'] &&
    equal(provenance, legacyComparisonProvenance(manifest.comparisonRule, spec, contract, origin)),
  'IF_COMPARISON_LEGACY_PROVENANCE');
  const requiredInputs = [origin.receipt, ...[origin.completedBatch, origin.completedPhase].filter(Boolean)];
  need(equal(inputs, requiredInputs), 'IF_COMPARISON_LEGACY_INPUTS');
  const oldBasis = catalog.oldBasis, oldVerified = catalog.oldVerified;
  const progressRow = catalog.progressRows[envelope.index];
  assertPin({ file: join(spec.root, 'fact-progress.private.jsonl'), sha256: spec.pins['fact-progress.private.jsonl'] });
  need(progressRow?.index === envelope.index && progressRow.batch === Math.floor(envelope.index / oldVerified.jobIndex.batchSize) &&
    progressRow.id === envelope.data.id && equal(progressRow.receipt, origin.receipt) &&
    progressRow.accepted === origin.accepted && origin.receipt.file === moduleFactPath(spec.root, envelope.index),
  'IF_COMPARISON_LEGACY_PROGRESS');
  const shard = oldVerified.jobIndex.shards[Math.floor(envelope.index / oldVerified.jobIndex.batchSize)];
  need(catalog.allowed.get(shard.file)?.sha256 === shard.sha256, 'IF_COMPARISON_LEGACY_JOB');
  assertPin(shard, LIMITS.shard);
  const oldJob = readBatch(spec.root, oldVerified.jobIndex,
    Math.floor(envelope.index / oldVerified.jobIndex.batchSize)).find(row => row.index === envelope.index);
  need(oldJob && oldJob.sha256 === envelope.sha256 && equal(oldJob.data, envelope.data), 'IF_COMPARISON_LEGACY_JOB');
  for (const expected of requiredInputs) {
    need(catalog.allowed.get(expected.file)?.sha256 === expected.sha256, 'IF_COMPARISON_LEGACY_RECEIPT');
    assertPin(expected);
  }
  const old = json(origin.receipt.file);
  need(equal(old.binding, oldBasis) && old.jobIndex === envelope.index && old.jobSha256 === envelope.sha256 &&
    equal(old.facts, facts) && old.facts.accepted === origin.accepted &&
    old.facts.id === envelope.data.id && old.facts.pre.id === envelope.data.id && old.facts.post.id === envelope.data.id &&
    old.facts.pre.actualFile === envelope.data.code.file && old.facts.post.actualFile === envelope.data.after.output.file &&
    !old.facts.pre.ifComparison && !old.facts.post.ifComparison &&
    (!old.facts.accepted || (old.facts.pre.astHash && old.facts.pre.astHash === old.facts.post.astHash &&
      !old.facts.pre.findings.length && !old.facts.post.findings.length)), 'IF_COMPARISON_LEGACY_PAYLOAD');
  assertJobPins(envelope.data);
}
export function readModuleFact(output, manifest, verified, envelope) {
  const file = moduleFactPath(output, envelope.index), actual = pin(file, LIMITS.facts), row = json(file);
  need(equal(row.context, extractionContext(output, manifest, verified, envelope)) &&
    row.factsSha256 === hash(JSON.stringify(row.facts)) && row.facts.id === envelope.data.id &&
    row.facts.pre.id === envelope.data.id && row.facts.post.id === envelope.data.id &&
    row.facts.pre.actualFile === envelope.data.code.file &&
    row.facts.post.actualFile === envelope.data.after.output.file, 'MODULE_FACT_BINDING', file);
  for (const input of row.inputs) assertPin(input);
  need(manifest.orderedAndRule || !(row.facts.orderedAndDecision ||
    row.facts.pre.orderedAndComparison || row.facts.post.orderedAndComparison), 'ORDERED_AND_MODE_REQUIRED');
  need(manifest.orderedReferenceProtocol || !(row.facts.pre.referencePreparation || row.facts.post.referencePreparation),
    'ORDERED_REFERENCE_MODE_REQUIRED');
  if (manifest.comparisonRule) {
    if (!row.facts.pre.ifComparison && !row.facts.post.ifComparison)
      validateLegacyComparisonFact(output, manifest, verified, envelope, row.facts, row.inputs, row.provenance);
    else {
      if (manifest.orderedAndRule) {
        validateOrderedAndPair(row.facts, manifest.orderedAndRule);
        if (manifest.orderedReferenceProtocol) validatePreparedOrderedEvidence(output, manifest, verified, envelope, row.facts);
        validateOrderedAndEvidence(output, manifest, verified, envelope, row.facts);
      } else validateComparisonPair(row.facts, manifest.comparisonRule);
      comparisonPairEvidence(output, manifest, verified, envelope, row.facts, row.inputs, row.provenance);
    }
  }
  return { facts: row.facts, pin: actual, provenance: row.provenance };
}
export function storeModuleFact(output, manifest, verified, envelope, facts, inputs = [], provenance = null) {
  const context = extractionContext(output, manifest, verified, envelope);
  need(manifest.orderedAndRule || !(facts.orderedAndDecision ||
    facts.pre.orderedAndComparison || facts.post.orderedAndComparison), 'ORDERED_AND_MODE_REQUIRED');
  need(manifest.orderedReferenceProtocol || !(facts.pre.referencePreparation || facts.post.referencePreparation),
    'ORDERED_REFERENCE_MODE_REQUIRED');
  if (manifest.comparisonRule) {
    need(comparisonRuleMatches(manifest.comparisonRule), 'IF_COMPARISON_RULE_SUBSTITUTION');
    if (!facts.pre.ifComparison && !facts.post.ifComparison)
      validateLegacyComparisonFact(output, manifest, verified, envelope, facts, inputs, provenance, true);
    else {
      if (manifest.orderedAndRule) {
        validateOrderedAndPair(facts, manifest.orderedAndRule);
        if (manifest.orderedReferenceProtocol) validatePreparedOrderedEvidence(output, manifest, verified, envelope, facts);
        validateOrderedAndEvidence(output, manifest, verified, envelope, facts);
      } else validateComparisonPair(facts, manifest.comparisonRule);
      comparisonPairEvidence(output, manifest, verified, envelope, facts, inputs, provenance, true);
    }
  }
  const row = { context,
    factsSha256: hash(JSON.stringify(facts)), facts, inputs, provenance };
  const file = moduleFactPath(output, envelope.index);
  receipt(file, row, LIMITS.facts, 'COMPACT_FACT_BYTE_BOUND');
  const progressFile = join(output, 'fact-progress.private.jsonl');
  need(!fs.existsSync(progressFile) || fs.statSync(progressFile).size < 4 * 1024 ** 2, 'FACT_PROGRESS_BOUND');
  fs.appendFileSync(progressFile, JSON.stringify({ at: new Date().toISOString(),
    batch: Math.floor(envelope.index / verified.jobIndex.batchSize), index: envelope.index, id: envelope.data.id,
    before: envelope.data.code, after: envelope.data.after.output, accepted: facts.accepted, receipt: pin(file) }) +
    '\n', { mode: 0o600 });
}
function extractionInputs(output, verified) {
  const mapping = new Map([...readIndex(output, verified.mappingIndex)].map(row => [row.data.id, row.data.target]));
  const known = readVerifiedPins(output, verified);
  const outputs = new Map([...readIndex(output, verified.jobIndex)].map(row => [row.data.after.output.file, row.data.id]));
  return { mapping, known, outputs };
}
export function advanceBatch(output, manifest, verified, batch, t, thresholds = LARGE_ROUTE) {
  const { mapping, known, outputs } = extractionInputs(output, verified), jobs = readBatch(output, verified.jobIndex, batch);
  const rows = [], moduleReceipts = [];
  for (const envelope of jobs) {
    if (fs.existsSync(moduleFactPath(output, envelope.index))) {
      const saved = readModuleFact(output, manifest, verified, envelope);
      rows.push(saved.facts); moduleReceipts.push(saved.pin); continue;
    }
    if (extractionRoute(envelope.data, thresholds).large)
      return { rows, next: `large-${String(envelope.index).padStart(5, '0')}-pre` };
    need(!manifest.comparisonRule, 'IF_COMPARISON_STAGED_FACT_REQUIRED');
    const job = envelope.data; let facts;
    try {
      facts = pairFacts(t, job, mapping, outputs, providers(verified.providers), known);
    }
    catch (error) {
      const failed = { id: job.id, actualFile: job.code.file, imports: [], locals: [], explicit: [], stars: [],
        references: [], findings: [{ code: error.code ?? 'FACT_EXTRACTION_FAILURE', detail: error.message }], astHash: null };
      facts = { id: job.id, pre: failed, post: { ...failed, actualFile: job.after.output.file }, accepted: false };
    }
    storeModuleFact(output, manifest, verified, envelope, facts);
    const saved = readModuleFact(output, manifest, verified, envelope);
    moduleReceipts.push(saved.pin); rows.push(saved.facts);
  }
  const index = writeIndex(output, 'facts-' + String(batch).padStart(5, '0'),
    rows.map((facts, i) => ({ id: facts.id, receipt: moduleReceipts[i], factsSha256: hash(JSON.stringify(facts)) })));
  checkpoint(output, manifest, 'facts-' + String(batch).padStart(5, '0'),
    { schema: 'module-fact-references-v1', index, batch },
    [verified.jobIndex.shards[batch], ...index.shards, ...moduleReceipts]);
  return { rows, next: null };
}
export function extractBatch(output, manifest, verified, batch, t) {
  const result = advanceBatch(output, manifest, verified, batch, t);
  need(!result.next, 'LARGE_STAGES_REQUIRED', result.next); return result.rows;
}
export function runLargeStage(output, manifest, verified, index, side, t, observe = () => {}, producer = null) {
  need(largeSides.includes(side), 'LARGE_STAGE_SIDE');
  need(!fs.existsSync(join(output, 'checkpoints', `large-${String(index).padStart(5, '0')}-${side}.json`)),
    'DUPLICATE_LARGE_STAGE');
  const batch = Math.floor(index / verified.jobIndex.batchSize);
  const envelope = readBatch(output, verified.jobIndex, batch).find(row => row.index === index);
  need(envelope && !fs.existsSync(moduleFactPath(output, index)), 'LARGE_STAGE_JOB_OR_DUPLICATE');
  const job = envelope.data, context = extractionContext(output, manifest, verified, envelope);
  if (manifest.comparisonRule) {
    const witness = comparisonWitness(output, manifest, false);
    need(producer?.phase === witness.phase && producer?.sequence === witness.sequence &&
      witness.phase === `large-${String(index).padStart(5, '0')}-${side}`, 'IF_COMPARISON_ACTIVE_START_REQUIRED');
    producer = { phase: witness.phase, sequence: witness.sequence, start: witness.start };
  }
  need(['module', 'bridge'].includes(job.kind), 'LARGE_STAGE_KIND');
  const { mapping, known, outputs } = extractionInputs(output, verified);
  assertJobPins(job);
  const completed = [], data = {};
  for (const previous of largeSides.slice(0, largeSides.indexOf(side))) {
    const saved = readCheckpoint(output, manifest, `large-${String(index).padStart(5, '0')}-${previous}`, LIMITS.facts);
    need(equal(saved.data.context, context) && saved.data.side === previous &&
      equal(saved.data.previous, completed.map(row => row.pin)) &&
      saved.data.payloadSha256 === hash(JSON.stringify(saved.data.payload)), 'LARGE_STAGE_BINDING', previous);
    if (manifest.comparisonRule) {
      anchoredComparisonProducer(output, manifest, `large-${String(index).padStart(5, '0')}-${previous}`,
        saved.data.producer, saved.pin);
    }
    completed.push(saved); data[previous] = saved.data.payload;
  }
  observe({ event: 'start', index, side, sizes: extractionRoute(job).sizes, jobSha256: envelope.sha256 });
  let payload;
  if (side === 'pre' || side === 'post') payload = manifest.comparisonRule ?
    extractComparisonSide(t, job, side, mapping, outputs, providers(verified.providers), manifest.comparisonRule) :
    extractSide(t, job, side, mapping, outputs, providers(verified.providers));
  else if (side === 'pre-map') payload = verifyMap(t, job.code, job.map, known, data.pre.locations);
  else if (side === 'post-map') payload = verifyMap(t, job.after.output, job.after.map, known, data.post.locations);
  else payload = manifest.comparisonRule ?
    compareIfGrammarPair(job, data.pre, data.post, data['pre-map'], data['post-map'], manifest.comparisonRule) :
    comparePair(job, data.pre, data.post, data['pre-map'], data['post-map']);
  const name = `large-${String(index).padStart(5, '0')}-${side}`;
  if (manifest.comparisonRule) need(producer?.phase === name && Number.isInteger(producer.sequence),
    'IF_COMPARISON_STAGE_PRODUCER');
  checkpoint(output, manifest, name, { context, side, previous: completed.map(row => row.pin),
    ...(manifest.comparisonRule ? { producer } : {}),
    payloadSha256: hash(JSON.stringify(payload)), payload },
  [verified.jobIndex.shards[batch], ...completed.map(row => row.pin)], LIMITS.facts);
  const saved = pin(join(output, 'checkpoints', name + '.json'));
  if (side === 'pair') storeModuleFact(output, manifest, verified, envelope, payload,
    [...completed.map(row => row.pin), saved], { staged: true });
  observe({ event: 'finish', index, side, receipt: saved });
  return { next: side === 'pair' ? `extract-${String(batch).padStart(5, '0')}` :
    `large-${String(index).padStart(5, '0')}-${largeSides[largeSides.indexOf(side) + 1]}`, receipt: saved,
  facts: side === 'pair' ? payload : null };
}
export function authenticateComparisonViewBasis(envelope, collect = () => {}, spec = COMPARISON_VIEW_REFERENCE) {
  const inputs = new Map();
  function retain(expected, owned = true) {
    need(!owned || inside(spec.root, expected.file), 'COMPARISON_VIEW_FOREIGN_EVIDENCE');
    const actual = assertPin(expected); inputs.set(actual.file, actual); collect(actual); return actual;
  }
  for (const [name, sha256] of Object.entries(spec.pins)) retain({ file: join(spec.root, name), sha256 });
  const manifest = json(join(spec.root, 'build-inputs.private.json'));
  const basis = { builder: spec.pins['executor.private.mjs'], manifest: spec.pins['build-inputs.private.json'] };
  need(envelope.index === spec.index && manifest.builderSha256 === basis.builder &&
    equal(manifest.comparisonRule, spec.rule) && equal(spec.rule, ifBlockRuleBinding(IF_LABEL_RULE.version)),
  'COMPARISON_VIEW_REFERENCE_RULE');
  const verified = json(join(spec.root, 'checkpoints/verified.json'));
  need(equal(verified.binding, basis), 'COMPARISON_VIEW_REFERENCE_BASIS');
  const batch = Math.floor(spec.index / verified.data.jobIndex.batchSize), shard = verified.data.jobIndex.shards[batch];
  retain(shard);
  const oldJob = readBatch(spec.root, verified.data.jobIndex, batch).find(row => row.index === spec.index);
  need(oldJob && oldJob.sha256 === envelope.sha256 && equal(oldJob.data, envelope.data),
    'COMPARISON_VIEW_REFERENCE_JOB');
  assertJobPins(oldJob.data);
  for (const source of [oldJob.data.original, oldJob.data.code, oldJob.data.map,
    oldJob.data.after.output, oldJob.data.after.map].filter(Boolean)) retain(source, false);
  const terminal = json(join(spec.root, 'phase-terminal.private.json'));
  const chain = phaseChainWithBasis(spec.root, basis, terminal.tip, true);
  chain.entries.forEach(row => { retain(row.pin); retain(row.start); });
  const last = chain.entries.at(-1), prefix = `large-${String(spec.index).padStart(5, '0')}-`;
  need(equal(terminal.binding, basis) && chain.entries.length === 7 &&
    last.phase === prefix + 'pair' && last.sequence === 6 && last.exitCode === 1 && !last.ok &&
    last.nextPhase === null && last.failure?.code === 'DIAGNOSTIC_FACTS_REFUSED' &&
    equal(terminal.tip, last.pin) && equal(terminal.start, last.start), 'COMPARISON_VIEW_FAILED_HISTORY_REQUIRED');
  const seals = new Map(manifest.files.map(row => [row.file, row.sha256])), toolSets = new Set();
  const stages = [], previous = [];
  for (const [i, side] of largeSides.entries()) {
    const phase = prefix + side, file = join(spec.root, 'checkpoints', phase + '.json'), actual = retain(pin(file, LIMITS.facts));
    const row = json(file), producer = chain.entries[i + 2], report = json(producer.pin.file);
    need(producer.phase === phase && producer.sequence === i + 2 &&
      (side === 'pair' ? !producer.ok && producer.exitCode === 1 : producer.ok && producer.exitCode === 0) &&
      equal(report.result, actual) && equal(report.binding, basis) &&
      equal(row.binding, basis) && row.data.side === side &&
      equal(row.data.previous, previous) && equal(row.inputs, [shard, ...previous]) &&
      equal(row.data.producer, { phase, sequence: producer.sequence, start: producer.start }) &&
      equal(row.data.context.binding, basis) && row.data.context.jobIndex === spec.index &&
      row.data.context.jobSha256 === envelope.sha256 && row.data.context.semantic === semanticRevision() &&
      row.data.context.verified === spec.pins['checkpoints/verified.json'] &&
      equal(row.data.context.comparisonRule, spec.rule) &&
      row.data.payloadSha256 === hash(JSON.stringify(row.data.payload)), 'COMPARISON_VIEW_PRODUCER_CHAIN');
    const tools = report.loadedToolFiles;
    need(tools?.manifest && tools.count > 0, 'COMPARISON_VIEW_TOOL_PROVENANCE');
    if (!toolSets.has(tools.manifest.file)) {
      retain(tools.manifest); const loaded = json(tools.manifest.file);
      need(loaded.length === tools.count && loaded.every(tool => seals.get(tool.file) === tool.sha256),
        'COMPARISON_VIEW_TOOL_PROVENANCE'); toolSets.add(tools.manifest.file);
    }
    stages.push({ side, checkpoint: actual, report: producer.pin, start: producer.start, data: row.data });
    previous.push(actual);
  }
  const module = json(join(spec.root, 'module-facts', String(spec.index).padStart(5, '0') + '.json'));
  const pair = stages.at(-1), facts = pair.data.payload;
  need(equal(module.context, pair.data.context) && equal(module.facts, facts) &&
    module.factsSha256 === hash(JSON.stringify(facts)) && equal(module.inputs, previous) &&
    module.provenance?.staged === true && facts.accepted === false &&
    facts.rawControl?.accepted === false && facts.comparisonDecision?.mode === 'REFUSED' &&
    facts.comparisonDecision.grammarEqual === false && equal(facts.comparisonDecision.rule, spec.rule) &&
    facts.rawControl.postFindings.some(row => row.code === 'NON_SPECIFIER_AST_DIFFERENCE'),
  'COMPARISON_VIEW_REFERENCE_REFUSAL');
  const sides = {};
  for (const [i, side] of ['pre', 'post'].entries()) {
    const fact = facts[side], proof = validateIfComparison(fact, spec.rule);
    need(equal(stages[i].data.payload, fact) && !fact.findings.length && proof.applicable &&
      fact.astHash === spec.rawHashes[side] && proof.digest === spec.hashes[side] &&
      facts.rawControl[side + 'Hash'] === fact.astHash &&
      equal(stages[i + 2].data.payload, facts.maps[side]), 'COMPARISON_VIEW_REFERENCE_PROOF');
    sides[side] = { astHash: fact.astHash, actualFile: fact.actualFile, ifComparison: proof,
      code: retain(side === 'pre' ? oldJob.data.code : oldJob.data.after.output, false),
      checkpoint: stages[i].checkpoint, producer: stages[i].report, start: stages[i].start };
  }
  const finalized = json(join(spec.root, 'audit-final.private.json')), cleanup = json(join(spec.root, 'final.private.json'));
  need(finalized.allOwnedUnitsProcessesExited === true && finalized.staticProofComplete === false &&
    finalized.compileAccepted === false && finalized.inputStability?.stable === true &&
    finalized.phaseHistory?.chain.chainSha256 === chain.summary.chainSha256 &&
    cleanup.allOwnedUnitsProcessesExited === true && cleanup.compileAccepted === false,
  'COMPARISON_VIEW_REFERENCE_CLEANUP');
  return { schema: 'authenticated-v2-view-basis-v1', view: comparisonViewBinding(),
    originalBasis: basis, referenceRoot: spec.root, jobIndex: spec.index, jobSha256: envelope.sha256,
    semantic: semanticRevision(), rule: spec.rule, hashes: spec.hashes, rawHashes: spec.rawHashes,
    sides, originalChain: chain.summary, originalRefusal: pair.checkpoint, inputs: [...inputs.values()],
    diagnostic: true, staticProofComplete: false, compileAccepted: false };
}
export function authenticateForensicBasis(envelope, collect = () => {}, spec = AST_FORENSIC) {
  const saved = new Map();
  function owned(row) {
    need(inside(spec.root, row.file), 'AST_FORENSIC_FOREIGN_INPUT');
    const actual = assertPin(row); saved.set(actual.file, actual); collect(actual); return actual;
  }
  for (const [file, sha256] of Object.entries(spec.pins)) owned({ file: join(spec.root, file), sha256 });
  const oldManifest = json(join(spec.root, 'build-inputs.private.json'));
  const oldBasis = { builder: spec.pins['executor.private.mjs'], manifest: spec.pins['build-inputs.private.json'] };
  need(oldManifest.builderSha256 === oldBasis.builder && envelope.index === spec.index,
    'AST_FORENSIC_EXECUTOR_INDEX');
  const original = json(join(spec.root, 'checkpoints/large-' + String(spec.index).padStart(5, '0') + '-pair.json'));
  const oldVerified = json(join(spec.root, 'checkpoints/verified.json'));
  need(equal(original.binding, oldBasis) && equal(oldVerified.binding, oldBasis), 'AST_FORENSIC_ORIGINAL_BASIS');
  const shard = oldVerified.data.jobIndex.shards[Math.floor(spec.index / oldVerified.data.jobIndex.batchSize)];
  owned(shard);
  const oldJob = readBatch(spec.root, oldVerified.data.jobIndex,
    Math.floor(spec.index / oldVerified.data.jobIndex.batchSize)).find(row => row.index === spec.index);
  need(oldJob && oldJob.sha256 === envelope.sha256 && equal(oldJob.data, envelope.data) &&
    original.data.context.jobSha256 === envelope.sha256 &&
    original.data.context.verified === spec.pins['checkpoints/verified.json'], 'AST_FORENSIC_JOB_SUBSTITUTION');
  original.inputs.forEach(owned);
  const terminal = json(join(spec.root, 'phase-terminal.private.json'));
  const chain = phaseChainWithBasis(spec.root, oldBasis, terminal.tip, true);
  chain.entries.forEach(row => { owned(row.pin); owned(row.start); });
  need(chain.summary.terminalPhase === `large-${String(spec.index).padStart(5, '0')}-pair` &&
    chain.summary.terminalExitCode === 1 && chain.summary.nextPhase === null &&
    equal(terminal.binding, oldBasis), 'AST_FORENSIC_ORIGINAL_TERMINAL');
  const facts = original.data.payload, finalized = json(join(spec.root, 'audit-final.private.json'));
  need(facts.accepted === false && facts.pre.astHash && facts.post.astHash &&
    facts.pre.findings.length === 0 && facts.post.findings.length === 1 &&
    facts.post.findings[0].code === 'NON_SPECIFIER_AST_DIFFERENCE' &&
    finalized.allOwnedUnitsProcessesExited === true && finalized.staticProofComplete === false &&
    finalized.phaseHistory.chain.chainSha256 === chain.summary.chainSha256,
  'AST_FORENSIC_ORIGINAL_REFUSAL');
  return { originalBasis: oldBasis, jobSha256: envelope.sha256, semantic: original.data.context.semantic,
    hashes: { pre: facts.pre.astHash, post: facts.post.astHash },
    originalPair: saved.get(join(spec.root, 'checkpoints/large-' + String(spec.index).padStart(5, '0') + '-pair.json')),
    inputs: [...saved.values()] };
}
export function runAstForensicStage(output, manifest, verified, index, side, t, observe = () => {},
  spec = AST_FORENSIC) {
  need(['pre', 'post', 'compare'].includes(side) && index === spec.index, 'AST_FORENSIC_STAGE');
  const envelope = readBatch(output, verified.jobIndex, Math.floor(index / verified.jobIndex.batchSize))
    .find(row => row.index === index);
  need(envelope, 'AST_FORENSIC_JOB_MISSING');
  const savedBasis = readCheckpoint(output, manifest, 'ast-forensic-basis', LIMITS.facts), basis = savedBasis.data;
  need(basis.jobSha256 === envelope.sha256 &&
    basis.originalBasis.builder === spec.pins['executor.private.mjs'] &&
    basis.originalBasis.manifest === spec.pins['build-inputs.private.json'], 'AST_FORENSIC_JOB_SUBSTITUTION');
  for (const [name, sha256] of Object.entries(spec.pins))
    need(basis.inputs.some(row => row.file === join(spec.root, name) && row.sha256 === sha256),
      'AST_FORENSIC_ORIGINAL_BASIS');
  basis.inputs.forEach(row => assertPin(row));
  need(basis.semantic === semanticRevision(), 'AST_FORENSIC_SEMANTIC_DRIFT');
  const context = extractionContext(output, manifest, verified, envelope), prior = [];
  for (const previous of ['pre', 'post'].slice(0, ['pre', 'post', 'compare'].indexOf(side))) {
    const value = readCheckpoint(output, manifest, `ast-${String(index).padStart(5, '0')}-${previous}`, LIMITS.facts);
    need(equal(value.data.context, context) && equal(value.data.basis, basis) &&
      value.data.side === previous && equal(value.data.previous, prior.map(row => row.pin)),
    'AST_FORENSIC_STAGE_BINDING');
    need(value.data.payload.fact.astHash === basis.hashes[previous] &&
      value.data.payload.trace.canonicalSha256 === basis.hashes[previous], 'AST_FORENSIC_TRACE_HASH_BINDING');
    prior.push(value);
  }
  observe({ event: 'start', index, side, jobSha256: envelope.sha256 });
  let payload;
  if (side !== 'compare') {
    const { mapping, outputs } = extractionInputs(output, verified), job = envelope.data;
    assertJobPins(job);
    let ast = null, parses = 0;
    const babel = { ...t.babel, parseSync(...args) { need(++parses === 1, 'AST_FORENSIC_ONE_PARSE');
      ast = t.babel.parseSync(...args); return ast; } };
    const fact = extractSide({ ...t, babel }, job, side, mapping, outputs, providers(verified.providers));
    need(ast && fact.findings.length === 0 && fact.astHash === basis.hashes[side],
      'AST_FORENSIC_MEASURED_HASH_NOT_REPRODUCED');
    payload = { fact, trace: writeStructuralTrace(output, side, ast, fact.astHash), parses };
    ast = null;
  } else {
    payload = compareStructuralTraces(prior[0].data.payload.trace, prior[1].data.payload.trace, spec,
      (row, count) => {
        if (count === 1) receipt(join(output, 'ast-first-difference.private.json'), row, spec.recordBytes);
      });
  }
  const name = `ast-${String(index).padStart(5, '0')}-${side}`;
  checkpoint(output, manifest, name, { context, side, basis, previous: prior.map(row => row.pin), payload },
    [verified.jobIndex.shards[Math.floor(index / verified.jobIndex.batchSize)], savedBasis.pin, ...basis.inputs,
      ...prior.map(row => row.pin), ...(payload.trace?.pages ?? [])], LIMITS.facts);
  const result = pin(join(output, 'checkpoints', name + '.json'), LIMITS.facts);
  observe({ event: 'finish', index, side, receipt: result, canonicalHash: payload.trace?.canonicalSha256,
    traceBytes: payload.trace?.bytes, differences: payload.differences?.length });
  return { receipt: result, payload, next: side === 'compare' ? null :
    `ast-${String(index).padStart(5, '0')}-${side === 'pre' ? 'post' : 'compare'}` };
}
const astIgnored = new Set(['start', 'end', 'loc', 'extra', 'tokens',
  'comments', 'leadingComments', 'trailingComments', 'innerComments', 'errors']);
const astKind = value => Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
export function structuralSnapshot(ast, selector, expected, previousWholeWork = null) {
  need(Array.isArray(selector.path) && selector.path.length <= AST_FORENSIC.depth &&
    Buffer.byteLength(JSON.stringify(selector.path)) <= AST_FORENSIC.pathBytes, 'AST_REFINEMENT_PATH_BOUND');
  let value = ast.program, owner = value;
  for (const key of selector.path) {
    need(value && typeof value === 'object' && Object.hasOwn(value, key) &&
      (Array.isArray(value) ? Number.isInteger(key) && key >= 0 : typeof key === 'string' && !astIgnored.has(key)),
    'AST_REFINEMENT_PATH');
    value = value[key]; if (value?.type && value.loc) owner = value;
  }
  const kind = astKind(value), ranged = selector.range !== null;
  need(!ranged || (kind === 'array' && Array.isArray(selector.range) && selector.range.length === 2 &&
    selector.range.every(Number.isInteger) && selector.range[0] >= 0 &&
    selector.range[1] <= value.length && selector.range[1] > selector.range[0]), 'AST_REFINEMENT_RANGE');
  const parent = createHash('sha256'), children = [];
  let work = 0, canonicalTokens = 0;
  function emit(token, digests, canonical = true) {
    need(++work <= AST_FORENSIC.records, 'AST_REFINEMENT_WORK_BOUND');
    if (canonical) canonicalTokens++;
    for (const digest of digests) digest.update(token);
  }
  function walk(node, digests, depth) {
    need(depth <= AST_FORENSIC.depth, 'AST_REFINEMENT_DEPTH_BOUND');
    if (Array.isArray(node)) {
      emit('[', digests);
      for (let i = 0; i < node.length; i++) {
        need(Object.hasOwn(node, i), 'AST_REFINEMENT_SPARSE_ARRAY'); walk(node[i], digests, depth + 1);
      }
      emit(']', digests);
    } else if (node && typeof node === 'object') {
      emit('{', digests);
      for (const key of Object.keys(node).filter(key => !astIgnored.has(key)).sort()) {
        emit(JSON.stringify(key), digests); walk(node[key], digests, depth + 1);
      }
      emit('}', digests);
    } else emit(JSON.stringify(node) ?? 'undefined', digests);
  }
  if (kind === 'array') {
    const [start, end] = selector.range ?? [0, value.length], width = Math.max(1, Math.ceil((end - start) / AST_REFINEMENT.children));
    emit('[', [parent]);
    for (let first = start; first < end; first += width) {
      const last = Math.min(end, first + width), digest = createHash('sha256'), group = last - first > 1;
      if (group) emit('[', [digest], false);
      for (let i = first; i < last; i++) {
        need(Object.hasOwn(value, i), 'AST_REFINEMENT_SPARSE_ARRAY'); walk(value[i], [parent, digest], selector.path.length + 1);
      }
      if (group) emit(']', [digest], false);
      children.push({ field: group ? { range: [first, last] } : first, sha256: digest.digest('hex') });
    }
    emit(']', [parent]);
  } else if (kind === 'object') {
    const keys = Object.keys(value).filter(key => !astIgnored.has(key)).sort();
    need(keys.length <= AST_REFINEMENT.objectKeys, 'AST_REFINEMENT_KEY_BOUND');
    emit('{', [parent]);
    for (const key of keys) {
      emit(JSON.stringify(key), [parent]); const digest = createHash('sha256');
      walk(value[key], [parent, digest], selector.path.length + 1);
      children.push({ field: key, sha256: digest.digest('hex') });
    }
    emit('}', [parent]);
  } else walk(value, [parent], selector.path.length);
  const sha256 = parent.digest('hex'), wholeWork = previousWholeWork ?? canonicalTokens;
  need(sha256 === expected, 'AST_REFINEMENT_SUBTREE_HASH');
  need(Number.isInteger(wholeWork) && wholeWork > 0 && wholeWork <= AST_FORENSIC.records,
    'AST_REFINEMENT_WORK_BOUND');
  const scalar = kind !== 'object' && kind !== 'array' ? JSON.stringify(value) ?? 'undefined' : null;
  need(scalar === null || Buffer.byteLength(scalar) <= AST_FORENSIC.recordBytes, 'AST_REFINEMENT_SCALAR_BOUND');
  return { selector, sha256, kind, nodeKind: value?.type ?? owner?.type ?? null,
    location: value?.loc ? { start: value.loc.start, end: value.loc.end } :
      owner?.loc ? { start: owner.loc.start, end: owner.loc.end } : null,
    length: kind === 'array' ? value.length : null,
    keys: kind === 'object' ? Object.keys(value).filter(key => !astIgnored.has(key)).sort() : null,
    children, scalar, wholeWork,
    work, diagnosticTokenVisits: work, originalHasherTokenVisits: wholeWork,
    totalCanonicalVisits: work + wholeWork };
}
function checkSnapshot(snapshot) {
  const { selector, kind, children } = snapshot;
  need(children.length <= (kind === 'array' ? AST_REFINEMENT.children : AST_REFINEMENT.objectKeys) &&
    /^[a-f0-9]{64}$/.test(snapshot.sha256) && snapshot.work <= AST_FORENSIC.records &&
    snapshot.work === snapshot.diagnosticTokenVisits &&
    snapshot.totalCanonicalVisits === snapshot.work + snapshot.originalHasherTokenVisits &&
    snapshot.originalHasherTokenVisits <= AST_FORENSIC.records &&
    snapshot.wholeWork === snapshot.originalHasherTokenVisits, 'AST_REFINEMENT_SNAPSHOT');
  if (kind === 'array') {
    const [start, end] = selector.range ?? [0, snapshot.length];
    const width = Math.max(1, Math.ceil((end - start) / AST_REFINEMENT.children));
    const fields = [];
    for (let first = start; first < end; first += width) {
      const last = Math.min(end, first + width);
      fields.push(last - first > 1 ? { range: [first, last] } : first);
    }
    need(equal(children.map(row => row.field), fields), 'AST_REFINEMENT_ARRAY_COVERAGE');
  } else if (kind === 'object') {
    const keys = children.map(row => row.field);
    need(keys.every(key => typeof key === 'string' && !astIgnored.has(key)) &&
      new Set(keys).size === keys.length && equal(keys, [...keys].sort()) &&
      equal(keys, snapshot.keys), 'AST_REFINEMENT_KEY_COVERAGE');
  } else need(children.length === 0 && typeof snapshot.scalar === 'string', 'AST_REFINEMENT_SCALAR');
  need(children.every(row => /^[a-f0-9]{64}$/.test(row.sha256)), 'AST_REFINEMENT_CHILD_HASH');
}
export function chooseStructuralRefinement(pre, post) {
  checkSnapshot(pre); checkSnapshot(post);
  need(equal(pre.selector, post.selector), 'AST_REFINEMENT_SELECTOR_DIFFERENCE');
  const selector = pre.selector, proof = (field, before, after) => ({ completeDifferenceSet: false,
    difference: { path: field === null ? selector.path : [...selector.path, field],
      before, after, preNodeKind: pre.nodeKind, postNodeKind: post.nodeKind,
      preLocation: pre.location, postLocation: post.location }, next: null });
  if (pre.kind !== post.kind) return proof(null, { kind: pre.kind }, { kind: post.kind });
  if (pre.kind === 'array' && pre.length !== post.length) return proof('length', pre.length, post.length);
  if (pre.kind === 'object' && !equal(pre.children.map(row => row.field), post.children.map(row => row.field))) {
    const key = [...new Set([...pre.children, ...post.children].map(row => row.field))].sort()
      .find(key => pre.children.some(row => row.field === key) !== post.children.some(row => row.field === key));
    return proof(key, { present: pre.children.some(row => row.field === key) },
      { present: post.children.some(row => row.field === key) });
  }
  if (!['object', 'array'].includes(pre.kind)) {
    need(pre.scalar !== post.scalar && pre.sha256 !== post.sha256, 'AST_REFINEMENT_EQUAL_SCALAR');
    return proof(null, pre.scalar, post.scalar);
  }
  const index = pre.children.findIndex((row, i) => row.sha256 !== post.children[i]?.sha256);
  need(index >= 0 && pre.sha256 !== post.sha256, 'AST_REFINEMENT_NO_DIFFERING_CHILD');
  const before = pre.children[index], after = post.children[index];
  need(equal(before.field, after.field), 'AST_REFINEMENT_CHILD_ORDER');
  const group = typeof before.field === 'object';
  return { difference: null, next: { path: group ? selector.path : [...selector.path, before.field],
    range: group ? before.field.range : null, expected: { pre: before.sha256, post: after.sha256 },
    wholeWork: { pre: pre.wholeWork, post: post.wholeWork } } };
}
export function refinementRetainedBytes(previous, wrapperBytes, basisBytes) {
  need([previous, wrapperBytes, basisBytes].every(value => Number.isSafeInteger(value) && value >= 0),
    'AST_REFINEMENT_RETAINED_ACCOUNTING');
  const charged = previous + wrapperBytes + basisBytes + 2 * AST_FORENSIC.recordBytes;
  need(charged <= AST_FORENSIC.traceBytes, 'AST_REFINEMENT_RETAINED_BOUND');
  return charged;
}
function refinementEvidence(output, context, round, hashes) {
  need(Number.isInteger(round) && round >= 0 && round < AST_REFINEMENT.rounds, 'AST_REFINEMENT_COUNT_BOUND');
  let selector = { path: [], range: null }, expected = null, previous = [], totals = { pre: 0, post: 0 };
  function load(name) {
    const file = join(output, 'checkpoints', name + '.json'), descriptor = pin(file, LIMITS.facts), value = json(file);
    need(equal(value.binding, context.binding) && equal(value.data.context, context), 'AST_REFINEMENT_BASIS');
    value.inputs.forEach(row => assertPin(row));
    const match = /^refine-(\d{2})-(pre|post|compare)$/.exec(name);
    need(match, 'AST_REFINEMENT_PHASE_NAME');
    const sequence = 1 + Number(match[1]) * 3 + ['pre', 'post', 'compare'].indexOf(match[2]);
    const phasePin = pin(phaseReportPath(output, sequence, name)), phase = json(phasePin.file);
    need(phase.ok === true && phase.exitCode === 0 && equal(phase.binding, context.binding) &&
      equal(phase.result, descriptor), 'AST_REFINEMENT_PHASE_RESULT');
    const start = assertPin(phase.start);
    return { data: value.data, pin: descriptor, retainedBytes: descriptor.bytes + phasePin.bytes + start.bytes };
  }
  for (let i = 0; i < round; i++) {
    const label = String(i).padStart(2, '0'), pre = load(`refine-${label}-pre`), post = load(`refine-${label}-post`);
    const choice = load(`refine-${label}-compare`);
    need([pre, post, choice].every(row => row.data.round === i && equal(row.data.selector, selector) &&
      equal(row.data.parents, previous)) && pre.data.side === 'pre' && post.data.side === 'post' &&
      choice.data.side === 'compare', 'AST_REFINEMENT_HISTORY');
    for (const [side, saved] of [['pre', pre], ['post', post]])
      need(equal(saved.data.snapshot.selector, selector) && saved.data.wholeHash === hashes[side] &&
        saved.data.snapshot.sha256 === (expected?.expected[side] ?? hashes[side]), 'AST_REFINEMENT_ROOT_HASH');
    if (expected) for (const side of ['pre', 'post'])
      need((side === 'pre' ? pre : post).data.snapshot.sha256 === expected.expected[side],
        'AST_REFINEMENT_PARENT_SUBTREE');
    const actual = chooseStructuralRefinement(pre.data.snapshot, post.data.snapshot);
    need(actual.next && equal(actual, choice.data.choice) &&
      equal(choice.data.snapshots, [pre.pin, post.pin]), 'AST_REFINEMENT_CHOICE');
    selector = { path: actual.next.path, range: actual.next.range }; expected = actual.next;
    previous = [pre.pin, post.pin, choice.pin];
    const bytes = pre.retainedBytes + post.retainedBytes + choice.retainedBytes;
    totals.pre += bytes; totals.post += bytes;
  }
  need(totals.pre <= AST_FORENSIC.traceBytes && totals.post <= AST_FORENSIC.traceBytes,
    'AST_REFINEMENT_RETAINED_BOUND');
  return { selector, expected, previous, totals, load };
}
export function runStructuralRefinement(output, manifest, verified, round, side, t, observe = () => {},
  spec = AST_FORENSIC) {
  need(['pre', 'post', 'compare'].includes(side), 'AST_REFINEMENT_SIDE');
  need(Number.isInteger(round) && round >= 0 && round < AST_REFINEMENT.rounds, 'AST_REFINEMENT_COUNT_BOUND');
  need(!fs.existsSync(join(output, 'checkpoints', `refine-${String(round).padStart(2, '0')}-${side}.json`)),
    'DUPLICATE_AST_REFINEMENT');
  const envelope = readBatch(output, verified.jobIndex, Math.floor(spec.index / verified.jobIndex.batchSize))
    .find(row => row.index === spec.index);
  need(envelope, 'AST_REFINEMENT_JOB');
  const original = readCheckpoint(output, manifest, 'ast-forensic-basis', LIMITS.facts), basis = original.data;
  need(basis.jobSha256 === envelope.sha256 && basis.semantic === semanticRevision(), 'AST_REFINEMENT_JOB_BASIS');
  for (const [name, sha256] of Object.entries(spec.pins))
    need(basis.inputs.some(row => row.file === join(spec.root, name) && row.sha256 === sha256),
      'AST_REFINEMENT_ORIGINAL_SUBSTITUTION');
  const context = extractionContext(output, manifest, verified, envelope);
  const history = refinementEvidence(output, context, round, basis.hashes), { selector, previous } = history;
  const expected = history.expected?.expected ?? basis.hashes, wholeWork = history.expected?.wholeWork ?? null;
  const label = String(round).padStart(2, '0'), data = { context, round, side, selector, parents: previous };
  const inputs = [original.pin, verified.jobIndex.shards[Math.floor(spec.index / verified.jobIndex.batchSize)], ...previous];
  observe({ event: 'start', index: spec.index, side, round, selector, expected });
  let next = null;
  if (side !== 'compare') {
    if (side === 'post') {
      const pre = history.load(`refine-${label}-pre`);
      need(pre.data.side === 'pre' && equal(pre.data.selector, selector) && equal(pre.data.parents, previous),
        'AST_REFINEMENT_PRE_REQUIRED'); inputs.push(pre.pin);
      history.totals.pre += pre.retainedBytes; history.totals.post += pre.retainedBytes;
    }
    const job = envelope.data, { mapping, outputs } = extractionInputs(output, verified);
    assertJobPins(job); let ast = null, parses = 0;
    const babel = { ...t.babel, parseSync(...args) { need(++parses === 1, 'AST_REFINEMENT_ONE_PARSE');
      ast = t.babel.parseSync(...args); return ast; } };
    const fact = extractSide({ ...t, babel }, job, side, mapping, outputs, providers(verified.providers));
    need(ast && fact.findings.length === 0 && fact.astHash === basis.hashes[side], 'AST_REFINEMENT_WHOLE_HASH');
    data.snapshot = structuralSnapshot(ast, selector, expected[side], wholeWork?.[side] ?? null);
    data.wholeHash = fact.astHash; data.parses = parses; ast = null;
    next = `refine-${label}-${side === 'pre' ? 'post' : 'compare'}`;
  } else {
    const pre = history.load(`refine-${label}-pre`), post = history.load(`refine-${label}-post`);
    for (const [which, saved] of [['pre', pre], ['post', post]]) need(saved.data.side === which &&
      saved.data.round === round && equal(saved.data.parents, previous) && equal(saved.data.selector, selector) &&
      saved.data.wholeHash === basis.hashes[which] && saved.data.snapshot.sha256 === expected[which],
    'AST_REFINEMENT_CURRENT_SNAPSHOT');
    data.snapshots = [pre.pin, post.pin]; inputs.push(...data.snapshots);
    data.choice = chooseStructuralRefinement(pre.data.snapshot, post.data.snapshot);
    if (data.choice.next) {
      need(round + 1 < AST_REFINEMENT.rounds, 'AST_REFINEMENT_COUNT_BOUND');
      next = `refine-${String(round + 1).padStart(2, '0')}-pre`;
    }
    const bytes = pre.retainedBytes + post.retainedBytes;
    history.totals.pre += bytes; history.totals.post += bytes;
  }
  const file = join(output, 'checkpoints', `refine-${label}-${side}.json`);
  const serialized = serializeReceipt({ binding: context.binding, inputs, data }, LIMITS.facts, 'CHECKPOINT_BYTE_BOUND');
  for (const which of ['pre', 'post'])
    refinementRetainedBytes(history.totals[which], Buffer.byteLength(serialized), original.pin.bytes);
  write(file, serialized); const actual = pin(file, LIMITS.facts);
  observe({ event: 'finish', index: spec.index, round, side, selector, receipt: actual,
    work: data.snapshot?.work, difference: data.choice?.difference ?? null });
  return { receipt: actual, next, data, totals: history.totals };
}
export function comparisonViewBinding() {
  return { schema: 'retained-v2-comparison-view-v1', rule: COMPARISON_VIEW_REFERENCE.rule,
    implementationSha256: hash(JSON.stringify({
      authentication: authenticateComparisonViewBasis.toString(), normalization: normalizedForensicAst.toString(),
      view: createComparisonView.toString(), initial: initialComparisonCursor.toString(),
      emission: emitComparisonPage.toString(), binding: comparisonCursorHeader.toString(),
      canonical: emitCanonicalPage.toString(), frame: canonicalValueFrame.toString(),
      node: canonicalNode.toString(), validation: validateCanonicalCursor.toString(),
      checkpoint: readCanonicalCheckpoint.toString(), anchoring: anchoredViewReport.toString(),
      catalog: canonicalCatalog.toString(), protocol: runPagedCanonicalStage.toString(),
    })) };
}
export function createComparisonView(program, fact, code, work = canonicalWork()) {
  const proof = validateIfComparison(fact, COMPARISON_VIEW_REFERENCE.rule);
  need(proof.applicable && fact.actualFile === code.file && proof.actualFile === code.file,
    'COMPARISON_VIEW_SOURCE');
  const trie = { children: new Map() };
  for (const row of proof.wrappers) {
    const { value } = canonicalNode(program, row.actualPath, work);
    need(value?.type === 'BlockStatement' && value.body?.length === 1 && value.body[0].type === 'IfStatement' &&
      equal(value.loc?.start, row.location.start) && equal(value.loc?.end, row.location.end) &&
      equal(value.body[0].loc?.start, row.innerLocation.start) && equal(value.body[0].loc?.end, row.innerLocation.end) &&
      equal(Object.keys(value).filter(key => !astIgnored.has(key)).sort(), row.checks.canonicalBlockKeys),
    'COMPARISON_VIEW_WRAPPER_SOURCE');
    let cursor = trie;
    for (const key of row.actualPath) {
      work.charge('viewWrapperTrieVisits');
      if (!cursor.children.has(key)) cursor.children.set(key, { children: new Map() });
      cursor = cursor.children.get(key);
    }
    need(!cursor.wrapper, 'COMPARISON_VIEW_DUPLICATE_WRAPPER');
    cursor.wrapper = row; cursor.node = value;
  }
  function collapse(value, cursor, actualPath = null) {
    while (cursor?.wrapper) {
      work.charge('viewCollapses'); need(value === cursor.node, 'COMPARISON_VIEW_WRAPPER_IDENTITY');
      value = value.body[0]; cursor = cursor.children.get('body')?.children.get(0);
      if (actualPath) actualPath.push('body', 0);
    }
    return { value, cursor };
  }
  function virtual(value, cursor) {
    ({ value, cursor } = collapse(value, cursor));
    if (!value || typeof value !== 'object') return value;
    const array = Array.isArray(value), backing = array ? [] : {};
    return new Proxy(backing, {
      ownKeys() { const keys = Reflect.ownKeys(value); work.charge('viewKeyVisits', keys.length); return keys; },
      getOwnPropertyDescriptor(_target, key) {
        work.charge('viewDescriptorVisits'); const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (!descriptor) return undefined;
        need(Object.hasOwn(descriptor, 'value'), 'COMPARISON_VIEW_DATA_PROPERTY');
        if (array && key === 'length') return { value: value.length, writable: true, enumerable: false, configurable: false };
        return { value: undefined, writable: false, enumerable: descriptor.enumerable, configurable: true };
      },
      get(_target, key) {
        work.charge('viewPropertyReads');
        if (array && key === 'forEach' && !Object.hasOwn(value, key)) return Array.prototype.forEach;
        if (!Object.hasOwn(value, key)) return undefined;
        if (astIgnored.has(key)) return value[key];
        const field = array && typeof key === 'string' && /^(?:0|[1-9]\d*)$/.test(key) ? Number(key) : key;
        return virtual(value[key], cursor?.children.get(field));
      },
      has(_target, key) { work.charge('viewMembershipReads'); return Object.hasOwn(value, key); },
    });
  }
  function sourcePath(logicalPath, collapseTip = true) {
    need(Array.isArray(logicalPath) && logicalPath.length <= AST_FORENSIC.depth, 'COMPARISON_VIEW_LOGICAL_PATH');
    const actualPath = []; let value = program, cursor = trie;
    for (const key of logicalPath) {
      ({ value, cursor } = collapse(value, cursor, actualPath));
      work.charge('viewSourcePathVisits');
      need(value && typeof value === 'object' && Object.hasOwn(value, key) &&
        (typeof key === 'number' || !astIgnored.has(key)), 'COMPARISON_VIEW_SOURCE_PATH');
      value = value[key]; actualPath.push(key); cursor = cursor?.children.get(key);
    }
    if (collapseTip) collapse(value, cursor, actualPath);
    need(actualPath.length <= AST_FORENSIC.depth &&
      Buffer.byteLength(JSON.stringify(actualPath)) <= AST_FORENSIC.pathBytes, 'COMPARISON_VIEW_SOURCE_PATH_BOUND');
    return actualPath;
  }
  return { root: virtual(program, trie), prefix: Buffer.from(proof.rule.version + '\0'), sourcePath,
    useWork(next) { work = next; },
    binding: hash(JSON.stringify({ rule: proof.rule, proofSha256: proof.proofSha256, rawHash: fact.astHash,
      expectedDigest: proof.digest, code: { file: code.file, bytes: code.bytes, sha256: code.sha256 } })) };
}
function comparisonCursorHeader(cursor, view) {
  need(cursor?.schema === 'comparison-view-dfs-cursor-v1' && cursor.viewSha256 === view.binding &&
    Number.isSafeInteger(cursor.prefixOffset) && cursor.prefixOffset >= 0 && cursor.prefixOffset <= view.prefix.length &&
    Number.isSafeInteger(cursor.bytes) && cursor.bytes >= cursor.prefixOffset &&
    Number.isSafeInteger(cursor.tokens) && cursor.tokens >= (cursor.prefixOffset === view.prefix.length ? 1 : 0) &&
    Buffer.byteLength(JSON.stringify(cursor)) <= CANONICAL_PAGES.cursorBytes, 'COMPARISON_VIEW_CURSOR_BINDING');
  if (cursor.prefixOffset < view.prefix.length) need(cursor.bytes === cursor.prefixOffset && cursor.tokens === 0 &&
    !cursor.finished && cursor.stack?.length === 1 && cursor.stack[0].step === 'open',
  'COMPARISON_VIEW_PREFIX_CURSOR');
}
export function initialComparisonCursor(view, work = canonicalWork()) {
  view.useWork(work);
  const tree = initialCanonicalCursor(view.root, work);
  return { ...tree, schema: 'comparison-view-dfs-cursor-v1', viewSha256: view.binding, prefixOffset: 0 };
}
export function emitComparisonPage(view, start, work = canonicalWork(), limits = CANONICAL_PAGES, target = null) {
  view.useWork(work);
  comparisonCursorHeader(start, view);
  need(limits.pageBytes > 0 && limits.pageBytes <= CANONICAL_PAGES.pageBytes &&
    limits.work > 0 && limits.work <= CANONICAL_PAGES.work && !start.finished, 'COMPARISON_VIEW_PAGE_LIMIT');
  validateCanonicalCursor(view.root, { schema: 'canonical-dfs-cursor-v1',
    bytes: start.bytes - start.prefixOffset, tokens: start.tokens - Number(start.prefixOffset === view.prefix.length),
    finished: start.finished, stack: start.stack }, work);
  const cursor = structuredClone(start), pieces = []; let bytes = 0, completedTokens = 0, event = null;
  if (cursor.prefixOffset < view.prefix.length) {
    const take = Math.min(view.prefix.length - cursor.prefixOffset, limits.pageBytes);
    work.charge('viewPrefixByteBlocks', Math.ceil(take / 64));
    if (target !== null && target < take) event = { kind: 'version-prefix', path: [], sourcePath: [],
      token: view.prefix.toString(), tokenStart: 0, tokenBytes: view.prefix.length, nodeKind: null, location: null };
    pieces.push(view.prefix.subarray(cursor.prefixOffset, cursor.prefixOffset + take));
    cursor.prefixOffset += take; cursor.bytes += take; bytes += take;
    if (cursor.prefixOffset === view.prefix.length) { cursor.tokens++; completedTokens++; }
  }
  if (bytes < limits.pageBytes && cursor.prefixOffset === view.prefix.length) {
    const treeStart = { schema: 'canonical-dfs-cursor-v1', bytes: cursor.bytes - cursor.prefixOffset,
      tokens: cursor.tokens - 1, finished: cursor.finished, stack: cursor.stack };
    const page = emitCanonicalPage(view.root, treeStart, work, { ...limits, pageBytes: limits.pageBytes - bytes },
      target === null || target < bytes ? null : target - bytes);
    pieces.push(page.fragment); bytes += page.bytes; completedTokens += page.completedTokens;
    Object.assign(cursor, { bytes: page.end.bytes + view.prefix.length, tokens: page.end.tokens + 1,
      finished: page.end.finished, stack: page.end.stack });
    if (page.event) event = { ...page.event, tokenStart: page.event.tokenStart + view.prefix.length,
      sourcePath: view.sourcePath(page.event.path, page.event.kind !== 'key'),
      locationSourcePath: view.sourcePath(page.event.kind === 'key' ? page.event.path.slice(0, -1) : page.event.path) };
  }
  comparisonCursorHeader(cursor, view);
  return { fragment: Buffer.concat(pieces, bytes), start, end: cursor, bytes, completedTokens, event,
    work: { used: work.used, categories: { ...work.categories }, limit: work.max } };
}
function anchoredViewReport(output, context, phase, sequence, actual) {
  const witness = activeComparisonPhase;
  need(witness && witness.output === output && equal(witness.basis, context.binding),
    'COMPARISON_VIEW_ACTIVE_CHAIN_REQUIRED');
  const entries = witness.entries.filter(row => row.phase === phase);
  need(entries.length === 1 && entries[0].sequence === sequence && entries[0].ok && entries[0].exitCode === 0,
    'COMPARISON_VIEW_REPORT_ANCESTOR');
  const entry = entries[0], reportPin = assertPin(entry.pin), start = assertPin(entry.start), report = json(reportPin.file);
  need(equal(report.result, actual) && equal(report.start, start) && equal(report.binding, context.binding),
    'COMPARISON_VIEW_REPORT_RESULT');
  return { reportPin, start, report };
}
export function canonicalWork(max = CANONICAL_PAGES.work) {
  need(Number.isInteger(max) && max > 0 && max <= CANONICAL_PAGES.work, 'CANONICAL_WORK_LIMIT');
  const categories = {};
  return { max, used: 0, categories,
    charge(kind, amount = 1) {
      need(Number.isSafeInteger(amount) && amount >= 0 && this.used + amount <= max, 'CANONICAL_WORK_BOUND');
      this.used += amount; categories[kind] = (categories[kind] ?? 0) + amount;
    } };
}
export function normalizedForensicAst(t, job, side, mapping, outputs, providerSet, work) {
  need(['pre', 'post'].includes(side), 'CANONICAL_SIDE');
  const actual = side === 'pre' ? job.code : job.after.output;
  assertJobPins(job); const code = read(actual.file);
  const ast = t.babel.parseSync(code, { filename: actual.file, configFile: false, babelrc: false, sourceType: 'module' });
  t.babel.traverse(ast, { enter() { work.charge('normalizationNodeVisits'); } });
  let cursor = 0;
  function reference(path, source, kind) {
    const edge = job.edges[cursor++]; let id, external = false;
    need(edge && edge.kind === kind, 'CANONICAL_EDGE_SEQUENCE');
    if (side === 'pre') {
      need(edge.source === source.value && edge.start === path.node.start, 'CANONICAL_PRE_EDGE');
      if (edge.external) {
        need(providerSet.forward.has(source.value), 'CANONICAL_PROVIDER');
        id = source.value; external = true;
      } else { id = outputs.get(mapping.get(edge.to)); need(id, 'CANONICAL_PRE_TARGET'); }
    } else if (edge.external) {
      id = providerSet.reverse.get(source.value);
      need(id === edge.source, 'CANONICAL_POST_PROVIDER'); external = true;
    } else {
      const destination = resolve(dirname(job.after.output.file), source.value);
      need((source.value.startsWith('.') || isAbsolute(source.value)) && destination === mapping.get(edge.to) &&
        outputs.has(destination), 'CANONICAL_POST_TARGET');
      id = outputs.get(destination);
    }
    source.value = external ? `provider:${id}` : `module:${id}`;
    if (source.extra) delete source.extra;
  }
  t.babel.traverse(ast, {
    enter() { work.charge('normalizationNodeVisits'); },
    ImportDeclaration(path) { reference(path, path.node.source, 'import'); },
    ExportNamedDeclaration(path) { if (path.node.source) reference(path, path.node.source, 'export'); },
    ExportAllDeclaration(path) { reference(path, path.node.source, 'export'); },
    CallExpression(path) {
      if (path.node.callee.type === 'Import') {
        need(path.node.arguments.length === 1 && path.node.arguments[0].type === 'StringLiteral', 'CANONICAL_DYNAMIC_IMPORT');
        reference(path, path.node.arguments[0], 'dynamic');
      }
      if (path.node.callee.type === 'Identifier' && path.node.callee.name === 'require' && !path.scope.getBinding('require'))
        fail('CANONICAL_RESIDUAL_REQUIRE', job.id);
    },
  });
  need(cursor === job.edges.length, 'CANONICAL_EDGE_COMPLETENESS');
  return { ast, code, codePin: actual, parseCount: 1 };
}
function canonicalNode(root, path, work) {
  need(Array.isArray(path) && path.length <= AST_FORENSIC.depth &&
    Buffer.byteLength(JSON.stringify(path)) <= AST_FORENSIC.pathBytes, 'CANONICAL_PATH_BOUND');
  let value = root, owner = root;
  for (const key of path) {
    work.charge('cursorPathVisits');
    need(value && typeof value === 'object' && Object.hasOwn(value, key) &&
      (Array.isArray(value) ? Number.isInteger(key) && key >= 0 : typeof key === 'string' && !astIgnored.has(key)),
    'CANONICAL_CURSOR_PATH');
    value = value[key]; if (value?.type && value.loc) owner = value;
  }
  return { value, owner };
}
function canonicalFrame(root, path, work) {
  return canonicalValueFrame(canonicalNode(root, path, work).value, path, work);
}
function canonicalValueFrame(value, path, work) {
  const kind = astKind(value);
  const keys = kind === 'object' ? Object.keys(value).filter(key => !astIgnored.has(key)).sort() : null;
  if (keys) { need(keys.length <= AST_REFINEMENT.objectKeys, 'CANONICAL_KEY_BOUND'); work.charge('cursorKeys', keys.length); }
  return { path, kind, step: kind === 'array' || kind === 'object' ? 'open' : 'value', index: 0, offset: 0,
    shape: kind === 'array' ? value.length : keys ? hash(JSON.stringify(keys)) : kind };
}
export function initialCanonicalCursor(root, work = canonicalWork()) {
  return { schema: 'canonical-dfs-cursor-v1', bytes: 0, tokens: 0, finished: false,
    stack: [canonicalFrame(root, [], work)] };
}
function validateCanonicalCursor(root, cursor, work) {
  need(cursor?.schema === 'canonical-dfs-cursor-v1' && typeof cursor.finished === 'boolean' &&
    [cursor.bytes, cursor.tokens].every(value => Number.isSafeInteger(value) && value >= 0) &&
    Array.isArray(cursor.stack) && cursor.stack.length <= AST_FORENSIC.depth + 1 &&
    Buffer.byteLength(JSON.stringify(cursor)) <= CANONICAL_PAGES.cursorBytes, 'CANONICAL_CURSOR_BOUND');
  if (cursor.finished) { need(cursor.stack.length === 0 && cursor.bytes > 0, 'CANONICAL_ROOT_END'); return; }
  need(cursor.stack.length > 0 && equal(cursor.stack[0].path, []), 'CANONICAL_ROOT_START');
  for (const [i, frame] of cursor.stack.entries()) {
    work.charge('cursorFrames');
    const real = canonicalFrame(root, frame.path, work);
    need(frame.kind === real.kind && equal(frame.shape, real.shape) && Number.isInteger(frame.index) &&
      Number.isInteger(frame.offset) && frame.offset >= 0, 'CANONICAL_CURSOR_SHAPE');
    const { value } = canonicalNode(root, frame.path, work);
    const length = frame.kind === 'array' ? value.length : frame.kind === 'object'
      ? Object.keys(value).filter(key => !astIgnored.has(key)).length : 0;
    const container = ['object', 'array'].includes(frame.kind);
    need(container ? (['open', 'key', 'child', 'after', 'close'].includes(frame.step) &&
      (frame.step === 'open' ? frame.index === 0 : frame.step === 'close' ? frame.index === length :
        frame.index >= 0 && frame.index < length) && (frame.kind === 'object' || frame.step !== 'key')) :
      frame.step === 'value' && frame.index === 0, 'CANONICAL_CURSOR_POSITION');
    if (i < cursor.stack.length - 1) {
      need(frame.step === 'after' && frame.offset === 0, 'CANONICAL_CURSOR_ANCESTOR');
      const key = frame.kind === 'array' ? frame.index :
        Object.keys(value).filter(key => !astIgnored.has(key)).sort()[frame.index];
      need(equal(cursor.stack[i + 1].path, [...frame.path, key]), 'CANONICAL_CURSOR_CHILD');
    } else need(frame.step !== 'after' && frame.step !== 'child', 'CANONICAL_CURSOR_TIP');
  }
}
export function emitCanonicalPage(root, start, work = canonicalWork(), limits = CANONICAL_PAGES, target = null) {
  need(limits.pageBytes > 0 && limits.pageBytes <= CANONICAL_PAGES.pageBytes &&
    limits.work > 0 && limits.work <= CANONICAL_PAGES.work, 'CANONICAL_PAGE_LIMIT');
  validateCanonicalCursor(root, start, work);
  need(!start.finished, 'CANONICAL_ALREADY_FINISHED');
  const cursor = structuredClone(start), pieces = [];
  const live = cursor.stack.map(frame => {
    const node = canonicalNode(root, frame.path, work);
    return { ...node, keys: frame.kind === 'object' ? Object.keys(node.value).filter(key => !astIgnored.has(key)).sort() : null };
  });
  let bytes = 0, completedTokens = 0, event = null;
  const stop = Math.min(work.max, limits.work) - 6 * Math.ceil(limits.pageBytes / 64);
  function advance() {
    cursor.stack.pop(); live.pop(); const parent = cursor.stack.at(-1);
    if (!parent) { cursor.finished = true; return; }
    need(parent.step === 'after', 'CANONICAL_PARENT_AFTER');
    work.charge('cursorTransitions');
    const runtime = live.at(-1), length = parent.kind === 'array' ? runtime.value.length : runtime.keys.length;
    parent.index++; parent.step = parent.index === length ? 'close' : parent.kind === 'array' ? 'child' : 'key';
  }
  function normalize() {
    while (!cursor.finished && cursor.stack.at(-1).step === 'child') {
      work.charge('cursorTransitions');
      const parent = cursor.stack.at(-1), runtime = live.at(-1), value = runtime.value;
      const key = parent.kind === 'array' ? parent.index : runtime.keys[parent.index];
      need(Object.hasOwn(value, key), 'CANONICAL_SPARSE_ARRAY');
      const child = value[key], owner = child?.type && child.loc ? child : runtime.owner;
      const frame = canonicalValueFrame(child, [...parent.path, key], work);
      parent.step = 'after'; cursor.stack.push(frame);
      live.push({ value: child, owner, keys: frame.kind === 'object' ?
        Object.keys(child).filter(key => !astIgnored.has(key)).sort() : null });
      need(cursor.stack.length <= AST_FORENSIC.depth + 1, 'CANONICAL_DEPTH_BOUND');
    }
  }
  while (bytes < limits.pageBytes && !cursor.finished) {
    if (work.used + 2 * AST_FORENSIC.depth + 128 >= stop && bytes) break;
    normalize(); const frame = cursor.stack.at(-1), { value, owner, keys: cachedKeys } = live.at(-1);
    work.charge('canonicalTokenVisits');
    let text, kind = frame.step, keys = null, eventPath = frame.path;
    if (frame.step === 'open') text = frame.kind === 'array' ? '[' : '{';
    else if (frame.step === 'close') text = frame.kind === 'array' ? ']' : '}';
    else if (frame.step === 'key') {
      keys = cachedKeys;
      text = JSON.stringify(keys[frame.index]); eventPath = [...frame.path, keys[frame.index]];
    } else { need(frame.step === 'value', 'CANONICAL_EMIT_POSITION'); text = JSON.stringify(value) ?? 'undefined'; }
    const token = Buffer.from(text);
    need(token.length <= AST_FORENSIC.traceBytes && frame.offset < token.length, 'CANONICAL_TOKEN_BOUND');
    work.charge('tokenByteBlocks', Math.ceil(token.length / 64));
    const take = Math.min(token.length - frame.offset, limits.pageBytes - bytes);
    const globalTokenStart = cursor.bytes - frame.offset;
    if (target !== null && target >= bytes && target < bytes + take) {
      need(token.length <= AST_FORENSIC.recordBytes, 'CANONICAL_PROOF_VALUE_BOUND');
      event = { path: eventPath, kind, token: text, tokenStart: globalTokenStart, tokenBytes: token.length,
        nodeKind: value?.type ?? owner?.type ?? null,
        location: (value?.loc ?? owner?.loc) ? { start: (value?.loc ?? owner.loc).start, end: (value?.loc ?? owner.loc).end } : null,
        keys: keys ?? cachedKeys,
        arrayLength: frame.kind === 'array' ? value.length : null };
    }
    pieces.push(token.subarray(frame.offset, frame.offset + take)); frame.offset += take; bytes += take; cursor.bytes += take;
    if (frame.offset === token.length) {
      frame.offset = 0; completedTokens++; cursor.tokens++;
      if (frame.step === 'open') {
        const length = frame.kind === 'array' ? value.length : cachedKeys.length;
        frame.step = !length ? 'close' : frame.kind === 'array' ? 'child' : 'key';
      } else if (frame.step === 'key') frame.step = 'child';
      else advance();
    }
    normalize();
  }
  need(bytes > 0, 'CANONICAL_PAGE_NO_PROGRESS');
  need(Buffer.byteLength(JSON.stringify(cursor)) <= CANONICAL_PAGES.cursorBytes, 'CANONICAL_CURSOR_BOUND');
  return { fragment: Buffer.concat(pieces, bytes), start, end: cursor, bytes, completedTokens, event,
    work: { used: work.used, categories: { ...work.categories }, limit: work.max } };
}
function readCanonicalCheckpoint(output, context, name, work) {
  const file = join(output, 'checkpoints', name + '.json'), actual = pin(file, LIMITS.facts), row = json(file);
  work.charge('metadataDigestBlocks', Math.ceil(actual.bytes / 64));
  need(equal(row.binding, context.binding) && equal(row.data.context, context), 'CANONICAL_CHECKPOINT_BASIS');
  let phasePin, phase, start;
  if (context.comparisonView) {
    const anchored = anchoredViewReport(output, context, name, row.data.sequence, actual);
    phasePin = anchored.reportPin; phase = anchored.report; start = anchored.start;
  } else {
    const phaseFile = phaseReportPath(output, row.data.sequence, name);
    phasePin = pin(phaseFile); phase = json(phaseFile); start = assertPin(phase.start);
  }
  work.charge('metadataDigestBlocks', Math.ceil((phasePin.bytes + start.bytes) / 64));
  need(phase.ok === true && phase.exitCode === 0 && equal(phase.binding, context.binding) &&
    equal(phase.result, actual), 'CANONICAL_PHASE_RESULT');
  return { data: row.data, pin: actual, retained: actual.bytes + phasePin.bytes + start.bytes,
    toolSet: phase.loadedToolFiles?.manifest ?? null };
}
function canonicalCatalog(output, context, side, count, work, complete = false) {
  const pages = [], tools = new Map(); let previous = null, cursor = null, retained = 0;
  for (let i = 0; i < (count ?? CANONICAL_PAGES.pages); i++) {
    const name = `page-${side}-${String(i).padStart(2, '0')}`;
    const saved = readCanonicalCheckpoint(output, context, name, work), row = saved.data;
    need(row.side === side && row.index === i && equal(row.previous, previous) &&
      (cursor ? equal(row.start, cursor) : row.start.bytes === 0 && row.start.tokens === 0 &&
        !row.start.finished && row.start.stack.length === 1 && row.start.stack[0].step === 'open') &&
      row.bytes > 0 && row.bytes <= CANONICAL_PAGES.pageBytes &&
      row.end.bytes === row.start.bytes + row.bytes && row.end.tokens === row.start.tokens + row.completedTokens &&
      row.work.used <= CANONICAL_PAGES.work && row.parseCount === 1 &&
      row.encoding === 'deflate-raw-v1' && /^[a-f0-9]{64}$/.test(row.canonicalSha256) &&
      row.chunk.file === join(output, 'canonical', side, String(i).padStart(2, '0') + '.deflate') &&
      row.chunk.bytes <= CANONICAL_PAGES.pageBytes, 'CANONICAL_PAGE_LINK');
    const chunk = assertPin(row.chunk, CANONICAL_PAGES.pageBytes);
    work.charge('fragmentDigestBlocks', Math.ceil(chunk.bytes / 64));
    if (saved.toolSet && !tools.has(saved.toolSet.file)) {
      const tool = assertPin(saved.toolSet);
      work.charge('metadataDigestBlocks', Math.ceil(tool.bytes / 64)); tools.set(tool.file, tool);
    }
    retained += saved.retained + chunk.bytes; pages.push(saved); previous = saved.pin; cursor = row.end;
    if (cursor.finished) {
      need(count === undefined || i === count - 1, 'CANONICAL_EARLY_ROOT_END'); break;
    }
  }
  if (complete) {
    need(cursor?.finished, 'CANONICAL_INCOMPLETE_ROOT');
    for (let i = pages.length; i < CANONICAL_PAGES.pages; i++)
      need(!fs.existsSync(join(output, 'checkpoints', `page-${side}-${String(i).padStart(2, '0')}.json`)) &&
        !fs.existsSync(join(output, 'canonical', side, String(i).padStart(2, '0') + '.deflate')), 'CANONICAL_EXTRA_PAGE');
  }
  retained += [...tools.values()].reduce((sum, row) => sum + row.bytes, 0);
  return { pages, cursor, retained };
}
function pageCatalogs(output, context, work) {
  const pre = canonicalCatalog(output, context, 'pre', undefined, work, true);
  const post = canonicalCatalog(output, context, 'post', undefined, work, true);
  need(pre.pages.length + post.pages.length <= CANONICAL_PAGES.pages &&
    pre.pages[0].data.sequence === 1 &&
    [...pre.pages, ...post.pages].every((row, i) => row.data.sequence === i + 1), 'CANONICAL_PAGE_SEQUENCE');
  return { pre, post };
}
function* canonicalBuffers(catalog, work, verify = true) {
  for (const page of catalog.pages) {
    if (page.data.encoding === 'deflate-raw-v1') {
      const compressed = nativeRead(page.data.chunk.file);
      need(compressed.length <= CANONICAL_PAGES.pageBytes, 'CANONICAL_ENCODED_PAGE_BOUND');
      const raw = inflateRawSync(compressed, { maxOutputLength: CANONICAL_PAGES.pageBytes });
      work.charge('inflationByteBlocks', Math.ceil((compressed.length + raw.length) / 64));
      need(raw.length === page.data.bytes, 'CANONICAL_INFLATED_BYTES');
      if (verify) {
        work.charge('fragmentCanonicalDigestBlocks', Math.ceil(raw.length / 64));
        need(hash(raw) === page.data.canonicalSha256, 'CANONICAL_INFLATED_DIGEST');
      }
      for (let offset = 0; offset < raw.length; offset += 65536) yield raw.subarray(offset, offset + 65536);
      continue;
    }
    need(page.data.encoding === 'raw-v1', 'CANONICAL_ENCODING');
    const fd = nativeOpen(page.data.chunk.file, 'r'), buffer = Buffer.alloc(65536); let n;
    try { while ((n = fs.readSync(fd, buffer, 0, buffer.length, null))) {
      work.charge('assemblyByteBlocks', Math.ceil(n / 64)); yield Buffer.from(buffer.subarray(0, n));
    } } finally { fs.closeSync(fd); }
  }
}
export function assembleCanonicalPages(catalogs, expected, work = canonicalWork()) {
  const hashes = {};
  for (const side of ['pre', 'post']) {
    hashes[side] = assembleCanonicalSide(catalogs[side], expected[side], work);
  }
  return compareCanonicalPages(catalogs, hashes, work);
}
export function assembleCanonicalSide(catalog, expected, work = canonicalWork()) {
  const digest = createHash('sha256'); let bytes = 0;
  for (const buffer of canonicalBuffers(catalog, work)) {
    work.charge('wholeStreamDigestBlocks', Math.ceil(buffer.length / 64)); digest.update(buffer); bytes += buffer.length;
  }
  const actual = digest.digest('hex');
  need(actual === expected && bytes === catalog.cursor.bytes, 'CANONICAL_FINAL_DIGEST');
  return { sha256: actual, bytes, tokens: catalog.cursor.tokens };
}
function compareCanonicalPages(catalogs, hashes, work) {
  const a = canonicalBuffers(catalogs.pre, work, false), b = canonicalBuffers(catalogs.post, work, false);
  let left = a.next(), right = b.next(), ai = 0, bi = 0, offset = 0, first = null;
  try {
    while (!left.done || !right.done) {
      if (left.done || right.done) { first = { offset, preByte: left.done ? null : left.value[ai],
        postByte: right.done ? null : right.value[bi] }; break; }
      const n = Math.min(left.value.length - ai, right.value.length - bi);
      work.charge('comparisonByteBlocks', Math.ceil(n / 64));
      const av = left.value.subarray(ai, ai + n), bv = right.value.subarray(bi, bi + n);
      if (!av.equals(bv)) {
        for (let i = 0; i < n; i++) { work.charge('firstDifferenceByteVisits');
          if (av[i] !== bv[i]) { first = { offset: offset + i, preByte: av[i], postByte: bv[i] }; break; } }
        break;
      }
      offset += n; ai += n; bi += n;
      if (ai === left.value.length) { left = a.next(); ai = 0; }
      if (bi === right.value.length) { right = b.next(); bi = 0; }
    }
  } finally { a.return(); b.return(); }
  need(first, 'CANONICAL_IDENTICAL_STREAMS');
  const selected = {};
  for (const side of ['pre', 'post']) {
    const found = catalogs[side].pages.find(row => first.offset >= row.data.start.bytes && first.offset < row.data.end.bytes);
    selected[side] = found ? { page: found.pin, relativeOffset: first.offset - found.data.start.bytes } :
      { rootEnd: true, bytes: hashes[side].bytes };
  }
  return { hashes, first, selected, completeCanonicalCoverage: true, completeDifferenceSet: false };
}
function canonicalCommonBytes(output, context, work) {
  let bytes = 0;
  for (const name of ['page-assemble-pre', 'page-assemble-post', 'page-compare', 'page-locate-pre', 'page-locate-post', 'page-proof']) {
    if (fs.existsSync(join(output, 'checkpoints', name + '.json')))
      bytes += readCanonicalCheckpoint(output, context, name, work).retained;
  }
  return bytes;
}
export function canonicalRetainedBytes(oldBytes, rawBytes, wrapperBytes, basisBytes, commonBytes = 0) {
  need([oldBytes, rawBytes, wrapperBytes, basisBytes, commonBytes].every(n => Number.isSafeInteger(n) && n >= 0),
    'CANONICAL_BYTE_ACCOUNTING');
  const charged = oldBytes + rawBytes + wrapperBytes + basisBytes + commonBytes + 2 * AST_FORENSIC.recordBytes;
  need(charged <= CANONICAL_PAGES.sideBytes, 'CANONICAL_SIDE_BYTE_BOUND'); return charged;
}
export function runPagedCanonicalStage(output, manifest, verified, phase, t, observe, sequence,
  spec = AST_FORENSIC, limits = CANONICAL_PAGES) {
  need(Number.isInteger(limits.pages) && limits.pages > 0 && limits.pages <= CANONICAL_PAGES.pages &&
    Number.isInteger(limits.pageBytes) && limits.pageBytes > 0 && limits.pageBytes <= CANONICAL_PAGES.pageBytes,
  'CANONICAL_PHASE_LIMITS');
  need(/^page-(?:(?:pre|post)-\d{2}|assemble-(?:pre|post)|compare|locate-(?:pre|post)|proof)$/.test(phase), 'CANONICAL_PHASE');
  need(Number.isInteger(sequence) && sequence > 0, 'CANONICAL_SEQUENCE');
  const destination = join(output, 'checkpoints', phase + '.json');
  need(!fs.existsSync(destination), 'DUPLICATE_CANONICAL_STAGE');
  const work = canonicalWork(limits.work);
  work.charge('newCheckpointDigestUpperBoundBlocks', LIMITS.facts / 64);
  const envelope = readBatch(output, verified.jobIndex,
    Math.floor(spec.index / verified.jobIndex.batchSize)).find(row => row.index === spec.index);
  need(envelope, 'CANONICAL_JOB');
  const viewMode = Boolean(manifest.comparisonView);
  const basisName = viewMode ? 'comparison-view-basis' : 'ast-forensic-basis';
  if (viewMode) {
    need(equal(manifest.comparisonView, comparisonViewBinding()), 'COMPARISON_VIEW_MODE_BINDING');
    anchoredViewReport(output, { binding: binding(output, manifest) }, 'verify', 0,
      pin(join(output, 'checkpoints', basisName + '.json'), LIMITS.facts));
  }
  const original = readCheckpoint(output, manifest, basisName, LIMITS.facts), basis = original.data;
  need(basis.jobSha256 === envelope.sha256 && basis.semantic === semanticRevision(), 'CANONICAL_JOB_BASIS');
  if (viewMode) need(equal(basis.view, manifest.comparisonView) && equal(basis.rule, spec.rule) &&
    equal(basis.hashes, spec.hashes) && equal(basis.rawHashes, spec.rawHashes) &&
    basis.originalBasis.builder === spec.pins['executor.private.mjs'] &&
    basis.originalBasis.manifest === spec.pins['build-inputs.private.json'], 'COMPARISON_VIEW_BASIS');
  for (const [name, sha256] of Object.entries(spec.pins))
    need(basis.inputs.some(row => row.file === join(spec.root, name) && row.sha256 === sha256), 'CANONICAL_ORIGINAL_INPUT');
  const context = extractionContext(output, manifest, verified, envelope), job = envelope.data;
  const data = { context, sequence, phase }, inputs = [original.pin,
    verified.jobIndex.shards[Math.floor(spec.index / verified.jobIndex.batchSize)]];
  const retained = { pre: 0, post: 0 }; let next, raw = null, rawPin = null, failure = null;
  function parsedSide(side) {
    const { mapping, outputs } = extractionInputs(output, verified);
    const parsed = normalizedForensicAst(t, job, side, mapping, outputs, providers(verified.providers), work);
    if (viewMode) {
      const sealed = basis.sides[side];
      need(parsed.codePin.file === sealed.code.file && parsed.codePin.sha256 === sealed.code.sha256 &&
        parsed.codePin.bytes === sealed.code.bytes, 'COMPARISON_VIEW_CODE_SUBSTITUTION');
      parsed.view = createComparisonView(parsed.ast.program, sealed, sealed.code, work);
      data.view = { basis: original.pin, originalSide: sealed.checkpoint, originalProducer: sealed.producer,
        originalStart: sealed.start, proofSha256: sealed.ifComparison.proofSha256, streamBinding: parsed.view.binding };
    }
    return parsed;
  }
  const pageMatch = /^page-(pre|post)-(\d{2})$/.exec(phase);
  observe({ event: 'start', index: spec.index, phase, sequence });
  if (pageMatch) {
    const side = pageMatch[1], index = Number(pageMatch[2]);
    const earlier = canonicalCatalog(output, context, side, index, work);
    const pre = side === 'post' ? canonicalCatalog(output, context, 'pre', undefined, work, true) : null;
    need(!earlier.cursor?.finished && index + (pre?.pages.length ?? 0) < limits.pages &&
      sequence === 1 + index + (pre?.pages.length ?? 0), 'CANONICAL_PAGE_ORDER');
    retained[side] = earlier.retained; if (pre) retained.pre = pre.retained;
    const parsed = parsedSide(side);
    const start = earlier.cursor ?? (viewMode ? initialComparisonCursor(parsed.view, work) : initialCanonicalCursor(parsed.ast.program, work));
    const page = viewMode ? emitComparisonPage(parsed.view, start, work, limits) :
      emitCanonicalPage(parsed.ast.program, start, work, limits);
    const canonical = page.fragment; raw = deflateRawSync(canonical, { level: 1 });
    work.charge('compressionByteBlocks', Math.ceil(canonical.length / 64));
    work.charge('fragmentDigestBlocks', Math.ceil(canonical.length / 64) + 2 * Math.ceil(raw.length / 64));
    need(raw.length <= CANONICAL_PAGES.pageBytes, 'CANONICAL_ENCODED_PAGE_BOUND');
    rawPin = { file: join(output, 'canonical', side, String(index).padStart(2, '0') + '.deflate'),
      bytes: raw.length, sha256: hash(raw) };
    next = page.end.finished ? side === 'pre' ? 'page-post-00' : 'page-assemble-pre' :
      `page-${side}-${String(index + 1).padStart(2, '0')}`;
    if (!page.end.finished && index + (pre?.pages.length ?? 0) + 1 === limits.pages) {
      failure = { code: 'CANONICAL_PAGE_COUNT_BOUND', message: 'Incomplete root at the fixed page count' }; next = null;
    }
    Object.assign(data, { side, index, start, end: page.end, bytes: page.bytes, completedTokens: page.completedTokens,
      chunk: rawPin, encoding: 'deflate-raw-v1', canonicalSha256: hash(canonical),
      previous: earlier.pages.at(-1)?.pin ?? null, parseCount: parsed.parseCount,
      code: parsed.codePin, next, failure, work: { used: work.used, limit: work.max, categories: { ...work.categories } } });
    inputs.push(...[data.previous, pre?.pages.at(-1)?.pin, rawPin].filter(Boolean));
  } else if (phase.startsWith('page-assemble-')) {
    const catalogs = pageCatalogs(output, context, work);
    retained.pre = catalogs.pre.retained; retained.post = catalogs.post.retained;
    data.side = phase.slice(14);
    need(['pre', 'post'].includes(data.side), 'CANONICAL_ASSEMBLY_SIDE');
    if (data.side === 'post') inputs.push(readCanonicalCheckpoint(output, context, 'page-assemble-pre', work).pin);
    data.result = assembleCanonicalSide(catalogs[data.side], basis.hashes[data.side], work);
    data.catalog = catalogs[data.side].pages.map(row => row.pin); inputs.push(...data.catalog);
    next = data.side === 'pre' ? 'page-assemble-post' : 'page-compare';
  } else if (phase === 'page-compare') {
    const catalogs = pageCatalogs(output, context, work), hashes = {};
    retained.pre = catalogs.pre.retained; retained.post = catalogs.post.retained;
    for (const side of ['pre', 'post']) {
      const saved = readCanonicalCheckpoint(output, context, 'page-assemble-' + side, work);
      need(saved.data.side === side && equal(saved.data.catalog, catalogs[side].pages.map(row => row.pin)) &&
        saved.data.result.sha256 === basis.hashes[side], 'CANONICAL_ASSEMBLY_BINDING');
      hashes[side] = saved.data.result; inputs.push(saved.pin);
    }
    data.result = compareCanonicalPages(catalogs, hashes, work);
    if (viewMode) need(data.result.first.offset >= Buffer.byteLength(basis.rule.version + '\0'),
      'COMPARISON_VIEW_PREFIX_MISMATCH');
    next = 'page-locate-pre';
  } else {
    const assembled = readCanonicalCheckpoint(output, context, 'page-compare', work), result = assembled.data.result;
    inputs.push(assembled.pin); data.assembly = assembled.pin;
    if (phase.startsWith('page-locate-')) {
      const side = phase.slice(12), selected = result.selected[side]; data.side = side;
      data.globalOffset = result.first.offset;
      if (selected.rootEnd) {
        data.event = { kind: 'root-end', path: [], token: null, tokenStart: selected.bytes, tokenBytes: 0,
          nodeKind: null, location: null }; data.parseCount = 0;
      } else {
        const index = Number(basename(selected.page.file).slice(-7, -5));
        const saved = readCanonicalCheckpoint(output, context, `page-${side}-${String(index).padStart(2, '0')}`, work);
        need(equal(saved.pin, selected.page), 'CANONICAL_LOCATOR_PAGE');
        const parsed = parsedSide(side);
        if (viewMode) need(equal(saved.data.view, data.view), 'COMPARISON_VIEW_LOCATOR_BINDING');
        const replay = viewMode ? emitComparisonPage(parsed.view, saved.data.start, work,
          { ...limits, pageBytes: saved.data.bytes }, selected.relativeOffset) :
          emitCanonicalPage(parsed.ast.program, saved.data.start, work,
            { ...limits, pageBytes: saved.data.bytes }, selected.relativeOffset);
        work.charge('replayDigestBlocks', Math.ceil(replay.bytes / 64));
        need(replay.bytes === saved.data.bytes && hash(replay.fragment) === saved.data.canonicalSha256 &&
          equal(replay.end, saved.data.end) && replay.event, 'CANONICAL_LOCATOR_REPLAY');
        const event = replay.event, start = event.location?.start.index ?? 0;
        if (viewMode) {
          const actual = canonicalNode(parsed.ast.program, event.locationSourcePath, work);
          const owner = actual.value?.type && actual.value.loc ? actual.value : actual.owner;
          need(owner.type === event.nodeKind && equal({ start: owner.loc.start, end: owner.loc.end }, event.location),
            'COMPARISON_VIEW_SOURCE_LOCATION');
        }
        event.source = { pin: parsed.codePin, startUtf16: start, snippet: parsed.code.slice(start, start + 256) };
        data.event = event; data.replayedPage = saved.pin; data.parseCount = parsed.parseCount;
        inputs.push(saved.pin);
      }
      next = side === 'pre' ? 'page-locate-post' : 'page-proof';
    } else {
      const pre = readCanonicalCheckpoint(output, context, 'page-locate-pre', work);
      const post = readCanonicalCheckpoint(output, context, 'page-locate-post', work);
      for (const [side, saved] of [['pre', pre], ['post', post]]) {
        const event = saved.data.event, byte = event.token === null ? null :
          Buffer.from(event.token)[result.first.offset - event.tokenStart];
        need(saved.data.side === side && equal(saved.data.assembly, assembled.pin) &&
          saved.data.globalOffset === result.first.offset && byte === result.first[side + 'Byte'],
        'CANONICAL_FIELD_PROOF');
      }
      data.proof = { before: pre.data.event, after: post.data.event, firstByte: result.first,
        actualWholeHashes: result.hashes, sameFieldPath: equal(pre.data.event.path, post.data.event.path),
        completeCanonicalCoverage: true, completeDifferenceSet: false, diagnostic: true,
        staticProofComplete: false, compileAccepted: false,
        ...(viewMode ? { comparisonView: manifest.comparisonView, originalRawHashes: basis.rawHashes } : {}),
        classification: viewMode ? 'V2_COMPARISON_FIRST_FIELD_LOCATED' : 'ACTUAL_STRUCTURAL_FIELDS_LOCATED' };
      inputs.push(pre.pin, post.pin); next = null;
    }
    const catalogs = pageCatalogs(output, context, work);
    retained.pre = catalogs.pre.retained; retained.post = catalogs.post.retained;
  }
  const common = canonicalCommonBytes(output, context, work);
  data.work ??= { used: work.used, limit: work.max, categories: { ...work.categories } };
  data.next = next;
  const serialized = serializeReceipt({ binding: context.binding, inputs, data }, LIMITS.facts, 'CHECKPOINT_BYTE_BOUND');
  for (const side of pageMatch ? [pageMatch[1]] : ['pre', 'post'])
    canonicalRetainedBytes(retained[side], raw?.length ?? 0, Buffer.byteLength(serialized), original.pin.bytes, common);
  if (raw) { write(rawPin.file, raw); assertPin(rawPin, CANONICAL_PAGES.pageBytes); }
  write(destination, serialized); const actual = pin(destination, LIMITS.facts);
  observe({ event: 'finish', index: spec.index, phase, sequence, receipt: actual, bytes: data.bytes,
    work: work.used, cursorBytes: data.end?.bytes, rootEnd: data.end?.finished, proof: data.proof ?? null });
  return { receipt: actual, data, next, failure };
}
export function runComparisonViewStage(output, manifest, verified, phase, t, observe, sequence,
  spec = COMPARISON_VIEW_REFERENCE, limits = CANONICAL_PAGES) {
  need(equal(manifest.comparisonView, comparisonViewBinding()), 'COMPARISON_VIEW_MODE_BINDING');
  comparisonWitness(output, manifest, false);
  return runPagedCanonicalStage(output, manifest, verified, phase, t, observe, sequence, spec, limits);
}
export function inspectReuseSource(spec, collect = () => {}) {
  const root = spec.root, tracked = new Map();
  function owned(row) {
    need(inside(root, row.file), 'REUSE_INPUT_OUTSIDE_ROOT', row.file);
    const actual = assertPin(row); tracked.set(actual.file, actual); collect(actual); return actual;
  }
  for (const [file, sha256] of Object.entries(spec.pins)) owned({ file: join(root, file), sha256 });
  const manifest = json(join(root, 'build-inputs.private.json'));
  need(manifest.builderSha256 === spec.pins['executor.private.mjs'], 'REUSE_BUILDER_BINDING');
  const tools = new Map(manifest.files.map(row => [row.file, row.sha256]));
  const checkpointFile = json(join(root, 'checkpoints/verified.json'));
  need(equal(checkpointFile.binding, binding(root, manifest)), 'REUSE_CHECKPOINT_BASIS');
  for (const row of checkpointFile.inputs) if (inside(root, row.file)) owned(row); else assertPin(row);
  const verified = checkpointFile.data;
  for (const group of verified.pinPartitions.groups) {
    owned(group.header); const header = json(group.header.file);
    header.index.shards.forEach(owned);
  }
  const known = readVerifiedPins(root, verified);
  const progressRows = read(join(root, 'fact-progress.private.jsonl')).trim().split('\n').filter(Boolean).map(JSON.parse);
  need(progressRows.length === spec.count && spec.count > 0 && spec.count <= verified.jobIndex.count,
    'REUSE_PREFIX_COUNT');
  const facts = [], completed = new Map();
  for (let batch = 0; batch < Math.ceil(spec.count / verified.jobIndex.batchSize); batch++) {
    owned(verified.jobIndex.shards[batch]);
    const jobs = readBatch(root, verified.jobIndex, batch);
    if (jobs.every(row => row.index < spec.count)) {
      const name = 'facts-' + String(batch).padStart(5, '0');
      owned(pin(join(root, 'checkpoints', name + '.json')));
      const saved = readCheckpoint(root, manifest, name), raw = json(join(root, 'checkpoints', name + '.json'));
      raw.inputs.forEach(owned); saved.data.index.shards.forEach(owned);
      const values = [...readIndex(root, saved.data.index)];
      need(saved.data.batch === batch && values.length === jobs.length &&
        values.every((row, i) => row.data.id === jobs[i].data.id), 'REUSE_BATCH_COMPLETENESS');
      need(spec.batchReceipts?.[batch], 'REUSE_PHASE_RECEIPT_MISSING');
      const phaseReceipt = owned({ file: join(root, 'receipts/extract-' + String(batch).padStart(5, '0') + '.json'),
        sha256: spec.batchReceipts[batch] }), phase = json(phaseReceipt.file);
      need(phase.ok === true && phase.phase === 'extract-' + String(batch).padStart(5, '0') &&
        equal(phase.binding, binding(root, manifest)) && Array.isArray(phase.loadedToolFiles) &&
        phase.loadedToolFiles.every(row => tools.get(row.file) === row.sha256),
      'REUSE_PHASE_BINDING');
      completed.set(batch, { saved, values, phaseReceipt });
    }
    for (const job of jobs.filter(row => row.index < spec.count)) {
      const row = progressRows[job.index];
      need(row.index === job.index && row.batch === batch && row.id === job.data.id &&
        row.receipt.file === moduleFactPath(root, job.index), 'REUSE_PREFIX_SEQUENCE');
      owned(row.receipt); const old = json(row.receipt.file);
      need(equal(old.binding, binding(root, manifest)) && old.jobIndex === job.index &&
        old.jobSha256 === job.sha256 && old.facts.id === job.data.id &&
        old.facts.pre.actualFile === job.data.code.file && old.facts.post.actualFile === job.data.after.output.file &&
        old.facts.accepted === row.accepted, 'REUSE_FACT_BINDING');
      const complete = completed.get(batch);
      if (complete) need(equal(complete.values.find(value => value.data.id === job.data.id)?.data, old.facts),
        'REUSE_BATCH_FACT_DIFFERENCE');
      facts.push({ envelope: job, facts: old.facts, receipt: row.receipt,
        completedBatch: complete?.saved.pin ?? null, completedPhase: complete?.phaseReceipt ?? null });
    }
  }
  return { manifest, verified, known, facts, inputs: [...tracked.values()], completedBatches: completed.size };
}
export function reuseVerifiedPrefix(output, manifest, verified, t, spec = REUSE_R2) {
  const source = inspectReuseSource(spec), contract = proveSemanticContract(t, join(spec.root, 'executor.private.mjs'));
  need(equal(source.verified.providers, verified.providers) && equal(source.verified.expectedNames, verified.expectedNames) &&
    source.verified.entry === verified.entry && source.verified.jobIndex.count === verified.jobIndex.count,
  'REUSE_GRAPH_POLICY');
  const known = readVerifiedPins(output, verified);
  const previousAuthorization = activeComparisonReuse;
  let comparisonOrigins = null;
  if (manifest.comparisonRule) {
    const witness = comparisonWitness(output, manifest, false);
    need(witness.phase === 'reuse' && spec.root === manifest.reuseAudit && spec.count <= REUSE_R2.count &&
      spec.pins['executor.private.mjs'] === REUSE_R2.pins['executor.private.mjs'] &&
      (spec.root !== REUSE_R2.root || equal(spec, REUSE_R2)), 'IF_COMPARISON_LEGACY_SOURCE_BASIS');
    const origins = source.facts.map(old => ({ index: old.envelope.index, jobSha256: old.envelope.sha256,
      receipt: old.receipt, accepted: old.facts.accepted, completedBatch: old.completedBatch, completedPhase: old.completedPhase }));
    const allowed = new Map(source.inputs.map(row => [row.file, row]));
    const oldBasis = { builder: spec.pins['executor.private.mjs'], manifest: spec.pins['build-inputs.private.json'] };
    const progressRows = read(join(spec.root, 'fact-progress.private.jsonl')).trim().split('\n').filter(Boolean).map(JSON.parse);
    activeComparisonReuse = { output, witness, spec, contract, origins, allowed, oldBasis,
      oldVerified: source.verified, progressRows };
    comparisonOrigins = { spec, origins, producer: { phase: witness.phase, sequence: witness.sequence, start: witness.start } };
  }
  try {
  for (const old of source.facts) {
    const batch = Math.floor(old.envelope.index / verified.jobIndex.batchSize);
    const job = readBatch(output, verified.jobIndex, batch).find(row => row.index === old.envelope.index);
    need(job?.sha256 === old.envelope.sha256 && equal(job.data, old.envelope.data), 'REUSE_JOB_SUBSTITUTION');
    for (const row of [job.data.original, job.data.code, job.data.map, job.data.after.output, job.data.after.map].filter(Boolean)) {
      need(known.get(row.file)?.sha256 === row.sha256 && source.known.get(row.file)?.sha256 === row.sha256,
        'REUSE_SOURCE_PIN');
    }
    assertJobPins(job.data);
    storeModuleFact(output, manifest, verified, job, old.facts,
      [old.receipt, ...[old.completedBatch, old.completedPhase].filter(Boolean)],
      manifest.comparisonRule ? legacyComparisonProvenance(manifest.comparisonRule, spec, contract,
        activeComparisonReuse.origins[job.index]) : { reused: true, sourceBuilder: spec.pins['executor.private.mjs'], contract,
        originallyCompleteBatch: Boolean(old.completedBatch),
      });
  }
  const result = { source: spec.root, count: source.facts.length, completedSourceBatches: source.completedBatches,
    partialSourceBatchIsNotPromoted: true, contract, inputs: source.inputs,
    ...(comparisonOrigins ? { comparisonOrigins } : {}) };
  checkpoint(output, manifest, 'reuse-prefix', result, source.inputs); return result;
  } finally { activeComparisonReuse = previousAuthorization; }
}
export function finishFacts(output, manifest, verified) {
  need(!manifest.orderedAndRule, 'ORDERED_AND_DIAGNOSTIC_ONLY');
  const originPins = partitionEvidence(verified, readVerifiedPins(output, verified));
  const pre = [], post = [], pairDifferences = [], factInputs = [];
  for (let batch = 0; batch < verified.jobIndex.shards.length; batch++) {
    const saved = readCheckpoint(output, manifest, 'facts-' + String(batch).padStart(5, '0'));
    factInputs.push(saved.pin);
    const expected = readBatch(output, verified.jobIndex, batch);
    const actual = [...readIndex(output, saved.data.index)];
    need(saved.data.schema === 'module-fact-references-v1' &&
      actual.length === expected.length && saved.data.batch === batch, 'FACT_BATCH_COMPLETENESS');
    actual.forEach((row, index) => {
      need(row.data.id === expected[index].data.id, 'FACT_IDENTITY_SUBSTITUTION', row.data.id);
      const saved = readModuleFact(output, manifest, verified, expected[index]);
      need(equal(row.data.receipt, saved.pin) && row.data.factsSha256 === hash(JSON.stringify(saved.facts)),
        'FACT_RECEIPT_DIFFERENCE');
      pre.push(saved.facts.pre); post.push(saved.facts.post);
      if (!saved.facts.accepted) pairDifferences.push({ id: row.data.id,
        pre: saved.facts.pre.findings, post: saved.facts.post.findings,
        ...(saved.facts.rawControl ? { rawControl: saved.facts.rawControl,
          comparisonDecision: saved.facts.comparisonDecision } : {}) });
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
    ...(manifest.comparisonRule ? { comparisonRule: manifest.comparisonRule } : {}),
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
  manifestComparisonRules.set(manifest, { output, sha256: pin(join(output, 'build-inputs.private.json')).sha256,
    rule: JSON.stringify(manifest.comparisonRule ?? null), view: JSON.stringify(manifest.comparisonView ?? null),
    ordered: JSON.stringify(manifest.orderedAndRule ?? null), reference: JSON.stringify(manifest.orderedReferenceProtocol ?? null) });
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
const phaseLabel = /^(?:verify|reuse|resolve|reference-\d{5}|extract-\d{5}|large-\d{5}-(?:pre|post|pre-map|post-map|pair)|ast-\d{5}-(?:pre|post|compare)|refine-\d{2}-(?:pre|post|compare)|page-(?:(?:pre|post)-\d{2}|assemble-(?:pre|post)|compare|locate-(?:pre|post)|proof))$/;
const phaseReportPath = (output, sequence, phase) =>
  join(output, 'receipts', `phase-${String(sequence).padStart(6, '0')}-${phase}.json`);
const phaseStartPath = (output, sequence, phase) =>
  join(output, 'phase-starts', `start-${String(sequence).padStart(6, '0')}-${phase}.json`);
function checkPhaseStart(output, basis, expected, descriptor) {
  need(descriptor?.file === phaseStartPath(output, expected.sequence, expected.phase), 'PHASE_START_BINDING');
  const actual = assertPin(descriptor, LIMITS.shard), row = json(actual.file);
  need(row.schema === 'audit-phase-start-v1' && equal(row.binding, basis) &&
    row.sequence === expected.sequence && row.phase === expected.phase &&
    equal(row.previous, expected.previous), 'PHASE_START_BINDING');
  return { pin: actual, row };
}
function phaseChainWithBasis(output, basis, tip, allowFailedTerminal) {
  const entries = []; let cursor = tip, child = null, expectedSequence = null;
  while (cursor) {
    need(entries.length < LIMITS.records && dirname(cursor.file) === join(output, 'receipts'), 'PHASE_CHAIN_BOUND');
    const actual = assertPin(cursor), row = json(actual.file);
    need(row.schema === 'audit-phase-attempt-v2' && phaseLabel.test(row.phase) &&
      Number.isSafeInteger(row.sequence) && row.sequence >= 0 && row.sequence < LIMITS.records &&
      (expectedSequence === null || row.sequence === expectedSequence) && equal(row.binding, basis) &&
      actual.file === phaseReportPath(output, row.sequence, row.phase) &&
      typeof row.ok === 'boolean' && [0, 1].includes(row.exitCode) &&
      (row.nextPhase === null || phaseLabel.test(row.nextPhase)), 'PHASE_CHAIN_BINDING');
    if (!row.ok || row.exitCode !== 0) need(row.nextPhase === null, 'FAILED_PHASE_NEXT');
    if (child) need(row.ok && row.exitCode === 0 && row.nextPhase === child.phase &&
      equal(child.previous, actual), 'PHASE_CHAIN_AUTHORIZATION');
    const start = checkPhaseStart(output, basis, row, row.start);
    entries.push({ pin: actual, start: start.pin, sequence: row.sequence, phase: row.phase,
      ok: row.ok, exitCode: row.exitCode, nextPhase: row.nextPhase, failure: row.failure ?? null });
    if (row.sequence === 0) {
      need(row.phase === 'verify' && row.previous === null, 'PHASE_CHAIN_ORIGIN'); break;
    }
    need(row.previous, 'PHASE_CHAIN_MISSING_ANCESTOR');
    child = row; cursor = row.previous; expectedSequence = row.sequence - 1;
  }
  need(entries.length && entries.at(-1).sequence === 0, 'PHASE_CHAIN_ORIGIN');
  const terminal = entries[0];
  if (!allowFailedTerminal) need(terminal.ok && terminal.exitCode === 0, 'PHASE_PREDECESSOR_BINDING');
  entries.reverse();
  return { entries, summary: { count: entries.length, root: entries[0].pin, tip: terminal.pin,
    terminalSequence: terminal.sequence, terminalPhase: terminal.phase, terminalOk: terminal.ok,
    terminalExitCode: terminal.exitCode, nextPhase: terminal.nextPhase, terminalFailure: terminal.failure,
    chainSha256: hash(JSON.stringify(entries)) } };
}
export function validatePhaseChain(output, manifest, tip, allowFailedTerminal = false) {
  return phaseChainWithBasis(output, binding(output, manifest), tip, allowFailedTerminal).summary;
}
export function phaseReceiptPlan(output, manifest, phase, sequence = 0, previous = null) {
  need(phaseLabel.test(phase) &&
    Number.isSafeInteger(sequence) && sequence >= 0 && sequence < LIMITS.records, 'PHASE_ATTEMPT_BOUND');
  const basis = binding(output, manifest);
  if (sequence === 0) need(phase === 'verify' && previous === null, 'FIRST_AUDIT_PHASE_REQUIRED');
  else {
    need(previous && dirname(previous.file) === join(output, 'receipts'), 'PHASE_PREDECESSOR_REQUIRED');
    const chain = phaseChainWithBasis(output, basis, previous, false).summary;
    need(chain.terminalSequence === sequence - 1 && chain.nextPhase === phase, 'PHASE_PREDECESSOR_BINDING');
  }
  return { file: phaseReportPath(output, sequence, phase), basis,
    sequence, previous: previous ? pin(previous.file) : null };
}
export function normalizePhaseAttempt(output, manifest, phase, attempt) {
  need(attempt && Number.isSafeInteger(attempt.sequence), 'PHASE_ATTEMPT_BOUND');
  let previous = null;
  if (attempt.previous !== null && attempt.previous !== undefined) {
    need(typeof attempt.previous.file === 'string' && isAbsolute(attempt.previous.file) &&
      dirname(attempt.previous.file) === join(output, 'receipts') &&
      resolve(attempt.previous.file) === attempt.previous.file && !attempt.previous.file.includes('\0') &&
      typeof attempt.previous.sha256 === 'string' && /^[a-f0-9]{64}$/.test(attempt.previous.sha256),
    'PHASE_PREDECESSOR_DESCRIPTOR');
    previous = assertPin(attempt.previous);
    need(previous.file === attempt.previous.file, 'PHASE_PREDECESSOR_DESCRIPTOR');
  }
  const plan = phaseReceiptPlan(output, manifest, phase, attempt.sequence, previous);
  return { sequence: plan.sequence, previous: plan.previous };
}
function writePhaseStart(output, phase, plan, details) {
  const file = phaseStartPath(output, plan.sequence, phase);
  receipt(file, { ...details, schema: 'audit-phase-start-v1', binding: plan.basis,
    phase, sequence: plan.sequence, previous: plan.previous, startedAt: new Date().toISOString() }, LIMITS.shard);
  return pin(file, LIMITS.shard);
}
export function beginPhaseAttempt(output, manifest, phase, attempt, details = {}) {
  return writePhaseStart(output, phase,
    phaseReceiptPlan(output, manifest, phase, attempt.sequence, attempt.previous), details);
}
export function recordPhaseAttempt(output, manifest, phase, attempt, report, next = null) {
  if (manifest.v3StreamView) validateV3StreamPhase(phase, attempt.sequence, next, report.ok);
  if (manifest.v3StreamView && phase === 'verify' && report.ok) {
    need(equal(json(join(output, 'build-inputs.private.json')).v3StreamView, v3StreamBinding()), 'V3_STREAM_MODE_BINDING');
    report = { ...report, diagnostic: true, result: pin(join(output, 'checkpoints/v3-view-basis.json'), LIMITS.facts) };
  }
  const plan = phaseReceiptPlan(output, manifest, phase, attempt.sequence, attempt.previous);
  const exitCode = report.exitCode ?? (report.ok ? 0 : 1);
  need((report.ok === true && exitCode === 0) || !next, 'FAILED_PHASE_NEXT');
  const start = attempt.start ?? writePhaseStart(output, phase, plan, {});
  checkPhaseStart(output, plan.basis, { phase, sequence: plan.sequence, previous: plan.previous }, start);
  receipt(plan.file, { ...report, exitCode, schema: 'audit-phase-attempt-v2', phase, sequence: plan.sequence,
    previous: plan.previous, start, nextPhase: next, binding: plan.basis });
  const actual = pin(plan.file);
  if (next === null) receipt(join(output, 'phase-terminal.private.json'), { schema: 'audit-phase-terminal-v1',
    binding: plan.basis, tip: actual, start, sequence: plan.sequence, phase });
  return actual;
}
export function inspectPhaseHistory(output, manifest) {
  try {
    const basis = binding(output, manifest);
    function files(directory, prefix) {
      const path = join(output, directory), found = new Map();
      if (!fs.existsSync(path)) return found;
      const rows = fs.readdirSync(path, { withFileTypes: true });
      need(rows.length <= LIMITS.records, 'PHASE_HISTORY_BOUND');
      for (const row of rows) {
        const match = row.name.match(new RegExp(`^${prefix}-(\\d{6})-(.+)\\.json$`));
        need(row.isFile() && match && phaseLabel.test(match[2]), 'PHASE_HISTORY_PATH', row.name);
        const sequence = Number(match[1]);
        need(sequence < LIMITS.records && !found.has(sequence), 'PHASE_HISTORY_DUPLICATE');
        found.set(sequence, { file: join(path, row.name), phase: match[2] });
      }
      need([...found.keys()].sort((a, b) => a - b).every((value, i) => value === i), 'PHASE_HISTORY_GAP');
      return found;
    }
    const starts = files('phase-starts', 'start'), reports = files('receipts', 'phase');
    const tailFile = join(output, 'phase-terminal.private.json');
    if (!starts.size && !reports.size && !fs.existsSync(tailFile))
      return { integrity: true, complete: false, successfulTerminal: false, reason: 'NO_AUTHENTICATED_PHASE_HISTORY' };
    need(starts.size === reports.size || starts.size === reports.size + 1, 'PHASE_HISTORY_COMPLETENESS');
    const tailPin = fs.existsSync(tailFile) ? pin(tailFile) : null;
    const tail = tailPin ? json(tailFile) : null;
    const chain = reports.size ? phaseChainWithBasis(output, basis,
      tail?.tip ?? pin(reports.get(reports.size - 1).file), true) : null;
    need(!chain || (chain.entries.length === reports.size && chain.entries.every(row =>
      reports.get(row.sequence)?.file === row.pin.file && starts.get(row.sequence)?.file === row.start.file)),
    'PHASE_HISTORY_UNLINKED_REPORT');
    if (starts.size > reports.size) {
      const row = starts.get(reports.size);
      need(!tail && (chain ? chain.summary.nextPhase === row.phase : row.phase === 'verify'), 'PHASE_HISTORY_NEXT');
      const start = checkPhaseStart(output, basis, { sequence: reports.size, phase: row.phase,
        previous: chain?.summary.tip ?? null }, pin(row.file));
      return { integrity: true, complete: false, successfulTerminal: false, reason: 'INTERRUPTED_UNREPORTED_PHASE',
        chain: chain?.summary ?? null, unfinishedStart: start.pin };
    }
    if (!tail) return { integrity: true, complete: false, successfulTerminal: false,
      reason: 'TERMINAL_MARKER_MISSING', chain: chain?.summary ?? null };
    const terminal = chain?.entries.at(-1);
    need(tail.schema === 'audit-phase-terminal-v1' && equal(tail.binding, basis) && terminal &&
      terminal.nextPhase === null && equal(tail.tip, terminal.pin) && equal(tail.start, terminal.start) &&
      tail.sequence === terminal.sequence && tail.phase === terminal.phase, 'PHASE_TERMINAL_BINDING');
    return { integrity: true, complete: true, successfulTerminal: terminal.ok && terminal.exitCode === 0,
      reason: terminal.ok && terminal.exitCode === 0 ? 'AUTHENTICATED_TERMINAL' : 'FAILED_TERMINAL',
      diagnostic: manifest.diagnosticIndex !== undefined, chain: chain.summary, terminal: tailPin };
  } catch (error) {
    return { integrity: false, complete: false, successfulTerminal: false, reason: 'PHASE_HISTORY_INVALID',
      failure: { code: error.code ?? 'PHASE_HISTORY_FAILURE', message: error.message } };
  }
}
export function phaseArguments(output, manifest, phase, attempt = { sequence: 0, previous: null }) {
  const canonical = normalizePhaseAttempt(output, manifest, phase, attempt);
  return [manifest.node.file, '--max-old-space-size=256',
    join(output, 'executor.private.mjs'), '--phase', phase, '--phase-output', output,
    '--phase-sequence', String(canonical.sequence), ...(canonical.previous ?
      ['--previous-phase', canonical.previous.file, '--previous-sha', canonical.previous.sha256] : [])];
}
export function parseAuditArguments(args = process.argv.slice(2)) {
  return parseArgs({ args, options: { execute: { type: 'boolean' }, output: { type: 'string' },
    input: { type: 'string' }, finalize: { type: 'string' }, controller: { type: 'string' },
    inner: { type: 'string' }, phase: { type: 'string' }, 'phase-output': { type: 'string' },
    'reuse-audit': { type: 'string' }, 'diagnostic-index': { type: 'string' }, 'ast-forensic': { type: 'boolean' },
    'ast-refinement': { type: 'boolean' }, 'ast-paged': { type: 'boolean' }, 'comparison-view': { type: 'boolean' },
    'comparison-rule': { type: 'string' }, 'ordered-and-comparison': { type: 'boolean' },
    'ordered-reference-partition': { type: 'boolean' }, 'v3-stream-view': { type: 'boolean' },
    'phase-sequence': { type: 'string' },
    'previous-phase': { type: 'string' }, 'previous-sha': { type: 'string' } } }).values;
}
export function phaseAttemptFromArguments(values) {
  need(typeof values['phase-output'] === 'string' && values['phase-output'].length > 0 &&
    typeof values['phase-sequence'] === 'string' && /^(?:0|[1-9]\d*)$/.test(values['phase-sequence']),
  'PHASE_ARGUMENTS');
  const file = values['previous-phase'], sha256 = values['previous-sha'];
  need((file === undefined && sha256 === undefined) ||
    (typeof file === 'string' && isAbsolute(file) && resolve(file) === file && !file.includes('\0') &&
      typeof sha256 === 'string' && /^[a-f0-9]{64}$/.test(sha256)), 'PHASE_PREDECESSOR_ARGUMENTS');
  return { sequence: Number(values['phase-sequence']), previous: file === undefined ? null : { file, sha256 } };
}
function execPhase(output, manifest, phase, attempt = { sequence: 0, previous: null }) {
  process.execve(manifest.node.file, phaseArguments(output, manifest, phase, attempt), process.env);
}
export function recordToolSet(output, t) {
  const rows = t.auditLoaded(), digest = hash(JSON.stringify(rows));
  const file = join(output, 'tool-sets', digest + '.json');
  if (!fs.existsSync(file)) receipt(file, rows);
  const actual = pin(file);
  need(hash(JSON.stringify(json(file))) === digest, 'TOOL_SET_SUBSTITUTION');
  return { count: rows.length, manifest: actual };
}
export async function dispatchAuditPhase(output, manifest, phase, verified, t, observe = () => {}, stage = runLargeStage,
  forensicStage = runAstForensicStage, refinementStage = runStructuralRefinement,
  pagedStage = runPagedCanonicalStage, sequence = 0, reuseStage = reuseVerifiedPrefix,
  viewStage = runComparisonViewStage, referenceStage = prepareOrderedReference, preparedStage = runPreparedOrderedStage) {
  if (manifest.orderedAndRule) need(phase === 'verify' || phase === 'reuse' ||
    (manifest.orderedReferenceProtocol && phase === `reference-${String(manifest.diagnosticIndex).padStart(5, '0')}`) ||
    new RegExp(`^large-${String(manifest.diagnosticIndex).padStart(5, '0')}-(?:pre|post|pre-map|post-map|pair)$`).test(phase),
  'ORDERED_AND_DIAGNOSTIC_ONLY');
  if (/^reference-\d{5}$/.test(phase)) {
    need(manifest.orderedReferenceProtocol, 'ORDERED_REFERENCE_PROTOCOL');
    const result = referenceStage(output, manifest, verified, Number(phase.slice(10)));
    return { next: result.next, exitCode: 0, fields: { result: result.receipt,
      loadedToolFiles: t ? recordToolSet(output, t) : null } };
  }
  if (phase === 'verify') {
    await verifyRetained(output, manifest, await helpers());
    return { next: manifest.astPaged ? 'page-pre-00' : manifest.astRefinement ? 'refine-00-pre' : manifest.astForensic ? 'ast-00084-pre' :
      manifest.reuseAudit ? 'reuse' : 'extract-00000', exitCode: 0,
    fields: manifest.comparisonView ? { result: pin(join(output, 'checkpoints/comparison-view-basis.json')) } :
      manifest.orderedAndRule ? { result: pin(join(output, 'checkpoints/ordered-and-basis.json')) } : {} };
  }
  if (/^page-(?:(?:pre|post)-\d{2}|assemble-(?:pre|post)|compare|locate-(?:pre|post)|proof)$/.test(phase)) {
    need(manifest.astPaged === true && manifest.diagnosticIndex === AST_FORENSIC.index, 'EXACT_CANONICAL_TARGET');
    const result = (manifest.comparisonView ? viewStage : pagedStage)(output, manifest, verified, phase, t, observe, sequence);
    if (!result.next) receipt(join(output, 'compile-result.private.json'), {
      status: result.failure ? 'STATIC_EXPORT_AST_FORENSIC_FAILED' : 'STATIC_EXPORT_AST_FORENSIC_ONLY',
      diagnostic: true, index: AST_FORENSIC.index, staticProofComplete: false, compileAccepted: false,
      successfulCompilation: false, providerAcceptance: false, browserAcceptance: false, adopted: false,
      result: result.receipt, ...(result.failure ? { failure: result.failure } : {}) });
    return { next: result.next, exitCode: result.failure ? 1 : 0, failure: result.failure,
      fields: { index: AST_FORENSIC.index, diagnostic: true, result: result.receipt,
        loadedToolFiles: t ? recordToolSet(output, t) : null } };
  }
  if (/^refine-\d{2}-(?:pre|post|compare)$/.test(phase)) {
    need(manifest.astRefinement === true && manifest.diagnosticIndex === AST_FORENSIC.index, 'EXACT_AST_REFINEMENT_TARGET');
    const round = Number(phase.slice(7, 9)), side = phase.slice(10);
    const result = refinementStage(output, manifest, verified, round, side, t, observe);
    if (!result.next) receipt(join(output, 'compile-result.private.json'), {
      status: 'STATIC_EXPORT_AST_FORENSIC_ONLY', diagnostic: true, index: AST_FORENSIC.index,
      staticProofComplete: false, compileAccepted: false, successfulCompilation: false,
      providerAcceptance: false, browserAcceptance: false, adopted: false, result: result.receipt });
    return { next: result.next, exitCode: 0, fields: { index: AST_FORENSIC.index, round, side,
      diagnostic: true, result: result.receipt, loadedToolFiles: t ? recordToolSet(output, t) : null } };
  }
  if (/^ast-\d{5}-(?:pre|post|compare)$/.test(phase)) {
    need(manifest.astForensic === true && manifest.diagnosticIndex === AST_FORENSIC.index &&
      Number(phase.slice(4, 9)) === AST_FORENSIC.index, 'EXACT_AST_FORENSIC_TARGET');
    const side = phase.slice(10), result = forensicStage(output, manifest, verified, AST_FORENSIC.index, side, t, observe);
    if (side === 'compare') receipt(join(output, 'compile-result.private.json'), {
      status: 'STATIC_EXPORT_AST_FORENSIC_ONLY', diagnostic: true, index: AST_FORENSIC.index,
      staticProofComplete: false, compileAccepted: false, successfulCompilation: false,
      providerAcceptance: false, browserAcceptance: false, adopted: false, result: result.receipt });
    return { next: result.next, exitCode: 0, fields: { index: AST_FORENSIC.index, side,
      diagnostic: true, result: result.receipt, loadedToolFiles: t ? recordToolSet(output, t) : null } };
  }
  if (/^extract-\d{5}$/.test(phase)) {
    const batch = Number(phase.slice(8)), result = advanceBatch(output, manifest, verified, batch, t);
    return { next: result.next ?? (batch + 1 < verified.jobIndex.shards.length ?
      'extract-' + String(batch + 1).padStart(5, '0') : 'resolve'), exitCode: 0,
    fields: { findings: result.rows.flatMap(row => [...row.pre.findings, ...row.post.findings]),
      loadedToolFiles: recordToolSet(output, t) } };
  }
  if (/^large-\d{5}-(?:pre|post|pre-map|post-map|pair)$/.test(phase)) {
    const index = Number(phase.slice(6, 11)), side = phase.slice(12);
    const result = (manifest.orderedReferenceProtocol ? preparedStage : manifest.orderedAndRule ? runOrderedAndStage : stage)(
      output, manifest, verified, index, side, t, observe,
      { phase, sequence });
    const fields = { index, side, loadedToolFiles: recordToolSet(output, t),
      ...(manifest.comparisonRule ? { result: result.receipt } : {}) };
    if (side === 'pair' && manifest.diagnosticIndex === index) {
      const failure = result.facts.accepted ? null :
        { code: 'DIAGNOSTIC_FACTS_REFUSED', message: 'The diagnostic paired facts retain unsupported or differing evidence' };
      receipt(join(output, 'compile-result.private.json'), { status: 'STATIC_EXPORT_AUDIT_ONLY',
        diagnostic: true, index, staticProofComplete: false, compileAccepted: false, successfulCompilation: false,
        providerAcceptance: false, browserAcceptance: false, adopted: false, result: result.receipt,
        ...(failure ? { failure } : {}) });
      return { next: null, exitCode: failure ? 1 : 0, failure, fields: { ...fields, diagnostic: true } };
    }
    return { next: result.next, exitCode: 0, fields };
  }
  if (phase === 'reuse') {
    const reused = reuseStage(output, manifest, verified, t);
    return { next: manifest.orderedReferenceProtocol ? `reference-${String(manifest.diagnosticIndex).padStart(5, '0')}` :
      manifest.diagnosticIndex === undefined ? 'extract-00000' :
      `large-${String(manifest.diagnosticIndex).padStart(5, '0')}-pre`, exitCode: 0,
    fields: { reuse: reused, loadedToolFiles: recordToolSet(output, t),
      ...(manifest.comparisonRule ? { result: pin(join(output, 'checkpoints/reuse-prefix.json')) } : {}) } };
  }
  if (phase === 'resolve') {
    const result = finishFacts(output, manifest, verified);
    return { next: null, exitCode: result.staticProofComplete ? 0 : 1, failure: result.failure, fields: {} };
  }
  fail('UNKNOWN_AUDIT_PHASE', phase);
}
export async function executeAuditAttempt(output, manifest, phase, attempt, verified, t,
  { observe = () => {}, stage = runLargeStage, forensicStage = runAstForensicStage,
    refinementStage = runStructuralRefinement,
    pagedStage = runPagedCanonicalStage,
    reuseStage = reuseVerifiedPrefix,
    viewStage = runComparisonViewStage,
    referenceStage = prepareOrderedReference, preparedStage = runPreparedOrderedStage,
    deadline = Date.now() + LIMITS.phaseMs } = {}) {
  attempt = normalizePhaseAttempt(output, manifest, phase, attempt);
  const start = beginPhaseAttempt(output, manifest, phase, attempt);
  const report = { phase, startedAt: new Date().toISOString(), ok: false, exitCode: 1 };
  let next = null, actual = null;
  const capture = error => {
    const failure = { code: error.code ?? 'AUDIT_PHASE_FAILURE', message: error.message, stack: error.stack,
      ...(error.workFailure ? { workFailure: error.workFailure } : {}),
      ...(error.diagnosticRecordingFailure ? { diagnosticRecordingFailure: error.diagnosticRecordingFailure } : {}) };
    if (!report.failure) report.failure = failure;
    else (report.recordingFailures ??= []).push(failure);
    report.ok = false; report.exitCode = 1; next = null;
  };
  try {
    observe({ event: 'start', sequence: attempt.sequence });
    need(Date.now() < deadline, 'AUDIT_DEADLINE');
    const previousWitness = activeComparisonPhase;
    let result;
    try {
      activeComparisonPhase = manifest.comparisonRule || manifest.comparisonView ?
        createComparisonWitness(output, manifest, phase, attempt, start) : null;
      result = await dispatchAuditPhase(output, manifest, phase, verified, t,
        detail => observe({ stage: true, sequence: attempt.sequence, ...detail }), stage, forensicStage, refinementStage,
        pagedStage, attempt.sequence, reuseStage, viewStage, referenceStage, preparedStage);
    } finally { activeComparisonPhase = previousWitness; }
    Object.assign(report, result.fields);
    next = result.next; report.exitCode = result.exitCode; report.ok = result.exitCode === 0;
    if (result.failure) report.failure = result.failure;
    need(Date.now() < deadline, 'AUDIT_DEADLINE');
  } catch (error) { capture(error); }
  if (report.failure && !fs.existsSync(join(output, 'compile-result.private.json'))) {
    try { receipt(join(output, 'compile-result.private.json'), { status: 'STATIC_EXPORT_AUDIT_FAILED',
      staticOnly: true, compileAccepted: false, phase, failure: report.failure }); }
    catch (error) { capture(error); }
  }
  report.finishedAt = new Date().toISOString();
  try { report.image = observe({ event: 'finish', sequence: attempt.sequence, ok: report.ok }); }
  catch (error) { capture(error); }
  try { actual = recordPhaseAttempt(output, manifest, phase, { ...attempt, start }, report, report.ok ? next : null); }
  catch (error) { capture(error); }
  return { report, receipt: actual, next: actual && report.ok ? next : null, exitCode: report.exitCode };
}
export async function phaseMain(output, phase, attempt = { sequence: 0, previous: null }) {
  const h = await helpers(), manifest = loadManifest(output), current = image(h.support);
  if (manifest.v3StreamView) validateV3StreamPhase(phase, attempt.sequence);
  setOutputBudget(output);
  need(process.execArgv.includes('--max-old-space-size=256'), 'MAIN_HEAP_CONTRACT');
  const deadline = json(join(output, 'deadline.private.json')).deadlineAt;
  need(Date.now() < deadline, 'AUDIT_DEADLINE'); isolated(manifest, h.support); denyAuditChildren();
  phaseReceiptPlan(output, manifest, phase, attempt.sequence, attempt.previous);
  let verified = null, t = null;
  if (phase !== 'verify') {
    verified = readCheckpoint(output, manifest, 'verified').data;
    installAuditGuards(manifest, [...readVerifiedPins(output, verified).values()]);
    if (phase !== 'resolve' && phase !== 'ast-00084-compare' && !/^refine-\d{2}-compare$/.test(phase) &&
      !['page-assemble-pre', 'page-assemble-post', 'page-compare', 'page-proof'].includes(phase)) t = toolset(manifest);
  }
  const result = await executeAuditAttempt(output, manifest, phase, attempt, verified, t,
    { deadline, observe: detail => progress(output, h.support, phase, detail),
      ...(manifest.v3StreamView ? { pagedStage: runV3StreamStage } : {}) });
  if (result.report.image) need(current.startTicks === result.report.image.startTicks, 'MAIN_IDENTITY_DRIFT');
  process.exitCode = result.exitCode;
  if (!result.receipt && result.report.failure) console.error(result.report.failure.message);
  if (result.next) execPhase(output, manifest, result.next,
    { sequence: attempt.sequence + 1, previous: result.receipt });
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
  const manifestFile = join(output, 'build-inputs.private.json');
  const phaseHistory = fs.existsSync(manifestFile) ? inspectPhaseHistory(output, json(manifestFile)) :
    { integrity: true, complete: false, successfulTerminal: false, reason: 'NO_MANIFEST_FOR_PHASE_HISTORY' };
  const staticFile = join(output, 'static-export-result.private.json');
  const completeStaticResult = fs.existsSync(staticFile) ? pin(staticFile) : null;
  const staticProofComplete = Boolean(completeStaticResult && phaseHistory.integrity && phaseHistory.complete &&
    phaseHistory.successfulTerminal && !phaseHistory.diagnostic && phaseHistory.chain.terminalPhase === 'resolve' &&
    json(staticFile).staticProofComplete === true && json(staticFile).diagnostic !== true);
  const report = { status: 'STATIC_AUDIT_CLEANUP_VERIFIED', compileAccepted: false, staticOnly: true,
    cleanup: pin(join(output, 'final.private.json')), inputStability: stability, originPins,
    phaseHistory, staticProofComplete, completeStaticResult,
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
    const report = completeFinalization(output, result, stability, originPins);
    if (!report.phaseHistory.integrity) process.exitCode = 1;
    return report;
  } catch (error) {
    receipt(join(output, 'audit-final-failure.private.json'), { compileAccepted: false,
      failure: { code: error.code, message: error.message }, cleanup: pin(join(output, 'final.private.json')) }); throw error;
  }
}
export async function prepare(output, input, options = {}) {
  const h = await helpers(), directory = freshRoot(output), startedAt = new Date().toISOString();
  setOutputBudget(directory);
  try {
    const previous = r5Manifest(input), id = randomUUID().replaceAll('-', '');
    need(!options.reuseAudit || options.reuseAudit === REUSE_R2.root, 'UNAPPROVED_REUSE_ROOT');
    need(options.diagnosticIndex === undefined || (options.reuseAudit &&
      Number.isSafeInteger(options.diagnosticIndex) && options.diagnosticIndex === REUSE_R2.count),
    'EXACT_FIRST_UNFINISHED_DIAGNOSTIC_REQUIRED');
    need(!options.astForensic || (options.diagnosticIndex === AST_FORENSIC.index &&
      output === join(workspace, '.artifacts/l02-materialized-export-audit-20261203-job84-ast-r1')),
    'EXACT_AST_FORENSIC_OUTPUT_TARGET');
    need(!options.astRefinement || (!options.astForensic && options.diagnosticIndex === AST_FORENSIC.index &&
      output === join(workspace, '.artifacts/l02-materialized-export-audit-20261203-job84-ast-r2')),
    'EXACT_AST_REFINEMENT_OUTPUT_TARGET');
    need(!options.astPaged || (!options.astForensic && !options.astRefinement &&
      options.diagnosticIndex === AST_FORENSIC.index &&
      output === join(workspace, '.artifacts/l02-materialized-export-audit-20261203-job84-ast-r3')),
    'EXACT_CANONICAL_OUTPUT_TARGET');
    need(!options.comparisonView || (!options.astForensic && !options.astRefinement && !options.astPaged &&
      !options.comparisonRule && !options.orderedAndComparison && options.diagnosticIndex === COMPARISON_VIEW_REFERENCE.index &&
      output === join(workspace, '.artifacts/l02-materialized-export-audit-20261203-job84-v2-view-r1')),
    'EXACT_COMPARISON_VIEW_OUTPUT_TARGET');
    validateOrderedAndOptions(output, options);
    validateOrderedReferenceOptions(output, options);
    validateV3StreamOptions(output, options);
    need(!options.comparisonRule || ([IF_BLOCK_RULE.version, IF_LABEL_RULE.version].includes(options.comparisonRule) &&
      options.diagnosticIndex === AST_FORENSIC.index && !options.astPaged && !options.astForensic &&
      !options.astRefinement && output === join(workspace, options.comparisonRule === IF_LABEL_RULE.version ?
        '.artifacts/l02-materialized-export-audit-20261203-job84-comparison-r3' :
        '.artifacts/l02-materialized-export-audit-20261203-job84-comparison-r2')),
    'EXACT_IF_COMPARISON_CANDIDATE_TARGET');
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
      auditInput: input, ...(options.reuseAudit ? { reuseAudit: options.reuseAudit } : {}),
      ...(options.diagnosticIndex === undefined ? {} : { diagnosticIndex: options.diagnosticIndex }),
      ...(options.astForensic ? { astForensic: true } : {}),
      ...(options.astRefinement ? { astRefinement: true, astForensic: true } : {}),
      ...(options.astPaged ? { astPaged: true, astForensic: true } : {}),
      ...(options.comparisonView ? { comparisonView: comparisonViewBinding(), astPaged: true } : {}),
      ...(options.comparisonRule ? { comparisonRule: ifBlockRuleBinding(options.comparisonRule) } : {}),
      ...(options.orderedAndComparison ? { orderedAndRule: orderedAndRuleBinding(),
        comparisonRule: ifBlockRuleBinding(IF_LABEL_RULE.version) } : {}),
      ...(options.orderedReferencePartition ? { orderedReferenceProtocol: orderedReferenceProtocolBinding(),
        orderedAndRule: orderedAndRuleBinding(), comparisonRule: ifBlockRuleBinding(IF_LABEL_RULE.version) } : {}),
      ...(options.v3StreamView ? { v3StreamView: v3StreamBinding(), astPaged: true } : {}),
      sources: [...previous.sources, ...fixed], builderSha256: pin(join(directory, 'executor.private.mjs')).sha256,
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
async function launch(output, input, options) {
  const manifest = await prepare(output, input, options), args = controllerArguments(output, manifest);
  receipt(join(output, 'controller-command.private.json'), { executable: '/usr/bin/systemd-run', args });
  process.execve('/usr/bin/systemd-run', ['/usr/bin/systemd-run', ...args], {
    PATH: process.env.PATH, LANG: 'C.UTF-8', XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR ?? `/run/user/${process.getuid()}`,
    DBUS_SESSION_BUS_ADDRESS: process.env.DBUS_SESSION_BUS_ADDRESS ?? `unix:path=/run/user/${process.getuid()}/bus`,
  });
}
if (process.argv[1] && resolve(process.argv[1]) === self) {
  try {
    const values = parseContinuationArguments();
    const continuationOutput = output => output.startsWith(continuationRoot) ||
      Boolean(json(join(output, 'build-inputs.private.json')).continuation);
    const ordinaryOutput = output => output === join(workspace,
      '.artifacts/l02-materialized-export-audit-20261203-job84-comparison-r6') ||
      Boolean(json(join(output, 'build-inputs.private.json')).ordinaryAndRule);
    if (values.controller) await auditControl(resolve(values.controller));
    else if (values.inner) await inner(resolve(values.inner));
    else if (values.phase) {
      const attempt = phaseAttemptFromArguments(values);
      const output = resolve(values['phase-output']);
      await (continuationOutput(output) ? continuationPhaseMain : ordinaryOutput(output) ? ordinaryPhaseMain : phaseMain)(
        output, values.phase, attempt);
    }
    else if (values.finalize) {
      const output = resolve(values.finalize);
      console.log(JSON.stringify(await (continuationOutput(output) ? finalizeContinuation :
        ordinaryOutput(output) ? finalizeOrdinary : finalize)(output)));
    }
    else {
      need(values.execute && values.input && values.output, 'EXPLICIT_EXECUTION_REQUIRED', '--execute --input --output');
      await (values.staticContinuation ? launchContinuation : values.ordinaryAndComparison ? launchOrdinary : launch)(
        resolve(values.output), resolve(values.input), {
        ...(values.staticContinuation ? { staticContinuation: true } : {}),
        ...(values.continuationSegment === undefined ? {} : { continuationSegment: values.continuationSegment }),
        ...(values.continuationPrevious === undefined ? {} : { continuationPrevious: values.continuationPrevious }),
        ...(values.continuationStartBatch === undefined ? {} : { continuationStartBatch: values.continuationStartBatch }),
        ...(values.continuationMaxBatches === undefined ? {} : { continuationMaxBatches: values.continuationMaxBatches }),
        ...(values.ordinaryAndComparison ? { ordinaryAndComparison: true } : {}),
        ...(values['reuse-audit'] ? { reuseAudit: resolve(values['reuse-audit']) } : {}),
        ...(values['diagnostic-index'] === undefined ? {} : { diagnosticIndex: Number(values['diagnostic-index']) }),
        ...(values['ast-forensic'] ? { astForensic: true } : {}),
        ...(values['ast-refinement'] ? { astRefinement: true } : {}),
        ...(values['ast-paged'] ? { astPaged: true } : {}),
        ...(values['comparison-view'] ? { comparisonView: true } : {}),
        ...(values['comparison-rule'] ? { comparisonRule: values['comparison-rule'] } : {}),
        ...(values['ordered-and-comparison'] ? { orderedAndComparison: true } : {}),
        ...(values['ordered-reference-partition'] ? { orderedReferencePartition: true } : {}),
        ...(values['v3-stream-view'] ? { v3StreamView: true } : {}),
      });
    }
  } catch (error) { console.error(error.stack); process.exitCode = 1; }
}
