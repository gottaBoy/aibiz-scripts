#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hash = value => createHash('sha256').update(value).digest('hex');
const signature = '    private void executeRAWSFCODE1(IDELogicSession iDELogicSession, IPSDELogicNode iPSDELogicNode) throws Throwable {';
const delegated = `${signature}\n        super.onExecutePSDELogicNode(iDELogicSession, iPSDELogicNode, true)\n    }`;
export const fillSearchCondsDispatchTarget = Object.freeze({
  sourcePath: 'plm/backend/plm-core/src/main/groovy/cn/ibizlab/plm/base/viewthemesetting/logic/FillSearchConds.groovy',
  entityPath: 'plm/model/PSMODULES/Base/PSDATAENTITIES/view_theme_setting.json',
  modelPath: 'plm/model/PSMODULES/Base/PSDATAENTITIES/view_theme_setting/PSDELOGICS/fill_search_conds.json',
  modelSha256: '9e0d608c7651dd158ebc06fdc5db9877d2b31edfadb9631318f6107ac59cd084',
  generatedSha256: '9967b9c35bd2e1be1fb34c9809518b6f024364044bed90a42731cba179fabdd7',
  repairedSha256: '13f6c61a28a37ea385fbe5e72d7b1d50549978ec6287e87f4f406c10714e9df1',
});
function authority(modelBytes, entity) {
  assert.equal(hash(modelBytes), fillSearchCondsDispatchTarget.modelSha256);
  const model = JSON.parse(modelBytes);
  const embedded = entity.getAllPSDELogics.filter(row => row.codeName === 'fill_search_conds');
  assert.equal(embedded.length, 1);
  assert.deepEqual(embedded[0], model);
  const raw = model.getPSDELogicNodes.find(row => row.codeName === 'RAWSFCODE1');
  const end = model.getPSDELogicNodes.find(row => row.codeName === 'END1');
  assert.equal(raw.logicNodeType, 'RAWSFCODE');
  assert.equal(raw.getPSDELogicLinks[0].getDstPSDELogicNode.id, 'END1');
  assert.equal(end.returnType, 'LOGICPARAM');
  assert.equal(end.getReturnParam.id, 'Default');
  return raw;
}
export function originalGeneratedFillSearchCondsSource({ source, modelBytes, entity }) {
  const raw = authority(modelBytes, entity);
  const target = fillSearchCondsDispatchTarget;
  assert.ok([target.generatedSha256, target.repairedSha256].includes(hash(source)));
  if (hash(source) === target.generatedSha256) return source;
  const code = raw.code.replaceAll('\r\n', '\n').replaceAll('\n', '\n\t\t\t');
  const generatedMethod = `${signature}
        // 执行Groovy脚本代码
        def objRet = { sys,logic ->
            ${code}
        }.call(iDELogicSession.getDELogicRuntime().getSystemRuntime(), iDELogicSession.getDELogicRuntime())
        //设置返回值
        iDELogicSession.setLastReturn(objRet);
        if(iPSDELogicNode.getRetPSDELogicParam() != null) {
            def retDELogicParamRuntime = this.getDELogicParamRuntime(iPSDELogicNode.getRetPSDELogicParam().getCodeName(), false);
            retDELogicParamRuntime.bind(iDELogicSession, objRet);
        }
        //super.onExecutePSDELogicNode(iDELogicSession, iPSDELogicNode, true)
    }`;
  assert.equal(source.split(delegated).length, 2);
  const generated = source.replace(delegated, generatedMethod);
  assert.equal(hash(generated), target.generatedSha256);
  return generated;
}
export function repairGeneratedFillSearchCondsSource({ source, modelBytes, entity }) {
  authority(modelBytes, entity);
  const target = fillSearchCondsDispatchTarget;
  assert.ok([target.generatedSha256, target.repairedSha256].includes(hash(source)),
    'Unknown generated or edited FillSearchConds source; refusing rewrite');
  if (hash(source) === target.repairedSha256) return { source, changed: false };
  assert.equal(source.split(signature).length, 2);
  const start = source.indexOf(signature);
  const end = source.indexOf('\n    }\n', start);
  assert.ok(end > start);
  const repaired = source.slice(0, start) + delegated + source.slice(end + '\n    }'.length);
  assert.equal(hash(repaired), target.repairedSha256);
  return { source: repaired, changed: true };
}
function read(filename) {
  assert.equal(fs.realpathSync(filename), path.resolve(filename));
  const fd = fs.openSync(filename, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const before = fs.fstatSync(fd);
    assert.ok(before.isFile() && before.nlink === 1);
    const bytes = fs.readFileSync(fd);
    for (const after of [fs.fstatSync(fd), fs.lstatSync(filename)]) {
      for (const key of ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs']) assert.equal(after[key], before[key]);
    }
    return bytes;
  } finally { fs.closeSync(fd); }
}
export function repairGeneratedFillSearchCondsDispatch({ root = workspace, apply = false } = {}) {
  const target = fillSearchCondsDispatchTarget;
  const inputs = [target.sourcePath, target.modelPath, target.entityPath]
    .map(relative => ({ path: path.join(root, relative), bytes: read(path.join(root, relative)) }));
  const result = repairGeneratedFillSearchCondsSource({
    source: inputs[0].bytes.toString('utf8'), modelBytes: inputs[1].bytes, entity: JSON.parse(inputs[2].bytes),
  });
  for (const input of inputs) assert.equal(hash(read(input.path)), hash(input.bytes));
  if (apply && result.changed) fs.writeFileSync(inputs[0].path, result.source);
  return { status: apply ? 'APPLIED-REVIEWED-FILL-SEARCH-CONDITIONS-DELEGATION'
    : 'CHECKED-REVIEWED-FILL-SEARCH-CONDITIONS-DELEGATION', path: target.sourcePath,
  modelPath: target.modelPath, modelSha256: target.modelSha256,
  beforeSha256: hash(inputs[0].bytes), afterSha256: hash(result.source), written: apply && result.changed,
  sharedRuntimeModified: false };
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const { values } = parseArgs({ options: { apply: { type: 'boolean', default: false } }, strict: true });
    console.log(JSON.stringify(repairGeneratedFillSearchCondsDispatch({ apply: values.apply })));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
