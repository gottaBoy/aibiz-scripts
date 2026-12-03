#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const workspaceDefault = resolve(import.meta.dirname, '..');
const sha = value => createHash('sha256').update(value).digest('hex');
const base = 'plm/model/PSMODULES/ProdMgmt/PSDATAENTITIES';
export const PRODUCT_ADDON_INIT_PATHS = Object.freeze({
  entity: `${base}/product.json`,
  create: `${base}/product/PSDEACTIONS/Create.json`,
  action: `${base}/product/PSDEACTIONS/initialize_addon_settings.json`,
  logic: `${base}/product/PSDELOGICS/initialize_addon_settings.json`,
  serviceApi: 'plm/model/PSSYSSERVICEAPIS/ServiceAPI.json',
});
export const ORIGINAL_PRODUCT_CREATE_SHA256 = '4ceb7f993922a1957cb7255a72b447c86f8a33ff08fd6ce72db0f6287118132b';
export const ORIGINAL_PRODUCT_SERVICE_API_SHA256 = 'a7d1e0969b12490870fb813fbfa62017706e85df035979f819252a214e191f28';
const modelPath = path => path.slice('plm/model/'.length);

export const PRODUCT_ADDON_INITIALIZATION_CODE = `def fail = { String code, boolean denied = false ->
    def zh = org.springframework.context.i18n.LocaleContextHolder.getLocale().getLanguage() == 'zh'
    def message = denied ? (zh ? '\\u9700\\u8981\\u4ea7\\u54c1\\u8bbe\\u7f6e\\u66f4\\u65b0\\u6743\\u9650' : 'Product settings update permission is required') :
        (zh ? '\\u4ea7\\u54c1\\u7ec4\\u4ef6\\u521d\\u59cb\\u5316\\u914d\\u7f6e\\u65e0\\u6548' : 'Product addon initialization configuration is invalid')
    throw new net.ibizsys.runtime.util.ErrorException(message + ' [' + code + ']',
        denied ? net.ibizsys.runtime.util.Errors.ACCESSDENY : net.ibizsys.runtime.util.Errors.INPUTERROR)
}
def session = net.ibizsys.runtime.util.ActionSessionManager.getCurrentSessionMust()
def actor = session.getUserContext()
def incoming = logic.param('Default').getReal()
def ownerId = incoming.get('id')
if (actor == null || actor.isAnonymoususer() || !actor.getUserid()?.trim() ||
    !actor.getOrgid()?.trim() || !(ownerId instanceof String) || !ownerId.trim() ||
    ownerId.trim() != ownerId || ownerId.length() > 100) {
    fail('ADDON_INIT_ACCESS', true)
}
def product = sys.getDataEntityRuntime('product')
if (!product.getDataEntityAccessManager().testDataAccessActionIf(actor, ownerId, 'UPDATE')) {
    fail('ADDON_INIT_ACCESS', true)
}
// A Create may retain the previously selected navigation product in appContext.
// Only the exact DTO owner ID, persisted identity and native ACL select this target.
if ((incoming.get('product_id') != null && incoming.get('product_id') != ownerId) ||
    (incoming.get('owner_id') != null && incoming.get('owner_id') != ownerId) ||
    (incoming.get('owner_type') != null && incoming.get('owner_type') != 'product') ||
    (incoming.get('owner_subtype') != null && incoming.get('owner_subtype') != '')) {
    fail('ADDON_INIT_CONTEXT', true)
}
def stored = product.getSimpleEntity(ownerId)
if (stored == null || stored.get('id') != ownerId ||
    stored.get('is_deleted')?.toString() != '0' || stored.get('is_archived')?.toString() != '0') {
    fail('ADDON_INIT_RESOURCE', true)
}
if (!org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive() ||
    org.springframework.transaction.support.TransactionSynchronizationManager.isCurrentTransactionReadOnly()) {
    fail('ADDON_INIT_TRANSACTION')
}
def addon = sys.getDataEntityRuntime('addon')
def fetch = { boolean templates ->
    def filter = addon.createSearchContext()
    filter.eq('owner_type', 'product').limit(1001).count(true)
    if (templates) { filter.nvl('owner_id') } else { filter.eq('owner_id', ownerId) }
    def page = addon.fetchDataSet('Default', null, [filter] as Object[])
    if (page == null || page.getTotalElements() != page.getContent().size() ||
        page.getContent().size() > 1000) {
        fail('ADDON_INIT_INCOMPLETE')
    }
    page.getContent()
}
def enabled = { Object value ->
    // ADDON.IS_ENABLED has the existing model defaultValue 1.
    if (value == null) { return 1 }
    if (value == 0 || value == '0' || value == false) { return 0 }
    if (value == 1 || value == '1' || value == true) { return 1 }
    fail('ADDON_INIT_ENABLED')
}
def validate = { List rows, boolean templates ->
    def types = new LinkedHashMap()
    rows.each { row ->
        def type = row.get('addon_type')
        if (!(type instanceof String) || !type || type.length() > 100 ||
            type.trim() != type || type.find(/[\\x00-\\x1f\\x7f]/)) {
            fail('ADDON_INIT_TYPE')
        }
        if (row.get('owner_type') != 'product' ||
            (row.get('owner_subtype') != null && row.get('owner_subtype') != '') ||
            (templates ? row.get('owner_id') != null : row.get('owner_id') != ownerId)) {
            fail('ADDON_INIT_FOREIGN')
        }
        if (types.containsKey(type)) { fail('ADDON_INIT_DUPLICATE') }
        enabled(row.get('is_enabled'))
        types.put(type, row)
    }
    types
}
def owners = fetch(false)
validate(owners, false)
// Existing, stale or partially configured resources are not template migrations.
if (!owners.isEmpty()) { return }
def templates = validate(fetch(true), true)
def planned = []
def keys = new HashSet()
templates.keySet().sort().each { type ->
    def template = templates.get(type)
    def fresh = addon.createEntity()
    ['name', 'description', 'order_value', 'setting_model'].each { field ->
        def value = template.get(field)
        if (value != null) { fresh.set(field, value) }
    }
    fresh.set('addon_type', type)
    fresh.set('owner_type', 'product')
    fresh.set('owner_subtype', null)
    fresh.set('owner_id', ownerId)
    fresh.set('is_enabled', enabled(template.get('is_enabled')))
    if (!addon.fillEntityKeyValue(fresh) || fresh.get('id') == null ||
        !keys.add(fresh.get('id'))) {
        fail('ADDON_INIT_NATIVE_KEY')
    }
    planned.add(fresh)
}
// Create is intentional here; duplicate-key or later failures propagate for rollback.
// Never use Save/upsert, which could overwrite another initializer or owner edits.
planned.each { fresh -> addon.create(fresh) }
`;

export function productAddonInitializationModels() {
  const logic = {
    codeName: 'initialize_addon_settings', defaultParamName: 'Default',
    dynaModelFilePath: modelPath(PRODUCT_ADDON_INIT_PATHS.logic),
    logicName: 'Initialize product addon settings', name: 'Initialize product addon settings',
    memo: 'Explicit first-use initialization; existing owner configuration is never migrated on reads or retries.',
    getPSDELogicNodes: [
      { codeName: 'Begin', logicNodeType: 'BEGIN', name: 'Begin', parallelOutput: true,
        getPSDELogicLinks: [{ name: 'Initialize', getSrcPSDELogicNode: { modelref: true, id: 'Begin' },
          getDstPSDELogicNode: { modelref: true, id: 'InitializeSettings' } }] },
      { codeName: 'InitializeSettings', logicNodeType: 'RAWSFCODE', codeType: 'Groovy',
        name: 'Initialize settings in authorized transaction', code: PRODUCT_ADDON_INITIALIZATION_CODE,
        getPSDELogicLinks: [{ name: 'End', getSrcPSDELogicNode: { modelref: true, id: 'InitializeSettings' },
          getDstPSDELogicNode: { modelref: true, id: 'END1' } }] },
      { codeName: 'END1', logicNodeType: 'END', name: 'End' },
    ],
    getPSDELogicParams: [{ codeName: 'Default', name: 'Product', logicName: 'Product',
      getParamPSDataEntity: { modelref: true, path: modelPath(PRODUCT_ADDON_INIT_PATHS.entity) },
      default: true, entityParam: true }],
    getStartPSDELogicNode: { modelref: true, id: 'Begin' }, enableBackend: true, enableFront: false,
  };
  const action = {
    actionHolder: 1, actionMode: 'CUSTOM', actionType: 'DELOGIC', codeName: 'initialize_addon_settings',
    name: 'initialize_addon_settings', logicName: 'Initialize product addon settings',
    dataAccessAction: 'UPDATE', transactionMode: 'REQUIRED',
    dynaModelFilePath: modelPath(PRODUCT_ADDON_INIT_PATHS.action),
    getPSDEActionInput: { name: 'Initialize_addon_settingsInput',
      getPSDEMethodDTO: { modelref: true, id: 'product_dto' }, type: 'DTO' },
    getPSDEActionReturn: { name: 'Initialize_addon_settingsResult', type: 'VOID' },
    getPSDELogic: { modelref: true, path: modelPath(PRODUCT_ADDON_INIT_PATHS.logic) },
    enableFront: false,
  };
  const hook = {
    actionLogicType: 1, attachMode: 'AFTER', codeName: 'InitializeAddonSettings',
    name: 'Initialize product addon settings',
    getPSDELogic: { modelref: true, path: modelPath(PRODUCT_ADDON_INIT_PATHS.logic) },
    internalLogic: true,
  };
  const serviceMethod = {
    codeName: action.codeName, dataAccessAction: 'UPDATE', methodType: 'DEACTION',
    name: action.name,
    getPSDEAction: { modelref: true, path: modelPath(PRODUCT_ADDON_INIT_PATHS.action) },
    getPSDEServiceAPIMethodInput: { name: 'Input',
      getPSDEMethodDTO: { modelref: true, id: 'product_dto' }, type: 'DTO' },
    getPSDEServiceAPIMethodReturn: { name: 'Result', type: 'VOID' },
    requestMethod: 'POST', requestParamType: 'ENTITY',
    requestPath: '/initialize_addon_settings',
    uniqueTag: 'PRODUCT__DEACTION__INITIALIZE_ADDON_SETTINGS', needResourceKey: true,
  };
  return { logic, action, hook, serviceMethod };
}

// JSON spans let the generator append definitions without reserializing dirty
// neighboring actions, logic objects, whitespace or property order.
function spans(text, wantedPaths) {
  JSON.parse(text);
  const tokens = text.matchAll(/"(?:[^"\\]|\\.)*"|[{}\[\]:,]|true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g);
  const wanted = new Set(wantedPaths.map(path => JSON.stringify(path)));
  const result = new Map();
  let token = tokens.next().value, last;
  const take = () => { const value = token; last = value; token = tokens.next().value; return value; };
  const visit = (path, depth = 0) => {
    assert.ok(depth < 128);
    const first = take(), start = first.index;
    if (first[0] === '{') {
      const seen = new Set();
      while (token[0] !== '}') {
        const name = JSON.parse(take()[0]);
        assert.ok(!seen.has(name), 'Duplicate JSON key'); seen.add(name);
        assert.equal(take()[0], ':'); visit([...path, name], depth + 1);
        if (token[0] !== ',') break;
        take();
      }
      assert.equal(take()[0], '}');
    } else if (first[0] === '[') {
      let child = 0;
      while (token[0] !== ']') {
        visit([...path, child++], depth + 1);
        if (token[0] !== ',') break;
        take();
      }
      assert.equal(take()[0], ']');
    }
    const key = JSON.stringify(path);
    if (wanted.has(key)) result.set(key, { start, end: last.index + last[0].length });
  };
  visit([]);
  assert.equal(token, undefined);
  return result;
}
function appendEdits(text, requests) {
  if (!requests.length) return text;
  const locations = spans(text, requests.map(row => row.path)), value = JSON.parse(text);
  const edits = requests.map(({ path, item }) => {
    let array = value;
    for (const part of path) array = array[part];
    assert.ok(Array.isArray(array), 'Existing model array required');
    const span = locations.get(JSON.stringify(path));
    return { start: span.end - 1, text: `${array.length ? ', ' : ''}${JSON.stringify(item)} ` };
  }).sort((a, b) => b.start - a.start);
  let result = text;
  for (const edit of edits) result = result.slice(0, edit.start) + edit.text + result.slice(edit.start);
  JSON.parse(result);
  return result;
}
export function planProductAddonInitialization({ workspace = workspaceDefault } = {}) {
  const models = productAddonInitializationModels();
  const entityPath = PRODUCT_ADDON_INIT_PATHS.entity, createPath = PRODUCT_ADDON_INIT_PATHS.create;
  const entityText = fs.readFileSync(join(workspace, entityPath), 'utf8');
  const createText = fs.readFileSync(join(workspace, createPath), 'utf8');
  const entity = JSON.parse(entityText), create = JSON.parse(createText);
  const createMatches = entity.getAllPSDEActions.filter(row => row.codeName === 'Create');
  assert.equal(createMatches.length, 1, 'Exactly one embedded Create required');
  assert.deepEqual(createMatches[0], create, 'Embedded Create differs');
  assert.equal(create.actionMode, 'CREATE'); assert.equal(create.dataAccessAction, 'CREATE');
  const hooks = create.getAfterPSDEActionLogics.filter(row => row.codeName === models.hook.codeName);
  assert.ok(hooks.length <= 1, 'Duplicate initializer hook');
  if (hooks.length) assert.deepEqual(hooks[0], models.hook);
  const removeHook = text => {
    if (!hooks.length) return text;
    const token = `, ${JSON.stringify(models.hook)} `;
    assert.equal(text.split(token).length, 2, 'Exact owned hook insertion required');
    return text.replace(token, '');
  };
  const restoredCreate = removeHook(createText);
  assert.equal(sha(restoredCreate), ORIGINAL_PRODUCT_CREATE_SHA256,
    'Create must retain the exact original required hook sequence');
  const restoredEntity = removeHook(entityText);
  const existingAction = entity.getAllPSDEActions.find(row => row.codeName === models.action.codeName);
  const existingLogic = entity.getAllPSDELogics.find(row => row.codeName === models.logic.codeName);
  assert.equal(entity.getAllPSDEActions.filter(row => row.codeName === models.action.codeName).length, existingAction ? 1 : 0);
  assert.equal(entity.getAllPSDELogics.filter(row => row.codeName === models.logic.codeName).length, existingLogic ? 1 : 0);
  if (existingAction) assert.deepEqual(existingAction, models.action);
  if (existingLogic) assert.deepEqual(existingLogic, models.logic);
  const entityRequests = [];
  if (!existingAction) entityRequests.push({ path: ['getAllPSDEActions'], item: models.action });
  if (!existingLogic) entityRequests.push({ path: ['getAllPSDELogics'], item: models.logic });
  const plan = [
    { path: entityPath, before: entityText, after: appendEdits(restoredEntity, entityRequests), additions: entityRequests.length },
    { path: createPath, before: createText, after: restoredCreate, additions: 0 },
  ];
  for (const [name, value] of [['action', models.action], ['logic', models.logic]]) {
    const path = PRODUCT_ADDON_INIT_PATHS[name], after = `${JSON.stringify(value, null, 2)}\n`;
    let before = null;
    try { before = fs.readFileSync(join(workspace, path), 'utf8'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (before !== null) assert.deepEqual(JSON.parse(before), value, 'Unreviewed existing initializer model');
    plan.push({ path, before, after: before ?? after, additions: before === null ? 1 : 0 });
  }
  const apiPath = PRODUCT_ADDON_INIT_PATHS.serviceApi;
  const apiText = fs.readFileSync(join(workspace, apiPath), 'utf8'), api = JSON.parse(apiText);
  const products = api.getPSDEServiceAPIs.map((value, index) => ({ value, index }))
    .filter(row => row.value.getPSDataEntity?.path === modelPath(entityPath));
  assert.equal(products.length, 1, 'Exactly one product ServiceAPI required');
  const product = products[0];
  const conflicts = product.value.getPSDEServiceAPIMethods.filter(row =>
    row.codeName === models.serviceMethod.codeName || row.requestPath === models.serviceMethod.requestPath
    || row.uniqueTag === models.serviceMethod.uniqueTag || row.getPSDEAction?.path === models.serviceMethod.getPSDEAction.path);
  assert.ok(conflicts.length <= 1, 'Duplicate initializer ServiceAPI method');
  if (conflicts.length) assert.deepEqual(conflicts[0], models.serviceMethod, 'Conflicting initializer ServiceAPI method');
  else assert.equal(sha(apiText), ORIGINAL_PRODUCT_SERVICE_API_SHA256, 'Unreviewed ServiceAPI baseline');
  const apiRequests = conflicts.length ? [] : [{
    path: ['getPSDEServiceAPIs', product.index, 'getPSDEServiceAPIMethods'], item: models.serviceMethod,
  }];
  plan.push({ path: apiPath, before: apiText, after: appendEdits(apiText, apiRequests), additions: apiRequests.length });
  return plan;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ strict: true, allowPositionals: false, options: {
    workspace: { type: 'string' }, apply: { type: 'boolean', default: false },
  } });
  const workspace = resolve(values.workspace ?? workspaceDefault), plan = planProductAddonInitialization({ workspace });
  for (const file of plan.filter(row => row.before !== row.after)) {
    if (values.apply) {
      if (file.before !== null) assert.equal(fs.readFileSync(join(workspace, file.path), 'utf8'), file.before);
      fs.writeFileSync(join(workspace, file.path), file.after, file.before === null ? { flag: 'wx' } : undefined);
    }
  }
  process.stdout.write(`${JSON.stringify({ contract: 'product-addon-explicit-initialization-model-candidate-v2',
    applied: values.apply, files: plan.map(file => ({ path: file.path,
      beforeSha256: file.before === null ? null : sha(file.before), sha256: sha(file.after), additions: file.additions })),
    readCountersChanged: false, sharedLoadedModelParity: false }, null, 2)}\n`);
}
