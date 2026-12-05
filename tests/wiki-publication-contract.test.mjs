import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import Module from 'node:module';
import childProcess from 'node:child_process';
import { createHash } from 'node:crypto';
import { after, test } from 'node:test';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '../..');
const base = 'plm/backend/plm-core/src/main/groovy/cn/ibizlab/plm/wiki/publication/';
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const json = file => JSON.parse(read(file));
const saved = { globals: Object.getOwnPropertyNames(globalThis), resolver: Module._resolveFilename,
  read: fs.readFileSync, spawn: childProcess.spawn, spawnSync: childProcess.spawnSync };
const children = `/proc/self/task/${process.pid}/children`;
assert.equal(fs.readFileSync(children, 'utf8').trim(), '');
const sources = Object.fromEntries(['WikiPublicationDTO', 'WikiPublicationMapper', 'WikiShareCapability',
  'WikiPublicationRepository', 'WikiPublicationService'].map(name => [name, read(base + name + '.groovy')]));
const overlayRoot = process.env.WIKI_PUBLICATION_OVERLAY;
const reviewFixtures = process.env.WIKI_PUBLICATION_REVIEW_FIXTURES;
const assessNative = reviewFixtures
  ? (await import(pathToFileURL(path.join(reviewFixtures, 'native-verdict.private.mjs')).href)).assessNative : null;
const overlay = file => {
  assert(overlayRoot && path.isAbsolute(overlayRoot));
  return JSON.parse(fs.readFileSync(path.join(overlayRoot, file)));
};
test('dedicated service has exactly four annotated verb/path pairs and no generic entity invocation', () => {
  const text = sources.WikiPublicationService;
  const methods = [...text.matchAll(/@RequestMapping\(method = RequestMethod\.(GET|POST|PUT|DELETE), value = '([^']+)'\)/g)]
    .map(match => [match[1], match[2]]);
  assert.deepEqual(methods, [
    ['GET', '/shares/{kind}/{share}/check'], ['POST', '/shares/{kind}/{share}/admit'],
    ['GET', '/shares/{kind}/{share}/pages/{page}'], ['POST', '/shares/{kind}/{share}/pages/search'],
  ]);
  assert(text.includes('extends SysRestServiceAPIRuntimeBase'));
  assert(!/invokeDEMethod|executeAction|fetchDataSet|setAppContext|setAuthorities|setRoles|setSuperuser/.test(text));
  assert(!text.includes('/**'));
  assert(text.includes("strictFlag('enabled')"));
  assert(text.includes("strictFlag('singleNodeDeployment')"));
  assert(text.includes("getParam('wiki.publication.' + name)"));
  assert(!/getParam\([^)]*, false\)/.test(text));
  assert(text.includes('new long[64]') && text.includes('new int[64]'));
  assert(text.includes('globalAttempts >= 30') && text.includes('attempts[bucket] >= 5'));
  assert(text.includes('requestCount >= 120'));
});
test('native request lifetime restores the actual original and validates before datasource access', () => {
  const text = sources.WikiPublicationService;
  const saved = text.indexOf('def original = UserContext.getCurrent()');
  const prepare = text.indexOf('prepareAccessUser()', saved);
  const validation = text.indexOf('validation.call()', saved);
  const repository = text.indexOf('new WikiPublicationRepository', saved);
  const restore = text.indexOf('UserContext.setCurrent(original)', saved);
  assert(saved < validation && validation < prepare && prepare < repository && repository < restore);
  assert(text.slice(repository, restore).includes('finally'));
  assert(text.includes('ATTRIBUTE_IGNOREAUTHPATTERN'));
  assert(text.includes("request.getHeader('X-Wiki-Share-Capability')"));
  assert(text.includes("header('Cache-Control', 'no-store')"));
  assert(!/log\.|println|System\.out/.test(text));
});
test('plain serialization class closes the six annotated fields without any dynamic DTO inheritance', () => {
  const text = sources.WikiPublicationDTO;
  assert(text.includes('final class WikiPublicationDTO'));
  assert(!/extends|GroovyDTO|EntityDTO|DEDataModel|JsonAnyGetter|getAny|Map</.test(text));
  assert.deepEqual([...text.matchAll(/@JsonProperty\('([^']+)'\)/g)].map(match => match[1]), [
    'id', 'space_id', 'parent_id', 'publish_name', 'publish_content', 'publish_format_type',
  ]);
  for (const field of ['fieldVisibility', 'getterVisibility', 'isGetterVisibility', 'setterVisibility'])
    assert(text.includes(`${field} = JsonAutoDetect.Visibility.NONE`));
  assert(!sources.WikiPublicationMapper.includes("row.content"));
  assert(!sources.WikiPublicationMapper.includes("row.format_type"));
  assert(sources.WikiPublicationMapper.includes('visibleIds.contains(parent)'));
});
test('capability source strictly validates canonical versioned audience/revision/expiry and strong key', () => {
  const text = sources.WikiShareCapability;
  for (const required of ["Mac.getInstance('HmacSHA256')", 'key.length < 32', 'Arrays.copyOf(key, key.length)',
    'MessageDigest.isEqual', 'encode(bytes) != value', "fields.length != 6", "fields[0] != '1'",
    'fields[1] != audience', 'fields[4] != WikiShareCapability.revision(currentRevision)',
    'expires <= nowSeconds', 'expires > nowSeconds + MAX_AGE_SECONDS', 'token.length() > 1024',
    'MAX_AGE_SECONDS = 600L']) assert(text.includes(required), required);
  assert(!/aesEncrypt|SysEncryptTranslator|UserContext|setSessionParam/.test(text));
});
test('repository selects a concrete pinned pool and owns its JDBC transaction and cleanup', () => {
  const text = sources.WikiPublicationRepository;
  for (const required of ["'com.zaxxer.hikari.HikariDataSource'", 'selected.getJdbcUrl() != jdbcUrl',
    "getDataSource(tag, false)", 'nativeScheme.getDataSourceTag() != tag',
    'source.getConnection()', "getDatabaseProductName() != 'MySQL'",
    'supportedMySQL(metadata)', "flag(result, 'ro') != 0", "flag(result, 'sro') != 0",
    "result.getString('sid') != serverId", "result.getString('db') != schema",
    "result.getString('tz') != timeZone", 'connection.setAutoCommit(false)',
    'Connection.TRANSACTION_REPEATABLE_READ', 'connection.setReadOnly(true)',
    'statement.setQueryTimeout(3)', 'connection.setNetworkTimeout(DIRECT, 5000)',
    'if (ownedTransaction) connection.rollback()', 'connection.close()',
    'selected.getConnectionTimeout() > 5000L', 'verifySchema(connection, schema, caseMode)',
    "result.getString('ENGINE') != 'InnoDB'", 'information_schema.COLUMNS',
    'getCharacterStream(key)', 'count > remaining - text.length()',
    'ZoneId.systemDefault().getRules().getOffset(Instant.now())']) assert(text.includes(required), required);
  assert(!/executeSelectSQL|JdbcTemplate|executeSQL|DriverManager|setDataSourceTag|\.commit\(/.test(text));
  assert(text.includes('WHERE s.ID=? ORDER BY p.ID LIMIT ?'));
  assert(text.includes('statement.setString(1, share)') && text.includes('statement.setInt(2, MAX_ROWS + 1)'));
});
test('direct and search share a single bounded current-state predicate and no count before scope', () => {
  const repo = sources.WikiPublicationRepository, service = sources.WikiPublicationService;
  for (const value of ['MAX_ROWS = 512', 'MAX_TEXT = 2 * 1024 * 1024', 'depth < 64',
    'cursor.space_id != a.share_space_id', 'cursor.is_published != 1',
    'cursor.is_deleted != 0', 'cursor.is_archived != 0', 'seen.add', 'custom.contains(row.id)',
    'row.space_revision', "'legacy-space'"]) assert(repo.includes(value), value);
  assert(service.includes('WikiPublicationRepository.visible(snapshot, kind)'));
  assert(service.includes('visible.contains(page)'));
  assert(service.includes('visible.contains(row.id)'));
  assert(service.indexOf('visible.contains(row.id)') < service.indexOf('rows.subList'));
  assert(!/COUNT\(|countBy|totalPages|totalElements/.test(service));
});
test('actual page override uses authoritative identity and private try/finally scope, preserving the parent call', () => {
  const text = read('plm/backend/plm-core/src/main/groovy/cn/ibizlab/plm/wiki/articlepage/ArticlePage.groovy');
  for (const value of ['private final ThreadLocal<PublicationFrame>', 'new ThreadLocal<>()',
    "action.is(getPSDEAction('publish_page'))", "action.getPSDELogic()?.getCodeName() == 'publish_page'",
    'action instanceof IPSDELogicAction', "action.getActionType() == 'DELOGIC'",
    'frame.source.is(dto)', 'frame.key == dto.get(\'id\')', "frame.title == dto.get('publish_name')",
    "frame.body == dto.get('publish_content')", "dto.reset('publish_format_type')",
    'return super.onExecuteAction(name, action, args, actionData)',
    'if (previous == null) publicationScope.remove()', 'else publicationScope.set(previous)']) assert(text.includes(value), value);
  assert(!text.includes('InheritableThreadLocal'));
  assert(!/actionData\.|getAppContext|setActionParam|setPublicationScope|\bpublic\b[^\n]*PublicationFrame/.test(text));
});
test('configuration requires booleans and JDBC cleanup never takes over a preexisting transaction', () => {
  const service = sources.WikiPublicationService, repo = sources.WikiPublicationRepository;
  assert.equal([...service.matchAll(/Boolean\.TRUE\.equals/g)].length, 1);
  assert(service.includes("verb == 'GET' && (request.getContentLengthLong() > 0"));
  assert(service.includes("request.getHeader('Transfer-Encoding') != null"));
  assert(!service.includes('@RequestBody'));
  for (const value of ['MAX_REQUEST_BYTES = 4096', 'JsonParser.Feature.STRICT_DUPLICATE_DETECTION',
    'request.getInputStream()', 'MAX_REQUEST_BYTES + 1 - bytes.size()', "values.containsKey(name)",
    'JsonToken.VALUE_STRING', 'JsonToken.VALUE_NUMBER_INT', 'JsonToken.VALUE_NULL',
    "parser.nextToken() != null"]) assert(service.includes(value), value);
  const reject = repo.indexOf('if (!autoCommit ||');
  const mutate = repo.indexOf('changed = true', reject);
  const begin = repo.indexOf('connection.setAutoCommit(false)', mutate);
  const own = repo.indexOf('ownedTransaction = true', begin);
  const rollback = repo.indexOf('if (ownedTransaction) connection.rollback()', own);
  assert(reject < mutate && mutate < begin && begin < own && own < rollback);
  assert(repo.indexOf('if (captured && changed)', rollback) > rollback);
  assert(repo.indexOf('verifySchema(connection, schema, caseMode)') < repo.indexOf('return query(connection, kind, share, schema, physical)'));
});
test('migration source refuses wrong schema and conflicting columns with no backfill or runtime invocation', () => {
  const sql = read('plm/deploy/compose/migrations/012_wiki_publication_boundary.sql');
  assert(sql.includes("BINARY DATABASE() <> BINARY 'plm'"));
  assert(sql.includes("ENGINE = 'InnoDB'"));
  assert.equal([...sql.matchAll(/ADD COLUMN/g)].length, 1);
  for (const value of ['WHILE item_number <= 3', 'WHILE pass_number <= 2', 'pass_number = 2 AND found_count = 0',
    '@@lower_case_table_names', 'case_mode NOT IN (0, 1)', 'LOWER(TABLE_NAME) = LOWER(native_table)',
    'found_count <> 1', 'COLUMN_DEFAULT IS NULL', "GENERATION_EXPRESSION = ''",
    '@wiki_publication_expected_server_uuid', '@@super_read_only', 'patch_version < 26', 'patch_version < 11'])
    assert(sql.includes(value), value);
  assert(!/^-- Target database:/m.test(sql));
  assert(sql.includes('BINARY VERSION() <> BINARY LOWER(VERSION())'));
  assert(!sql.includes('REGEXP BINARY'));
  assert(sql.includes("SIGNAL SQLSTATE '45000'"));
  assert(!/UPDATE `?(PAGE|SPACE)|INSERT INTO|NOT NULL|DEFAULT ['"]/.test(sql));
  assert(sql.includes('DDL implicitly commits'));
});
test('native test source exercises real subclass/proxy/serializer bodies rather than claiming a Node native pass', () => {
  const source = read('plm/backend/plm-core/src/test/groovy/cn/ibizlab/plm/wiki/publication/WikiPublicationBoundaryTest.groovy');
  for (const required of ['extends ArticlePage', 'super.onExecuteAction(name, action',
    'protected Object onExecuteActionSingle', 'new ObjectMapper().writeValueAsString',
    'mappedProxy', 'prepareProxyObject()', 'registerMapping(adapter, getClass())',
    'super.testAccessUser()', 'service.preparationCalls', 'UserContext.getCurrent()'])
    assert(source.includes(required), required);
  assert(!/SpringBootTest|DriverManager|ServerSocket|HttpServer/.test(source));
  for (const required of ['proxy(IPSDELogicAction)', "getDeclaredMethod('readSnapshot'",
    'jdbcFixture(options)', 'super.prepareAccessUser()', 'new ServletRequestAttributes(request)',
    'actualNativeSettingsRequireBooleanTrueIncludingAbsentStringsAndNumericOne',
    'actualBoundedRequestParserRejectsExtraNestedDuplicateTrailingAndOversizedBodies',
    'realOverridePreservesSnapshotAcrossDraftFormatEditAndRejectsRetargeting'])
    assert(source.includes(required), required);
});
test('MySQL57 compatibility and exact physical mappings have prepared native JDBC positive and refusal controls', () => {
  const repo = sources.WikiPublicationRepository;
  for (const value of ['metadata.getDatabaseMinorVersion() == minor', 'patch >= (major == 5 ? 26 : 11)',
    '@@lower_case_table_names AS lctn', "caseMode in [0, 1]", 'BINARY TABLE_SCHEMA=?',
    "physical.containsKey(nativeName)", 'nativeName.toLowerCase(Locale.ROOT)', 'columns.setString(2, physical.PAGE)',
    'columns.setString(3, physical.SPACE)', 'qualified(schema, physical.PAGE)', 'qualified(schema, physical.SPACE)'])
    assert(repo.includes(value), value);
  const native = read('plm/backend/plm-core/src/test/groovy/cn/ibizlab/plm/wiki/publication/WikiPublicationBoundaryTest.groovy');
  for (const value of ["if (name == 'getDatabaseMajorVersion') return major", "if (name == 'getDatabaseMinorVersion') return minor",
    "if (name == 'getDatabaseProductVersion') return version", "version: '5.7.26'", "version: '5.7.41'",
    'mysql57StillRequiresEveryPrimaryVariableIdentitySchemaAndAuthorityProbe', 'nativePhysicalMappingSupportsLowercaseMode1AndExactMode0WithoutCaseCollisions',
    'superReadOnly: null', 'ambiguous: true', "engine: 'MyISAM'", 'duplicateColumn: true']) assert(native.includes(value), value);
});
test('raw settings and generic native localized ACCESSDENY preserve supported native adapters', () => {
  const settings = read('ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/SystemRuntimeSetting.java');
  assert(settings.includes('DataTypeUtils.getBooleanValue(objValue, bDefault)'));
  assert(settings.includes('public Object getParam(String strKey)'));
  const service = sources.WikiPublicationService;
  assert(service.includes('LocaleContextHolder.getLocale().getLanguage()'));
  assert(service.includes('new SysServiceAPIRuntimeException(this, denialMessage(), Errors.ACCESSDENY)'));
  const policy = read('ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/security/GlobalConfigAccessPolicy.java');
  assert(policy.includes('LocaleContextHolder.getLocale().getLanguage()'));
  const handler = read('ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/service/util/ResponseExceptionHandler.java');
  assert(handler.includes('out.put("message", sysServiceAPIRuntimeException.getMessage())'));
  assert(handler.includes('ResponseEntity.status(HttpStatus.FORBIDDEN)'));
  const native = read('plm/backend/plm-core/src/test/groovy/cn/ibizlab/plm/wiki/publication/WikiPublicationBoundaryTest.groovy');
  assert(native.includes('new SystemRuntimeSetting(null, [:])'));
  assert(native.includes('new ResponseExceptionHandler().getResponseEntity(error)'));
  assert(native.includes('new AcceptHeaderLocaleResolver().resolveLocale(request)'));
});
test('frozen native verdict rejects skipped aborted container failures missing extra and duplicate tests',
  { skip: !reviewFixtures && 'Explicit private verdict fixture is required' }, () => {
    const inventory = JSON.parse(fs.readFileSync(path.join(reviewFixtures, 'native-inventory.private.json')));
    const native = read(inventory.sourcePath);
    assert.equal(sha(native), inventory.sourceSha256);
    assert.deepEqual([...native.matchAll(/@Test\s+void\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)].map(match => match[1]).sort(), inventory.tests);
    const n = inventory.tests.length;
    const good = { testClass: inventory.testClass, inventorySourceSha256: inventory.sourceSha256, passed: true,
      counts: { testsFound: n, testsStarted: n, testsSucceeded: n, testsSkipped: 0, testsAborted: 0, testsFailed: 0,
        containersFound: 2, containersStarted: 2, containersSucceeded: 2, containersSkipped: 0, containersAborted: 0, containersFailed: 0 },
      discovered: [...inventory.tests], started: [...inventory.tests], succeeded: [...inventory.tests],
      skipped: [], aborted: [], failed: [] };
    assert.equal(assessNative(good, inventory).exitCode, 0);
    const mutations = [
      row => { row.counts.testsSkipped = n; row.counts.testsStarted = row.counts.testsSucceeded = 0; row.skipped = [...inventory.tests]; },
      row => { row.counts.testsAborted = 1; row.counts.testsSucceeded--; row.aborted = [inventory.tests[0]]; },
      row => { row.counts.testsFailed = 1; row.counts.testsSucceeded--; row.failed = [inventory.tests[0]]; },
      row => { row.counts.containersFailed = 1; row.counts.testsStarted = row.counts.testsSucceeded = 0; row.started = row.succeeded = []; },
      row => { row.counts.containersAborted = 1; },
      row => { row.counts.containersSkipped = 1; },
      row => { row.discovered.pop(); row.counts.testsFound--; },
      row => { row.discovered.push('extraUnexpectedTest'); row.counts.testsFound++; },
      row => { row.started.pop(); row.counts.testsStarted--; },
      row => { row.succeeded.pop(); row.counts.testsSucceeded--; },
      row => { row.succeeded[0] = row.succeeded[1]; },
      row => { row.inventorySourceSha256 = 'stale'; },
      row => { row.counts.containersSucceeded--; },
      row => { row.passed = false; },
    ];
    for (const mutate of mutations) {
      const invalid = structuredClone(good); mutate(invalid);
      assert.equal(assessNative(invalid, inventory).exitCode, 2);
    }
    assert.equal(assessNative(good, { ...inventory, tests: [] }).exitCode, 2);
    assert.equal(assessNative(good, { ...inventory, tests: [...inventory.tests, 'missingFrozenTest'] }).exitCode, 2);
    const launcher = fs.readFileSync(path.join(reviewFixtures, 'native-launcher.private.groovy'), 'utf8');
    for (const value of ['counts.testsFound == expected.size()', 'counts.testsStarted == expected.size()',
      'counts.testsSucceeded == expected.size()', 'counts.testsSkipped == 0', 'counts.testsAborted == 0',
      'counts.testsFailed == 0', 'counts.containersFailed == 0', 'counts.containersAborted == 0',
      'exact(discovered)', 'exact(methods.started)', 'exact(methods.succeeded)', 'System.exit(passed ? 0 : 2)'])
      assert(launcher.includes(value), value);
  });
test('framework source places Update hooks before adapter write and Save recursively selects native Create or Update', () => {
  const runtime = read('ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/dataentity/DataEntityRuntimeBase.java');
  const central = read('ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/dataentity/DataEntityRuntime.java');
  const start = runtime.indexOf('protected Object onExecuteAction(String strActionName');
  const section = runtime.slice(start, runtime.indexOf('protected Object onExecuteActionReal(', start));
  const before = section.indexOf('this.executeActionLogics(args, null, iPSDEAction, DEActionLogicAttachModes.BEFORE');
  const real = section.indexOf('objRet = onExecuteActionReal(');
  assert(before >= 0 && before < real);
  const save = central.slice(central.indexOf('public Object executeAction(String strActionName, IPSDEAction iPSDEAction, Object[] args, boolean'));
  assert(save.includes('this.getSystemPersistentAdapter() != null'));
  assert(save.includes('DEActionModes.SAVE.equals(iPSDEAction.getActionMode())'));
  assert(save.includes('return executeAction(DEActions.CREATE, null, new Object[] { iEntityDTO, bGet })'));
  assert(save.includes('return executeAction(DEActions.UPDATE, null, new Object[] { iEntityDTO, bGet })'));
  // This is code ordering, not native persistence or atomic rollback evidence.
});
test('ordinary native DTO admits additional fields and copying preserves them, requiring a closed public DTO', () => {
  const runtime = read('ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/dataentity/service/DEMethodDTORuntime.java');
  const dto = read('ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/util/EntityDTO.java');
  assert(/public boolean isEnableAny\(\)\s*\{\s*return true;/.test(runtime));
  assert(dto.includes('bEnableAny = this.getDEMethodDTORuntime().isEnableAny()'));
  assert(dto.includes('iEntity.set(entry.getKey(), entry.getValue())'));
  assert(dto.includes('@JsonAnyGetter\n\tpublic Map<String, Object> getAny()'));
  const native = read('plm/backend/plm-core/src/test/groovy/cn/ibizlab/plm/wiki/publication/WikiPublicationBoundaryTest.groovy');
  assert(native.includes('EntityDTO draft = dynamicRow('));
  assert(native.includes('dto.setDEMethodDTORuntime(runtime)'));
});
test('current sharing lifecycle model paths reach hooked Update without inferring reset-password persistence', () => {
  const prefix = 'plm/model/PSMODULES/Wiki/PSDATAENTITIES/';
  for (const entity of ['article_page', 'shared_space']) {
    for (const logic of ['shared_setting', 'closed_shared']) {
      const nodes = json(`${prefix}${entity}/PSDELOGICS/${logic}.json`).getPSDELogicNodes;
      assert(nodes.some(node => node.logicNodeType === 'DEACTION'
        && node.getDstPSDEAction?.path === `PSMODULES/Wiki/PSDATAENTITIES/${entity}/PSDEACTIONS/Update.json`));
    }
    const reset = json(`${prefix}${entity}/PSDELOGICS/reset_shared_pwd.json`).getPSDELogicNodes;
    assert(!reset.some(node => /SQL|DEACTION/.test(node.logicNodeType)), 'Reset redacts the Get response; it is not a persisted password rotation');
  }
  assert(json(`${prefix}space/PSDELOGICS/open_shared.json`).getPSDELogicNodes.some(node =>
    node.getDstPSDEAction?.path === 'PSMODULES/Wiki/PSDATAENTITIES/shared_space/PSDEACTIONS/Update.json'));
});
test('private service/field/action/publication candidate agrees with standalone leaves and preserves live bytes',
  { skip: !overlayRoot && 'Private overlay evidence is required for candidate checks' }, () => {
    const api = overlay('plm/model/PSSYSSERVICEAPIS/WikiPublication.json');
    assert.equal(api.aPILevel, 3); assert.equal(api.codeName, '_wiki_public');
    assert.deepEqual(api.getPSDEServiceAPIs, []); assert.deepEqual(api.getPSDEServiceAPIRSs, []);
    assert.equal(api.ignoreAuthPatterns.length, 4); assert(api.ignoreAuthPatterns.every(value => !value.includes('**')));
    const system = overlay('plm/model/PSSYSTEM.json'), currentSystem = json('plm/model/PSSYSTEM.json');
    for (const key of ['getAllPSSysServiceAPIs', 'getAllPSSysSFPlugins']) {
      assert.equal(system[key].length, currentSystem[key].length + 1);
      system[key].pop();
    }
    assert.deepEqual(system, currentSystem);
    const scheme = overlay('plm/model/PSSYSDBSCHEMES/DEFAULT.json');
    for (const table of scheme.getAllPSSysDBTables) {
      if (!['PAGE', 'SPACE'].includes(table.name)) continue;
      table.getAllPSSysDBColumns = table.getAllPSSysDBColumns
        .filter(row => !['SHARE_REVISION', 'PUBLISH_FORMAT_TYPE'].includes(row.name));
    }
    assert.deepEqual(scheme, json('plm/model/PSSYSDBSCHEMES/DEFAULT.json'));
    for (const entity of ['article_page', 'shared_space', 'space']) {
      const base = `plm/model/PSMODULES/Wiki/PSDATAENTITIES/${entity}`;
      const candidate = overlay(base + '.json'), current = json(base + '.json');
      for (const action of ['Create', 'Update']) {
        const leaf = overlay(`${base}/PSDEACTIONS/${action}.json`);
        assert.deepEqual(candidate.getAllPSDEActions.find(row => row.name === action), leaf);
        const name = action === 'Create' ? 'strip_share_revision' : 'bump_share_revision';
        assert(leaf.getBeforePSDEActionLogics.some(row => row.getPSDELogic?.path.endsWith(`/${name}.json`)));
        assert.equal(leaf.getBeforePSDEActionLogics.findIndex(row => row.codeName === `WikiRevision${action}`),
          entity === 'article_page' && action === 'Update' ? 1 : 0);
        const logic = overlay(`${base}/PSDELOGICS/${name}.json`);
        assert.deepEqual(candidate.getAllPSDELogics.find(row => row.codeName === name), logic);
        const code = logic.getPSDELogicNodes.find(row => row.codeName === 'Revision').code;
        assert(code.includes("input.reset('share_revision')"));
        assert.equal(code.includes('randomUUID'), action === 'Update');
        const unchangedAction = structuredClone(leaf);
        unchangedAction.getBeforePSDEActionLogics = unchangedAction.getBeforePSDEActionLogics
          .filter(row => row.codeName !== `WikiRevision${action}`);
        const originalAction = json(`${base}/PSDEACTIONS/${action}.json`);
        if (!Object.hasOwn(originalAction, 'getBeforePSDEActionLogics'))
          delete unchangedAction.getBeforePSDEActionLogics;
        assert.deepEqual(unchangedAction, originalAction, 'All original action permissions/logic must remain exact');
      }
      const before = structuredClone(candidate);
      before.getAllPSDEFields = before.getAllPSDEFields.filter(row => !['share_revision', 'publish_format_type'].includes(row.codeName));
      before.getAllPSDEDBTables[0].getAllPSDEFields = before.getAllPSDEDBTables[0].getAllPSDEFields
        .filter(row => !['share_revision', 'publish_format_type'].includes(row.codeName));
      before.getAllPSDELogics = before.getAllPSDELogics
        .filter(row => !['bump_share_revision', 'strip_share_revision'].includes(row.codeName));
      for (const action of ['Create', 'Update']) {
        const row = before.getAllPSDEActions.find(row => row.name === action);
        row.getBeforePSDEActionLogics = row.getBeforePSDEActionLogics
          .filter(row => row.codeName !== `WikiRevision${action}`);
        if (!Object.hasOwn(current.getAllPSDEActions.find(row => row.name === action), 'getBeforePSDEActionLogics'))
          delete row.getBeforePSDEActionLogics;
      }
      if (entity === 'article_page') {
        const publish = before.getAllPSDELogics.find(row => row.codeName === 'publish_page');
        const prepare = publish.getPSDELogicNodes.find(row => row.codeName === 'PREPAREPARAM1');
        prepare.getPSDELogicNodeParams = prepare.getPSDELogicNodeParams
          .filter(row => row.dstFieldName !== 'PUBLISH_FORMAT_TYPE');
      }
      assert.deepEqual(before, current, 'Unrelated model/deletion values must remain unchanged');
    }
    const page = overlay('plm/model/PSMODULES/Wiki/PSDATAENTITIES/article_page.json');
    assert.deepEqual(page.getAllPSDELogics.find(row => row.codeName === 'publish_page'),
      overlay('plm/model/PSMODULES/Wiki/PSDATAENTITIES/article_page/PSDELOGICS/publish_page.json'));
  });
after(() => {
  assert.equal(Module._resolveFilename, saved.resolver);
  assert.deepEqual(Object.getOwnPropertyNames(globalThis), saved.globals);
  assert.equal(fs.readFileSync, saved.read); assert.equal(childProcess.spawn, saved.spawn);
  assert.equal(childProcess.spawnSync, saved.spawnSync);
  assert.equal(fs.readFileSync(children, 'utf8').trim(), '');
  const stat = fs.readFileSync('/proc/self/stat', 'utf8'), status = fs.readFileSync('/proc/self/status', 'utf8');
  const image = { pid: process.pid, startTicks: stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19],
    exe: fs.readlinkSync('/proc/self/exe'), argv: process.execArgv,
    rssKiB: Number(status.match(/^VmRSS:\s+(\d+)/m)[1]), hwmKiB: Number(status.match(/^VmHWM:\s+(\d+)/m)[1]) };
  assert(image.hwmKiB < 448 * 1024);
  const result = { observedAtUtc: new Date().toISOString(), image, noChildren: true, hooksRestored: true,
    nativeCompilerSerializerSqlRouteTestsExecuted: false, sourceContractsOnly: true,
    sources: Object.fromEntries(Object.entries(sources).map(([key, value]) => [key, sha(value)])) };
  if (process.env.WIKI_PUBLICATION_EVIDENCE)
    fs.writeFileSync(process.env.WIKI_PUBLICATION_EVIDENCE, JSON.stringify(result, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify(result));
});
