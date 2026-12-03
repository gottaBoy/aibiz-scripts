#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const workspaceDefault = resolve(import.meta.dirname, '..');
const sha = value => createHash('sha256').update(value).digest('hex');
export const ORIGINAL_ADDON_COUNTER_SHA256 = 'e343d2d9c010b455f480d2ffdb8e6eebe359f93ba20d4f3f66ebb19e137b87ff';
export const RESOURCE_ADDON_COUNTERS = Object.freeze([
  ['ProdMgmt', 'product', 'product', null],
  ['ProjMgmt', 'project', 'scrum_project', 'scrum'],
  ['ProjMgmt', 'project', 'kanban_project', 'kanban'],
  ['ProjMgmt', 'project', 'waterfall_project', 'waterfall'],
  ['ProjMgmt', 'project', 'hybrid_project', 'hybrid'],
  ['TestMgmt', 'library', 'library', null],
  ['Wiki', 'space', 'space', null],
  ['Base', 'portfolio', 'portfolio', null],
].map(([module, entity, name, subtype]) => ({
  entity, subtype, name: `${name}_addon_authority`,
  entityPath: `plm/model/PSMODULES/${module}/PSDATAENTITIES/${entity}.json`,
  logicPath: `plm/model/PSMODULES/${module}/PSDATAENTITIES/${entity}/PSDELOGICS/${name}_addon_authority.json`,
})));

export function resourceAddonCounterCode({ entity, subtype }) {
  assert.ok(RESOURCE_ADDON_COUNTERS.some(row => row.entity === entity && row.subtype === subtype));
  return `var _default = logic.getParam('Default');
var addons = logic.getParam('addons');
var result = logic.getParam('result');
var ownerId = _default.get('id');
if (ownerId == null || String(ownerId).trim().length === 0) {
  throw new Error('ADDON_COUNTER_OWNER_REQUIRED');
}
ownerId = String(ownerId);
var length = addons.getLength();
if (length < 0 || length > 1000 || addons.getTotal() != length) {
  throw new Error('ADDON_COUNTER_INCOMPLETE_DATASET');
}
var templates = {};
var overrides = {};
var types = {};
function enabled(value) {
  // ADDON.IS_ENABLED defaultValue is 1; never persist defaults during a read.
  if (value == null) { return 1; }
  if (value === 0 || value === '0' || value === false) { return 0; }
  if (value === 1 || value === '1' || value === true) { return 1; }
  throw new Error('ADDON_COUNTER_INVALID_ENABLED');
}
for (var i = 0; i < length; i++) {
  var addon = addons.get(i);
  var type = addon.get('addon_type');
  if (typeof type !== 'string' || type.length === 0 || type.length > 100 ||
      type.trim() !== type || /[\\u0000-\\u001f\\u007f]/.test(type)) {
    throw new Error('ADDON_COUNTER_INVALID_TYPE');
  }
  var rowOwner = addon.get('owner_id');
  var rowType = addon.get('owner_type');
  var rowSubtype = addon.get('owner_subtype');
  if (rowType == null || String(rowType) !== ${JSON.stringify(entity)} ||
      ${subtype === null ? "(rowSubtype != null && String(rowSubtype) !== '')"
    : `(rowSubtype == null || String(rowSubtype) !== ${JSON.stringify(subtype)})`} ||
      (rowOwner != null && String(rowOwner) !== ownerId)) {
    throw new Error('ADDON_COUNTER_FOREIGN_SCOPE');
  }
  var values = rowOwner == null ? templates : overrides;
  var key = '$' + type;
  if (Object.prototype.hasOwnProperty.call(values, key)) {
    throw new Error('ADDON_COUNTER_DUPLICATE_TYPE');
  }
  values[key] = enabled(addon.get('is_enabled'));
  types[key] = type;
}
// Validate the whole page before writing only the transient result parameter.
var keys = Object.keys(types).sort();
for (var i = 0; i < keys.length; i++) {
  var key = keys[i];
  var value = Object.prototype.hasOwnProperty.call(overrides, key) ? overrides[key] : templates[key];
  result.set(types[key], value === 0 ? -1 : 0);
}
`.replaceAll('\n', '\r\n');
}

// Parse validated JSON tokens to address only string-value spans. Replacing these
// spans preserves unrelated dirty model text, whitespace and newline conventions.
function stringSpans(text) {
  JSON.parse(text);
  const tokens = [...text.matchAll(/"(?:[^"\\]|\\.)*"|[{}\[\]:,]|true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g)];
  const result = new Map();
  let index = 0;
  const walk = (path = [], depth = 0) => {
    assert.ok(depth <= 128);
    const token = tokens[index++];
    if (token[0] === '{') {
      const keys = new Set();
      while (tokens[index][0] !== '}') {
        const key = JSON.parse(tokens[index++][0]);
        assert.ok(!keys.has(key), 'Duplicate JSON property');
        keys.add(key);
        assert.equal(tokens[index++][0], ':');
        walk([...path, key], depth + 1);
        if (tokens[index][0] !== ',') break;
        index += 1;
      }
      assert.equal(tokens[index++][0], '}');
    } else if (token[0] === '[') {
      let child = 0;
      while (tokens[index][0] !== ']') {
        walk([...path, child++], depth + 1);
        if (tokens[index][0] !== ',') break;
        index += 1;
      }
      assert.equal(tokens[index++][0], ']');
    } else if (token[0].startsWith('"')) {
      result.set(JSON.stringify(path), { start: token.index, end: token.index + token[0].length });
    }
  };
  walk();
  assert.equal(index, tokens.length);
  return result;
}

export function patchResourceCounterText(text, changes) {
  const spans = stringSpans(text), edits = changes.map(({ path, previous, code }) => {
    const span = spans.get(JSON.stringify(path));
    assert.ok(span, 'Exact code property span required');
    assert.equal(JSON.parse(text.slice(span.start, span.end)), previous);
    return { ...span, replacement: JSON.stringify(code) };
  }).sort((left, right) => right.start - left.start);
  let result = text;
  for (const edit of edits) result = result.slice(0, edit.start) + edit.replacement + result.slice(edit.end);
  JSON.parse(result);
  return result;
}

export function planResourceAddonReadCounterRepair({ workspace = workspaceDefault } = {}) {
  const files = new Map();
  const load = path => {
    if (!files.has(path)) {
      const before = fs.readFileSync(join(workspace, path), 'utf8');
      files.set(path, { path, before, value: JSON.parse(before), changes: [] });
    }
    return files.get(path);
  };
  for (const spec of RESOURCE_ADDON_COUNTERS) {
    const standalone = load(spec.logicPath), embedded = load(spec.entityPath);
    const logicIndex = embedded.value.getAllPSDELogics.findIndex(row => row.codeName === spec.name);
    assert.ok(logicIndex >= 0, 'Embedded logic identity required');
    assert.deepEqual(embedded.value.getAllPSDELogics[logicIndex], standalone.value,
      'Standalone and embedded authority models must agree before repair');
    const nodes = standalone.value.getPSDELogicNodes;
    const nodeIndex = nodes.findIndex(row => row.codeName === 'RAWSFCODE1');
    assert.equal(nodes.filter(row => row.logicNodeType === 'RAWSFCODE').length, 1);
    const previous = nodes[nodeIndex].code, code = resourceAddonCounterCode(spec);
    assert.ok(previous === code || sha(previous) === ORIGINAL_ADDON_COUNTER_SHA256,
      'Unreviewed authority script differs; preserve it');
    if (previous === code) continue;
    standalone.changes.push({ path: ['getPSDELogicNodes', nodeIndex, 'code'], previous, code });
    embedded.changes.push({ path: ['getAllPSDELogics', logicIndex, 'getPSDELogicNodes', nodeIndex, 'code'],
      previous, code });
  }
  return [...files.values()].map(({ value, ...file }) => ({
    ...file, after: patchResourceCounterText(file.before, file.changes),
  }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ strict: true, allowPositionals: false, options: {
    apply: { type: 'boolean', default: false }, workspace: { type: 'string' },
  } });
  const workspace = resolve(values.workspace ?? workspaceDefault);
  const plan = planResourceAddonReadCounterRepair({ workspace });
  for (const file of plan.filter(row => row.before !== row.after)) {
    if (values.apply) {
      assert.equal(fs.readFileSync(join(workspace, file.path), 'utf8'), file.before, 'Model changed during planning');
      fs.writeFileSync(join(workspace, file.path), file.after);
    }
  }
  process.stdout.write(`${JSON.stringify({ contract: 'resource-addon-read-counter-model-repair-v1',
    applied: values.apply, files: plan.map(file => ({ path: file.path, codeTokenChanges: file.changes.length,
      beforeSha256: sha(file.before), afterSha256: sha(file.after) })),
    sharedLoadedModelParity: false, businessWrites: false }, null, 2)}\n`);
}
