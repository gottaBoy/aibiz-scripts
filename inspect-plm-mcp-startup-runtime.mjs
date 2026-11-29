#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = path.join(workspace, '.artifacts');
const candidateRoot = path.join(artifacts, 'plm-no-install-data-provider-20261129-r2');
const candidateReportSha = '31b0e495ecd283c4ee745414f944d90f99618cd6d4eec812823a10ba8b140931';
const candidateManifestSha = '843b2f703335c5e1a3007389b24fa52b4aa2fc4b29f9a8767b602129bd7f5b3d';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const encode = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
const fileHash = filename => hash(fs.readFileSync(filename));
const entityPath = 'PSMODULES/ai/PSDATAENTITIES/ai_tool.json';
const sourcePaths = [
  'scripts/inspect-plm-mcp-startup-runtime.mjs', 'scripts/tests/plm-mcp-startup-runtime.test.mjs',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/sysutil/SysUtilRuntimeBase.java',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/dataentity/DataEntityRuntime.java',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/dataentity/DataEntityRuntimeBase.java',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/SystemUtilRuntimeBase.java',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/util/SearchContextDTO.java',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/util/SearchFieldCond.java',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/SystemRuntime.java',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/database/SysDBSchemeRuntimeBase.java',
  'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/database/SysDBSchemeRuntimeBase.java',
  'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/ServiceSystemRuntime.java',
  'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/ServiceHubBase.java',
  'ibiz-service-hub/libs/ibiz-plugin-autoconfigure/src/main/java/net/ibizsys/central/cloud/core/spring/configuration/ServiceHubProperties.java',
  'ibiz-service-hub/libs/ibiz-plugin-ai/src/main/java/net/ibizsys/central/plugin/ai/sysutil/SysMcpServerUtilRuntimeBase.java',
  'ibiz-service-hub/libs/ibiz-plugin-ai/src/main/java/net/ibizsys/central/plugin/ai/sysutil/SysMcpServerUtilRuntime.java',
];

export function mcpModelAuthority(system, entity, scheme) {
  const utilities = system.getAllPSSysUtils.filter(row => row.codeName === 'SysMcpServerUtil');
  assert.equal(utilities.length, 1);
  const plugins = system.getAllPSSysSFPlugins.filter(row =>
    row.dynaModelFilePath === utilities[0].getPSSysSFPlugin.path);
  assert.equal(plugins.length, 1);
  const plugin = plugins[0];
  assert.equal(plugin.rTObjectName, 'cn.ibizlab.plm.user.plugin.groovy.sysutil.PlmSysMcpServerUtilRuntime');
  assert.equal(hash(plugin.templCode), '17430b5e3a3c2a48bb464fa6060df4e13ffb4b635735a62de7260e66c57e42ed');
  assert.equal(entity.name, 'AI_TOOL');
  assert.equal(entity.tableName, 'AI_TOOL');
  assert.equal(entity.storageMode, 1);
  assert.equal(entity.saaSMode, 0);
  assert.equal(entity.dSLink, 'DEFAULT');
  assert.equal(entity.getPSSysDBScheme.path, 'PSSYSDBSCHEMES/DEFAULT.json');
  assert.equal(entity.getKeyPSDEField.name, 'ID');
  assert.equal(entity.getAllPSDEMaps?.length ?? 0, 0);
  assert.equal(scheme.dSLink, 'DEFAULT');
  assert.equal(scheme.dBInstTag, undefined, 'A model database instance tag needs explicit binding support');
  assert.equal(scheme.saaSDCIdColumnName, undefined);
  assert.equal(scheme.saaSDataIdColumnName, undefined);
  const fields = entity.getAllPSDEFields.map(row => row.name);
  assert.equal(new Set(fields).size, fields.length);
  assert.ok(fields.includes('ID') && fields.includes('TOOL_TAG') && fields.includes('ACTIVE'));
  const relations = entity.getMajorPSDERs.map(row => ({ entity: row.getMinorPSDataEntity.path,
    field: row.pickupDEFName, removeActionType: row.removeActionType }));
  assert.deepEqual(relations, [{ entity: 'PSMODULES/ai/PSDATAENTITIES/ai_agent_tool_rel.json',
    field: 'AI_TOOL_ID', removeActionType: -1 }]);
  return { entity: entityPath, storageMode: 'SQL', table: entity.tableName, datasourceLink: entity.dSLink,
    primaryKey: 'ID', selectionKey: 'TOOL_TAG', modelSaaSMode: 0, tenantColumn: null,
    backendEntityMapping: false, pluginClass: plugin.rTObjectName, pluginSource: plugin.templCode,
    pluginSourceSha256: hash(plugin.templCode), columns: fields, modeledReferences: relations };
}

const identifier = value => {
  assert.match(value, /^[A-Za-z0-9_]+$/, 'Unreviewed SQL identifier');
  return `\`${value}\``;
};
const literal = value => {
  assert.equal(typeof value, 'string');
  assert.ok(value.length > 0 && value.length <= 200);
  return `CONVERT(0x${Buffer.from(value).toString('hex')} USING utf8mb4)`;
};

export function mcpMetadataSQL(schema, table = 'AI_TOOL') {
  const value = literal(schema);
  identifier(table);
  const name = literal(table.toUpperCase());
  return `START TRANSACTION READ ONLY;
SELECT JSON_OBJECT('kind','table','schema',TABLE_SCHEMA,'table',TABLE_NAME,'engine',ENGINE,'collation',TABLE_COLLATION)
FROM information_schema.TABLES WHERE TABLE_SCHEMA=${value} AND UPPER(TABLE_NAME)=${name} AND TABLE_TYPE='BASE TABLE';
SELECT JSON_OBJECT('kind','column','schema',TABLE_SCHEMA,'table',TABLE_NAME,'column',COLUMN_NAME,'type',COLUMN_TYPE,
'ordinal',ORDINAL_POSITION,'nullable',IS_NULLABLE,'default',COLUMN_DEFAULT,'extra',EXTRA,'collation',COLLATION_NAME)
FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=${value} AND UPPER(TABLE_NAME)=${name} ORDER BY ORDINAL_POSITION;
SELECT JSON_OBJECT('kind','index','schema',TABLE_SCHEMA,'table',TABLE_NAME,'index',INDEX_NAME,'column',COLUMN_NAME,
'position',SEQ_IN_INDEX,'nonUnique',NON_UNIQUE)
FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=${value} AND UPPER(TABLE_NAME)=${name} ORDER BY INDEX_NAME,SEQ_IN_INDEX;
SELECT JSON_OBJECT('kind','foreign-key','schema',TABLE_SCHEMA,'table',TABLE_NAME,'column',COLUMN_NAME,
'constraint',CONSTRAINT_NAME,'targetSchema',REFERENCED_TABLE_SCHEMA,'targetTable',REFERENCED_TABLE_NAME,
'targetColumn',REFERENCED_COLUMN_NAME)
FROM information_schema.KEY_COLUMN_USAGE WHERE REFERENCED_TABLE_SCHEMA=${value} AND UPPER(REFERENCED_TABLE_NAME)=${name}
ORDER BY TABLE_SCHEMA,TABLE_NAME,CONSTRAINT_NAME,ORDINAL_POSITION;
SELECT JSON_OBJECT('kind','trigger','schema',TRIGGER_SCHEMA,'table',EVENT_OBJECT_TABLE,'name',TRIGGER_NAME,
'event',EVENT_MANIPULATION,'timing',ACTION_TIMING,'body',ACTION_STATEMENT)
FROM information_schema.TRIGGERS WHERE EVENT_OBJECT_SCHEMA=${value} AND UPPER(EVENT_OBJECT_TABLE)=${name} ORDER BY TRIGGER_NAME;
COMMIT;
`;
}

export function validateMcpMetadata(rows, authority, schema) {
  const tables = rows.filter(row => row.kind === 'table');
  assert.equal(tables.length, 1);
  assert.equal(tables[0].schema, schema);
  assert.equal(tables[0].table.toUpperCase(), authority.table);
  assert.equal(tables[0].engine, 'InnoDB', 'Consistent transactional recovery requires review of the actual engine');
  const columns = rows.filter(row => row.kind === 'column');
  assert.deepEqual(columns.map(row => row.column.toUpperCase()).sort(), [...authority.columns].sort());
  const indexes = rows.filter(row => row.kind === 'index');
  assert.deepEqual(indexes.filter(row => row.index === 'PRIMARY').map(row => row.column.toUpperCase()), ['ID']);
  for (const row of [...tables, ...columns, ...indexes]) {
    assert.equal(row.schema, schema);
    assert.equal(row.table, tables[0].table);
  }
  assert.equal(rows.filter(row => !['table', 'column', 'index', 'foreign-key', 'trigger'].includes(row.kind)).length, 0);
  return { schema, table: tables[0].table, columns, indexes,
    foreignKeys: rows.filter(row => row.kind === 'foreign-key'), triggers: rows.filter(row => row.kind === 'trigger'),
    tagUnique: indexes.some(row => row.column.toUpperCase() === 'TOOL_TAG' && row.nonUnique === 0 &&
      indexes.filter(part => part.index === row.index).length === 1) };
}

function completeRowsSQL(metadata, predicate) {
  const columns = metadata.columns.map(row => row.column);
  const values = columns.flatMap(column => [literal(column), identifier(column)]).join(',');
  const bytes = columns.flatMap(column => [literal(column), `HEX(CAST(${identifier(column)} AS BINARY))`]).join(',');
  return `START TRANSACTION READ ONLY;
SELECT JSON_OBJECT('kind','row','values',JSON_OBJECT(${values}),'hex',JSON_OBJECT(${bytes}))
FROM ${identifier(metadata.schema)}.${identifier(metadata.table)}
WHERE ${predicate} ORDER BY ${identifier('ID')};
COMMIT;
`;
}

export function mcpRowsSQL(metadata, tag) {
  return completeRowsSQL(metadata, `${identifier('TOOL_TAG')}=${literal(tag)}`);
}

export function mcpRelatedRowsSQL(metadata, primaryKeys) {
  assert.ok(Array.isArray(primaryKeys));
  assert.equal(new Set(primaryKeys).size, primaryKeys.length);
  return completeRowsSQL(metadata, primaryKeys.length
    ? `${identifier('AI_TOOL_ID')} IN (${primaryKeys.map(literal).join(',')})` : '1=0');
}

export function validateMcpBackupPlan({ metadata, rows, binding, authority }) {
  assert.equal(binding.mainSystemId, null, 'A configured main system needs its own resolved datasource binding');
  assert.equal(binding.systemId, binding.tag);
  assert.equal(binding.saasDCColumn, null);
  assert.equal(binding.saasDataColumn, null);
  assert.equal(authority.modelSaaSMode, 0);
  assert.equal(metadata.schema, binding.schema);
  assert.equal(metadata.table.toUpperCase(), authority.table);
  assert.ok(rows.length <= 1, 'Duplicate TOOL_TAG rows make native limit-one selection nondeterministic');
  const keys = new Set();
  for (const row of rows) {
    assert.equal(row.kind, 'row');
    assert.equal(row.values.TOOL_TAG, binding.tag);
    assert.equal(typeof row.values.ID, 'string');
    assert.ok(row.values.ID && !keys.has(row.values.ID));
    keys.add(row.values.ID);
    assert.deepEqual(Object.keys(row.values).sort(), metadata.columns.map(column => column.column).sort());
    assert.deepEqual(Object.keys(row.hex).sort(), Object.keys(row.values).sort());
    for (const value of Object.values(row.hex)) assert.ok(value === null || /^(?:[A-F0-9]{2})*$/.test(value));
    for (const key of ['ID','TOOL_TAG']) {
      assert.equal(row.hex[key], Buffer.from(row.values[key]).toString('hex').toUpperCase());
    }
  }
  return { contract: 'exact-mcp-row-backup-and-conditional-recovery-v1',
    datasource: binding.datasourceTag, schema: metadata.schema, table: metadata.table,
    tag: binding.tag, primaryKeys: [...keys], columns: metadata.columns.map(row => row.column),
    baselineRowCount: rows.length, fullRowsSha256: hash(encode(rows)),
    schemaMetadataSha256: hash(encode(metadata)),
    tagUniqueConstraint: metadata.tagUnique, foreignKeyCount: metadata.foreignKeys.length,
    triggerCount: metadata.triggers.length, baselineAbsent: rows.length === 0,
    recovery: rows.length ? 'Restore the complete original row by captured ID only after exact expected-after comparison'
      : 'Remove only the captured newly-created ID after exact tag/full-row comparison and reference checks',
    neverDeleteByTag: true, preserveUnrelatedRows: true, realDatabaseRecoveryExecuted: false,
    permissionRequired: true, cloneRestoreAndRealHookRehearsalStillRequired: true };
}

export function validateControlledRecovery({ before, after, current, createdKey }) {
  assert.ok(Array.isArray(before) && Array.isArray(after) && Array.isArray(current));
  assert.deepEqual(current, after, 'Concurrent or unrelated changes block recovery');
  assert.ok(before.length <= 1 && after.length <= 1);
  for (const row of [...before, ...after]) {
    assert.equal(typeof row.id, 'string');
    assert.ok(row.id);
    assert.equal(typeof row.tool_tag, 'string');
    assert.ok(row.tool_tag);
  }
  if (before.length === 0) {
    assert.equal(after.length, 1);
    assert.equal(after[0].id, createdKey);
    assert.ok(createdKey);
    return { operation: 'remove', id: createdKey };
  }
  assert.equal(after.length, 1);
  assert.equal(before[0].id, after[0].id);
  assert.equal(before[0].tool_tag, after[0].tool_tag);
  return { operation: 'restore', id: before[0].id, values: structuredClone(before[0]) };
}

export function validateNativeMcpMatrix(observed) {
  assert.equal(observed.status, 'PASS-NATIVE-MCP-STARTUP-AND-CONTROLLED-RECOVERY');
  assert.equal(observed.controlledPersistenceBoundary, true);
  assert.equal(observed.actualDatabaseRehearsal, false);
  assert.equal(observed.capabilityDisabled, false);
  assert.deepEqual(observed.modes.map(mode => mode.mode), ['old-default','candidate-false']);
  assert.deepEqual(observed.modes.map(mode => mode.declaredInstallData), [null,'FALSE']);
  assert.deepEqual(observed.modes[0].cases, observed.modes[1].cases);
  const expected = {
    absent: [['select','create'], [], ['select'], ['select'], []],
    active: [['select'], [], ['select'], ['select'], []],
    inactive: [['select','update'], [], ['select'], ['select'], []],
    'null-active': [['select','update'], [], ['select'], ['select'], []],
    'nonzero-active': [['select'], [], ['select'], ['select'], []],
    'owned-main': [['select'], [], ['select'], ['select','update'], []],
    duplicate: [['select'], [], ['select'], ['select'], []],
    'select-failure': [['select'], ['select','create']],
    'create-before': [['select','create'], ['select','create']],
    'create-after': [['select','create'], ['select']],
    'update-before': [['select','update'], ['select','update']],
    'update-after': [['select','update'], ['select']],
    'uninstall-update-before': [['select'], ['select','update']],
    'uninstall-update-after': [['select'], ['select','update']],
  };
  const cases = observed.modes[0].cases;
  assert.deepEqual(cases.map(row => row.scenario).sort(), [...Object.keys(expected),
    'controlled-created-row-compensation', 'controlled-existing-row-compensation',
    'controlled-remove-before', 'controlled-remove-after'].sort());
  const createdPayload = { tool_tag: 'owned-mcp-deployment', name: '', tool_type: 'mcp',
    api_url: 'http://owned.invalid/owned-mcp/mcp', active: 1, api_auth_type: 'bearer_token',
    bearer_token: '850a87fd4ec6b835fb5efd58f6f6500b' };
  for (const [name, pattern] of Object.entries(expected)) {
    const row = cases.find(item => item.scenario === name);
    assert.deepEqual(row.events.map(event => event.trace.map(call => call.op)
      .filter(op => ['select','create','update','remove'].includes(op))), pattern, `Unexpected native trace: ${name}`);
    for (const event of row.events) {
      for (const call of event.trace.filter(call => call.op === 'select')) {
        assert.equal(call.field, 'tool_tag');
        assert.equal(call.value, 'owned-mcp-deployment');
        assert.equal(call.parameter, 'n_tool_tag_eq');
        assert.equal(call.limit, 1);
        assert.equal(call.user, event.action === 'install' ? 'SYSTEM' : 'owned-prior-user');
      }
      for (const call of event.trace.filter(call => ['create', 'update'].includes(call.op))) {
        assert.equal(call.user, event.action === 'install' ? 'SYSTEM' : 'owned-prior-user');
        assert.equal(call.systemMode, call.op === 'update');
        assert.deepEqual(call.input, call.op === 'create' ? createdPayload :
          { ...event.before[0], active: event.action === 'install' ? 1 : 0 });
      }
      if (!event.error && !name.startsWith('uninstall-update')) {
        assert.equal(event.installed, event.action === 'install');
      }
    }
    if (['select-failure','create-before','create-after','update-before','update-after'].includes(name)) {
      assert.match(row.events[0].error, /owned .+ failure/);
      assert.equal(row.events[0].installed, false);
      assert.equal(row.events[1].error, null);
      assert.equal(row.events[1].installed, true);
      if (name.endsWith('-after')) assert.notDeepEqual(row.events[0].before, row.events[0].after);
      else assert.deepEqual(row.events[0].before, row.events[0].after);
    }
    if (name.startsWith('uninstall-update')) {
      const event = row.events[1];
      assert.equal(event.error, null, 'Native uninstall catches and logs the persistence exception');
      assert.equal(event.installed, true);
      assert.ok(event.logs.length > 0);
      assert.deepEqual(event.after, name.endsWith('-before') ? event.before :
        [{ ...event.before[0], active: 0 }]);
    }
  }
  for (const name of ['controlled-created-row-compensation','controlled-remove-before','controlled-remove-after']) {
    const row = cases.find(item => item.scenario === name);
    assert.deepEqual(row.trace.map(call => call.op).filter(op => ['create','update','remove'].includes(op)),
      ['create','remove']);
    assert.deepEqual(row.trace.find(call => call.op === 'remove').input, ['owned-created-primary-key']);
    assert.equal(row.trace.find(call => call.op === 'remove').systemMode, true);
    assert.deepEqual(row.expectedAfter, [{ ...createdPayload, id: 'owned-created-primary-key' }]);
    assert.deepEqual(row.after, name === 'controlled-remove-before' ? row.expectedAfter : []);
  }
  const restored = cases.find(item => item.scenario === 'controlled-existing-row-compensation');
  assert.deepEqual(restored.trace.map(call => call.op).filter(op => ['create','update','remove'].includes(op)),
    ['update','update']);
  assert.deepEqual(restored.after, restored.before);
  return { configurations: observed.modes.length, casesPerConfiguration: cases.length,
    exactPersistenceTraces: true, realDatabaseRehearsal: false };
}

export const configurationProbe = String.raw`
import groovy.json.JsonSlurper
import groovy.json.JsonOutput
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean
import org.springframework.core.io.FileSystemResource
import org.springframework.core.env.StandardEnvironment
import org.springframework.core.env.PropertiesPropertySource
import org.springframework.core.env.SystemEnvironmentPropertySource
import org.springframework.boot.context.properties.bind.Binder
import org.springframework.boot.context.properties.bind.Bindable
import net.ibizsys.central.cloud.core.spring.configuration.ServiceHubProperties
import com.baomidou.dynamic.datasource.spring.boot.autoconfigure.DynamicDataSourceProperties
import net.ibizsys.central.SystemRuntimeSetting
def input = new JsonSlurper().parse(new File(args[0]))
def env = new StandardEnvironment()
env.propertySources.remove('systemProperties')
env.propertySources.remove('systemEnvironment')
input.files.each { filename ->
  def yaml = new YamlPropertiesFactoryBean()
  yaml.setResources(new FileSystemResource(filename))
  env.propertySources.addFirst(new PropertiesPropertySource(filename, yaml.getObject()))
}
env.propertySources.addFirst(new SystemEnvironmentPropertySource('systemEnvironment', input.environment))
def binder = Binder.get(env)
def properties = binder.bind('ibiz', Bindable.of(ServiceHubProperties)).get()
def dynamic = binder.bind('spring.datasource.dynamic', Bindable.of(DynamicDataSourceProperties)).get()
def field = ServiceHubProperties.getDeclaredField('dataSourceProperties')
field.setAccessible(true)
field.set(properties, dynamic)
def id = env.getProperty('system.name')
assert id == 'ibizservicerunner'
def deploy = properties.getParsedDeploySystems().get(id)
def hub = properties.getParsedServiceHub()
assert hub.get('localmode').toString() == 'true'
def settings = [:]
settings.putAll(hub.get('systemsettings'))
settings.putAll(deploy.getSettings())
def runtime = new SystemRuntimeSetting(null, settings)
def datasourceTag = runtime.getParam('sysdbscheme.default.datasourcetag', null)
if (!datasourceTag) {
  def fallback = runtime.getParam('defaultdbinsttag', 'DEFAULT')
  datasourceTag = runtime.getParam('sysdbscheme.default.datasource', fallback)
}
def datasource = hub.get('datasources').get(datasourceTag)
assert datasource != null
def url = datasource.get('url') ?: datasource.get('jdbcurl') ?: datasource.get('jdbc-url')
assert url instanceof String && url.startsWith('jdbc:mysql://')
def uri = new URI(url.substring('jdbc:'.length()))
def schema = uri.path.substring(1)
assert schema ==~ /[A-Za-z0-9_]+/
println JsonOutput.toJson([systemId:id, tag:id, mainSystemId:runtime.getParam('mainsystemid', null),
  datasourceTag:datasourceTag, jdbcUrl:url, host:uri.host, port:uri.port < 0 ? 3306 : uri.port,
  schema:schema, saasDCColumn:runtime.getParam('sysdbscheme.default.saasdccolumn', null),
  saasDataColumn:runtime.getParam('sysdbscheme.default.saasidcolumn', null),
  localMode:true, settings:settings, declaredInstallData:deploy.getInstallData(),
  parsedWithRealSpringBinder:true, liveSystemObjectInvoked:false])
`;

export const nativeProbe = String.raw`
import groovy.json.JsonOutput
import java.lang.reflect.Proxy
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import net.ibizsys.central.ISystemPersistentAdapter
import net.ibizsys.central.ISystemRuntime
import net.ibizsys.central.cloud.core.ServiceSystemRuntime
import net.ibizsys.central.cloud.core.IServiceSystemRuntime
import net.ibizsys.central.cloud.core.util.domain.V2DeploySystem
import net.ibizsys.central.cloud.core.util.domain.V2SystemMerge
import net.ibizsys.central.dataentity.DataEntityRuntime
import net.ibizsys.central.dataentity.IDataEntityRuntime
import net.ibizsys.central.util.EntityDTO
import net.ibizsys.central.util.IEntityDTO
import net.ibizsys.central.util.ISearchContextDTO
import net.ibizsys.central.util.SearchContextDTO
import net.ibizsys.model.PSModelServiceImpl
import net.ibizsys.model.dataentity.IPSDataEntity
import net.ibizsys.model.dataentity.action.IPSDEAction
import net.ibizsys.model.dataentity.defield.IPSDEField
import net.ibizsys.runtime.util.IAction
import net.ibizsys.runtime.util.ActionSessionManager
import net.ibizsys.runtime.security.IUserContext
import net.ibizsys.runtime.security.UserContext
import net.ibizsys.central.security.UserContextRuntime
import net.ibizsys.runtime.IDynaInstRuntime
import cn.ibizlab.plm.user.plugin.groovy.sysutil.PlmSysMcpServerUtilRuntime

class ControlledSystem extends ServiceSystemRuntime {
  IDataEntityRuntime entity
  IServiceSystemRuntime main
  String deployment = 'owned-mcp-deployment'
  List logs = []
  String getDeploySystemId() { deployment }
  String getName() { 'owned-mcp-system' }
  String getId() { deployment }
  IDataEntityRuntime getDataEntityRuntime(String name) { assert name == 'AI_TOOL'; entity }
  IServiceSystemRuntime getMainSystemRuntime(boolean tryMode) { main }
  V2DeploySystem getV2DeploySystem() { null }
  V2SystemMerge getV2SystemMerge() { null }
  void log(int level, String category, String message, Object data) { logs.add([level:level, message:message]) }
}
class ControlledEntity extends DataEntityRuntime {
  IPSDataEntity model
  ControlledSystem owner
  List<Map> rows = []
  List trace = []
  String failure
  int depth = 0
  ISystemPersistentAdapter adapter
  protected void prepare() {}
  String getName() { model.name }
  String getId() { model.id }
  protected IPSDataEntity internalGetPSDataEntity() { model }
  int getStorageMode() { model.storageMode }
  List<IPSDEField> getPSDEFields(boolean extension) { model.getAllPSDEFields() }
  IPSDEField getKeyPSDEField() { model.getAllPSDEFields().find { it.isKeyDEField() } }
  ISystemRuntime getSystemRuntime() { owner }
  IUserContext getUserContext() { UserContext.getCurrent() }
  IEntityDTO createEntity() { new EntityDTO() }
  ISearchContextDTO createSearchContext() { new SearchContextDTO() }
  ISystemPersistentAdapter getSystemPersistentAdapter() { adapter }
  protected void pushDataSource() { depth++ }
  protected void pollDataSource() { depth--; assert depth >= 0 }
  protected void syncEntityAfterProceed(int event, Object input, Object result, String action,
    IPSDEAction actionModel, IPSDataEntity entityModel, IDynaInstRuntime dynamic, Object data) {
    trace.add([op:'sync-boundary', action:action])
  }
  protected Object onExecute(IAction action, Object[] values, String lock, String session, long time,
    TimeUnit unit, int propagation) {
    trace.add([op:'transaction-boundary', user:UserContext.getCurrent()?.getUserid()])
    action.execute(values)
  }
  Object executeAction(String name, IPSDEAction action, Object[] values) {
    def modelAction = model.getAllPSDEActions().find { it.name.equalsIgnoreCase(name) }
    assert modelAction != null
    boolean opened = ActionSessionManager.getCurrentSession() == null
    if (opened) ActionSessionManager.openSession()
    try { return super.doExecuteActionReal(name, modelAction, values, null) }
    finally { if (opened) ActionSessionManager.closeSession(true) }
  }
  List<IEntityDTO> rawSelect(ISearchContextDTO context) {
    def conditions = context.getSearchConds()
    assert conditions.size() == 1
    def condition = conditions[0]
    assert condition.getFieldName().equalsIgnoreCase('tool_tag')
    assert condition.getCondOp() == 'EQ'
    assert condition.isParamMode()
    def tag = context.get(condition.getValue().toString())
    assert tag == 'owned-mcp-deployment'
    trace.add([op:'select', field:'tool_tag', value:tag, parameter:condition.getValue(),
      limit:context.getPageable().pageSize,
      user:UserContext.getCurrent()?.getUserid()])
    assert context.getPageable().pageSize == 1
    if (failure == 'select') throw new IllegalStateException('owned select failure')
    rows.findAll { it.tool_tag == tag }.take(1).collect { row ->
      def dto = new EntityDTO()
      dto.putAll(new LinkedHashMap(row))
      dto
    }
  }
  void prepareAdapter() {
    adapter = Proxy.newProxyInstance(ISystemPersistentAdapter.classLoader,
      [ISystemPersistentAdapter] as Class[], { proxy, method, values ->
      def op = method.name
      assert op in ['create','update','remove'] : op
      def input = op == 'remove' ? values[2] : values[2].any()
      def snapshot = input instanceof Map ? new LinkedHashMap(input) : input
      trace.add([op:op, input:snapshot, systemMode:op == 'remove' ? values[3] : values[6],
        user:UserContext.getCurrent()?.getUserid()])
      if (failure == op + '-before') throw new IllegalStateException('owned ' + op + ' before failure')
      if (op == 'create') {
        def row = new LinkedHashMap(input)
        assert !row.id
        row.id = 'owned-created-primary-key'
        rows.add(row)
        values[2].set('id', row.id)
      } else if (op == 'update') {
        assert input.id
        def row = rows.find { it.id == input.id }
        assert row != null
        row.putAll(input)
      } else {
        def keys = input instanceof List ? input : [input]
        assert keys.every { it instanceof String }
        rows.removeAll { keys.contains(it.id) }
      }
      if (failure == op + '-after') throw new IllegalStateException('owned ' + op + ' after failure')
      op == 'create' ? values[2] : null
    } as java.lang.reflect.InvocationHandler) as ISystemPersistentAdapter
  }
}
class ControlledMcp extends PlmSysMcpServerUtilRuntime {
  ControlledSystem owner
  String getName() { 'owned-mcp-utility' }
  String getId() { 'owned-mcp-utility' }
  ControlledSystem getSystemRuntime() { owner }
  protected String getBaseUrl() { 'http://owned.invalid/owned-mcp/mcp' }
  protected void prepareSysCacheUtilRuntime() {}
  protected void prepareSysFileUtilRuntime() {}
}
def modelService = new PSModelServiceImpl()
modelService.setPSModelFolderPath(args[0])
def model = modelService.getPSModelObject(null, IPSDataEntity, 'PSMODULES/ai/PSDATAENTITIES/ai_tool.json')
assert model.getName() == 'AI_TOOL'
def output = []
def copyRows = { rows -> rows.collect { new LinkedHashMap(it) } }
def seed = { active ->
  [id:'owned-existing-primary-key', tool_tag:'owned-mcp-deployment', active:active,
    name:'preserve old name', api_url:'http://owned.invalid/preserved',
    bearer_token:'owned-synthetic-secret', api_auth_type:'owned-custom']
}
def make = { initial, main, failure ->
  def entity = new ControlledEntity(model:model, rows:copyRows(initial), failure:failure)
  entity.prepareAdapter()
  def system = new ControlledSystem(entity:entity)
  if (main) system.main = new ControlledSystem(entity:entity)
  entity.owner = system
  [entity:entity, system:system, utility:new ControlledMcp(owner:system)]
}
def operation = { fixture, name ->
  def previous = new UserContextRuntime()
  previous.setUserid('owned-prior-user')
  UserContext.setCurrent(previous)
  def before = copyRows(fixture.entity.rows)
  int traceAt = fixture.entity.trace.size()
  String error
  try { fixture.utility."$name"() }
  catch (Throwable failure) { error = failure.class.name + ':' + failure.message }
  assert UserContext.getCurrent().is(previous)
  assert fixture.entity.depth == 0
  UserContext.setCurrent(null)
  [action:name, before:before, after:copyRows(fixture.entity.rows), installed:fixture.utility.isInstalled(),
    error:error, trace:fixture.entity.trace.drop(traceAt), logs:fixture.system.logs.toList()]
}
for (mode in ['old-default','candidate-false']) {
  def cases = []
  for (scenario in ['absent','active','inactive','null-active','nonzero-active','owned-main','duplicate',
    'select-failure','create-before','create-after','update-before','update-after',
    'uninstall-update-before','uninstall-update-after']) {
    def initial = scenario in ['absent','create-before','create-after','select-failure'] ? [] :
      [seed(scenario in ['inactive','update-before','update-after'] ? 0 :
        scenario == 'null-active' ? null : scenario == 'nonzero-active' ? 2 : 1)]
    if (scenario == 'duplicate') initial.add(seed(0) + [id:'owned-second-primary-key'])
    boolean main = scenario == 'owned-main' || scenario.startsWith('uninstall-update')
    def fail = scenario == 'select-failure' ? 'select' :
      scenario in ['create-before','create-after','update-before','update-after'] ? scenario : null
    def fixture = make(initial, main, fail)
    def events = [operation(fixture,'install')]
    if (scenario.startsWith('uninstall-update')) {
      fixture.entity.failure = scenario.substring('uninstall-'.length())
      events.add(operation(fixture,'uninstall'))
    } else if (events[0].error) {
      assert !fixture.utility.isInstalled()
      fixture.entity.failure = null
      events.add(operation(fixture,'install'))
    } else {
      events.add(operation(fixture,'install'))
      assert events[1].trace.empty
      def fresh = new ControlledMcp(owner:fixture.system)
      fixture.utility = fresh
      events.add(operation(fixture,'install'))
      events.add(operation(fixture,'uninstall'))
      events.add(operation(fixture,'uninstall'))
      assert events[-1].trace.empty
    }
    if (scenario == 'absent') {
      assert events[0].trace.findAll { it.op == 'create' }.size() == 1
      assert fixture.entity.rows[0].name == ''
      assert fixture.entity.rows[0].active == 1
      assert fixture.entity.rows[0].tool_type == 'mcp'
      assert fixture.entity.rows[0].api_auth_type == 'bearer_token'
      assert events[2].trace.every { !(it.op in ['create','update','remove']) }
    }
    if (scenario in ['active','nonzero-active']) assert events[0].after == initial
    if (scenario in ['inactive','null-active']) {
      assert events[0].after[0] == initial[0] + [active:1]
      assert events[0].trace.find { it.op == 'update' }.systemMode == true
    }
    if (main && !scenario.startsWith('uninstall-update')) assert events[-2].after[0].active == 0
    if (!main && !scenario.startsWith('uninstall-update') && !events[0].error)
      assert events[-2].trace.every { it.op != 'update' }
    if (scenario.startsWith('uninstall-update')) {
      assert events[-1].error == null
      assert events[-1].installed
      assert events[-1].logs.size() > 0
    }
    cases.add([scenario:scenario, events:events])
  }
  def created = make([], false, null)
  operation(created, 'install')
  def createdAfter = copyRows(created.entity.rows)
  created.entity.rawRemove([createdAfter[0].id], true)
  assert created.entity.rows.empty
  cases.add([scenario:'controlled-created-row-compensation', before:[], expectedAfter:createdAfter,
    after:copyRows(created.entity.rows), trace:created.entity.trace.toList()])
  for (failure in ['remove-before','remove-after']) {
    def failed = make([], false, null)
    operation(failed,'install')
    def expectedAfter = copyRows(failed.entity.rows)
    failed.entity.failure = failure
    boolean rejected = false
    try { failed.entity.rawRemove([expectedAfter[0].id], true) }
    catch (Throwable thrown) { rejected = true }
    assert rejected
    assert failed.entity.depth == 0
    assert failed.entity.rows == (failure == 'remove-before' ? expectedAfter : [])
    cases.add([scenario:'controlled-' + failure, before:[], expectedAfter:expectedAfter,
      after:copyRows(failed.entity.rows), trace:failed.entity.trace.toList(), failureObserved:true])
  }
  def restored = make([seed(0)], false, null)
  def original = copyRows(restored.entity.rows)
  operation(restored,'install')
  def reactivated = copyRows(restored.entity.rows)
  def dto = new EntityDTO()
  dto.putAll(original[0])
  restored.entity.sysUpdate(dto)
  assert restored.entity.rows == original
  cases.add([scenario:'controlled-existing-row-compensation', before:original, expectedAfter:reactivated,
    after:copyRows(restored.entity.rows), trace:restored.entity.trace.toList()])
  output.add([mode:mode, declaredInstallData:mode == 'old-default' ? null : 'FALSE', cases:cases])
}
assert output[0].cases == output[1].cases
def classBindings = [:]
[plugin:PlmSysMcpServerUtilRuntime, mcpBase:net.ibizsys.central.plugin.ai.sysutil.SysMcpServerUtilRuntimeBase,
  utility:net.ibizsys.central.sysutil.SysUtilRuntimeBase, entity:DataEntityRuntime,
  system:ServiceSystemRuntime, model:PSModelServiceImpl].each { name,type ->
  def resource = '/' + type.getName().replace('.','/') + '.class'
  classBindings[name] = [name:type.getName(), origin:type.getProtectionDomain().getCodeSource().getLocation().toString(),
    sha256:MessageDigest.getInstance('SHA-256').digest(type.getResourceAsStream(resource).bytes).encodeHex().toString()]
}
println JsonOutput.toJson([status:'PASS-NATIVE-MCP-STARTUP-AND-CONTROLLED-RECOVERY', modes:output,
  classes:classBindings, nativePublicInstallUninstall:true, nativeRawSelectAndSelectOne:true,
  nativeCreateDispatchAndSystemUpdate:true, nativeRawRemoveForCompensation:true,
  controlledPersistenceBoundary:true, controlledTransactionBoundary:true, externalSyncBoundaryControlled:true,
  actualDatabaseRehearsal:false, sharedDatabaseWrites:0, springApplicationStarted:false, capabilityDisabled:false])
`;

export function inspectPlmMcpStartup({ output, readCurrentDatabase = false }) {
  assert.equal(typeof output, 'string');
  const directory = path.resolve(output);
  assert.equal(path.dirname(directory), fs.realpathSync(artifacts));
  assert.match(path.basename(directory), /^plm-mcp-startup-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false);
  const umask = process.umask(0o077);
  fs.mkdirSync(directory, { mode: 0o700 });
  const write = (relative, bytes) => {
    assert.ok(!path.isAbsolute(relative) && !relative.split('/').includes('..'));
    const destination = path.join(directory, relative);
    fs.mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
    fs.writeFileSync(destination, bytes, { mode: 0o600, flag: 'wx' });
    return { path: relative, bytes: Buffer.byteLength(bytes), sha256: hash(bytes) };
  };
  const report = { contract: 'plm-source-bound-mcp-startup-recovery-inspection-v1', status: 'FAILED',
    startedAt: new Date().toISOString(), executions: [], sourceBindings: [], sharedWrites: 0,
    databaseRehearsal: false, configurationModified: false, providerModified: false,
    modelModified: false, serviceTransition: false, capabilityDisabled: false, businessAcceptance: false };
  const run = (name, executable, args, input) => {
    const result = spawnSync(executable, args, { input, encoding: 'utf8', timeout: 60000,
      maxBuffer: 16 * 1024 * 1024 });
    const stdout = write(`commands/${name}.stdout.private.log`, result.stdout ?? '');
    const stderr = write(`commands/${name}.stderr.private.log`, result.stderr ?? '');
    report.executions.push({ name, executable, args, status: result.status, signal: result.signal, stdout, stderr });
    assert.equal(result.error, undefined, `${name} failed; inspect private logs`);
    assert.equal(result.status, 0, `${name} failed; inspect private logs`);
    return result.stdout;
  };
  const readModel = relative => JSON.parse(fs.readFileSync(path.join(workspace, 'plm/model', relative)));
  try {
    const receiptBytes = fs.readFileSync(path.join(candidateRoot, 'report.private.json'));
    assert.equal(hash(receiptBytes), candidateReportSha);
    write('provenance/provider-candidate-report.private.json', receiptBytes);
    const receipt = JSON.parse(receiptBytes);
    assert.deepEqual(receipt.archiveAudit.entries.filter(row => row.changed || row.added).map(row => row.entry),
      ['BOOT-INF/classes/application-auto.yml']);
    assert.equal(receipt.applicationClassesReplaced, false);
    const manifestBytes = fs.readFileSync(path.join(candidateRoot, 'candidate-manifest.private.json'));
    assert.equal(hash(manifestBytes), candidateManifestSha);
    write('provenance/provider-candidate-manifest.private.json', manifestBytes);
    const manifest = JSON.parse(manifestBytes);
    for (const row of manifest.privateFiles) assert.equal(fileHash(path.join(candidateRoot, row.path)), row.sha256);
    const modelManifest = JSON.parse(fs.readFileSync(path.join(candidateRoot, receipt.recovery.currentModel.manifest)));
    for (const row of modelManifest) {
      assert.equal(fileHash(path.join(workspace, 'plm/model', row.path)), row.sha256);
      assert.equal(fileHash(path.join(candidateRoot, 'recovery/current-model', row.path)), row.sha256);
    }
    report.modelManifestSha256 = receipt.candidate.modelManifestSha256;
    report.provider = { old: receipt.before.providerSha256, candidate: receipt.candidate.sha256,
      classInputsIdentical: true, bindingEvidence: receipt.binding };
    const authority = mcpModelAuthority(readModel('PSSYSTEM.json'), readModel(entityPath),
      readModel('PSSYSDBSCHEMES/DEFAULT.json'));
    const pluginSource = authority.pluginSource;
    delete authority.pluginSource;
    report.authority = authority;
    write('plugin/PlmSysMcpServerUtilRuntime.groovy', pluginSource);
    for (const relative of [...sourcePaths, 'plm/model/PSSYSTEM.json', `plm/model/${entityPath}`,
      'plm/model/PSSYSDBSCHEMES/DEFAULT.json',
      'plm/model/PSMODULES/ai/PSDATAENTITIES/ai_agent_tool_rel.json',
      'plm/model/PSMODULES/ai/PSDATAENTITIES/ai_agent_tool_rel/PSDERS/DER1N_AI_AGENT_TOOL_REL_AI_TOOL_AI_TOOL_ID.json',
      ...['Create','Update','Remove'].map(name => `plm/model/${entityPath.replace('.json', `/PSDEACTIONS/${name}.json`)}`)]) {
      const bytes = fs.readFileSync(path.join(workspace, relative));
      report.sourceBindings.push({ source: relative, ...write(`source/${relative}`, bytes) });
    }
    const expected = receipt.before;
    const inspect = label => {
      const raw = JSON.parse(run(`${label}-inspect`, 'docker', ['inspect', expected.id, 'mysql']));
      write(`${label}-runtime.private.json`, encode(raw));
      const plm = raw.find(row => row.Id === expected.id);
      const mysql = raw.find(row => row.Name === '/mysql');
      assert.equal(plm.Image, expected.image);
      assert.equal(plm.State.Status, 'running');
      assert.equal(plm.State.StartedAt, expected.startedAt);
      assert.equal(plm.RestartCount, expected.restartCount);
      assert.equal(hash(encode({ config: plm.Config, host: plm.HostConfig })), expected.configSha256);
      assert.deepEqual(plm.Mounts.filter(row => row.Destination === '/app/model'),
        receipt.mountInputs.filter(row => row.Destination === '/app/model')
          .map(({ fullModelManifestSha256, ...mount }) => mount));
      assert.equal(mysql.State.Status, 'running');
      assert.ok(Object.keys(plm.NetworkSettings.Networks).some(name =>
        mysql.NetworkSettings.Networks[name] && mysql.NetworkSettings.Networks[name].Aliases.includes('mysql')));
      const served = run(`${label}-provider`, 'docker',
        ['exec', plm.Id, 'sha256sum', '/app/plm-provider.jar']).trim().split(/\s+/)[0];
      assert.equal(served, expected.providerSha256);
      return { plm: { id: plm.Id, image: plm.Image, startedAt: plm.State.StartedAt,
        restarts: plm.RestartCount, configSha256: expected.configSha256, providerSha256: served, mounts: plm.Mounts },
      mysql: { id: mysql.Id, image: mysql.Image, startedAt: mysql.State.StartedAt,
        restarts: mysql.RestartCount, configSha256: hash(encode({ config: mysql.Config, host: mysql.HostConfig })),
        mounts: mysql.Mounts } };
    };
    report.before = inspect('before');
    const java = path.join(candidateRoot, 'toolchain/openjdk/bin/java');
    const classpath = receipt.dependencies.map(row => {
      assert.equal(fileHash(row.file), row.sha256);
      return row.file;
    }).join(path.delimiter);
    const jvm = ['-Xmx512m', '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false'];
    write('configuration/probe.private.groovy', configurationProbe);
    const environment = JSON.parse(fs.readFileSync(path.join(candidateRoot, 'configuration/environment.private.json')));
    const bindings = {};
    for (const variant of ['old', 'candidate']) {
      write(`configuration/${variant}-input.private.json`, encode({ environment,
        files: ['application.yml','application-sys.yml','application-auto.yml']
          .map(name => path.join(candidateRoot, `configuration/${variant}`, name)) }));
      bindings[variant] = JSON.parse(run(`bind-${variant}-physical-datasource`, java, [...jvm, '-cp', classpath,
        'groovy.ui.GroovyMain', path.join(directory, 'configuration/probe.private.groovy'),
        path.join(directory, `configuration/${variant}-input.private.json`)]).trim().split('\n').at(-1));
    }
    const binding = bindings.old;
    assert.equal(binding.declaredInstallData, null);
    assert.equal(bindings.candidate.declaredInstallData, 'FALSE');
    assert.deepEqual({ ...bindings.candidate, declaredInstallData: null }, binding);
    assert.equal(binding.host, 'mysql');
    assert.equal(binding.port, 3306);
    assert.equal(binding.mainSystemId, null);
    assert.equal(binding.saasDCColumn, null);
    assert.equal(binding.saasDataColumn, null);
    report.binding = binding;
    report.configurationBindings = bindings;
    write('configuration/resolved.private.json', encode(binding));
    if (readCurrentDatabase) {
      const query = (name, sql) => {
        write(`database/${name}.private.sql`, sql);
        const output = run(`sql-${name}`, 'docker', ['exec', '-i', report.before.mysql.id, 'sh', '-c',
          'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql --protocol=TCP -h127.0.0.1 -uroot'
          + ' --default-character-set=utf8mb4 --batch --raw --skip-column-names'], sql);
        return output.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
      };
      const metadataRows = query('metadata', mcpMetadataSQL(binding.schema));
      const metadata = validateMcpMetadata(metadataRows, authority, binding.schema);
      report.metadata = write('database/metadata.private.json', encode(metadata));
      const rows = query('before-exact-rows', mcpRowsSQL(metadata, binding.tag));
      report.backup = write('database/before-exact-rows.private.json', encode(rows));
      report.backupPlan = validateMcpBackupPlan({ metadata, rows, binding, authority });
      const relatedModel = readModel(authority.modeledReferences[0].entity);
      assert.equal(relatedModel.dSLink, 'DEFAULT');
      assert.equal(relatedModel.saaSMode, 0);
      assert.equal(relatedModel.storageMode, 1);
      const relatedAuthority = { table: relatedModel.tableName,
        columns: relatedModel.getAllPSDEFields.filter(row => row.getPSSysDBColumn).map(row => row.name) };
      const relatedMetadata = validateMcpMetadata(query('related-metadata',
        mcpMetadataSQL(binding.schema, relatedModel.tableName)), relatedAuthority, binding.schema);
      const relatedRows = query('before-modeled-reference-rows', mcpRelatedRowsSQL(relatedMetadata, rows.map(row => row.values.ID)));
      report.modeledReferenceBackup = write('database/before-modeled-reference-rows.private.json', encode(relatedRows));
      report.modeledReferenceMetadata = write('database/related-metadata.private.json', encode(relatedMetadata));
      report.backupPlan.modeledReferenceTable = relatedModel.tableName;
      report.backupPlan.modeledReferenceRows = relatedRows.length;
      report.backupPlan.modeledReferenceBackupSha256 = report.modeledReferenceBackup.sha256;
      report.backupPlan.actualStartupExpectedWrite = rows.length === 1 && rows[0].values.ACTIVE === 1 ? 'none-for-this-hook'
        : rows.length === 0 ? 'create' : 'inspect-activation-value';
      report.readOnlyDatabaseInspection = true;
      report.baselineRows = rows.length;
      report._metadata = metadata;
      report._rows = rows;
      report._query = query;
      report._related = { metadata: relatedMetadata, rows: relatedRows, authority: relatedAuthority };
    }
    const classes = path.join(directory, 'classes');
    fs.mkdirSync(classes, { mode: 0o700 });
    run('compile-unmodified-model-plugin', java, [...jvm, '-Dgroovy.target.bytecode=1.8', '-cp', classpath,
      'org.codehaus.groovy.tools.FileSystemCompiler', '--classpath', classpath, '-d', classes,
      path.join(directory, 'plugin/PlmSysMcpServerUtilRuntime.groovy')]);
    write('native-probe.private.groovy', nativeProbe);
    report.native = JSON.parse(run('execute-native-controlled-hook-matrix', java, [...jvm,
      '-cp', [classes, classpath].join(path.delimiter), 'groovy.ui.GroovyMain',
      path.join(directory, 'native-probe.private.groovy'), path.join(candidateRoot, 'recovery/current-model')])
      .trim().split('\n').at(-1));
    report.matrixValidation = validateNativeMcpMatrix(report.native);
    for (const [role, binding] of Object.entries(report.native.classes)) {
      const origin = path.resolve(fileURLToPath(binding.origin));
      const resource = binding.name.replaceAll('.', '/') + '.class';
      if (role === 'plugin') {
        assert.equal(origin, classes);
        assert.equal(fileHash(path.join(classes, resource)), binding.sha256);
      } else {
        assert.ok(receipt.dependencies.some(row => row.file === origin), 'Framework class loaded outside sealed provider');
        assert.equal(hash(execFileSync('unzip', ['-p', origin, resource], { maxBuffer: 4 * 1024 * 1024 })),
          binding.sha256);
      }
    }
    report.nativeClassesVerifiedAgainstSealedInputs = true;
    for (const mode of report.native.modes) {
      for (const name of ['controlled-created-row-compensation','controlled-existing-row-compensation']) {
        const row = mode.cases.find(item => item.scenario === name);
        validateControlledRecovery({ before: row.before, after: row.expectedAfter,
          current: row.expectedAfter, createdKey: row.expectedAfter[0].id });
      }
    }
    if (readCurrentDatabase) {
      const afterRows = report._query('after-exact-rows', mcpRowsSQL(report._metadata, binding.tag));
      const afterMetadata = report._query('after-metadata', mcpMetadataSQL(binding.schema));
      assert.deepEqual(afterRows, report._rows);
      assert.deepEqual(validateMcpMetadata(afterMetadata, authority, binding.schema), report._metadata);
      assert.deepEqual(report._query('after-modeled-reference-rows',
        mcpRelatedRowsSQL(report._related.metadata, report._rows.map(row => row.values.ID))), report._related.rows);
      assert.deepEqual(validateMcpMetadata(report._query('after-related-metadata',
        mcpMetadataSQL(binding.schema, report._related.metadata.table)), report._related.authority, binding.schema),
      report._related.metadata);
      report.databaseRowsAndMetadataUnchanged = true;
      delete report._metadata;
      delete report._rows;
      delete report._query;
      delete report._related;
    }
    report.after = inspect('after');
    assert.deepEqual(report.after, report.before);
    for (const row of report.sourceBindings) assert.equal(fileHash(path.join(workspace, row.source)), row.sha256);
    for (const row of modelManifest) assert.equal(fileHash(path.join(workspace, 'plm/model', row.path)), row.sha256);
    report.nextExecutableStep = {
      sharedExecutionAuthorized: false, preserveMcpCapability: true,
      next: 'Validate this exact private row/schema backup and perform the real initializer plus restore on an owned database clone',
      requires: ['Bounded authorization for an owned clone and its cleanup; no clone is created by this script',
        'Restore complete table metadata and exact matching rows with all referenced records needed by real create/update/remove',
        'Run old/candidate public install/uninstall with actual transaction, persistence, defaults, triggers and sync hooks',
        'Compare all metadata and rows; rehearse conditional primary-key recovery and failure/idempotence',
        'Review other startup hooks independently before requesting a bounded PLM process transition'],
      realDatabaseRehearsal: false, controlledPersistenceIsNotDatabaseProof: true,
      recoveryNeverDeleteByToolTag: true, automaticRestartOrRetry: false,
    };
    report.status = readCurrentDatabase ? 'PASS-READONLY-BINDING-BACKUP-AND-CONTROLLED-NATIVE-HOOKS'
      : 'PASS-BINDING-AND-CONTROLLED-NATIVE-HOOKS-NO-ROW-BACKUP';
    const inventory = [];
    const visit = relative => {
      for (const item of fs.readdirSync(path.join(directory, relative), { withFileTypes: true })) {
        const name = path.posix.join(relative, item.name);
        if (item.isDirectory()) visit(name);
        else {
          assert.ok(item.isFile() && !item.isSymbolicLink());
          inventory.push({ path: name, bytes: fs.statSync(path.join(directory, name)).size,
            sha256: fileHash(path.join(directory, name)) });
        }
      }
    };
    visit('');
    report.seal = write('input-output-manifest.private.json', encode({ candidateReportSha, candidateManifestSha,
      modelManifestSha256: report.modelManifestSha256, dependencies: receipt.dependencies,
      sourceBindings: report.sourceBindings, inputsAndOutputs: inventory }));
  } catch (error) {
    delete report._query;
    delete report._rows;
    delete report._metadata;
    delete report._related;
    report.failure = error.message;
    throw error;
  } finally {
    report.finishedAt = new Date().toISOString();
    write('report.private.json', encode(report));
    process.umask(umask);
  }
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values } = parseArgs({ strict: true, options: { output: { type: 'string' },
      'read-current-database': { type: 'boolean', default: false } } });
    const report = inspectPlmMcpStartup({ output: values.output, readCurrentDatabase: values['read-current-database'] });
    console.log(JSON.stringify({ status: report.status, report: path.join(path.resolve(values.output), 'report.private.json'),
      reportSha256: fileHash(path.join(path.resolve(values.output), 'report.private.json')),
      seal: report.seal, baselineRows: report.baselineRows, sharedWrites: 0, actualDatabaseRehearsal: false }));
  } catch (error) {
    console.error('MCP startup inspection failed; inspect report.private.json in the requested output directory');
    process.exitCode = 1;
  }
}
