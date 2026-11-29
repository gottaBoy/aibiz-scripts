import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertStrictNullContract, compareSystemSurfaces, staticSystemExports, strictNullOutput, verifyCompiledNullBinding,
} from '../prepare-plm-vue3-util-strict-null.mjs';

test('strict-null source gate rejects invented state and preserves both actual error branches', () => {
  const source = [
    'Object.prototype.hasOwnProperty.call(view.state, dataName)',
    "dataName === 'srfactiveviewdata' && originData === null",
    "ibiz.i18n.t('vue3Util.panelComponent.sessionView'",
    "ibiz.i18n.t('vue3Util.panelComponent.viewStateAttribute'",
  ].join('\n');
  assert.doesNotThrow(() => assertStrictNullContract(source));
  assert.throws(() => assertStrictNullContract(`${source}\nensureActiveViewData`));
  for (const line of source.split('\n')) assert.throws(() => assertStrictNullContract(source.replace(line, '')));
});

test('SystemJS comparison executes the AST contract and rejects changed dependency or exported surfaces', () => {
  const module = dependency => `System.register(["${dependency}"],function(exports){return{
    setters:[function(input){const saved=input.required;}],
    execute:function(){exports("Controller",class Controller{});}
  }});`;
  const baseline = Buffer.from(module('existing'));
  const actual = compareSystemSurfaces(baseline, baseline);
  assert.deepEqual(actual.dependencies, ['existing']);
  assert.deepEqual(actual.exports, ['Controller']);
  assert.throws(() => compareSystemSurfaces(Buffer.from(module('unreviewed')), baseline));
  assert.throws(() => compareSystemSurfaces(Buffer.from(module('existing').replace('"Controller"', '"Changed"')), baseline));
});

test('the build output must be a fresh direct private artifact, never a live distribution', () => {
  for (const directory of ['plm-web/dist', 'ibiz-app-hub/packages/vue3-util/dist', '.artifacts/../plm-web/dist',
    '.artifacts/plm-vue3-util-strict-null-nested/another']) assert.throws(() => strictNullOutput(directory));
});

test('zero-dependency served SystemJS modules need no setter array and shadowed callbacks cannot add exports', () => {
  const module = `System.register([],function(exports){return{execute:function(){
    exports({existing:1});function unrelated(exports){exports("invented",2);}
  }}});`;
  assert.deepEqual(staticSystemExports(module), ['existing']);
  assert.throws(() => staticSystemExports(`${module}\n${module}`));
  assert.throws(() => staticSystemExports('System.register([],function(exports){exports(variable);});'));
});

test('compiled behavior verification rejects the previous missing-state invention', async () => {
  const body = `class Binding{
    bindViewData(view,name){if(!Object.hasOwn(view.state,name)){ibiz.log.error("missing");return;}
      const update=()=>{const value=view.state[name];if(value)this.setData(value);
        else if(name==="srfactiveviewdata"&&value===null)this.setData({});
        else ibiz.log.error("invalid");};update();view.evt.on("onDataChange",update);}
    async initContainerData(){this.bindViewData(this.panel.view,this.model.dataName);}
  }`;
  assert.equal((await verifyCompiledNullBinding(body)).status, 'PASS-COMPILED-STRICT-NULL-BINDING');
  await assert.rejects(verifyCompiledNullBinding(body.replace(
    'this.bindViewData(this.panel.view,this.model.dataName);',
    'this.panel.view.state.srfactiveviewdata=null;this.bindViewData(this.panel.view,this.model.dataName);')));
});
