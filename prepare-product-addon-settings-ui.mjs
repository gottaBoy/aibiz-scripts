#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const defaultWorkspace = resolve(import.meta.dirname, '..');
const sha = value => createHash('sha256').update(value).digest('hex');
const methodName = 'initialize_addon_settings';
export const PRODUCT_ADDON_UI_PATHS = Object.freeze({
  entity: 'plm/model/PSSYSAPPS/plmweb/PSAPPDATAENTITIES/product.json',
  view: 'plm/model/PSSYSAPPS/plmweb/PSAPPDEVIEWS/addon_product_setting_grid_view.json',
  publishedEntity: 'plm-web/src/publish/model/entities/product.ts',
  publishedView: 'plm-web/src/publish/model/views/addon-product-setting-grid-view.ts',
  english: 'plm-web/src/locale/en.json',
});
export const PRODUCT_ADDON_UI_ORIGINAL_HASHES = Object.freeze({
  entity: 'd2963a530efc689886d73e744349944d6da0b30cf4cae96ce9407ed3f7620e01',
  view: '422e82b9c14c3a310ef2dc41a025b60b6fac6436675f35f7e253bec40b50794e',
  publishedEntity: '535b8eecd3fcd8db1b65badfda726b8610c9ac53c2045d6963124fe54046e298',
  publishedView: 'acdfc170c3c452b682afc44d0c5ad4472b8defed41e9366f59cf4d1dac51e873',
  english: '3a95d900172aab88dcc06a65ff309d09ccdf4c1c53e32d93192ad48dbfb4b0ae',
});
export const PRODUCT_ADDON_UI_LABELS = Object.freeze({
  '\u521d\u59cb\u5316\u7ec4\u4ef6\u8bbe\u7f6e': 'Initialize component settings',
  '\u4ece\u6a21\u677f\u521d\u59cb\u5316\u5f53\u524d\u4ea7\u54c1\u7684\u7ec4\u4ef6\u8bbe\u7f6e\uff1f\u5df2\u6709\u8bbe\u7f6e\u5c06\u4fdd\u7559\u3002':
    'Initialize component settings for this product from templates? Existing settings will be preserved.',
});
export const PRODUCT_ADDON_UI_SCRIPT = `const productId = context.product;
if (typeof productId !== 'string' || !productId || productId.trim() !== productId || productId.length > 100) {
  throw new Error(ibiz.i18n.t('runtime.uiAction.dataPrimaryKey'));
}
const callContext = context.clone();
const app = ibiz.hub.getApp(context.srfappid);
const result = await app.deService.exec(
  'plmweb.product', 'initialize_addon_settings', callContext, { id: productId }, {},
);
if (result?.ok !== true) {
  return { cancel: true };
}
return { nextContext: callContext };
`;

export function productAddonUiModels() {
  const [caption, confirmMsg] = Object.keys(PRODUCT_ADDON_UI_LABELS);
  const entityRef = { modelref: true, path: 'PSSYSAPPS/plmweb/PSAPPDATAENTITIES/product.json' };
  const addonRef = { modelref: true, path: 'PSSYSAPPS/plmweb/PSAPPDATAENTITIES/addon.json' };
  const method = {
    actionMode: 'CUSTOM', codeName: methodName, methodType: 'DEACTION', name: methodName,
    getPSAppDEMethodInput: { name: 'Input', getPSAppDEMethodDTO: { modelref: true, id: 'product_dto' }, type: 'DTO' },
    getPSAppDEMethodReturn: { name: 'Result', type: 'VOID' },
    getPSDEAction: { modelref: true,
      path: 'PSMODULES/ProdMgmt/PSDATAENTITIES/product/PSDEACTIONS/initialize_addon_settings.json' },
    getPSDEOPPriv: { modelref: true, id: 'UPDATE' },
    getPSDEServiceAPIMethod: { modelref: true, id: methodName },
    requestMethod: 'POST', requestParamType: 'ENTITY', requestPath: `/${methodName}`,
    builtinMethod: false, needResourceKey: true,
  };
  const action = {
    actionTarget: 'NONE', caption, codeName: methodName, dataAccessAction: 'UPDATE',
    fullCodeName: `product_${methodName}`, name: caption, getPSAppDEMethod: { modelref: true, id: methodName },
    getPSAppDataEntity: entityRef, getPSDEOPPriv: { modelref: true, id: 'UPDATE' },
    frontProcessType: 'OTHER', uIActionMode: 'FRONT', uIActionTag: methodName, uIActionType: 'DEUIACTION',
    scriptCode: PRODUCT_ADDON_UI_SCRIPT, confirmMsg, enableConfirm: true,
    reloadData: true, refreshMode: 1, showBusyIndicator: true, noPrivDisplayMode: 2,
    tooltip: caption, id: `${methodName}@product`,
  };
  const toolbar = {
    codeName: 'product_settings_initialization_toolbar', controlType: 'TOOLBAR',
    logicName: caption, name: 'toolbar', getPSAppDataEntity: addonRef,
    getPSControlParam: { id: 'TOOLBAR' }, xDataControlName: 'grid',
    getPSDEToolbarItems: [{
      caption, groupExtractMode: 'ITEM', itemType: 'DEUIACTION', name: methodName,
      noPrivDisplayMode: 2, getPSUIAction: action,
      tooltip: caption, uIActionTarget: 'NONE', showCaption: true, showIcon: true,
      getPSSysImage: { cssClass: 'fa fa-cog', glyph: 'xf013@FontAwesome' },
    }],
  };
  return { method, action, toolbar };
}

// Only the added model slice is projected; neighboring published DSL is retained.
export function projectProductAddonUi({ method, action, toolbar } = productAddonUiModels()) {
  const publishedMethod = {
    codeName: method.codeName, methodType: method.methodType,
    appDEMethodInput: { appDEMethodDTOId: method.getPSAppDEMethodInput.getPSAppDEMethodDTO.id,
      type: method.getPSAppDEMethodInput.type, id: method.getPSAppDEMethodInput.name.toLowerCase() },
    appDEMethodReturn: { type: method.getPSAppDEMethodReturn.type, id: method.getPSAppDEMethodReturn.name.toLowerCase() },
    requestMethod: method.requestMethod, requestParamType: method.requestParamType, requestPath: method.requestPath,
    needResourceKey: method.needResourceKey, actionMode: method.actionMode,
    actionType: 'REMOTE', dataSetType: 'REMOTE', id: method.codeName,
  };
  const publishedAction = {
    actionLevel: 100, actionTarget: action.actionTarget, buttonStyle: 'DEFAULT',
    caption: action.caption, codeName: action.codeName, dataAccessAction: action.dataAccessAction,
    fullCodeName: action.fullCodeName, appDEMethodId: action.getPSAppDEMethod.id,
    deopprivId: action.getPSDEOPPriv.id.toLowerCase(), frontProcessType: action.frontProcessType,
    uiactionMode: action.uIActionMode, uiactionTag: action.uIActionTag, uiactionType: action.uIActionType,
    scriptCode: action.scriptCode, confirmMsg: action.confirmMsg, enableConfirm: action.enableConfirm,
    reloadData: action.reloadData, refreshMode: action.refreshMode, showBusyIndicator: action.showBusyIndicator,
    noPrivDisplayMode: action.noPrivDisplayMode, tooltip: action.tooltip,
    appDataEntityId: 'plmweb.product', name: action.name, id: action.id,
  };
  const item = toolbar.getPSDEToolbarItems[0];
  const publishedToolbar = {
    detoolbarItems: [{
      actionLevel: 100, noPrivDisplayMode: item.noPrivDisplayMode, uiactionId: action.id,
      uiactionTarget: item.uIActionTarget, valid: true, caption: item.caption,
      itemType: item.itemType, sysImage: item.getPSSysImage, tooltip: item.tooltip,
      showCaption: item.showCaption, showIcon: item.showIcon, id: item.name,
    }],
    xdataControlName: toolbar.xDataControlName, codeName: toolbar.codeName,
    controlType: toolbar.controlType, logicName: toolbar.logicName,
    appDataEntityId: 'plmweb.addon', controlParam: { id: 'toolbar' },
    name: toolbar.name, id: toolbar.name,
  };
  return { method: publishedMethod, action: publishedAction, toolbar: publishedToolbar };
}

function jsonArray(text, key) {
  const value = JSON.parse(text), array = value[key];
  assert.ok(Array.isArray(array), `Missing ${key}`);
  const marker = new RegExp(`"${key}"\\s*:\\s*\\[`, 'g');
  const matches = [...text.matchAll(marker)];
  assert.equal(matches.length, 1, `Ambiguous ${key}`);
  let depth = 1, string = false, escaped = false, end = matches[0].index + matches[0][0].length;
  for (; end < text.length && depth; end += 1) {
    const char = text[end];
    if (string) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') string = false;
    } else if (char === '"') string = true;
    else if (char === '[') depth += 1;
    else if (char === ']') depth -= 1;
  }
  assert.equal(depth, 0);
  return { array, end: end - 1 };
}
function appendJson(text, key, item, identity) {
  const { array, end } = jsonArray(text, key);
  const matches = array.filter(identity);
  assert.ok(matches.length <= 1, `Duplicate ${key} entry`);
  if (matches.length) { assert.deepEqual(matches[0], item, `Conflicting ${key} entry`); return text; }
  const token = `${array.length ? ', ' : ''}${JSON.stringify(item)} `;
  return text.slice(0, end) + token + text.slice(end);
}
function literal(ts, node) {
  if (ts.isParenthesizedExpression(node)) return literal(ts, node.expression);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(value => literal(ts, value));
  if (ts.isObjectLiteralExpression(node)) return Object.fromEntries(node.properties.map(property => {
    assert.ok(ts.isPropertyAssignment(property), 'Static property required');
    return [property.name.text, literal(ts, property.initializer)];
  }));
  throw new Error('Unsupported published fragment');
}
export function publishedProductAddonUiEntries(text, key) {
  const ts = createRequire(join(defaultWorkspace, 'plm-web/package.json'))('typescript');
  const source = ts.createSourceFile('model.ts', text, ts.ScriptTarget.ES2022, true);
  assert.equal(source.parseDiagnostics.length, 0);
  const root = source.statements.find(row => ts.isExportAssignment(row))?.expression;
  assert.ok(root && ts.isObjectLiteralExpression(root));
  const array = root.properties.find(row => row.name?.text === key)?.initializer;
  assert.ok(array && ts.isArrayLiteralExpression(array), `Missing published ${key}`);
  return { ts, source, array, values: array.elements.map(node => ({ node,
    id: node.properties?.find(row => row.name?.text === 'id')?.initializer.text })) };
}
function appendPublished(text, key, item, workspace) {
  const { ts, array, values } = publishedProductAddonUiEntries(text, key, workspace);
  const matches = values.filter(row => row.id === item.id);
  assert.ok(matches.length <= 1, `Duplicate published ${key} entry`);
  if (matches.length) { assert.deepEqual(literal(ts, matches[0].node), item, `Conflicting published ${key} entry`); return text; }
  const token = `${array.elements.length && !array.elements.hasTrailingComma ? ',' : ''} ${JSON.stringify(item)}, `;
  return text.slice(0, array.end - 1) + token + text.slice(array.end - 1);
}
export function removeProductAddonUiInsertions(text, key) {
  const models = productAddonUiModels(), projected = projectProductAddonUi(models);
  const items = key === 'entity' ? [models.method, models.action] : key === 'view' ? [models.toolbar]
    : key === 'publishedEntity' ? [projected.method, projected.action] : key === 'publishedView' ? [projected.toolbar] : [];
  for (const item of items) {
    const token = key.startsWith('published') ? ` ${JSON.stringify(item)}, ` : `, ${JSON.stringify(item)} `;
    if (text.includes(token)) {
      assert.equal(text.split(token).length, 2);
      text = text.replace(token, '');
    }
  }
  if (key === 'english') {
    for (const [label, english] of Object.entries(PRODUCT_ADDON_UI_LABELS)) {
      const token = `,\n  ${JSON.stringify(label)}: ${JSON.stringify(english)}`;
      if (text.includes(token)) { assert.equal(text.split(token).length, 2); text = text.replace(token, ''); }
    }
  }
  return text;
}
export function planProductAddonSettingsUi({ workspace = defaultWorkspace } = {}) {
  const models = productAddonUiModels(), projected = projectProductAddonUi(models);
  const contents = Object.fromEntries(Object.entries(PRODUCT_ADDON_UI_PATHS)
    .map(([key, path]) => [key, fs.readFileSync(join(workspace, path), 'utf8')]));
  for (const [key, text] of Object.entries(contents)) {
    assert.equal(sha(removeProductAddonUiInsertions(text, key)), PRODUCT_ADDON_UI_ORIGINAL_HASHES[key],
      `Unreviewed neighboring bytes in ${key}`);
  }
  const entity = appendJson(appendJson(contents.entity, 'getAllPSAppDEMethods', models.method,
    row => row.codeName === methodName), 'getAllPSAppDEUIActions', models.action, row => row.codeName === methodName);
  const view = appendJson(contents.view, 'getPSControls', models.toolbar, row => row.name === 'toolbar');
  const publishedEntity = appendPublished(appendPublished(contents.publishedEntity, 'appDEMethods',
    projected.method, workspace), 'appDEUIActions', projected.action, workspace);
  const publishedView = appendPublished(contents.publishedView, 'controls', projected.toolbar, workspace);
  let english = contents.english;
  for (const [label, value] of Object.entries(PRODUCT_ADDON_UI_LABELS)) {
    const parsed = JSON.parse(english);
    if (Object.hasOwn(parsed, label)) assert.equal(parsed[label], value);
    else {
      const end = english.lastIndexOf('}');
      english = english.slice(0, end).trimEnd() + `,\n  ${JSON.stringify(label)}: ${JSON.stringify(value)}\n` + english.slice(end);
    }
  }
  const outputs = { entity, view, publishedEntity, publishedView, english };
  return Object.entries(PRODUCT_ADDON_UI_PATHS).map(([key, path]) => ({
    key, path, before: contents[key], after: outputs[key],
  }));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ strict: true, options: {
    workspace: { type: 'string' }, apply: { type: 'boolean', default: false },
  } });
  const workspace = resolve(values.workspace ?? defaultWorkspace);
  const plan = planProductAddonSettingsUi({ workspace });
  if (values.apply) for (const row of plan.filter(file => file.before !== file.after)) {
    assert.equal(fs.readFileSync(join(workspace, row.path), 'utf8'), row.before);
    fs.writeFileSync(join(workspace, row.path), row.after);
  }
  console.log(JSON.stringify({ contract: 'product-addon-explicit-ui-model-slice-v1', applied: values.apply,
    files: plan.map(row => ({ path: row.path, beforeSha256: sha(row.before), sha256: sha(row.after) })),
    fetchOrStartupSideEffectsAdded: false, sharedAcceptance: false }, null, 2));
}
