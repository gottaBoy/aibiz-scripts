#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { persistenceGroovy } from './rehearse-owned-mcp-persistence.mjs';

const filename = fileURLToPath(import.meta.url);
const workspace = path.resolve(path.dirname(filename), '..');
const artifacts = path.join(workspace, '.artifacts');
const predecessor = path.join(workspace, 'scripts/rehearse-owned-mcp-persistence.mjs');
const predecessorSha = '2bdc32eb3d226cb2d90eed4aab892140bd32b735d37e5c1706ea213188313ca3';
const predecessorReport = path.join(artifacts, 'plm-mcp-owned-20261129-r8/report.private.json');
const predecessorReportSha = 'f7d695b9fafd14cdba2f56ec3b8bcf8880aacb5544a1bff86727a42e2fc54fc1';
const combination = path.join(artifacts, 'plm-source-fixes-provider-20261129-r3');
const combinationSha = '5e605b262c02be4c19bc90b1780bf5d1f26d56da1b89e05fc6edb1eeb134b06b';
const providerSha = '8e6a635af635163635f79f293a3b521de48830f5a889e48272fb9b5817a92b94';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const fileHash = file => hash(fs.readFileSync(file));
const encode = value => `${JSON.stringify(value, null, 2)}\n`;

export function replaceOne(source, before, after, label) {
  assert.equal(source.split(before).length - 1, 1, `Derived source anchor drift: ${label}`);
  return source.replace(before, () => after);
}

export function validateNativePipelineResults(result) {
  assert.equal(result.status, 'PASS-OWNED-MCP-NATIVE-PIPELINE');
  for (const flag of ['actualDatabasePersistence', 'nativeSqlColumnMapping', 'independentCommittedReadback',
    'restoredMetadataVerified', 'frameworkDbDataService', 'productionTransactionalUtil', 'fullReachableActionPipeline']) {
    assert.equal(result[flag], true, flag);
  }
  assert.equal(result.rtcodeMode, true);
  assert.equal(result.rtcodeBoundWithRealBinder, true);
  assert.equal(result.externalSynchronization, false);
  assert.equal(result.fullSystemInitialization, false);
  assert.deepEqual(result.modes.map(row => row.mode), ['old-default', 'candidate-false']);
  for (const mode of result.modes) {
    assert.equal(mode.cases.length, 23);
    for (const row of mode.cases) assert.equal(row.passed, true, row.scenario);
    const find = name => mode.cases.find(row => row.scenario === name);
    assert.equal(find('create-after-sql').persistenceRetained, false);
    assert.equal(find('create-after-sql').transactionRolledBack, true);
    for (const name of ['update-after-sql', 'uninstall-update-after-sql', 'create-after-commit',
      'update-after-commit', 'uninstall-update-after-commit', 'remove-after-commit']) {
      assert.equal(find(name).persistenceRetained, true, name);
    }
    assert.equal(find('remove-after-sql').persistenceRetained, false);
    assert.equal(find('remove-after-sql').transactionRolledBack, true);
    for (const name of ['conditional-created-remove', 'conditional-existing-restore']) {
      assert.equal(find(name).repeatRecoveryRefused, true);
    }
    const allTrace = mode.cases.flatMap(row => row.events ? row.events.flatMap(event => event.trace) : row.trace);
    assert.ok(allTrace.some(call => call.op === 'native-action-before'));
    assert.ok(allTrace.some(call => call.op === 'native-action-after'));
    for (const method of ['insertData', 'updateData', 'removeData', 'queryData']) {
      assert.ok(allTrace.some(call => call.op === 'mybatis-mapper' && call.id.endsWith(`.${method}`)), method);
    }
  }
  assert.deepEqual(result.modes[0].cases.map(row => row.comparison),
    result.modes[1].cases.map(row => row.comparison));
  return { configurations: 2, casesPerConfiguration: 23, actualDatabasePersistence: true,
    nativeDbDataService: true, productionTransactionalUtil: true, wholeStackAcceptance: false };
}

const nativeClasses = String.raw`
import javax.sql.DataSource
import java.lang.reflect.InvocationTargetException
import java.util.function.Supplier
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.springframework.context.annotation.AnnotationConfigApplicationContext
import net.ibizsys.central.cloud.core.spring.rt.util.TransactionalUtil
import net.ibizsys.central.database.*
import net.ibizsys.central.database.mysql.MySQL5Dialect
import net.ibizsys.central.plugin.mybatisplus.spring.service.MybatisDbDataService
import net.ibizsys.central.plugin.mybatisplus.spring.mapper.MybatisDbDataMapper
import net.ibizsys.central.ISystemRuntimeSetting
import net.ibizsys.central.SystemRuntimeSetting
import net.ibizsys.central.system.ISystemModuleRuntime
import net.ibizsys.model.IPSSystem
import net.ibizsys.model.IPSSystemService
import net.ibizsys.model.database.*
import net.ibizsys.model.system.IPSSystemModule
import net.ibizsys.central.cloud.core.security.ISystemAccessManager
import com.baomidou.mybatisplus.extension.spring.MybatisSqlSessionFactoryBean
import com.baomidou.mybatisplus.core.MybatisConfiguration
import com.baomidou.mybatisplus.extension.plugins.MybatisPlusInterceptor
import com.baomidou.mybatisplus.extension.plugins.inner.PaginationInnerInterceptor
import com.baomidou.mybatisplus.annotation.DbType
import org.mybatis.spring.SqlSessionTemplate
import org.apache.ibatis.plugin.*
import org.apache.ibatis.executor.Executor
import org.apache.ibatis.mapping.MappedStatement
import org.apache.ibatis.session.RowBounds
import org.apache.ibatis.session.ResultHandler
import org.springframework.core.io.ClassPathResource

class OwnedStore {
  JdbcTemplate jdbc
  JdbcTemplate observer
  TransactionalUtil transaction
  List trace = []
  String failure
  String lastOperation
  List columns
  String quote(String name) { assert name ==~ /[A-Za-z_][A-Za-z0-9_]*/; ((char)96).toString() + name + ((char)96).toString() }
  List snapshot() {
    def hex = columns.collect { 'HEX(CAST(' + quote(it) + ' AS BINARY)) AS ' + quote(it) }.join(',')
    observer.queryForList('SELECT ' + hex + ' FROM AI_TOOL ORDER BY ID').collect { new LinkedHashMap(it) }
  }
  List rows(String tag) {
    jdbc.queryForList('SELECT * FROM AI_TOOL WHERE TOOL_TAG=? LIMIT 1', tag).collect { raw ->
      def result = [:]; raw.each { key,value -> result[key.toLowerCase()] = value }; result
    }
  }
  Object transact(Closure body) {
    transaction.required({ Object[] args -> body() } as IAction, null)
  }
  DataSource instrument(DataSource actual) {
    def unwrap = { target, method, values ->
      try { method.invoke(target, values) } catch (InvocationTargetException ex) { throw ex.targetException }
    }
    def statement = { target, String sql, connection ->
      def parameters = [:]
      Proxy.newProxyInstance(java.sql.PreparedStatement.classLoader, [java.sql.PreparedStatement] as Class[],
        { proxy, method, values ->
          if (method.name.startsWith('set') && values?.size() >= 2 && values[0] instanceof Integer)
            parameters[values[0].toString()] = method.name == 'setNull' ? null : values[1]?.toString()
          def plain = sql.toUpperCase().replace(((char)96).toString(), '').trim()
          def operation = plain.startsWith('INSERT INTO AI_TOOL') ? 'create' :
            plain.startsWith('UPDATE AI_TOOL') ? 'update' : plain.startsWith('DELETE FROM AI_TOOL') ? 'remove' : null
          boolean execute = method.name in ['execute','executeUpdate','executeLargeUpdate']
          if (execute && operation) {
            lastOperation = operation
            trace.add([op:operation, sql:sql, parameters:new LinkedHashMap(parameters),
              autoCommit:connection.getAutoCommit()])
            if (failure == operation + '-before') throw new SQLException('owned ' + failure)
          }
          def result = unwrap(target, method, values)
          if (execute && operation) {
            if (connection.getAutoCommit()) trace.add([op:'commit', kind:'native-autocommit'])
            if (failure == operation + '-after-sql') throw new SQLException('owned ' + failure)
            if (connection.getAutoCommit() && failure == operation + '-after-commit')
              throw new SQLException('owned ' + failure)
          }
          result
        } as java.lang.reflect.InvocationHandler) as java.sql.PreparedStatement
    }
    Proxy.newProxyInstance(DataSource.classLoader, [DataSource] as Class[], { proxy, method, values ->
      def result = unwrap(actual, method, values)
      if (method.name != 'getConnection') return result
      def connection = result
      Proxy.newProxyInstance(java.sql.Connection.classLoader, [java.sql.Connection] as Class[],
        { connectionProxy, called, arguments ->
          if (called.name == 'setAutoCommit') trace.add([op:'auto-commit-mode', value:arguments[0]])
          def returned = unwrap(connection, called, arguments)
          if (called.name == 'prepareStatement') return statement(returned, arguments[0], connection)
          if (called.name in ['commit','rollback']) {
            trace.add([op:called.name, kind:'production-transaction-manager'])
            if (called.name == 'commit' && failure == lastOperation + '-after-commit')
              throw new SQLException('owned ' + failure)
          }
          returned
        } as java.lang.reflect.InvocationHandler) as java.sql.Connection
    } as java.lang.reflect.InvocationHandler) as DataSource
  }
}
@Intercepts([
  @Signature(type=Executor,method='update',args=[MappedStatement,Object]),
  @Signature(type=Executor,method='query',args=[MappedStatement,Object,RowBounds,ResultHandler]),
  @Signature(type=Executor,method='query',args=[MappedStatement,Object,RowBounds,ResultHandler,
    org.apache.ibatis.cache.CacheKey,org.apache.ibatis.mapping.BoundSql])
])
class OwnedMapperTrace implements Interceptor {
  OwnedStore store
  Object intercept(Invocation invocation) {
    store.trace.add([op:'mybatis-mapper', id:invocation.args[0].id])
    invocation.proceed()
  }
  Object plugin(Object target) { Plugin.wrap(target, this) }
  void setProperties(Properties properties) {}
}
class OwnedAccess extends net.ibizsys.central.cloud.core.security.SystemAccessManager {
  protected void prepareSysCacheUtilRuntime() {}
}
class ScopedModelService extends PSModelServiceImpl {
  IPSSystem root
  IPSSystem getPSSystem() {
    if (root == null) {
      root = new net.ibizsys.model.PSSystemImpl()
      root.init(this, null, getObjectNode('PSSYSTEM.json'))
      def module = root.getAllPSSystemModules().find { it.getCodeName().equalsIgnoreCase('ai') }
      assert module != null
      root.setPSDataEntities(['ai_tool','ai_agent_tool_rel'].collect {
        getPSModelObject(module, IPSDataEntity, 'PSMODULES/ai/PSDATAENTITIES/' + it + '.json') })
    }
    root
  }
  IPSDataEntity getPSDataEntity(String name, boolean tryMode) {
    def result = getPSSystem().getAllPSDataEntities().find {
      it.getId() == name || it.getName().equalsIgnoreCase(name) || it.getCodeName().equalsIgnoreCase(name) }
    assert result != null || tryMode
    result
  }
}
class OwnedSystem extends ServiceSystemRuntime {
  IDataEntityRuntime entity
  IServiceSystemRuntime main
  IPSSystem systemModel
  IPSSystemService modelService
  OwnedScheme scheme
  SysDBPersistentAdapter persistent
  ISystemRuntimeSetting settings
  ISystemAccessManager access
  net.ibizsys.runtime.plugin.IRuntimeObjectFactory objectFactory
  List logs = []
  String getDeploySystemId() { 'owned-mcp-deployment' }
  String getName() { 'owned-mcp-system' }
  String getId() { 'owned-mcp-deployment' }
  IPSSystem getPSSystem() { systemModel }
  IPSSystemService getPSSystemService() { modelService }
  IDataEntityRuntime getDataEntityRuntime(String name) { assert name.equalsIgnoreCase('AI_TOOL'); entity }
  IServiceSystemRuntime getMainSystemRuntime(boolean tryMode) { main }
  V2DeploySystem getV2DeploySystem() { null }
  V2SystemMerge getV2SystemMerge() { null }
  ISystemRuntimeContext context() { super.getSystemRuntimeContext() }
  ISystemRuntimeSetting getSystemRuntimeSetting() { settings }
  protected ISystemPersistentAdapter internalGetSystemPersistentAdapter(IPSDataEntity model) { persistent }
  ISysDBSchemeRuntime getSysDBSchemeRuntime(String name, boolean tryMode) { scheme }
  ISystemModuleRuntime getSystemModuleRuntime(String name, boolean tryMode) { null }
  ISystemAccessManager getSystemAccessManager() { access }
  boolean isEnableRTCodeMode() { true }
  boolean isEnableProdMode() { true }
  net.ibizsys.runtime.plugin.IRuntimeObjectFactory getRuntimeObjectFactory() { objectFactory }
  void wirePlugins() {
    def factory = new net.ibizsys.runtime.plugin.SysSFPluginRuntimeObjectFactory()
    factory.init(context(), net.ibizsys.runtime.plugin.RuntimeObjectFactory.getInstance())
    objectFactory = factory
    prepareRTCodeUtils()
  }
  void log(int level, String category, String message, Object data) { logs.add([level:level,message:message]) }
}
class OwnedScheme extends net.ibizsys.central.database.SysDBSchemeRuntime {
  Map tables = [:]
  protected void onInit() {
    setDataSourceTag('owned')
    setDBType('MYSQL5')
    setUpdateSchema(false)
    getPSSysDBScheme().getAllPSSysDBTables().findAll { it.getName() in ['AI_TOOL','AI_AGENT_TOOL_REL'] }.each {
      def table = new SysDBTableRuntime()
      table.init(getSysDBSchemeRuntimeContext(), it)
      tables[it.getName()] = table
    }
    assert tables.size() == 2
  }
  protected void fillDataSourceInfo() {}
  ISysDBTableRuntime getSysDBTableRuntime(String name, boolean tryMode) {
    def table = tables[name.toUpperCase()]
    assert table != null || tryMode
    table
  }
}
class OwnedEntity extends net.ibizsys.central.cloud.core.dataentity.DataEntityRuntime {
  IPSDataEntity model
  OwnedSystem owner
  OwnedStore store
  protected void syncEntityAfterProceed(int event, Object input, Object result, String action,
    IPSDEAction actionModel, IPSDataEntity entityModel, IDynaInstRuntime dynamic, Object data) {
    store.trace.add([op:'external-sync-boundary', action:action])
  }
  protected Object onExecuteAction(String name, IPSDEAction action, Object[] values, Object data) {
    store.trace.add([op:'native-action-before', action:name, dtoClass:values[0]?.getClass()?.getName()])
    def result = super.onExecuteAction(name, action, values, data)
    store.trace.add([op:'native-action-after', action:name])
    result
  }
  int getDepthForEvidence() { 0 }
}
class OwnedMcp extends PlmSysMcpServerUtilRuntime {
  OwnedSystem owner
  String getName() { 'owned-mcp-utility' }
  String getId() { 'owned-mcp-utility' }
  OwnedSystem getSystemRuntime() { owner }
  protected String getBaseUrl() { 'http://owned.invalid/owned-mcp/mcp' }
  protected void prepareSysCacheUtilRuntime() {}
  protected void prepareSysFileUtilRuntime() {}
}
`;

const setup = String.raw`
def nativeEnvironment = new org.springframework.core.env.StandardEnvironment()
nativeEnvironment.propertySources.remove('systemProperties')
nativeEnvironment.propertySources.remove('systemEnvironment')
def sealedConfiguration = new File(input.model).parentFile.parentFile.toPath().resolve('configuration')
['application.yml','application-sys.yml','application-auto.yml'].each { name ->
  def yaml = new org.springframework.beans.factory.config.YamlPropertiesFactoryBean()
  yaml.setResources(new org.springframework.core.io.FileSystemResource(sealedConfiguration.resolve('old').resolve(name).toFile()))
  nativeEnvironment.propertySources.addFirst(new org.springframework.core.env.PropertiesPropertySource(name,yaml.getObject()))
}
def sealedEnvironment = new JsonSlurper().parse(sealedConfiguration.resolve('environment.private.json').toFile())
nativeEnvironment.propertySources.addFirst(new org.springframework.core.env.SystemEnvironmentPropertySource('systemEnvironment',sealedEnvironment))
def nativeBinder = org.springframework.boot.context.properties.bind.Binder.get(nativeEnvironment)
def boundHub = nativeBinder.bind('ibiz',org.springframework.boot.context.properties.bind.Bindable.of(
  net.ibizsys.central.cloud.core.spring.configuration.ServiceHubProperties)).get()
def dynamicProperties = nativeBinder.bind('spring.datasource.dynamic',org.springframework.boot.context.properties.bind.Bindable.of(
  com.baomidou.dynamic.datasource.spring.boot.autoconfigure.DynamicDataSourceProperties)).get()
def dynamicField = boundHub.getClass().getDeclaredField('dataSourceProperties')
dynamicField.setAccessible(true); dynamicField.set(boundHub,dynamicProperties)
assert DataTypeUtils.getBooleanValue(boundHub.getParsedServiceHub().get('enablertcodemode'),false)
assert DataTypeUtils.getBooleanValue(boundHub.getParsedServiceHub().get('enableprodmode'),false)
def priorBindingPath = sealedConfiguration.parent.parent.resolve(
  'plm-mcp-startup-20261129-r7/configuration/resolved.private.json')
def originalSystemSettings = new JsonSlurper().parse(priorBindingPath.toFile()).settings
def store = new OwnedStore(jdbc:jdbc, observer:observer, columns:columns)
def nativeDatasource = store.instrument(new DriverManagerDataSource(
  'jdbc:mysql://owned.invalid:1/owned_mcp?socketFactory=OwnedUnixSocketFactory&sslMode=DISABLED' +
  '&allowPublicKeyRetrieval=false&characterEncoding=UTF-8&useUnicode=true&serverTimezone=UTC', 'root', ''))
def mybatisConfiguration = new MybatisConfiguration()
mybatisConfiguration.addInterceptor(new OwnedMapperTrace(store:store))
def pagination = new MybatisPlusInterceptor()
pagination.addInnerInterceptor(new PaginationInnerInterceptor(DbType.MYSQL))
mybatisConfiguration.addInterceptor(pagination)
def factory = new MybatisSqlSessionFactoryBean()
factory.setDataSource(nativeDatasource)
factory.setConfiguration(mybatisConfiguration)
factory.setMapperLocations(new ClassPathResource('mapper/DbDataMapper.xml'))
factory.afterPropertiesSet()
def sqlSession = new SqlSessionTemplate(factory.getObject())
def spring = new AnnotationConfigApplicationContext()
spring.beanFactory.registerSingleton('ownedDataSource', nativeDatasource)
spring.beanFactory.registerSingleton('sqlSession', sqlSession)
spring.beanFactory.registerSingleton('dbDataMapper', sqlSession.getMapper(MybatisDbDataMapper))
spring.beanFactory.registerSingleton('ownedTransactionManager', new DataSourceTransactionManager(nativeDatasource))
spring.register(MybatisDbDataService, TransactionalUtil)
spring.refresh()
store.transaction = spring.getBean(TransactionalUtil)
assert SysDBSchemeRuntime.getDefaultDBDataService().is(spring.getBean(MybatisDbDataService))
`;

const fixture = String.raw`
def fixture = { main ->
  def owner = new OwnedSystem(systemModel:models.getPSSystem(), modelService:models)
  owner.settings = new SystemRuntimeSetting(owner.context(), new LinkedHashMap(originalSystemSettings))
  owner.wirePlugins()
  owner.access = new OwnedAccess()
  owner.access.init(owner.context())
  def scheme = new OwnedScheme()
  owner.scheme = scheme
  scheme.init(owner.context(), model.getPSSysDBScheme())
  def adapter = new SysDBPersistentAdapter()
  adapter.init(owner.context(), scheme)
  owner.persistent = adapter
  def entity = new OwnedEntity(model:model, owner:owner, store:store)
  owner.entity = entity
  if (main) owner.main = new OwnedSystem(entity:entity)
  entity.init(owner.context(), model, null)
  assert entity.getPSDataEntity().is(model)
  [entity:entity, system:owner, utility:new OwnedMcp(owner:owner)]
}
`;

export function deriveNativeProbe(original = persistenceGroovy) {
  let text = original;
  const start = text.indexOf('class OwnedStore {');
  const end = text.indexOf('def input = new JsonSlurper()');
  assert.ok(start > 0 && end > start);
  text = text.slice(0, start) + nativeClasses + '\n' + text.slice(end);
  text = replaceOne(text, 'def input = new JsonSlurper()',
    "org.slf4j.LoggerFactory.getLogger('ROOT').setLevel(ch.qos.logback.classic.Level.WARN)\n"
      + 'def input = new JsonSlurper()', 'bounded logs with errors retained');
  text = replaceOne(text,
    `def store = new OwnedStore(jdbc:jdbc, observer:observer,\n  transaction:new TransactionTemplate(new DataSourceTransactionManager(datasource)),\n  columns:columns)`,
    setup.trim(), 'native datasource and Spring beans');
  text = replaceOne(text, 'def models = new PSModelServiceImpl()',
    'def models = new ScopedModelService()', 'lazy authoritative model registry');
  text = replaceOne(text,
    "def model = models.getPSModelObject(null, IPSDataEntity, 'PSMODULES/ai/PSDATAENTITIES/ai_tool.json')",
    "def model = models.getPSDataEntity('AI_TOOL', false)", 'native model parent ownership');
  const fixtureStart = text.indexOf('def fixture = { main ->');
  const fixtureEnd = text.indexOf('def call = { f, name ->');
  assert.ok(fixtureStart > 0 && fixtureEnd > fixtureStart);
  text = text.slice(0, fixtureStart) + fixture + '\n' + text.slice(fixtureEnd);
  text = replaceOne(text, 'assert UserContext.getCurrent().is(previous) && f.entity.depth == 0',
    'assert UserContext.getCurrent().is(previous)\n  assert com.baomidou.dynamic.datasource.toolkit.DynamicDataSourceContextHolder.peek() == null',
    'native datasource stack evidence');
  text = replaceOne(text, "def expectedAfter = failure && scenario.endsWith('-after-commit')",
    "def expectedAfter = failure && (scenario.endsWith('-after-commit') ||\n"
      + "      scenario.endsWith('-after-sql') && !scenario.startsWith('create-'))", 'native autocommit behavior');
  text = replaceOne(text, "assert failed.trace.any { it.op == (expectedAfter ? 'commit' : 'rollback') }",
    "assert !expectedAfter || failed.trace.any { it.op == 'commit' }", 'no invented rollback for autocommit');
  text = replaceOne(text, "transactionRolledBack:fault ? store.trace[-1].op == 'rollback' : null",
    "transactionRolledBack:fault ? store.trace.any { it.op == 'rollback' } : null",
    'rollback evidence precedes restored auto-commit mode');
  text = replaceOne(text, "assert events[-1].trace.every { it.op == 'select' }",
    "assert events[-1].trace.every { !(it.op in ['create','update','remove']) }", 'real mapper select trace');
  text = replaceOne(text, "assert row.name == '' && row.api_auth_type == 'bearer_token' && row.tool_type == 'mcp'",
    "assert row.name == null && row.api_auth_type == 'bearer_token' && row.tool_type == 'mcp'\n"
      + "      assert row.api_method == 'GET' && row.api_headers == '{}' && row.input_schema == '{}' && row.timeout == 10000\n"
      + "      assert row.bearer_token && row.bearer_token != KeyValueUtils.genMD5Ex('owned-mcp-deployment')",
    'actual defaults normalization and encryption');
  text = replaceOne(text, 'assert row.create_man == \'SYSTEM\' && row.create_time != null',
    "assert row.create_man == 'SYSTEM' && row.create_time != null", 'preserve native audit check');
  text = replaceOne(text, 'connection.close()\nobserverConnection.close()',
    'connection.close()\nobserverConnection.close()\nspring.close()', 'close owned Spring context');
  text = replaceOne(text,
    'transaction:DataSourceTransactionManager,jdbc:JdbcTemplate]',
    'transaction:TransactionalUtil,jdbc:JdbcTemplate,dataService:MybatisDbDataService,\n'
      + '  schema:SysDBSchemeRuntime,mapper:MybatisDbDataMapper,actionSession:ActionSessionManager,\n'
      + '  serviceEntity:net.ibizsys.central.cloud.core.dataentity.DataEntityRuntime]',
    'production class provenance');
  text = text.replaceAll('PASS-OWNED-MYSQL-NATIVE-MCP-PERSISTENCE', 'PASS-OWNED-MCP-NATIVE-PIPELINE');
  text = replaceOne(text, 'frameworkDbDataService:false,authorizationAcceptance:false',
    'frameworkDbDataService:true,productionTransactionalUtil:true,fullReachableActionPipeline:true,\n'
      + '  scopedModelRegistry:true,commonHubStarted:false,rtcodeMode:true,rtcodeBoundWithRealBinder:true,\n'
      + '  authorizationAcceptance:false',
    'explicit native pipeline coverage');
  return text;
}

export function deriveRuntime(source, dependencyRows) {
  assert.equal(hash(source), predecessorSha, 'Previous runtime changed; no derivation is authorized');
  let text = source;
  text = replaceOne(text, "const workspace = path.resolve(path.dirname(filename), '..');",
    `const workspace = ${JSON.stringify(workspace)};`, 'workspace binding');
  text = replaceOne(text, "from './inspect-plm-mcp-startup-runtime.mjs'",
    `from ${JSON.stringify(pathToFileURL(path.join(workspace, 'scripts/inspect-plm-mcp-startup-runtime.mjs')).href)}`,
    'read-only metadata helper import');
  text = replaceOne(text, `export const persistenceGroovy = String.raw\`${persistenceGroovy}\`;`,
    `export const persistenceGroovy = ${JSON.stringify(deriveNativeProbe())};`, 'pipeline probe payload');
  const validationStart = text.indexOf('export function validateOwnedResults(');
  const validationEnd = text.indexOf('export const socketFactoryJava =');
  assert.ok(validationStart > 0 && validationEnd > validationStart);
  text = text.slice(0, validationStart) + `const validateOwnedResults = ${validateNativePipelineResults.toString()};\n\n`
    + text.slice(validationEnd);
  text = replaceOne(text, 'const { source, receipt } = readSealedInputs();',
    `const { source, receipt } = readSealedInputs();\n    receipt.dependencies = ${JSON.stringify(dependencyRows)};`,
    'packaged dependency order');
  text = replaceOne(text, 'scripts/tests/rehearse-owned-mcp-persistence.test.mjs',
    'scripts/tests/rehearse-owned-mcp-native-pipeline.test.mjs', 'current test binding');
  text = text.replaceAll('source/rehearse-owned-mcp-persistence.mjs', 'source/native-pipeline-derived.mjs');
  text = text.replaceAll('source/rehearse-owned-mcp-persistence.test.mjs',
    'source/rehearse-owned-mcp-native-pipeline.test.mjs');
  text = text.replaceAll('PASS-OWNED-MYSQL-NATIVE-MCP-PERSISTENCE', 'PASS-OWNED-MCP-NATIVE-PIPELINE');
  return text;
}

export async function rehearseNativePipeline({ output }) {
  const directory = path.resolve(output);
  assert.equal(path.dirname(directory), fs.realpathSync(artifacts));
  assert.match(path.basename(directory), /^plm-mcp-owned-native-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false);
  assert.equal(fileHash(predecessor), predecessorSha);
  assert.equal(fileHash(predecessorReport), predecessorReportSha);
  const executedSource = fs.readFileSync(filename);
  const executedTest = fs.readFileSync(path.join(workspace, 'scripts/tests/rehearse-owned-mcp-native-pipeline.test.mjs'));
  const reportBytes = fs.readFileSync(`${combination}/report.private.json`);
  assert.equal(hash(reportBytes), combinationSha);
  const report = JSON.parse(reportBytes);
  assert.equal(report.candidate.sha256, providerSha);
  assert.equal(execFileSync('sha256sum', [report.candidate.path], { encoding: 'utf8' }).split(/\s/)[0], providerSha);
  const dependencies = report.dependencies.map(row => {
    const file = path.join(combination, 'second', path.basename(row.entry));
    const audit = report.providerAudit.entries.find(entry => entry.entry === row.entry);
    assert.ok(audit);
    assert.equal(fileHash(file), audit.afterSha256);
    return { file, sha256: audit.afterSha256 };
  });
  const scratch = path.join(artifacts, `plm-mcp-native-driver-${randomUUID()}`);
  process.umask(0o077);
  fs.mkdirSync(scratch, { mode: 0o700 });
  try {
    const derived = deriveRuntime(fs.readFileSync(predecessor, 'utf8'), dependencies);
    const driver = `${scratch}/native-driver.mjs`;
    fs.writeFileSync(driver, derived, { mode: 0o600, flag: 'wx' });
    const execution = spawnSync(process.execPath, [driver, '--output', directory], { encoding: 'utf8',
      timeout: 150000, maxBuffer: 2 * 1024 ** 2 });
    if (!fs.existsSync(directory)) fs.mkdirSync(directory, { mode: 0o700 });
    const summary = { contract: 'owned-mcp-native-pipeline-wrapper-v1',
      status: execution.status === 0 ? 'PASS-OWNED-MCP-NATIVE-PIPELINE' : 'FAILED-NATIVE-PIPELINE',
      previousToolSha256: predecessorSha, previousReportSha256: predecessorReportSha,
      providerReportSha256: combinationSha, providerSha256: providerSha,
      derivedDriverSha256: hash(derived), currentToolSha256: hash(executedSource), currentTestSha256: hash(executedTest),
      execution: { status: execution.status, signal: execution.signal, error: execution.error?.message },
      sharedWrites: 0, productionMutations: 0, wholeStackAcceptance: false,
      remainingBoundaries: [
        'Selected authoritative model/entity/table registration; no complete PLM or ServiceHub boot',
        'Standalone DriverManagerDataSource over verified owned Unix socket; no multi-datasource routing',
        'RTCode/prod mode bound true with sealed Spring configuration; native RTCodeUtils without ServiceHub boot',
        'Model plugin factory initialized natively; module utility registration remains outside this scoped owner',
        'Access manager cache preparation omitted; cross-role/tenant authorization is not accepted',
        'MCP infrastructure/cache/file preparation and base URL are owned fixture bindings; no transport acceptance',
        'Outgoing sync is recorded without calling external systems',
        'JDBC proxy records operations and injects faults; mapper, DBDataService and transaction implementation are native',
      ] };
    for (const [name, bytes] of [['wrapper.stdout.private.log', execution.stdout ?? ''],
      ['wrapper.stderr.private.log', execution.stderr ?? ''],
      ['source/rehearse-owned-mcp-native-pipeline.mjs', executedSource]]) {
      const target = path.join(directory, name);
      fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
      fs.writeFileSync(target, bytes, { mode: 0o600, flag: 'wx' });
    }
    if (fs.existsSync(`${directory}/report.private.json`)) {
      summary.coreReportSha256 = fileHash(`${directory}/report.private.json`);
      const core = JSON.parse(fs.readFileSync(`${directory}/report.private.json`));
      if (execution.status === 0) summary.matrix = validateNativePipelineResults(core.inner.native);
      summary.processExited = core.inner?.processExited;
      summary.unitExited = core.ownedUnitExited;
      summary.dataCleaned = core.inner?.ownedDatadirRemoved;
      if (execution.status === 0) {
        const native = core.inner.native;
        const cases = native.modes[0].cases;
        const committed = cases.find(row => row.scenario === 'create-after-commit');
        const failedCreate = committed.events.find(event => event.error);
        summary.findings = [{
          id: 'MCP-NATIVE-POSTCOMMIT-ERROR-MASKING',
          reproduced: failedCreate.error.includes('Transaction is already completed'),
          persisted: committed.persistenceRetained,
          sourceClass: native.classes.transaction.name,
          sourceClassSha256: native.classes.transaction.sha256,
          effect: 'A successful commit is followed by an exception; completed-transaction rollback masks the original error',
        }, {
          id: 'MCP-NATIVE-SYSUPDATE-AUTOCOMMIT',
          reproduced: cases.find(row => row.scenario === 'update-after-sql').persistenceRetained,
          effect: 'MCP UNKNOWN execute plus sysUpdate does not introduce a REQUIRED action transaction',
        }];
        summary.inputDtoClasses = [...new Set(cases.flatMap(row => row.events ? row.events.flatMap(event => event.trace) : row.trace)
          .filter(call => call.op === 'native-action-before').map(call => call.dtoClass))];
      }
    }
    const inventory = [];
    const visit = relative => {
      for (const entry of fs.readdirSync(path.join(directory, relative), { withFileTypes: true })) {
        const name = path.posix.join(relative, entry.name);
        if (entry.isDirectory()) visit(name);
        else {
          assert.ok(entry.isFile() && !entry.isSymbolicLink());
          const target = path.join(directory, name);
          assert.equal(fs.statSync(target).mode & 0o077, 0);
          inventory.push({ path: name, sha256: fileHash(target), bytes: fs.statSync(target).size });
        }
      }
    };
    visit('');
    const seal = encode({ combinationSha, providerSha, predecessorSha, predecessorReportSha, files: inventory });
    fs.writeFileSync(`${directory}/wrapper-manifest.private.json`, seal, { mode: 0o600, flag: 'wx' });
    summary.seal = { path: 'wrapper-manifest.private.json', sha256: hash(seal), files: inventory.length };
    fs.writeFileSync(`${directory}/wrapper-report.private.json`, encode(summary), { mode: 0o600, flag: 'wx' });
    assert.equal(fileHash(filename), hash(executedSource));
    assert.equal(fileHash(path.join(workspace, 'scripts/tests/rehearse-owned-mcp-native-pipeline.test.mjs')), hash(executedTest));
    assert.equal(fileHash(predecessor), predecessorSha);
    assert.equal(fileHash(predecessorReport), predecessorReportSha);
    assert.equal(execution.status, 0, 'Native pipeline failed; inspect private receipts');
    return summary;
  } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === filename) {
  try {
    const { values } = parseArgs({ strict: true, options: { output: { type: 'string' } } });
    const report = await rehearseNativePipeline({ output: values.output });
    console.log(JSON.stringify({ status: report.status, matrix: report.matrix,
      report: `${path.resolve(values.output)}/wrapper-report.private.json`,
      reportSha256: fileHash(`${path.resolve(values.output)}/wrapper-report.private.json`) }));
  } catch {
    console.error('Owned native MCP pipeline failed; inspect private output evidence');
    process.exitCode = 1;
  }
}
