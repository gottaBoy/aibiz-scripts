#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { optionalStat, PinnedDirectories, readPinnedFile } from './native-candidate-files.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const acorn = require(path.join(workspace,
  'ibiz-app-hub/node_modules/.pnpm/acorn@8.15.0/node_modules/acorn/dist/acorn.js'));
assert.equal(acorn.version, '8.15.0');
const hash = value => createHash('sha256').update(value).digest('hex');
const wiki = 'plm/model/PSMODULES/Wiki';
const entityBase = `${wiki}/PSDATAENTITIES`;
const contract = [
  [`${wiki}/PSSYSSFPLUGINS/wiki_publication_service.json`, null, 'c5bb00d81807985cbd5cd33766ddbfa5159f71d1562e543b2730b3780814995a'],
  ['plm/model/PSSYSSERVICEAPIS/WikiPublication.json', null, '853babb6a5af19bca57859c6c52541ae67242950e5b466c237a49562350744f1'],
  ['plm/model/PSSYSTEM.json', 'aafa201257f75c984b14afe2a4f5ab7dd679fde9c34f112113f820066199e51b', '5816d0bf1b0ae13de0394049d59445cb5b8b7e75d0e12b2a4f46fbf1b445c231'],
  ['plm/model/PSSYSDBSCHEMES/DEFAULT.json', 'bec9bc1d9080248f1673c528311950d1c19642cc12dbd829aaf836a0a0dd05b2', 'f909508962576fc5a6542f741254cf1403a73cf6d18b26f889f58f2b66db869e'],
  [`${entityBase}/article_page/PSDELOGICS/bump_share_revision.json`, null, '4b4e333b83f39c27480b216453395dd9bddea1cbc0569d6d2afdf5adde818840'],
  [`${entityBase}/article_page/PSDELOGICS/strip_share_revision.json`, null, 'd82defb3d8a4d8646378205d1247d75010178cb623c7d26f7b8fa699461a8364'],
  [`${entityBase}/article_page/PSDEACTIONS/Create.json`, 'de8785bec0aa51b948130d97e287f6102e7e83c16330101f3e46262abdbf177b', '5c369647a8360a5cf0cec67ca83145bf5b2d824d6b9144a42241123406d42747'],
  [`${entityBase}/article_page/PSDEACTIONS/Update.json`, '1219b6a524f36e17356d8e24a2c6c4839f9d4a7655a359a1542fb24bf3945a5e', 'efdc366e978da01216e00de5d1d168dc16d404fd1426d839f1b8f7dee6b4da6d'],
  [`${entityBase}/article_page.json`, 'a3cee13f5c103219e092c67358a956d8c35fdae9bf73c61da66ffb8c11966cba', 'dd89e565b8ef56111dcba2efa6d4734ec595aa085eabc331aac487a907d86874'],
  [`${entityBase}/shared_space/PSDELOGICS/bump_share_revision.json`, null, '6852522f41d364936f47b800a99cbaed3c38c6b60fc4ffaab38aec66dbe49c81'],
  [`${entityBase}/shared_space/PSDELOGICS/strip_share_revision.json`, null, '1e51c5c6080f0da8126adfe2cba6c5537e07eb912772ece72960a1ef9b4b432a'],
  [`${entityBase}/shared_space/PSDEACTIONS/Create.json`, 'ca4949b168624e1421bdda6615e3a77cb488594e5326a88952106fc33ca18441', '8ddbac6d930b3fe5e29d1c333199d9cb480543dc91e679433db48ee63a7dc03f'],
  [`${entityBase}/shared_space/PSDEACTIONS/Update.json`, '8e6c6b370e0f6353adafcb1439bb36aeb8f77638cfc909c71411a8b6ffd987e3', '57b2573f11a3871f67cfe8f3e8c4a462ef73e37280343378504c89c25ab629d5'],
  [`${entityBase}/shared_space.json`, '87d3bbf0d3d96dd93081da70cd17a99b5d03fa47e732c1b6b48a30070e0b4370', '3832d1314170687a7fb77965803802bb8fdb838077a47e61fc565201b9bdc83c'],
  [`${entityBase}/space/PSDELOGICS/bump_share_revision.json`, null, '7f8c2f63fdfca815ea52f91d53ecab91df7c427179fc3ba0747114737fc83d2e'],
  [`${entityBase}/space/PSDELOGICS/strip_share_revision.json`, null, 'dd6905b6793dd36cd17ea4c6dbcc2d09ed97c73fe1cca1f57aac8a03503c1784'],
  [`${entityBase}/space/PSDEACTIONS/Create.json`, 'de23af30cba770ebd3909521340b72d121ef95e92b40dc1be58169b6c2939e19', 'adf631301ad3b7053f221a25dbc43be75b8476c0cb8f59f03024014e731cfb52'],
  [`${entityBase}/space/PSDEACTIONS/Update.json`, '8b68f43885e415afb4fe4c85ab0ddf370b81ce86e8a48214b1b442b912ab8af8', 'a6b37e1df0501706fdc1cdf2bf3cd72d028837f209ba9be1f2a4268d84cb86f1'],
  [`${entityBase}/space.json`, 'ef2f20f2056c7e55a05dbceea6ba89821278dc75641f0705e7ed72f6298d7a8e', 'ea084ec6aa66e20ee230fa624cca11123e64956d1efe919e51e358ef76c04556'],
  [`${entityBase}/article_page/PSDELOGICS/publish_page.json`, 'bfe90868f57c4e34664d47d2b8b758df879e77f955778e85ee7675f4c23a12d1', '6cacc3f5e7bbd7203ccd01c40fdd0d4075a764fe9814dc4ad1b495eee244c5eb'],
];
export const wikiPublicationOverlayContract = Object.freeze(contract.map(([file, beforeSha256, afterSha256]) =>
  Object.freeze({ path: file, beforeSha256, afterSha256 })));
export const wikiPublicationMutationKeys = Object.freeze({
  article_page: Object.freeze(['is_shared', 'is_shared_subset', 'access_password', 'expiration_date',
    'space_id', 'parent_id', 'is_deleted', 'is_archived']),
  shared_space: Object.freeze(['is_shared', 'shared_pages', 'access_password', 'expiration_date',
    'is_deleted', 'is_archived']),
  space: Object.freeze(['is_shared', 'is_deleted', 'is_archived', 'scope_id', 'scope_type',
    'access_password', 'expiration_date', 'shared_pages']),
});

function nodeAt(node, keys) {
  for (const key of keys) {
    if (node.type === 'ArrayExpression') node = node.elements[key];
    else {
      assert.equal(node.type, 'ObjectExpression');
      const property = node.properties.find(item => item.key.value === key || item.key.name === key);
      assert.ok(property, `Missing model property: ${key}`);
      node = property.value;
    }
    assert.ok(node, `Missing model index: ${key}`);
  }
  return node;
}

// JSON parsing owns values; the syntax tree preserves all unrelated original bytes.
export function buildWikiPublicationOverlay(inputs) {
  assert.ok(inputs instanceof Map);
  const required = wikiPublicationOverlayContract.filter(row => row.beforeSha256);
  assert.deepEqual([...inputs.keys()].sort(), required.map(row => row.path).sort(), 'Exact baseline inputs required');
  for (const row of required) assert.equal(hash(inputs.get(row.path)), row.beforeSha256, `Baseline changed: ${row.path}`);
  const outputs = new Map();
  const emit = (file, text) => {
    assert.ok(!outputs.has(file), `Duplicate output: ${file}`);
    JSON.parse(text);
    outputs.set(file, Buffer.from(text));
  };
  const modify = (file, operations) => {
    const before = inputs.get(file).toString('utf8');
    assert.ok(Buffer.from(before).equals(inputs.get(file)), 'Baseline must be valid UTF-8');
    const tree = acorn.parse(`(${before})`, { ecmaVersion: 2022 }).body[0].expression;
    const edits = operations.map(operation => {
      const node = nodeAt(tree, operation.path);
      if (!operation.append) return { start: node.start - 1, end: node.end - 1,
        value: JSON.stringify(operation.value, null, 2) };
      assert.equal(node.type, 'ArrayExpression');
      const last = node.elements.at(-1);
      const indent = ' '.repeat((before.slice(0, node.start - 1).split('\n').at(-1).match(/^\s*/)?.[0].length ?? 0) + 2);
      const added = operation.append.map(value => JSON.stringify(value, null, 2)
        .replaceAll('\n', `\n${indent}`)).join(`,\n${indent}`);
      const point = last ? last.end - 1 : node.start;
      return { start: point, end: point, value: `${last ? ',' : ''}\n${indent}${added}` };
    });
    let result = before;
    for (const edit of edits.sort((a, b) => b.start - a.start))
      result = result.slice(0, edit.start) + edit.value + result.slice(edit.end);
    emit(file, result);
  };
  const ref = file => ({ modelref: true, path: file.replace('plm/model/', '') });
  const newPlugin = `${wiki}/PSSYSSFPLUGINS/wiki_publication_service.json`;
  const newApi = 'plm/model/PSSYSSERVICEAPIS/WikiPublication.json';
  emit(newPlugin, `${JSON.stringify({
    codeName: 'wiki_publication_service', name: 'Wiki publication service', pluginType: 'USER',
    rTObjectName: 'cn.ibizlab.plm.wiki.publication.WikiPublicationService', runtimeObject: true,
    dynaModelFilePath: newPlugin.replace('plm/model/', ''),
  }, null, 2)}\n`);
  emit(newApi, `${JSON.stringify({
    aPIMode: 0, aPIType: 'RESTFUL', aPIVersion: 1, aPILevel: 3, authMode: 'NONE',
    codeName: '_wiki_public', name: 'Wiki publication only', serviceCodeName: 'wiki_public',
    serviceType: 'DEFAULT', dynaModelFilePath: newApi.replace('plm/model/', ''),
    getPSSysSFPlugin: ref(newPlugin), getPSDEServiceAPIs: [], getPSDEServiceAPIRSs: [],
    ignoreAuthPatterns: ['/shares/*/*/check', '/shares/*/*/admit', '/shares/*/*/pages/*',
      '/shares/*/*/pages/search'],
  }, null, 2)}\n`);
  modify('plm/model/PSSYSTEM.json', [
    { path: ['getAllPSSysServiceAPIs'], append: [ref(newApi)] },
    { path: ['getAllPSSysSFPlugins'], append: [ref(newPlugin)] },
  ]);
  const schemaFile = 'plm/model/PSSYSDBSCHEMES/DEFAULT.json';
  const schema = JSON.parse(inputs.get(schemaFile));
  modify(schemaFile, ['PAGE', 'SPACE'].map(table => ({
    path: ['getAllPSSysDBTables', schema.getAllPSSysDBTables.findIndex(row => row.name === table), 'getAllPSSysDBColumns'],
    append: [{ codeName: 'SHARE_REVISION', name: 'SHARE_REVISION', logicName: 'Internal share revision',
      length: 32, scale: 0, stdDataType: 25, nullable: true },
    ...(table === 'PAGE' ? [{ codeName: 'PUBLISH_FORMAT_TYPE', name: 'PUBLISH_FORMAT_TYPE',
      logicName: 'Published format', length: 60, scale: 0, stdDataType: 25, nullable: true }] : [])],
  })));
  for (const [entity, keys] of Object.entries(wikiPublicationMutationKeys)) {
    const entityFile = `${entityBase}/${entity}.json`;
    const original = JSON.parse(inputs.get(entityFile));
    const logicFile = `${entityBase}/${entity}/PSDELOGICS/bump_share_revision.json`;
    const logic = {
      codeName: 'bump_share_revision', name: 'Server-owned share revision', defaultParamName: 'Default',
      dynaModelFilePath: logicFile.replace('plm/model/', ''), enableBackend: true, enableFront: false,
      getPSDELogicParams: [{ codeName: 'Default', name: 'Input', default: true, entityParam: true,
        getParamPSDataEntity: ref(entityFile) }],
      getStartPSDELogicNode: { modelref: true, id: 'Begin' },
      getPSDELogicNodes: [
        { codeName: 'Begin', name: 'Begin', logicNodeType: 'BEGIN',
          getPSDELogicLinks: [{ getSrcPSDELogicNode: { modelref: true, id: 'Begin' },
            getDstPSDELogicNode: { modelref: true, id: 'Revision' } }] },
        { codeName: 'Revision', name: 'Server revision only', logicNodeType: 'RAWSFCODE', codeType: 'Groovy',
          code: "def input = logic.param('Default').getReal()\ninput.reset('share_revision')\n"
            + `if (${JSON.stringify(keys).replaceAll('"', "'")}.any { input.contains(it) }) {\n`
            + "    input.set('share_revision', java.util.UUID.randomUUID().toString().replace('-', ''))\n}\n",
          getPSDELogicLinks: [{ getSrcPSDELogicNode: { modelref: true, id: 'Revision' },
            getDstPSDELogicNode: { modelref: true, id: 'End' } }] },
        { codeName: 'End', name: 'End', logicNodeType: 'END' },
      ],
    };
    const stripFile = logicFile.replace('bump_share_revision', 'strip_share_revision');
    const createLogic = structuredClone(logic);
    createLogic.codeName = 'strip_share_revision';
    createLogic.name = 'Strip caller share revision on Create';
    createLogic.dynaModelFilePath = stripFile.replace('plm/model/', '');
    createLogic.getPSDELogicNodes[1].code = "def input = logic.param('Default').getReal()\ninput.reset('share_revision')\n";
    emit(logicFile, `${JSON.stringify(logic, null, 2)}\n`);
    emit(stripFile, `${JSON.stringify(createLogic, null, 2)}\n`);
    const actions = {};
    for (const action of ['Create', 'Update']) {
      const file = `${entityBase}/${entity}/PSDEACTIONS/${action}.json`;
      const value = JSON.parse(inputs.get(file));
      const hook = { actionLogicType: 1, attachMode: 'BEFORE', codeName: `WikiRevision${action}`,
        name: `Server share revision ${action}`, getPSDELogic: ref(action === 'Create' ? stripFile : logicFile),
        internalLogic: true };
      value.getBeforePSDEActionLogics ??= [];
      value.getBeforePSDEActionLogics.splice(entity === 'article_page' && action === 'Update' ? 1 : 0, 0, hook);
      actions[action] = value;
      emit(file, `${JSON.stringify(value, null, 2)}\n`);
    }
    const field = (name, length) => ({
      codeName: name.toLowerCase(), name, logicName: name === 'SHARE_REVISION' ? 'Internal share revision' : 'Published format',
      dEFType: 1, dataType: 'TEXT', stdDataType: 25, length, stringLength: length, allowEmpty: true,
      getPSDEDBTable: { modelref: true, id: 'Table' }, getPSSysDBColumn: { modelref: true, id: name },
      serviceCodeName: name.toLowerCase(),
      getAllPSDEFDTColumns: [{ columnName: name, dBType: 'MYSQL5', name,
        queryCodeExp: `t1.\`${name}\``, standardColumnName: `\`${name}\`` }],
    });
    const fields = [field('SHARE_REVISION', 32), ...(entity === 'article_page' ? [field('PUBLISH_FORMAT_TYPE', 60)] : [])];
    const operations = [
      { path: ['getAllPSDEFields'], append: fields },
      { path: ['getAllPSDEDBTables', 0, 'getAllPSDEFields'], append: fields.map(row => ({ name: row.name, codeName: row.codeName })) },
      { path: ['getAllPSDELogics'], append: [logic, createLogic] },
    ];
    for (const [name, value] of Object.entries(actions))
      operations.push({ path: ['getAllPSDEActions', original.getAllPSDEActions.findIndex(row => row.name === name)], value });
    if (entity === 'article_page') {
      const index = original.getAllPSDELogics.findIndex(row => row.codeName === 'publish_page');
      const publish = structuredClone(original.getAllPSDELogics[index]);
      publish.getPSDELogicNodes.find(row => row.codeName === 'PREPAREPARAM1').getPSDELogicNodeParams.push(formatAssignment());
      operations.push({ path: ['getAllPSDELogics', index], value: publish });
    }
    modify(entityFile, operations);
  }
  const publicationFile = `${entityBase}/article_page/PSDELOGICS/publish_page.json`;
  const publish = JSON.parse(inputs.get(publicationFile));
  modify(publicationFile, [{ path: ['getPSDELogicNodes',
    publish.getPSDELogicNodes.findIndex(row => row.codeName === 'PREPAREPARAM1'), 'getPSDELogicNodeParams'],
  append: [formatAssignment()] }]);
  assert.equal(outputs.size, wikiPublicationOverlayContract.length);
  for (const row of wikiPublicationOverlayContract)
    assert.equal(hash(outputs.get(row.path)), row.afterSha256, `Prepared model differs from accepted bytes: ${row.path}`);
  return outputs;
}

function formatAssignment() {
  return { dstFieldName: 'PUBLISH_FORMAT_TYPE', getDstPSDELogicParam: { modelref: true, id: 'Default' },
    name: 'Publication format snapshot', paramAction: 'SETPARAMVALUE', srcFieldName: 'FORMAT_TYPE',
    getSrcPSDELogicParam: { modelref: true, id: 'Default' }, srcValueType: 'SRCDLPARAM' };
}

function readBaseline(directories, root, file) {
  const full = path.join(root, file), parent = directories.open(path.dirname(full));
  const result = readPinnedFile(directories, parent, path.basename(full));
  assert.equal(result.identity.nlink, 1, `Hard-linked model rejected: ${file}`);
  assert.ok(result.data.length <= 2 * 1024 * 1024, `Model too large: ${file}`);
  return result.data;
}

// Single-writer preparation only; partial owned outputs are retained on failure.
export function prepareWikiPublicationOverlay({ root = workspace, output } = {}) {
  root = path.resolve(root);
  assert.ok(output, 'An explicit fresh private output is required');
  output = path.resolve(output);
  assert.equal(path.dirname(output), path.join(root, '.artifacts'), 'Output must be a direct private .artifacts child');
  const directories = new PinnedDirectories();
  try {
    const parent = directories.open(path.dirname(output));
    assert.equal(parent.identity.uid, process.geteuid(), 'Private parent must be owned');
    assert.equal(parent.identity.mode & 0o077, 0, 'Private parent must be owner-only');
    assert.equal(optionalStat(directories.entry(parent, path.basename(output))), null, 'Output already exists');
    const inputs = new Map();
    for (const row of wikiPublicationOverlayContract) {
      if (row.beforeSha256) inputs.set(row.path, readBaseline(directories, root, row.path));
      else {
        assert.equal(fs.realpathSync(root), root, 'Input root must be canonical');
        assert.equal(optionalStat(path.join(root, row.path)), null, `New model path already exists: ${row.path}`);
      }
    }
    const outputs = buildWikiPublicationOverlay(inputs);
    for (const [file, bytes] of inputs)
      assert.ok(readBaseline(directories, root, file).equals(bytes), `Baseline changed during preparation: ${file}`);
    const directory = directories.open(output, { create: true, exclusive: true });
    for (const [file, bytes] of outputs) {
      const destination = path.join(directory.path, file);
      directories.write(directories.open(path.dirname(destination), { create: true }), path.basename(destination), bytes);
    }
    const receipt = { status: 'PREPARED_PRIVATE_WIKI_MODEL_OVERLAY_NOT_ACTIVATED',
      inputs: wikiPublicationOverlayContract.filter(row => row.beforeSha256)
        .map(row => ({ path: row.path, sha256: row.beforeSha256 })),
      outputs: wikiPublicationOverlayContract.map(row => ({ path: row.path,
        bytes: outputs.get(row.path).length, sha256: row.afterSha256 })),
      sourceOnly: true, liveModelWrites: false, nativeOrSqlOrHttpExecuted: false };
    directories.write(directory, 'overlay-manifest.private.json', `${JSON.stringify(receipt, null, 2)}\n`);
    return receipt;
  } finally { directories.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { output: { type: 'string' } }, strict: true });
  console.log(JSON.stringify(prepareWikiPublicationOverlay({ output: values.output }), null, 2));
}
