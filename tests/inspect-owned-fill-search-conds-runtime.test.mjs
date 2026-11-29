import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fillSearchCondsAuthority, inspectOwnedFillSearchConds } from '../inspect-owned-fill-search-conds-runtime.mjs';

const workspace = path.resolve(import.meta.dirname, '../..');
const model = relative => JSON.parse(fs.readFileSync(path.join(workspace, 'plm/model', relative)));
const authority = () => ({
  entity: model('PSMODULES/Base/PSDATAENTITIES/view_theme_setting.json'),
  flow: model('PSMODULES/Base/PSDATAENTITIES/view_theme_setting/PSDELOGICS/fill_search_conds.json'),
  get: model('PSMODULES/Base/PSDATAENTITIES/view_theme_setting/PSDEACTIONS/Get.json'),
});
test('the nested search condition contract is bound to actual after-Get, model script and Default END', () => {
  const result = fillSearchCondsAuthority(authority());
  assert.equal(result.terminal, 'END1');
  assert.equal(result.returnParam, 'Default');
  assert.equal(result.nested.type, 'DTOS');
  assert.equal(result.fieldsDeclaredByThisProbe, false);
  for (const change of [
    value => { value.get.getAfterPSDEActionLogics = []; },
    value => { value.flow.getPSDELogicNodes.find(row => row.codeName === 'END1').getReturnParam.id = 'Foreign'; },
    value => { value.entity.getAllPSDEMethodDTOs.find(row => row.name === 'view_theme_setting_dto')
      .getPSDEMethodDTOFields.find(row => row.name === 'search_conds').type = 'SIMPLE'; },
  ]) { const value = authority(); change(value); assert.throws(() => fillSearchCondsAuthority(value)); }
});
test('actual compiled old/current Groovy, native dispatcher, END, deserializer and mapper expose the return boundary', () => {
  const report = inspectOwnedFillSearchConds({
    output: path.join(workspace, '.artifacts', `owned-fill-search-conds-tests-${randomBytes(6).toString('hex')}`),
  });
  assert.equal(report.status, 'PASS-NATIVE-DELEGATION-END-AND-TYPED-NESTED-MAPPER');
  assert.equal(report.observed['negative-source'].returnsOriginalDTO, false);
  assert.equal(report.observed['current-source'].returnsOriginalDTO, true);
  assert.deepEqual(report.observed['current-source'].trace, ['RAWSFCODE1', 'END1']);
  assert.equal(report.observed['current-source'].nestedTypedDtoVerified, true);
  assert.equal(report.observed['current-source'].explicitNullPreserved, true);
  assert.equal(report.sharedRuntimeModified, false);
  assert.equal(report.HTTPExecuted, false);
  assert.equal(report.databaseExecuted, false);
});
