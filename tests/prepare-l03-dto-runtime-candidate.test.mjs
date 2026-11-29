import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  inspectL03RuntimeInputs, l03RuntimeInputPaths, prepareL03DtoRuntimeCandidate,
  validateL03ScoreResponse, validateL03NestedResponse, validateL03ErrorResponse,
} from '../prepare-l03-dto-runtime-candidate.mjs';

const workspace = path.resolve(import.meta.dirname, '../..');
const inputs = () => new Map(l03RuntimeInputPaths.map(relative =>
  [relative, fs.readFileSync(path.join(workspace, relative))]));
const changeModel = (value, relative, mutate) => {
  const name = `plm/model/${relative}`;
  const model = JSON.parse(value.get(name));
  mutate(model);
  value.set(name, Buffer.from(JSON.stringify(model)));
};
const response = (value, status = 200) => ({ status, bytes: Buffer.from(JSON.stringify(value)) });
const unicode = '中文🙂 e\u0301 \' " \\\nSecond line';
const score = { customer_score: unicode, customer_score_precent: null };
const conditions = [{ value: unicode, diagnostic_null: null }, { nested: { values: [unicode, null] } }];

test('current exact DTO, PSSysMethodDTO, API returns and both END dispatches form the candidate', () => {
  const report = inspectL03RuntimeInputs(inputs());
  assert.equal(report.authorities.setting.sourceSystemDTO, 'Usr1014979662DTO');
  assert.equal(report.authorities.setting.sourceSystemFields, null);
  assert.equal(report.authorities.nested.wrapper, 'DTOS');
  assert.equal(report.fill.returnParam, 'Default');
  assert.equal(report.authorities.scoreLogic.returnParam, 'result');
  assert.equal(report.candidates.length, 2);
  assert.ok(report.candidates.every(row => row.currentSourceAlreadyRepaired));
  assert.equal(report.fieldDeclarationsClosed, false);
  assert.equal(report.businessAcceptance, false);
});

test('each required serializer, DTO, mapper and dispatch source refuses missing or drifting bytes', () => {
  for (const relative of l03RuntimeInputPaths.filter(relative => !relative.startsWith('plm/model/'))) {
    for (const operation of ['remove', 'drift']) {
      const value = inputs();
      if (operation === 'remove') value.delete(relative);
      else value.set(relative, Buffer.concat([value.get(relative), Buffer.from('\n')]));
      assert.throws(() => inspectL03RuntimeInputs(value), undefined, `${operation}: ${relative}`);
    }
  }
});

test('system DTO, nested wrapper, action return and logic return changes require review', () => {
  const mutations = [
    ['PSSYSTEM.json', model => {
      model.getAllPSSysMethodDTOs.find(row => row.name === 'Usr1014979662DTO').sourceType = 'DE';
    }],
    ['PSSYSTEM.json', model => {
      model.getAllPSSysMethodDTOs.find(row => row.name === 'Usr1014979662DTO').getPSSysMethodDTOFields = [];
    }],
    ['PSMODULES/Base/PSDATAENTITIES/view_theme_setting.json', model => {
      model.getAllPSDEMethodDTOs.find(row => row.name === 'view_theme_setting_dto')
        .getPSDEMethodDTOFields.find(row => row.name === 'search_conds').type = 'DTO';
    }],
    ['PSMODULES/Base/PSDATAENTITIES/view_theme_setting.json', model => {
      model.getAllPSDEMethodDTOs.find(row => row.name === 'view_theme_setting_dto')
        .getPSDEMethodDTOFields.find(row => row.name === 'search_conds').listMap = true;
    }],
    ['PSSYSDYNAMODELS/Usr1014979662.json', model => { model.getPSDynaModelAttrs = []; }],
    ['PSMODULES/ProdMgmt/PSDATAENTITIES/idea/PSDEACTIONS/get_customer_score.json', model => {
      model.getPSDEActionReturn.type = 'VOID';
    }],
    ['PSMODULES/Base/PSDATAENTITIES/view_theme_setting/PSDELOGICS/fill_search_conds.json', model => {
      model.getPSDELogicNodes.find(row => row.codeName === 'END1').getReturnParam.id = 'result';
    }],
  ];
  for (const [relative, mutate] of mutations) {
    const value = inputs();
    changeModel(value, relative, mutate);
    assert.throws(() => inspectL03RuntimeInputs(value));
  }
});

test('observed score response must be a nonempty object with exact Unicode and explicit null', () => {
  assert.deepEqual(validateL03ScoreResponse(response(score), score), score);
  for (const candidate of [
    { status: 200, bytes: Buffer.alloc(0) }, response(null), response([]), response({}),
    response({ ...score, customer_score: unicode.normalize('NFC') }),
    response({ customer_score: unicode }), response(score, 500),
    { status: 200, bytes: Buffer.from('not JSON') },
    { status: 200, bytes: Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x3a, 0x30, 0x7d]) },
  ]) assert.throws(() => validateL03ScoreResponse(candidate, score));
});

test('nested conditions retain the nonempty object array, recursive Unicode and null binding', () => {
  assert.deepEqual(validateL03NestedResponse(response({ search_conds: conditions }), conditions).search_conds,
    conditions);
  for (const value of [{}, { search_conds: [] }, { search_conds: {} },
    { search_conds: [unicode] }, { search_conds: [{ value: unicode }] },
    { search_conds: [{ value: unicode.normalize('NFC'), diagnostic_null: null }, conditions[1]] }]) {
    assert.throws(() => validateL03NestedResponse(response(value), conditions));
  }
  assert.throws(() => validateL03NestedResponse(response({ search_conds: [] }), []));
  assert.throws(() => validateL03NestedResponse(response({ search_conds: [unicode] }), [unicode]));
});

test('missing-key, denial and internal errors must retain their separate status and native code', () => {
  for (const [status, code] of [[404, 3], [403, 2], [500, 1]]) {
    const expected = { status, code };
    assert.equal(validateL03ErrorResponse(response({ code, message: unicode }, status), expected).message,
      unicode);
    for (const candidate of [
      response([], status), response({ code, message: '' }, status),
      response({ code: '3', message: unicode }, status),
      response({ code: code === 1 ? 3 : 1, message: unicode }, status),
      response({ code, message: unicode }, status === 404 ? 500 : 200),
      response({ status: code, message: unicode }, status),
      { status, bytes: Buffer.alloc(0) },
    ]) assert.throws(() => validateL03ErrorResponse(candidate, expected));
  }
  assert.throws(() => validateL03ErrorResponse(response({ code: 1, message: unicode }, 404), { status: 404, code: 1 }));
});

test('source candidate is repeatable in an owned directory without private receipts or runtime writes', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'l03-source-candidate-'));
  try {
    fs.mkdirSync(path.join(root, '.artifacts'));
    for (const [relative, bytes] of inputs()) {
      const file = path.join(root, relative);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, bytes);
    }
    const run = suffix => prepareL03DtoRuntimeCandidate({
      root, output: path.join(root, '.artifacts', `l03-dto-runtime-${suffix}`),
    });
    const first = run('first'), second = run('second');
    assert.equal(first.status, 'PREPARED-EXACT-SOURCE-CANDIDATE-NATIVE-NOT-RUN');
    assert.deepEqual(first.inputs, second.inputs);
    assert.deepEqual(first.candidates, second.candidates);
    assert.equal(first.nativeReports.length, 0);
    for (const key of ['HTTPExecuted', 'databaseExecuted', 'sharedRuntimeModified', 'deployed', 'businessAcceptance']) {
      assert.equal(first[key], false);
    }
    assert.throws(() => run('first'), /EEXIST/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
