import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  assertOnlyUnusedFormRemoved, compileIdeaModule, evaluateIdeaSystemModule, strictRuntimeOriginal,
} from '../prepare-plm-idea-create-runtime-release.mjs';

test('the real single-module compiler preserves every source data value and rejects executable expressions', () => {
  const source = fs.readFileSync(new URL('../../plm-web/src/publish/model/entities/idea.ts', import.meta.url), 'utf8');
  const first = compileIdeaModule(source), second = compileIdeaModule(source);
  assert.deepEqual(first.bytes, second.bytes);
  assert.deepEqual(evaluateIdeaSystemModule(first.bytes.toString()), first.model);
  assert.equal(first.model.appDEUILogics.find(row => row.codeName === 'create_and_relation_customer')
    .deuilogicParams.some(row => row.codeName === 'form'), false);
  for (const text of ['export default {payload: fetch("http://outside")};',
    'export default {payload: globalThis};', 'import "dependency";export default {};']) {
    assert.throws(() => compileIdeaModule(text));
  }
});

test('entire model equality rejects every change beyond the exact unused form declaration', () => {
  const params = [
    { codeName: 'idea' }, { codeName: 'view' }, { codeName: 'dto' },
    { codeName: 'form', ctrlParam: true, name: '表单对象', id: 'form' }, { codeName: 'Default' },
  ];
  const before = { id: 'unchanged', appDEUILogics: [{ codeName: 'create_and_relation_customer',
    deuilogicNodes: [], deuilogicParams: params }], other: { title: '中文🙂' } };
  const after = structuredClone(before);
  after.appDEUILogics[0].deuilogicParams.splice(3, 1);
  assert.equal(assertOnlyUnusedFormRemoved(before, after).otherModelContentUnchanged, true);
  for (const alter of [
    value => { value.id = 'changed'; }, value => { value.other.title = 'changed'; },
    value => { value.appDEUILogics[0].deuilogicNodes.push({ code: 'different' }); },
  ]) {
    const changed = structuredClone(after); alter(changed);
    assert.throws(() => assertOnlyUnusedFormRemoved(before, changed));
  }
});

test('historical runtime restoration refuses unrelated byte changes or duplicate patch fragments', () => {
  const strict = 'a.view.getController(i.codeName.toLowerCase());n?e.params[t]=n:ibiz.log.error(ibiz.i18n.t("runtime.uiLogic.viewLogicInitializationParameter",{codeName:i.codeName}))';
  const suppressed = 'null==a.view?void 0:a.view.getController(i.codeName.toLowerCase());n?e.params[t]=n:ibiz.log.debug(ibiz.i18n.t("runtime.uiLogic.viewLogicInitializationParameter",{codeName:i.codeName}))';
  const text = fragment => `System.register([],function(publish){return{setters:[],execute:function(){
    function logic(a,i,t,e){const n=${fragment};}publish("existing",1);
  }}});`;
  const original = Buffer.from(text(strict)), current = Buffer.from(text(suppressed));
  assert.equal(strictRuntimeOriginal(original, current).changedBytes, 20);
  assert.throws(() => strictRuntimeOriginal(original, Buffer.concat([current, Buffer.from('\n')])));
  assert.throws(() => strictRuntimeOriginal(Buffer.from(text(`${strict};${strict}`)), current));
});
