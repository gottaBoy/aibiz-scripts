import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { PRODUCT_ADDON_UI_LABELS, PRODUCT_ADDON_UI_ORIGINAL_HASHES, PRODUCT_ADDON_UI_PATHS,
  PRODUCT_ADDON_UI_SCRIPT, planProductAddonSettingsUi, productAddonUiModels,
  projectProductAddonUi, publishedProductAddonUiEntries, removeProductAddonUiInsertions } from '../prepare-product-addon-settings-ui.mjs';

const workspace = resolve(import.meta.dirname, '../..');
const requireLocal = createRequire(join(workspace, 'plm-web/package.json'));
const ts = requireLocal('typescript');
const read = path => fs.readFileSync(join(workspace, path), 'utf8');
const json = path => JSON.parse(read(path));
const sha = value => createHash('sha256').update(value).digest('hex');
const plain = value => JSON.parse(JSON.stringify(value));
const runtime = 'ibiz-app-hub/packages/runtime/src';
const actionId = 'initialize_addon_settings@product';
const transpiled = new Map();
function loadTs(path, dependencies = {}, globals = {}) {
  const source = read(path);
  const key = `${path}:${sha(source)}`;
  if (!transpiled.has(key)) transpiled.set(key, ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      esModuleInterop: true },
  }).outputText);
  const exports = {};
  vm.runInNewContext(transpiled.get(key), { exports, console, Error, Object, Array,
    Map, Set, structuredClone, ...globals, require(name) {
      assert.ok(Object.hasOwn(dependencies, name), `Unexpected import ${name} in ${path}`);
      return dependencies[name];
    } }, { filename: path, timeout: 1000 });
  return exports;
}
function fragment(path, key, id) {
  const parsed = publishedProductAddonUiEntries(read(path), key);
  const row = parsed.values.find(item => item.id === id);
  assert.ok(row, `${key} ${id}`);
  return JSON.parse(row.node.getText(parsed.source));
}
const publishedAction = () => fragment(PRODUCT_ADDON_UI_PATHS.publishedEntity, 'appDEUIActions', actionId);
const publishedToolbar = () => fragment(PRODUCT_ADDON_UI_PATHS.publishedView, 'controls', 'toolbar');

function actionHarness({ language = 'zh-CN', confirmation = true, response = { ok: true }, failure } = {}) {
  const calls = [], refreshes = [], confirmations = [];
  const nativeLocale = language === 'en'
    ? loadTs(`${runtime}/locale/en/index.ts`).en
    : loadTs(`${runtime}/locale/zh-CN/index.ts`).zhCn;
  assert.ok(nativeLocale);
  let ibiz;
  const locale = loadTs('plm-web/src/locale/model-locale.ts', {
    './en.json': json(PRODUCT_ADDON_UI_PATHS.english),
  });
  const action = locale.localizePlmModel(publishedAction(), language);
  action.appId = 'plmweb';
  const context = {
    srfappid: 'plmweb', product: 'owned-product', addon: 'selected-addon-must-not-be-owner',
    clone() { return { ...this }; },
  };
  const args = {
    context, params: { product: 'forged-param', owner_id: 'foreign' }, data: [],
    event: undefined, ctrl: undefined,
    view: { state: { isClosing: false }, modal: {}, async callUIAction(id) { refreshes.push(id); } },
  };
  const app = {
    deService: { async exec(...values) {
      calls.push(values);
      if (failure) throw failure;
      return response;
    } },
  };
  ibiz = {
    env: { enablePermission: true },
    i18n: { getLang: () => language, t(key) {
      return key.split('.').reduce((value, part) => value?.[part], nativeLocale) ?? key;
    } },
    hub: { getApp: () => app, async getAppDataEntity() {
      return { keyAppDEFieldId: 'id', codeName: 'product' };
    } },
    confirm: { async warning(value) { confirmations.push(value); return confirmation; } },
    util: { record: { addTriggerLogic() {} } },
  };
  const globals = { ibiz };
  const constants = {
    ...loadTs(`${runtime}/constant/sys-uiaction-tag.ts`),
    ...loadTs(`${runtime}/constant/view-call-tag.ts`),
  };
  const ScriptFactory = {
    execScriptFn(values, code) {
      return vm.runInNewContext(`(function(${Object.keys(values).join(',')}) { return ${code}; })`,
        globals, { timeout: 1000 })(...Object.values(values));
    },
    async asyncExecScriptFn(values, code) {
      assert.equal(code, PRODUCT_ADDON_UI_SCRIPT);
      return vm.runInNewContext(`(async function(${Object.keys(values).join(',')}) { ${code} })`,
        globals, { timeout: 1000 })(...Object.values(values));
    },
  };
  const utilities = {
    ScriptFactory, formatMultiData() { throw new Error('Unexpected multi-row path'); },
    convertNavData(nav) { assert.ok(!nav?.length); return {}; },
  };
  const core = { RuntimeError: Error, RuntimeModelError: Error, ModelError: Error };
  let provider;
  const { UIActionUtil } = loadTs(`${runtime}/ui-action/uiaction-util.ts`, {
    '@ibiz-template/core': core, '../constant': constants,
    '../model': { getUIActionById: async () => action },
    '../register': { getUIActionProvider: async () => provider },
    '../ui-logic': { execUILogic() { throw new Error('Unexpected replacement logic'); } },
  }, globals);
  const { UIActionProviderBase } = loadTs(`${runtime}/ui-action/provider/ui-action-provider-base.ts`, {
    '@ibiz-template/core': core, '../../model': { calcDeCodeNameById: id => id.split('.').at(-1) },
    '../../ui-logic': { execUILogic() { throw new Error('Unexpected attached logic'); } },
    '../../utils': utilities, '../uiaction-util': { UIActionUtil },
  }, globals);
  const { FrontUIActionProvider } = loadTs(`${runtime}/ui-action/provider/front-ui-action-provider.ts`, {
    '@ibiz-template/core': core, ramda: requireLocal('ramda'),
    '../../command': {}, '../../utils': utilities, '../../controller/utils': {},
    '../../constant': constants, '../../service': {}, '../../model': {},
    './ui-action-provider-base': { UIActionProviderBase },
  }, globals);
  provider = new FrontUIActionProvider();
  return { calls, refreshes, confirmations, context, args, app, action, ibiz, globals,
    constants, locale, provider, exec: () => UIActionUtil.execAndResolved(actionId, args, 'plmweb') };
}

test('authoritative method/action/toolbar and projected DSL agree with native API binding', () => {
  const models = productAddonUiModels(), projected = projectProductAddonUi(models);
  const entity = json(PRODUCT_ADDON_UI_PATHS.entity), view = json(PRODUCT_ADDON_UI_PATHS.view);
  assert.deepEqual(entity.getAllPSAppDEMethods.filter(row => row.codeName === models.method.codeName), [models.method]);
  assert.deepEqual(entity.getAllPSAppDEUIActions.filter(row => row.id === actionId), [models.action]);
  assert.deepEqual(view.getPSControls.filter(row => row.name === 'toolbar'), [models.toolbar]);
  assert.deepEqual(fragment(PRODUCT_ADDON_UI_PATHS.publishedEntity, 'appDEMethods', models.method.codeName), projected.method);
  assert.deepEqual(publishedAction(), projected.action);
  assert.deepEqual(publishedToolbar(), projected.toolbar);
  const api = json('plm/model/PSSYSSERVICEAPIS/ServiceAPI.json').getPSDEServiceAPIs.find(row => row.codeName === 'product');
  const method = api.getPSDEServiceAPIMethods.find(row => row.codeName === models.method.codeName);
  assert.equal(method.dataAccessAction, 'UPDATE');
  assert.equal(method.needResourceKey, true);
  assert.equal(method.requestPath, models.method.requestPath);
  assert.deepEqual(method.getPSDEAction, models.method.getPSDEAction);
  assert.equal(models.action.actionTarget, 'NONE');
  assert.equal(models.action.getPSDEOPPriv.id, 'UPDATE');
  assert.equal(models.toolbar.getPSAppDataEntity.path.endsWith('/addon.json'), true);
  assert.equal(projected.toolbar.detoolbarItems[0].uiactionTarget, 'NONE');
});

test('fresh bounded generation matches current bytes, is idempotent and has exact inverse for all five inputs', t => {
  const root = fs.mkdtempSync(join(os.tmpdir(), 'aibiz-product-addon-ui-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [key, path] of Object.entries(PRODUCT_ADDON_UI_PATHS)) {
    const original = removeProductAddonUiInsertions(read(path), key);
    assert.equal(sha(original), PRODUCT_ADDON_UI_ORIGINAL_HASHES[key]);
    fs.mkdirSync(dirname(join(root, path)), { recursive: true });
    fs.writeFileSync(join(root, path), original);
  }
  const plan = planProductAddonSettingsUi({ workspace: root });
  assert.equal(plan.filter(row => row.before !== row.after).length, 5);
  for (const row of plan) {
    assert.equal(row.after, read(row.path));
    fs.writeFileSync(join(root, row.path), row.after);
  }
  assert.ok(planProductAddonSettingsUi({ workspace: root }).every(row => row.before === row.after));
  const path = PRODUCT_ADDON_UI_PATHS.view, before = fs.readFileSync(join(root, path), 'utf8');
  fs.writeFileSync(join(root, path), before.replace('"gridRowActiveMode" : 1', '"gridRowActiveMode" : 2'));
  const changed = fs.readFileSync(join(root, path), 'utf8');
  assert.throws(() => planProductAddonSettingsUi({ workspace: root }), /Unreviewed neighboring bytes/);
  assert.equal(fs.readFileSync(join(root, path), 'utf8'), changed);
  fs.writeFileSync(join(root, path), before.replace(PRODUCT_ADDON_UI_SCRIPT.replaceAll('\n', '\\n'), 'conflicting-script'));
  assert.throws(() => planProductAddonSettingsUi({ workspace: root }), /Unreviewed neighboring bytes/);
});

test('new command cannot execute from view fetch/startup and preserves existing settings editing/counter/backend bytes', () => {
  const view = json(PRODUCT_ADDON_UI_PATHS.view);
  assert.ok(view.getPSAppViewLogics.every(row => !JSON.stringify(row).includes('initialize_addon_settings')));
  const original = JSON.parse(removeProductAddonUiInsertions(read(PRODUCT_ADDON_UI_PATHS.view), 'view'));
  assert.deepEqual(view.getPSControls.filter(row => row.name !== 'toolbar'), original.getPSControls);
  assert.deepEqual(view.getPSAppViewLogics, original.getPSAppViewLogics);
  assert.ok(!original.getPSControls.some(row => row.name === 'toolbar'));
  const receipt = json('scripts/records/b01-addon-create-compatibility-20261203.json');
  for (const row of receipt.sourceFiles.filter(item => item.path.startsWith('plm/model/'))) {
    assert.equal(sha(fs.readFileSync(join(workspace, row.path))), row.sha256);
  }
  const counters = json('scripts/records/b01-addon-read-counters-20261202.json');
  for (const row of counters.modelFiles.filter(item => item.path.includes('/PSDELOGICS/'))) {
    assert.equal(sha(fs.readFileSync(join(workspace, row.path))), row.sha256);
  }
});

for (const language of ['zh-CN', 'en']) {
  test(`actual normal UI provider handles an empty grid and refreshes once after success (${language})`, async () => {
    const h = actionHarness({ language }), before = plain(h.args);
    await h.exec();
    assert.equal(h.calls.length, 1);
    const [entity, method, context, body, params] = h.calls[0];
    assert.equal(entity, 'plmweb.product');
    assert.equal(method, 'initialize_addon_settings');
    assert.deepEqual(plain(body), { id: 'owned-product' });
    assert.deepEqual(plain(params), {});
    assert.notEqual(context, h.context);
    assert.equal(context.product, 'owned-product');
    assert.equal(context.addon, 'selected-addon-must-not-be-owner');
    assert.deepEqual(h.refreshes, [h.constants.SysUIActionTag.REFRESH]);
    assert.equal(h.confirmations.length, 1);
    assert.deepEqual(plain(h.args), before);
    assert.equal(h.confirmations[0].desc, language === 'en'
      ? Object.values(PRODUCT_ADDON_UI_LABELS)[1] : Object.keys(PRODUCT_ADDON_UI_LABELS)[1]);
  });
  test(`normal confirmation cancellation prevents API calls and success refresh (${language})`, async () => {
    const h = actionHarness({ language, confirmation: false });
    await h.exec();
    assert.equal(h.calls.length, 0);
    assert.equal(h.refreshes.length, 0);
  });
}

test('normal provider cancels unsuccessful service results and propagates typed backend failures without refresh', async () => {
  const unsuccessful = actionHarness({ response: { ok: false, data: [] } });
  await unsuccessful.exec();
  assert.equal(unsuccessful.calls.length, 1);
  assert.equal(unsuccessful.refreshes.length, 0);
  for (const code of [2, 5]) {
    const failure = Object.assign(new Error('native-service-rejection'), { code });
    const h = actionHarness({ failure });
    await assert.rejects(h.exec(), error => error === failure && error.code === code);
    assert.equal(h.refreshes.length, 0);
    assert.equal(h.calls.length, 1);
    assert.deepEqual(h.args.data, []);
  }
});

test('maintained script rejects malformed or absent context without row/parameter fallback or navigation mutation', async () => {
  for (const value of [undefined, null, '', ' ', ' product', 'product ', 3, {}, 'x'.repeat(101)]) {
    const h = actionHarness();
    h.context.product = value;
    h.args.data = [{ id: 'must-not-be-fallback', srfkey: 'must-not-be-fallback' }];
    await assert.rejects(h.exec(), /没有找到数据主键/);
    assert.equal(h.calls.length, 0);
    assert.equal(h.refreshes.length, 0);
    assert.equal(h.context.product, value);
  }
  const h = actionHarness({ language: 'en' });
  h.context.product = '产品😀e\u0301';
  await h.exec();
  assert.equal(h.calls[0][3].id, '产品😀e\u0301');
});

async function authorityHarness(options = {}) {
  const h = actionHarness(options);
  const common = { calcDeCodeNameById: id => id.split('.').at(-1),
    matchMainState: () => undefined, calcMainStateOPPrivsStrs: () => [] };
  const { convertToObject } = loadTs(`${runtime}/service/utils/util/util.ts`);
  const { DeAuthorityService } = loadTs(`${runtime}/service/service/authority/de-authority.service.ts`, {
    '../../../model': common, '../../utils/util/util': { convertToObject },
  }, h.globals);
  const { AuthorityService } = loadTs(`${runtime}/service/service/authority/authority.service.ts`, {
    '@ibiz-template/core': { RuntimeError: Error }, './de-authority.service': { DeAuthorityService },
    '../../utils/util/util': { convertToObject },
  }, h.globals);
  const addon = loadTs('plm-web/src/publish/model/entities/addon.ts').default;
  const product = loadTs(PRODUCT_ADDON_UI_PATHS.publishedEntity).default;
  h.ibiz.hub.getAppDataEntity = async id => id === 'plmweb.addon' ? addon : product;
  h.ibiz.log = { debug() {}, warn() {} };
  h.app.getOPPriv = async () => ({});
  h.app.authority = new AuthorityService({ appId: 'plmweb' });
  await h.app.authority.init({ enablepermissionvalid: true, unires: [] });
  h.productAuthority = await h.app.authority.getService('plmweb.product');
  const { UIActionButtonState } = loadTs(`${runtime}/controller/utils/button-state/ui-action-button.state.ts`, {
    '../../../model': { getUIActionById: async () => h.action },
    '../../../utils': { ScriptFactory: {} },
  }, h.globals);
  h.buttonState = async () => {
    const state = new UIActionButtonState('initialize_addon_settings', 'plmweb', actionId);
    await state.update(h.context, undefined, 'plmweb.addon');
    return state;
  };
  return h;
}

test('real privilege converter and native authority honor standard warm-cache UPDATE values', async () => {
  const h = await authorityHarness();
  for (const permitted of [true, false]) {
    h.productAuthority.setDataAccAction({ srfkey: 'owned-product' }, `READ:1,UPDATE:${permitted ? 1 : 0}`);
    const state = await h.buttonState();
    assert.equal(state.visible, permitted);
    assert.equal(state.disabled, !permitted);
  }
});

test('real authority/button state deny cold cache and missing product parent without fabricated cache entries', async () => {
  const cold = await authorityHarness();
  assert.equal(cold.productAuthority.getDataAccAction('owned-product'), undefined);
  const state = await cold.buttonState();
  assert.equal(state.visible, false);
  assert.equal(state.disabled, true);
  const missing = await authorityHarness();
  delete missing.context.product;
  const missingState = await missing.buttonState();
  assert.equal(missingState.visible, false);
  assert.equal(missingState.disabled, true);
  assert.equal(missing.calls.length, 0);
  assert.equal(missing.refreshes.length, 0);
});

test('real converter exposes malformed nonzero cache visibility; authoritative service refusal still prevents success', async () => {
  const h = await authorityHarness({
    failure: Object.assign(new Error('native-UPDATE-access-denied'), { code: 2 }),
  });
  for (const value of ['', 'garbage', 'UPDATE:garbage', 'UPDATE:0', 'READ:1', ' UPDATE:1', 'update:1']) {
    h.productAuthority.setDataAccAction({ srfkey: 'owned-product' }, value);
    const state = await h.buttonState();
    assert.equal(state.visible, false, value);
    assert.equal(state.disabled, true, value);
  }
  for (const value of ['UPDATE:-1', 'UPDATE:2', 'UPDATE:1garbage', 'UPDATE:0,UPDATE:1']) {
    h.productAuthority.setDataAccAction({ srfkey: 'owned-product' }, value);
    const state = await h.buttonState();
    assert.equal(state.visible, true, value);
    assert.equal(state.disabled, false, value);
  }
  await assert.rejects(h.exec(), error => error.code === 2);
  assert.equal(h.calls.length, 1);
  assert.equal(h.refreshes.length, 0);
  assert.deepEqual(h.args.data, []);
});

test('non-string malformed privilege cache fails normal authority calculation without invoking the action', async () => {
  const h = await authorityHarness();
  h.productAuthority.setDataAccAction({ srfkey: 'owned-product' }, { UPDATE: 1 });
  await assert.rejects(h.buttonState(), /split is not a function/);
  assert.equal(h.calls.length, 0);
  assert.equal(h.refreshes.length, 0);
});

test('existing locale adapter translates display labels while script, persistent IDs and API codes are unchanged', () => {
  const h = actionHarness({ language: 'en' }), original = publishedAction();
  const translated = h.locale.localizePlmModel(original, 'en');
  assert.equal(translated.caption, 'Initialize component settings');
  assert.equal(translated.scriptCode, PRODUCT_ADDON_UI_SCRIPT);
  assert.equal(translated.id, actionId);
  assert.equal(translated.appDEMethodId, 'initialize_addon_settings');
  assert.equal(original.caption, Object.keys(PRODUCT_ADDON_UI_LABELS)[0]);
  assert.equal(h.locale.localizePlmModel(original, 'zh-CN').caption, original.caption);
});
