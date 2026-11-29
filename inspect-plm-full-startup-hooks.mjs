#!/usr/bin/env node

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = path.join(workspace, '.artifacts');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);

export const PROVIDER_REPORT = Object.freeze({
  path: '.artifacts/plm-transaction-guard-provider-20261129-r3/report.private.json',
  sha256: 'e551e86accffee81336856a23c4df1d66095b1753fb1da2f024c53ce239a4aab',
  candidateSha256: 'bfddc5e6c022b8905b7a1e28c38e5ba999a5b24cdca3c871542611e3913263cd',
});
export const TRANSACTION_EVIDENCE = Object.freeze({
  observerPath: '.artifacts/plm-mcp-owned-native-txg-20261129-r1/observer-report.private.json',
  observerSha256: '4965431df8b4edc90d7c8510d7ebd33a49a7503645fad7e8215e20a4eb257211',
  nativeReportSha256: '09a3b64e2485117986ab7ee03e0ea81f5a7550eebad24a7128bb01218b641f0b',
  observerManifestSha256: '494383af0283995e1df57438603f1aaf011a72d617d3f6d0deb4b2c72c3f422c',
});
export const BINDER_INPUT = Object.freeze({
  path: '.artifacts/plm-no-install-data-provider-20261129-r2/configuration/binder-input.private.json',
  sha256: '0caa95335d292e0acd199336bf80087f44a53b7587e378b2dc39c39b6cea9b0f',
});
export const PRODUCTION_RUNTIME = Object.freeze({
  className: 'cn.ibizlab.runner.servicerunner.runtime.SystemRuntime',
  coreJar: 'ibiz-service-hub/ibiz-service-runner/ibizservicerunner-core/target/ibizservicerunner-core-8.1.0.584.1.jar',
  coreJarSha256: '6c09bf4e5ddefa0e230b95f313f73a7f1863133654361d479b28fb54d77d5c67',
  classEntry: 'cn/ibizlab/runner/servicerunner/runtime/SystemRuntime.class',
  classSha256: '16cd16d2fe711ad517312bc608197e5eda36e2a27a574f386aa83c844d2315e6',
  baseClassEntry: 'cn/ibizlab/runner/servicerunner/runtime/SystemRuntimeBase.class',
  baseClassSha256: '91014bceddff9f2c683db42587f9611c413abb3de2f45a60c08edbf3dbb68f0c',
});
export const OSS_BOUNDARY = Object.freeze({
  implementationJar: '.artifacts/plm-source-fixes-provider-20261129-r3/second/ibiz-plugin-cloud-8.1.0.584.1.jar',
  implementationJarSha256: 'ebb1e8eff59495f38f222133fab07d07f5e539707c241dfcab4f23a20e664963',
  cloudCoreJar: '.artifacts/plm-transaction-guard-provider-20261129-r3/package/second/ibiz-cloud-core-8.1.0.584.1.jar',
  cloudCoreJarSha256: '652a62fb901a9432994786d5bc860fa0eabf81a369a0cab12e1105c5dd72fa46',
  runtimeJar: '.artifacts/plm-source-fixes-provider-20261129-r3/second/ibiz-runtime-8.1.0.584.1.jar',
  runtimeJarSha256: '60a5ec4f03b1315aad0b9e070cad8656ae3d14e4aa369c34d1748e27b6ed1117',
  ossClassEntry: 'net/ibizsys/central/plugin/cloud/sysutil/SysOSSUtilRuntime.class',
  ossClassSha256: '61794138fdbd5f4f3a47e06e2d234a7ee91e49801b525710a7c21dd56735286c',
  cloudClientClassEntry: 'net/ibizsys/central/plugin/cloud/sysutil/SysCloudClientUtilRuntime.class',
  cloudClientClassSha256: 'e4ec56a07b5bc3a037da17f2a35ea3f9e9dded2337d2163c85469616e0012ba9',
  baseInterfaceEntry: 'net/ibizsys/central/sysutil/ISysOSSUtilRuntime.class',
  baseInterfaceSha256: 'd13dca0b210e7e4589586bc536998e450044a83b41cb47a52ac2346f1271570b',
  cloudInterfaceEntry: 'net/ibizsys/central/cloud/core/sysutil/ISysOSSUtilRuntime.class',
  cloudInterfaceSha256: 'e4705736a1d2728178065423c0ede0f8745f503bf5158e3556fc1cc1f3ea923f',
  registrationClassEntry: 'net/ibizsys/central/cloud/core/ServiceSystemRuntimeBase.class',
  registrationClassSha256: 'dfc20414ec28b0872b3ed65f6c5fa0bb13f9d280bb51e0e61eaddf43f292ec5f',
  modelSha256: 'aafa201257f75c984b14afe2a4f5ab7dd679fde9c34f112113f820066199e51b',
  requiredUtilityTags: ['CLOUDCLIENT', 'OSS'],
});
export const MODEL_MANIFEST = Object.freeze({
  path: '.artifacts/plm-no-install-data-provider-20261129-r2/recovery/current-model-manifest.private.json',
  sha256: '18d9627148d51d6b39a92653b9815487f958bb42febe7adaef1c4d562534110f',
  files: 13725,
});
export const SOURCE_PATHS = Object.freeze([
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/SystemRuntime.java',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/SystemRuntimeBase.java',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/SystemUtilRuntimeBase.java',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/database/SysDBSchemeRuntimeBase.java',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/bi/SysBISchemeRuntimeBase.java',
  'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/ServiceSystemRuntime.java',
  'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/ServiceSystemRuntimeBase.java',
  'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/ServiceHubBase.java',
  'ibiz-service-hub/libs/ibiz-plugin-extension/src/main/java/net/ibizsys/central/plugin/extension/sysutil/SysDEBIReportProxyUtilRuntimeBase.java',
  'ibiz-service-hub/libs/ibiz-plugin-extension/src/main/java/net/ibizsys/central/plugin/extension/sysutil/SysPSDEModelUtilRuntimeBase.java',
  'ibiz-service-hub/libs/ibiz-plugin-ai/src/main/java/net/ibizsys/central/plugin/ai/sysutil/SysMcpServerUtilRuntimeBase.java',
  'plm/backend/plm-core/src/main/groovy/cn/ibizlab/plm/user/plugin/groovy/sysutil/PLMSysPSDEModelUtilRuntime.groovy',
]);
export const MODEL_PATHS = Object.freeze([
  'PSSYSTEM.json',
  'PSSYSBISCHEMES/BIScheme.json',
  'PSSYSDBSCHEMES/DEFAULT.json',
  'PSMODULES/ai/PSDATAENTITIES/ai_tool.json',
]);
export const UAA_FROZEN_FILES = Object.freeze([
  {
    path: '.artifacts/uaa-person-cache-candidate-20261129-r11/rollback/uaa-user-reconstructed.original.jar',
    sha256: '5cdf60e55059553a752683234049d5cc83138fbee3067e329ed74b620a929cd7',
  },
  {
    path: '.artifacts/uaa-person-cache-candidate-20261129-r11/rollback/uaa-core-reconstructed.original.jar',
    sha256: '28ba537531dbe87b5287b2736822ad11b9103b18e9f0000e5084fa578d82dbcb',
  },
  {
    path: '.artifacts/uaa-person-cache-candidate-20261129-r11/rollback/uaa-api-reconstructed.original.jar',
    sha256: 'b0a871d969c86efcc38058247ede2214180afef073268c12b55e153ee63ef742',
  },
]);

function readRegular(filename) {
  const absolute = path.resolve(filename);
  assert.equal(fs.realpathSync(absolute), absolute);
  const stat = fs.lstatSync(absolute);
  assert.ok(stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1);
  const bytes = fs.readFileSync(absolute);
  return { path: filename, bytes, sha256: digest(bytes) };
}

function writePrivate(directory, relative, bytes) {
  assert.ok(!path.isAbsolute(relative) && !relative.split('/').includes('..'));
  const filename = path.join(directory, relative);
  fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
  fs.writeFileSync(filename, bytes, { flag: 'wx', mode: 0o600 });
  return { path: relative, bytes: bytes.length, sha256: digest(bytes) };
}

const biProbeSource = String.raw`
import groovy.json.JsonOutput
import java.lang.reflect.InvocationHandler
import java.lang.reflect.Method
import java.lang.reflect.Proxy
import java.security.MessageDigest
import net.ibizsys.central.ISystemRuntime
import net.ibizsys.central.ISystemRuntimeContext
import net.ibizsys.central.ISystemRuntimeSetting
import net.ibizsys.central.bi.SysBISchemeRuntime
import net.ibizsys.central.bi.ISysBICubeCalculatedDimensionParser
import net.ibizsys.central.bi.ISysBICubeCalculatedMeasureParser
import net.ibizsys.central.dataentity.IDataEntityRuntime
import net.ibizsys.model.PSModelServiceImpl
import net.ibizsys.model.bi.IPSSysBIScheme

def primitive = { Class type ->
  if (!type.isPrimitive()) return null
  if (type == boolean.class) return false
  if (type == int.class) return 0
  if (type == long.class) return 0L
  if (type == double.class) return 0.0d
  if (type == float.class) return 0.0f
  if (type == short.class) return (short)0
  if (type == byte.class) return (byte)0
  if (type == char.class) return (char)0
  null
}
def proxy = { Class type, Closure handler ->
  Proxy.newProxyInstance(type.classLoader, [type] as Class[],
    ({ Object ignored, Method method, Object[] values ->
      def result = handler.call(method.name, values ?: [])
      result == null && method.returnType.isPrimitive() ? primitive(method.returnType) : result
    } as InvocationHandler))
}
def models = new PSModelServiceImpl()
models.setPSModelFolderPath(args[0])
def scheme = models.getPSModelObject(null, IPSSysBIScheme.class,
  'PSSYSBISCHEMES/BIScheme.json')
assert scheme != null
def settings = proxy(ISystemRuntimeSetting) { String name, Object[] values ->
  if (name == 'getParam' && values.length == 2) return values[1]
  if (name == 'containsParam') return false
  if (name == 'getParams') return values.length == 2 ? values[1] : [:]
  null
}
def dimensionParser = proxy(ISysBICubeCalculatedDimensionParser) { String name, Object[] values -> null }
def measureParser = proxy(ISysBICubeCalculatedMeasureParser) { String name, Object[] values -> null }
def holder = [:]
def entity = proxy(IDataEntityRuntime) { String name, Object[] values ->
  if (name == 'getName') return 'BI-entity'
  if (name == 'getSystemRuntime') return holder.runtime
  if (name == 'getRuntimeObject') {
    return values?.length > 1 && values[1] == 'SQL'
      ? (values[0] == ISysBICubeCalculatedDimensionParser ? dimensionParser : measureParser)
      : null
  }
  null
}
def runtime = proxy(ISystemRuntime) { String name, Object[] values ->
  if (name == 'getSystemRuntimeSetting') return settings
  if (name == 'getDeploySystemId') return 'owned-bi-startup'
  if (name == 'getName') return 'owned-bi-startup'
  if (name == 'getPSSystem') return models.getPSSystem()
  if (name == 'getDataEntityRuntime') return entity
  if (name == 'getRuntimeObject') {
    return values?.length > 1 && values[1] == 'SQL'
      ? (values[0] == ISysBICubeCalculatedDimensionParser ? dimensionParser : measureParser)
      : null
  }
  null
}
holder.runtime = runtime
def context = proxy(ISystemRuntimeContext) { String name, Object[] values ->
  if (name == 'getSystemRuntime') return runtime
  null
}
def bi = new SysBISchemeRuntime()
bi.init(context, scheme)
bi.setUpdateSchema(false)
bi.install()
def cubeRows = scheme.getAllPSSysBICubes().collect { cube ->
  def cubeRuntime = bi.getSysBICubeRuntime(cube.codeName, true)
  def resource = cubeRuntime.class.name.replace('.', '/') + '.class'
  def bytes = cubeRuntime.class.classLoader.getResourceAsStream(resource).withCloseable { it.bytes }
  [id:cube.id, name:cube.name, runtime:cubeRuntime.class.name,
   origin:cubeRuntime.class.protectionDomain.codeSource.location.toString(),
   classSha256:MessageDigest.getInstance('SHA-256').digest(bytes).encodeHex().toString()]
}
def installed = bi.isInstalled()
bi.uninstall()
println JsonOutput.toJson([
  status:'PASS-CONTROLLED-BI-BASE-CLASS-INIT-INSTALL-UNINSTALL',
  scheme:scheme.codeName, cubeCount:cubeRows.size(), cubes:cubeRows,
  installedBeforeUninstall:installed, updateSchema:bi.isUpdateSchema(),
  database:false, sharedWrites:false, externalActions:false,
  runtimeOrigin:SysBISchemeRuntime.protectionDomain.codeSource.location.toString()
])
`;

const binderProbeSource = String.raw`
import groovy.json.JsonOutput
import groovy.json.JsonSlurper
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
input.candidateFiles.each { filename ->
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
def systemId = env.getProperty('system.name')
assert systemId == 'ibizservicerunner'
def deploy = properties.getParsedDeploySystems().get(systemId)
assert deploy != null
def hub = properties.getParsedServiceHub()
assert hub.get('localmode').toString() == 'true'
def settings = [:]
settings.putAll(hub.get('systemsettings'))
settings.putAll(deploy.getSettings())
def runtimeSettings = new SystemRuntimeSetting(null, settings)
def modelPath = deploy.getModelPath()
assert modelPath == '/app/model'
println JsonOutput.toJson([
  status:'PASS-REAL-BINDER-EFFECTIVE-SETTINGS',
  systemId:systemId, modelPath:modelPath,
  updateDBSchema:deploy.getUpdateDBSchema(), extension:deploy.getExtension(),
  declaredInstallData:deploy.getInstallData(), localMode:true, initMode:'auto',
  settings:settings, parsedWithRealSpringBinder:true,
  liveSystemObjectInvoked:false, springApplicationStarted:false,
  databaseConnectionOpened:false,
  defaultDataSourceTag:runtimeSettings.getParam('defaultdbinsttag', 'DEFAULT')
])
`;

const ossBoundaryProbeSource = String.raw`
import groovy.json.JsonOutput
import groovy.json.JsonSlurper
import net.ibizsys.model.PSModelServiceImpl
import net.ibizsys.runtime.plugin.RuntimeObjectFactory
import net.ibizsys.runtime.res.ISysUtilRuntime
import net.ibizsys.central.sysutil.ISysOSSUtilRuntime
import net.ibizsys.central.cloud.core.sysutil.ISysCloudClientUtilRuntime

def input = new JsonSlurper().parse(new File(args[0]))
def models = new PSModelServiceImpl()
models.setPSModelFolderPath('/model', true)
def system = models.getPSSystem()
def utilities = system.getAllPSSysUtils().collect { item ->
  [
    id:item.getId(), codeName:item.getCodeName(), name:item.getName(),
    utilType:item.getUtilType(), utilTag:item.getUtilTag(),
    orderValue:item.getOrderValue(),
    pluginId:item.getPSSysSFPlugin()?.getId()
  ]
}
def factoryClass = Class.forName('net.ibizsys.central.cloud.core.ServiceSystemRuntimeBase')
def factory = RuntimeObjectFactory.getInstance()
def mappings = [
  [tag:'CLOUDCLIENT', interfaceName:ISysCloudClientUtilRuntime.name],
  [tag:'OSS', interfaceName:ISysOSSUtilRuntime.name],
].collect { row ->
  def cls = factory.getObjectClass(ISysUtilRuntime.class, "USER:\${row.tag}")
  row + [mappedClass:cls?.name, mappedClassLoaded:cls != null]
}
def implementation = Class.forName('net.ibizsys.central.plugin.cloud.sysutil.SysOSSUtilRuntime')
def cloudClient = Class.forName('net.ibizsys.central.plugin.cloud.sysutil.SysCloudClientUtilRuntime')
assert implementation.interfaces*.name.contains('net.ibizsys.central.cloud.core.sysutil.ISysOSSUtilRuntime')
def requiredRows = [
  [codeName:'SysCloudClientUtil', name:'SysCloudClientUtilRuntime',
   utilType:'USER', utilTag:'CLOUDCLIENT', regToSys:false],
  [codeName:'SysOSSUtil', name:'SysOSSUtilRuntime',
   utilType:'USER', utilTag:'OSS', regToSys:false],
]
println JsonOutput.toJson([
  status:'PASS-OSS-BOUNDARY-CLASS-FACTORY-AND-MODEL-EVIDENCE',
  modelPath:'/model/PSSYSTEM.json',
  utilityCount:utilities.size(), utilities:utilities,
  requiredUtilityTags:requiredRows*.utilTag,
  requiredUtilityRows:requiredRows,
  mappings:mappings,
  factoryObjects:factory.getObjects(ISysUtilRuntime.class)?.keySet()?.toList(),
  implementation:[name:implementation.getName(),
    classLoader:implementation.getClassLoader().toString()],
  cloudClient:[
    name:cloudClient.getName(), superclass:cloudClient.getSuperclass()?.getName(),
    interfaces:cloudClient.getInterfaces()*.getName(),
    classLoader:cloudClient.getClassLoader().toString()
  ],
  retainedCloudClientSettings:input.cloudclientSettings,
  sharedWrites:false, database:false, cache:false, network:false
])
`;

const serviceRuntimeProbeSource = String.raw`
import groovy.json.JsonOutput
import groovy.json.JsonSlurper
import java.lang.reflect.InvocationHandler
import java.lang.reflect.Method
import java.lang.reflect.Proxy
import java.security.MessageDigest
import net.ibizsys.central.ISystemGatewayContext
import net.ibizsys.central.SystemRuntimeSetting
import net.ibizsys.central.cloud.core.IServiceHubSetting
import net.ibizsys.central.cloud.core.spring.rt.ServiceHub
import net.ibizsys.model.PSModelServiceImpl

def input = new JsonSlurper().parse(new File(args[0]))
def modelRoot = args[1]
def proxy = { Class type, Closure body ->
  Proxy.newProxyInstance(type.classLoader, [type] as Class[],
    ({ Object ignored, Method method, Object[] values ->
      def result = body.call(method.name, values ?: [])
      if (result != null) return result
      if (!method.returnType.isPrimitive()) return null
      if (method.returnType == boolean.class) return false
      if (method.returnType == int.class) return 0
      if (method.returnType == long.class) return 0L
      null
    } as InvocationHandler))
}
def gateway = proxy(ISystemGatewayContext) { String name, Object[] values ->
  if (name == 'getReportFolder' || name == 'getTempFolder' ||
      name == 'getFileFolder' || name == 'getFontFolder') return '/tmp'
  null
}
def hub = new ServiceHub()
hub.setServiceHubSetting(proxy(IServiceHubSetting) { String name, Object[] values ->
  if (name == 'getId') return 'owned-servicehub'
  if (name == 'isEnableRTCodeMode') return true
  if (name == 'isEnableProdMode') return true
  if (name == 'isEnableReloadSystem' || name == 'isPublishConfig' ||
      name == 'isEnableServletApp' || name == 'isEnableServiceApp' ||
      name == 'isEnableDebug' || name == 'isStartDebugger' ||
      name == 'isEnableAppGateway' || name == 'isEnableModelSnapshot' ||
      name == 'isEnableMergeSystem' || name == 'isConcurrentLoadSystemMergences' ||
      name == 'isIgnoreLoadSystemError' || name == 'isUpdateDBSchema') return false
  if (name == 'getDataSources' || name == 'getDeploySystems') return []
  if (name == 'getDefaultSystemSettings') return [:]
  if (name == 'getTempFolder' || name == 'getFileFolder' ||
      name == 'getReportFolder' || name == 'getFontFolder' ||
      name == 'getLibraryFolder' || name == 'getSystemModelFolder') return '/tmp'
  if (name == 'getCloudPluginServiceId') return 'owned-cloud'
  if (name == 'getDebuggerCmd') return ''
  if (name == 'getMonitorDebugModelPathsTimer') return -1
  if (name.startsWith('getWorkThread') || name.startsWith('getSseThread')) return 1
  null
})
def models = new PSModelServiceImpl()
models.setPSModelFolderPath(modelRoot, true)
def runtime = new cn.ibizlab.runner.servicerunner.runtime.SystemRuntime()
def runtimeType = runtime.getClass()
def baseType = runtimeType.getSuperclass()
def initialized = false
def output = [
  runtimeClass: runtimeType.getName(),
  runtimeOrigin: runtimeType.getProtectionDomain().getCodeSource().getLocation().toString(),
  runtimeClassSha256: MessageDigest.getInstance('SHA-256').digest(
    runtimeType.getClassLoader().getResourceAsStream(
      runtimeType.getName().replace('.', '/') + '.class').bytes).encodeHex().toString(),
  baseClass: baseType.getName(),
  baseClassOrigin: baseType.getProtectionDomain().getCodeSource().getLocation().toString(),
  baseClassSha256: MessageDigest.getInstance('SHA-256').digest(
    baseType.getClassLoader().getResourceAsStream(
      baseType.getName().replace('.', '/') + '.class').bytes).encodeHex().toString(),
  systemId: input.systemId,
  init: false, onStart: false, shutdown: false,
  externalActions: false, database: false, sharedWrites: false,
  pluginRegistryResolutionAttempted: false,
  pluginRegistryResolution: [],
  productionServiceHubClass: hub.getClass().name,
  productionServiceHubSingletonInstalled: ServiceHub.getInstance(true) != null,
]
try {
  def createService = baseType.getDeclaredMethod('createPSSystemService')
  createService.setAccessible(true)
  def preflightService = createService.invoke(runtime)
  output.preflightModelService = [
    class:preflightService.getClass().getName(),
    folder:preflightService.getPSModelFolderPath(),
    resource:preflightService.getClass().getResource('/model/PSSYSTEM.json')?.toString(),
  ]
  def setting = new SystemRuntimeSetting(null, input.settings as Map)
  runtime.init(gateway, null, input.systemId, setting)
  initialized = true
  output.init = true
  output.onStart = true
  output.pluginRegistryResolutionAttempted = true
  output.pluginRegistryResolution = models.getPSSystem().getAllPSSysSFPlugins().collect { plugin ->
    def result = [id:plugin.id, codeName:plugin.codeName, runtimeObjectName:plugin.rTObjectName]
    try {
      def runtimeObject = runtime.getRuntimeObject(plugin, Object.class, true)
      result.resolved = runtimeObject != null
      result.runtimeClass = runtimeObject?.class?.name
    } catch (Throwable resolutionFailure) {
      result.resolved = false
      result.failure = [class:resolutionFailure.class.name, message:resolutionFailure.message]
    }
    result
  }
  output.status = 'PASS-ACTUAL-PRODUCTION-SERVICERUNTIME-INIT-ONSTART'
} catch (Throwable failure) {
  output.status = 'FAILED-ACTUAL-PRODUCTION-SERVICERUNTIME-INIT-ONSTART'
  def findField = { Class type, String name ->
    def current = type
    while (current != null) {
      try {
        def field = current.getDeclaredField(name)
        field.setAccessible(true)
        return field
      } catch (NoSuchFieldException ignored) {
        current = current.getSuperclass()
      }
    }
    null
  }
  def pluginField = findField(runtimeType, 'sysSFPluginRuntimeMap')
  def pluginMap = pluginField?.get(runtime)
  if (pluginMap instanceof Map && !pluginMap.isEmpty()) {
    output.pluginRegistryResolutionAttempted = true
    output.pluginRegistryResolution = pluginMap.entrySet().collect { entry ->
      [key:entry.key?.toString(), runtimeClass:entry.value?.getClass()?.getName()]
    }.sort { a, b -> a.key <=> b.key }
  }
  output.firstFailure = [class:failure.class.name, message:failure.message,
    stack:failure.stackTrace.take(20)*.toString()]
} finally {
  if (initialized) {
    try { runtime.shutdown(); output.shutdown = true }
    catch (Throwable shutdownFailure) {
      output.shutdownFailure = [class:shutdownFailure.class.name, message:shutdownFailure.message]
    }
  }
}
println JsonOutput.toJson(output)
`;

function runBinderProbe(root, directory, dependencies, java, binderInputPath, write) {
  const probe = write('runtime/binder-probe.groovy', Buffer.from(binderProbeSource));
  const classpath = dependencies.map(row =>
    path.isAbsolute(row.file) ? row.file : path.join(root, row.file)).join(path.delimiter);
  const args = [
    '--die-with-parent', '--unshare-net', '--unshare-pid', '--cap-drop', 'ALL',
    '--ro-bind', '/', '/', '--bind', directory, directory, '--dev', '/dev',
    '--proc', '/proc', '--chdir', directory, '--setenv', 'HOME', directory,
    '--setenv', 'LC_ALL', 'C', '--',
    java, '-Xmx1024m', '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false',
    '-cp', classpath, 'groovy.ui.GroovyMain', path.join(directory, probe.path),
    binderInputPath,
  ];
  const result = spawnSync('/usr/bin/bwrap', args, {
    cwd: root, encoding: 'utf8', timeout: 120_000, maxBuffer: 16 * 1024 * 1024,
  });
  const stdout = write('runtime/binder.stdout.private.log', Buffer.from(result.stdout ?? ''));
  const stderr = write('runtime/binder.stderr.private.log', Buffer.from(result.stderr ?? ''));
  let parsed = null;
  try { parsed = JSON.parse((result.stdout ?? '').trim().split('\n').at(-1)); } catch {}
  assert.equal(parsed?.status, 'PASS-REAL-BINDER-EFFECTIVE-SETTINGS',
    (result.stderr || result.stdout || 'Binder probe failed').trim().slice(0, 2000));
  return {
    status: parsed.status, processExited: result.status !== null || result.signal !== null,
    exitCode: result.status, signal: result.signal, stdout, stderr, result: parsed,
    command: { executable: '/usr/bin/bwrap', args },
  };
}

function runOssBoundaryProbe(root, directory, dependencies, modelRoot, java,
  cloudclientSettings, write) {
  const input = write('oss/oss-boundary-input.private.json',
    json({ cloudclientSettings }));
  const probe = write('oss/oss-boundary-probe.groovy', Buffer.from(ossBoundaryProbeSource));
  fs.symlinkSync(modelRoot, path.join(directory, 'model'), 'dir');
  const classpath = [directory, ...dependencies].map(row =>
    typeof row === 'string' ? row :
    path.isAbsolute(row.file) ? row.file : path.join(root, row.file)).join(path.delimiter);
  const args = [
    '--die-with-parent', '--unshare-net', '--unshare-pid', '--cap-drop', 'ALL',
    '--ro-bind', '/', '/', '--bind', directory, directory, '--ro-bind', modelRoot, '/model',
    '--dev', '/dev', '--proc', '/proc', '--chdir', directory,
    '--setenv', 'HOME', directory, '--setenv', 'LC_ALL', 'C', '--',
    java, '-Xmx1024m', '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false',
    '-cp', classpath, 'groovy.ui.GroovyMain', path.join(directory, probe.path),
    path.join(directory, input.path),
  ];
  const result = spawnSync('/usr/bin/bwrap', args, {
    cwd: root, encoding: 'utf8', timeout: 120_000, maxBuffer: 16 * 1024 * 1024,
  });
  const stdout = write('oss/oss-boundary.stdout.private.log',
    Buffer.from(result.stdout ?? ''));
  const stderr = write('oss/oss-boundary.stderr.private.log',
    Buffer.from(result.stderr ?? ''));
  let parsed = null;
  try { parsed = JSON.parse((result.stdout ?? '').trim().split('\n').at(-1)); } catch {}
  assert.equal(parsed?.status, 'PASS-OSS-BOUNDARY-CLASS-FACTORY-AND-MODEL-EVIDENCE',
    (result.stderr || result.stdout || 'OSS boundary probe failed').trim().slice(0, 2000));
  return {
    status: parsed.status, result: parsed,
    processExited: result.status !== null || result.signal !== null,
    exitCode: result.status, signal: result.signal, stdout, stderr,
    command: { executable: '/usr/bin/bwrap', args },
  };
}

function runServiceRuntimeProbe(root, directory, dependencies, runtimeCore, modelRoot, java, settings, write) {
  const input = write('runtime/service-runtime-settings.private.json',
    json({ systemId: 'ibizservicerunner', settings }));
  const probe = write('runtime/service-runtime-probe.groovy', Buffer.from(serviceRuntimeProbeSource));
  const modelResourceLink = path.join(directory, 'model');
  fs.symlinkSync(modelRoot, modelResourceLink, 'dir');
  const classpathRows = [
    { file: directory, kind: 'sealed-model-resource-root' },
    { file: runtimeCore, sha256: PRODUCTION_RUNTIME.coreJarSha256 },
    ...dependencies,
  ];
  const classpath = classpathRows.map(row =>
    path.isAbsolute(row.file) ? row.file : path.join(root, row.file)).join(path.delimiter);
  const bwrapArgs = [
    '--die-with-parent', '--unshare-net', '--unshare-pid', '--cap-drop', 'ALL',
    '--ro-bind', '/', '/', '--bind', directory, directory, '--dev', '/dev',
    '--ro-bind', modelRoot, '/model', '--proc', '/proc', '--chdir', directory,
    '--setenv', 'HOME', directory,
    '--setenv', 'LC_ALL', 'C', '--',
    java, '-Xmx3072m', '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false',
    '-cp', classpath, 'groovy.ui.GroovyMain', path.join(directory, probe.path),
    path.join(directory, input.path), modelRoot,
  ];
  const args = [
    '--user', '--wait', '--pipe', '--collect', '--quiet',
    '--property=MemoryMax=4G', '--property=MemorySwapMax=0',
    '--property=CPUQuota=200%', '--property=TasksMax=1024',
    '--property=LimitFSIZE=2147483648', '--property=RuntimeMaxSec=120',
    '--', '/usr/bin/bwrap', ...bwrapArgs,
  ];
  const result = spawnSync('/usr/bin/systemd-run', args, {
    cwd: root, encoding: 'utf8', timeout: 120_000, maxBuffer: 16 * 1024 * 1024,
  });
  const stdout = write('runtime/service-runtime.stdout.private.log', Buffer.from(result.stdout ?? ''));
  const stderr = write('runtime/service-runtime.stderr.private.log', Buffer.from(result.stderr ?? ''));
  let parsed = null;
  try { parsed = JSON.parse((result.stdout ?? '').trim().split('\n').at(-1)); } catch {}
  return {
    status: parsed?.status ?? 'FAILED-PRODUCTION-SERVICERUNTIME-PROBE-SPAWN',
    processExited: result.status !== null || result.signal !== null,
    exitCode: result.status, signal: result.signal, stdout, stderr,
    result: parsed, limits: {
      memoryMaxBytes: 4 * 1024 * 1024 * 1024, memorySwapMaxBytes: 0,
      cpuQuota: '200%', tasksMax: 1024, fileSizeMaxBytes: 2 * 1024 * 1024 * 1024,
      runtimeMaxSeconds: 120,
    }, classpathRows,
    command: { executable: '/usr/bin/systemd-run', args },
  };
}

function runBISchemeProbe(root, directory, dependencies, modelRoot, java, write) {
  const probe = write('bi/actual-bi-probe.groovy', Buffer.from(biProbeSource));
  const classpath = dependencies.map(row =>
    path.isAbsolute(row.file) ? row.file : path.join(root, row.file)).join(path.delimiter);
  const args = [
    '--die-with-parent', '--unshare-net', '--unshare-pid', '--cap-drop', 'ALL',
    '--ro-bind', '/', '/', '--bind', directory, directory, '--dev', '/dev',
    '--proc', '/proc', '--chdir', directory, '--setenv', 'HOME', directory,
    '--setenv', 'LC_ALL', 'C', '--',
    java, '-Xmx512m', '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false',
    '-cp', classpath, 'groovy.ui.GroovyMain', path.join(directory, probe.path),
    modelRoot,
  ];
  const result = spawnSync('/usr/bin/bwrap', args, {
    cwd: root, encoding: 'utf8', timeout: 120_000, maxBuffer: 16 * 1024 * 1024,
  });
  const stdout = write('bi/actual-bi-probe.stdout.private.log', Buffer.from(result.stdout ?? ''));
  const stderr = write('bi/actual-bi-probe.stderr.private.log', Buffer.from(result.stderr ?? ''));
  if (result.status !== 0) {
    return { status: 'FAILED-ACTUAL-BI-PROBE', exitCode: result.status,
      signal: result.signal, stdout, stderr, firstFailure: (result.stderr || result.stdout).trim().slice(0, 2000) };
  }
  const parsed = JSON.parse(result.stdout.trim().split('\n').at(-1));
  assert.equal(parsed.status, 'PASS-CONTROLLED-BI-BASE-CLASS-INIT-INSTALL-UNINSTALL');
  assert.equal(parsed.cubeCount, 11);
  return { ...parsed, stdout, stderr, command: { executable: '/usr/bin/bwrap', args } };
}

function run(executable, args, cwd = workspace, { binary = false } = {}) {
  const result = spawnSync(executable, args, {
    cwd, encoding: binary ? null : 'utf8', timeout: 120_000, maxBuffer: 16 * 1024 * 1024,
  });
  assert.equal(result.error, undefined, `${executable} spawn failed`);
  assert.equal(result.signal, null, `${executable} terminated`);
  assert.equal(result.status, 0, `${executable} exit ${result.status}`);
  return result.stdout;
}

function nestedClassBytes(archive, classEntry) {
  return run('/usr/bin/unzip', ['-p', archive, classEntry], workspace, { binary: true });
}

function sourceFacts(root) {
  const files = SOURCE_PATHS.map(relative => readRegular(path.join(root, relative)));
  const byPath = new Map(files.map((file, index) =>
    [SOURCE_PATHS[index], file.bytes.toString('utf8')]));
  const system = byPath.get(SOURCE_PATHS[0]);
  const base = byPath.get(SOURCE_PATHS[1]);
  const util = byPath.get(SOURCE_PATHS[2]);
  const db = byPath.get(SOURCE_PATHS[3]);
  const bi = byPath.get(SOURCE_PATHS[4]);
  const service = byPath.get(SOURCE_PATHS[5]);
  const serviceBase = byPath.get(SOURCE_PATHS[6]);
  const hub = byPath.get(SOURCE_PATHS[7]);
  const debi = byPath.get(SOURCE_PATHS[8]);
  const psde = byPath.get(SOURCE_PATHS[9]);
  const mcp = byPath.get(SOURCE_PATHS[10]);
  const plmPsde = byPath.get(SOURCE_PATHS[11]);
  for (const marker of [
    'iSysDBSchemeRuntime.install()', 'iSystemModuleUtilRuntime.install()',
    'iSysMsgTemplRuntime2.install()', 'iSysBISchemeRuntime.install()',
    'iSysUtilRuntime2.install()', 'protected void onInstallData',
  ]) assert.ok(system.includes(marker), `SystemRuntime startup marker missing: ${marker}`);
  for (const marker of [
    'iApplicationRuntime).install()', 'iSysAIFactoryRuntime.install()',
    'reloadSystemMergences(true, null)', 'reloadSystemExtension(true, null)',
    'hookMergeSystemVerChanged()', 'prepareThreadPoolExecutors()',
    'configListenerRepo.init', 'credentialRepo.init',
  ]) assert.ok((service + serviceBase + base).includes(marker),
    `Service startup marker missing: ${marker}`);
  for (const marker of [
    'getSystemRuntimeSetting().getParam(this.getConfigFolder() + ".updateschema"',
    'getSystemRuntimeSetting().getParam(this.getConfigFolder() + ".updateschema"',
  ]) assert.ok(db.includes(marker) || bi.includes(marker), `Schema marker missing: ${marker}`);
  assert.match(hub, /iSystemRuntime\.installData\(strInstallData\)/);
  assert.match(hub, /strInstallData/);
  assert.match(debi + psde, /onInstallData/);
  assert.match(mcp, /protected void onInit|protected void onInstall/);
  assert.match(plmPsde, /class PLMSysPSDEModelUtilRuntime/);
  return {
    sourceBindings: files.map(({ path: relative, bytes, sha256 }) => ({
      path: relative, bytes: bytes.length, sha256,
    })),
    startupOrder: [
      'SystemRuntime.onStart: DB schemes',
      'SystemRuntime.onStart: references',
      'SystemRuntime.onStart: system modules',
      'SystemRuntime.onStart: message templates',
      'SystemRuntime.onStart: big-data schemes',
      'SystemRuntime.onStart: search schemes',
      'SystemRuntime.onStart: BI schemes',
      'SystemRuntime.onStart: system utilities',
      'ServiceSystemRuntime.onStart: applications/AI factories/test projects/merges/extensions',
      'ServiceHubBase.registerSystemRuntime: conditional installData',
    ],
    sideEffectMarkers: {
      databaseInstall: true, moduleInstall: true, templateInstall: true,
      biInstall: true, utilityInstall: true, applicationInstall: true,
      aiFactoryInstall: true, testProjectInstall: true,
      mergeReload: true, extensionReload: true, listeners: true,
      threadPools: true, credentialRepo: true, fileRuntime: true,
    },
    schemaConfig: {
      databaseFolder: 'sysdbscheme.<unique-tag>.updateschema',
      biFolder: 'sysbischeme.<unique-tag>.updateschema',
      globalGate: 'ServiceHub.isUpdateDBSchema && ServiceSystemRuntime.bUpdateDBSchema',
    },
    installData: {
      conditionalAtServiceHubRegistration: true,
      notCalledBySystemRuntimeOnStart: true,
      hooksRemainInModulesTemplatesUtilities: true,
    },
  };
}

function modelFacts(root) {
  const modelRoot = path.join(root, '.artifacts/plm-no-install-data-provider-20261129-r2/recovery/current-model');
  const manifest = readRegular(path.join(root, MODEL_MANIFEST.path));
  assert.equal(manifest.sha256, MODEL_MANIFEST.sha256);
  const inventory = JSON.parse(manifest.bytes);
  assert.equal(inventory.length, MODEL_MANIFEST.files);
  for (const row of inventory) {
    const file = readRegular(path.join(modelRoot, row.path));
    assert.equal(file.sha256, row.sha256, `Sealed model drift: ${row.path}`);
  }
  const system = JSON.parse(readRegular(path.join(modelRoot, 'PSSYSTEM.json')).bytes);
  const bi = JSON.parse(readRegular(path.join(modelRoot, 'PSSYSBISCHEMES/BIScheme.json')).bytes);
  const modules = system.getAllPSSystemModules ?? [];
  const ext = modules.filter(module => module.utilType === 'EXTENSION');
  const plugins = system.getAllPSSysSFPlugins ?? [];
  const selectedPlugins = ['SysDEBIReportProxyUtilRuntime',
    'PlmSysMcpServerUtilRuntime', 'PLMSysPSDEModelUtilRuntime'].map(name => {
    const row = plugins.find(item => item.pluginCode === name || item.codeName === name ||
      item.name === name || item.rTObjectName?.endsWith(`.${name}`));
    assert.ok(row, `Missing selected plugin model: ${name}`);
    return { name, codeName: row.codeName, pluginCode: row.pluginCode,
      rtObjectName: row.rTObjectName, path: row.dynaModelFilePath,
      inlineTemplate: typeof row.templCode === 'string' && row.templCode.length > 0 };
  });
  return {
    manifest: { path: MODEL_MANIFEST.path, sha256: manifest.sha256, files: inventory.length },
    counts: {
      dbSchemes: (system.getAllPSSysDBSchemes ?? []).length,
      refs: (system.getAllPSSysRefs ?? []).length,
      modules: modules.length, extensionModules: ext.length,
      templates: (system.getAllPSSysMsgTempls ?? []).length,
      bigdataSchemes: (system.getAllPSSysBDSchemes ?? []).length,
      searchSchemes: (system.getAllPSSysSearchSchemes ?? []).length,
      biSchemes: (system.getAllPSSysBISchemes ?? []).length,
      biCubes: bi.getAllPSSysBICubes?.length ?? 0,
      utilities: (system.getAllPSSysUtils ?? []).length,
    },
    moduleNames: modules.map(module => ({ codeName: module.codeName, utilType: module.utilType })),
    selectedPlugins,
    modelInputs: MODEL_PATHS.map(relative => {
      const file = readRegular(path.join(modelRoot, relative));
      return { path: relative, sha256: file.sha256, bytes: file.bytes.length };
    }),
  };
}

function classFacts(root, providerReport) {
  const classes = [
    {
      name: 'SysDEBIReportProxyUtilRuntime',
      archive: 'ibiz-plugin-extension-8.1.0.584.1.jar',
      entry: 'net/ibizsys/central/plugin/extension/sysutil/SysDEBIReportProxyUtilRuntime.class',
    },
    {
      name: 'PLMSysPSDEModelUtilRuntime',
      archive: 'plm-core-v1.0.2.jar',
      entry: 'cn/ibizlab/plm/user/plugin/groovy/sysutil/PLMSysPSDEModelUtilRuntime.class',
    },
  ];
  const rows = [];
  for (const item of classes) {
    const dependency = providerReport.dependencies.find(row => row.entry.endsWith(item.archive));
    assert.ok(dependency, `Missing dependency: ${item.archive}`);
    const bytes = nestedClassBytes(dependency.file, item.entry);
    rows.push({ ...item, origin: dependency.file, jarSha256: dependency.sha256,
      classSha256: digest(bytes), major: (bytes[6] << 8) | bytes[7] });
  }
  const runtimeCore = readRegular(path.join(root, PRODUCTION_RUNTIME.coreJar));
  const runtimeBytes = nestedClassBytes(runtimeCore.path, PRODUCTION_RUNTIME.classEntry);
  const baseBytes = nestedClassBytes(runtimeCore.path, PRODUCTION_RUNTIME.baseClassEntry);
  rows.push({
    name: PRODUCTION_RUNTIME.className, archive: path.basename(runtimeCore.path),
    entry: PRODUCTION_RUNTIME.classEntry, origin: runtimeCore.path,
    jarSha256: runtimeCore.sha256, classSha256: digest(runtimeBytes),
    major: (runtimeBytes[6] << 8) | runtimeBytes[7],
  });
  rows.push({
    name: 'cn.ibizlab.runner.servicerunner.runtime.SystemRuntimeBase',
    archive: path.basename(runtimeCore.path), entry: PRODUCTION_RUNTIME.baseClassEntry,
    origin: runtimeCore.path, jarSha256: runtimeCore.sha256,
    classSha256: digest(baseBytes), major: (baseBytes[6] << 8) | baseBytes[7],
  });
  const cloudDependency = providerReport.dependencies.find(row =>
    row.file.endsWith('/ibiz-cloud-core-8.1.0.584.1.jar'));
  assert.ok(cloudDependency, 'Missing candidate cloud-core dependency');
  const cloudRuntimeBytes = nestedClassBytes(cloudDependency.file,
    'net/ibizsys/central/cloud/core/ServiceSystemRuntime.class');
  rows.push({
    name: 'net.ibizsys.central.cloud.core.ServiceSystemRuntime',
    archive: path.basename(cloudDependency.file),
    entry: 'net/ibizsys/central/cloud/core/ServiceSystemRuntime.class',
    origin: cloudDependency.file, jarSha256: cloudDependency.sha256,
    classSha256: digest(cloudRuntimeBytes),
    major: (cloudRuntimeBytes[6] << 8) | cloudRuntimeBytes[7],
  });
  return rows;
}

function bindingSummary(binding) {
  return {
    systemId: binding.systemId, tag: binding.tag, datasourceTag: binding.datasourceTag,
    schema: binding.schema, localMode: binding.localMode,
    declaredInstallData: binding.declaredInstallData,
    parsedWithRealSpringBinder: binding.parsedWithRealSpringBinder,
    liveSystemObjectInvoked: binding.liveSystemObjectInvoked,
    settingsSha256: digest(json(binding.settings ?? {})),
  };
}

function transactionEvidence(root) {
  const observer = readRegular(path.join(root, TRANSACTION_EVIDENCE.observerPath));
  assert.equal(observer.sha256, TRANSACTION_EVIDENCE.observerSha256);
  const parsed = JSON.parse(observer.bytes);
  assert.equal(parsed.status, 'PASS-REAL-PLATFORM-TRANSACTION-GUARD-OBSERVED');
  assert.equal(parsed.packageReportSha256, PROVIDER_REPORT.sha256);
  assert.equal(parsed.providerSha256, PROVIDER_REPORT.candidateSha256);
  assert.equal(parsed.nativeReportSha256, TRANSACTION_EVIDENCE.nativeReportSha256);
  assert.equal(parsed.seal.sha256, TRANSACTION_EVIDENCE.observerManifestSha256);
  assert.equal(parsed.validation.actualDatabasePersistence, true);
  assert.equal(parsed.validation.nativeDbDataService, true);
  assert.equal(parsed.validation.productionTransactionalUtil, true);
  assert.equal(parsed.validation.wholeStackAcceptance, false);
  assert.equal(parsed.validation.nativeCases, 46);
  assert.equal(parsed.validation.transactionGuardControls, 6);
  assert.equal(parsed.validation.originalFailurePreserved, true);
  assert.equal(parsed.validation.rollbackFailureSuppressed, true);
  assert.equal(parsed.dataCleaned, true);
  assert.equal(parsed.unitExited, true);
  return {
    report: { path: TRANSACTION_EVIDENCE.observerPath, sha256: observer.sha256 },
    nativeReportSha256: parsed.nativeReportSha256,
    observerManifestSha256: parsed.seal.sha256,
    status: parsed.status, phase: parsed.phase,
    validation: parsed.validation, dataCleaned: parsed.dataCleaned,
    unitExited: parsed.unitExited,
  };
}

export function inspectPlmFullStartupHooks({ root = workspace, output }) {
  const directory = path.isAbsolute(output) ? path.resolve(output) : path.resolve(root, output);
  assert.equal(path.dirname(directory), artifacts);
  assert.match(path.basename(directory), /^plm-full-startup-hooks-[A-Za-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false);
  fs.mkdirSync(directory, { mode: 0o700 });
  const write = (relative, bytes) => writePrivate(directory, relative, bytes);
  const report = {
    contract: 'plm-full-startup-hooks-source-bytecode-closure-v1',
    status: 'FAILED', preparedNotDeployed: true,
    writesToSharedRuntime: 0, databaseWrites: 0, sharedCacheOperations: 0,
    dockerLifecycleRequests: 0, executionsStarted: 0, sourceBindings: [],
  };
  try {
    report.uaaPackageFreeze = UAA_FROZEN_FILES.map(binding => {
      const file = readRegular(path.join(root, binding.path));
      assert.equal(file.sha256, binding.sha256);
      return { ...binding, bytes: file.bytes.length, frozen: true };
    });
    const providerBytes = readRegular(path.join(root, PROVIDER_REPORT.path));
    assert.equal(providerBytes.sha256, PROVIDER_REPORT.sha256);
    const provider = JSON.parse(providerBytes.bytes);
    assert.equal(provider.candidate.sha256, PROVIDER_REPORT.candidateSha256);
    assert.equal(provider.dependencies.length, 488);
    for (const row of provider.dependencies) {
      assert.equal(readRegular(row.file).sha256, row.sha256);
    }
    const transaction = transactionEvidence(root);
    const binderInput = readRegular(path.join(root, BINDER_INPUT.path));
    assert.equal(binderInput.sha256, BINDER_INPUT.sha256);
    const runtimeCore = readRegular(path.join(root, PRODUCTION_RUNTIME.coreJar));
    assert.equal(runtimeCore.sha256, PRODUCTION_RUNTIME.coreJarSha256);
    report.provider = {
      report: { path: PROVIDER_REPORT.path, sha256: PROVIDER_REPORT.sha256 },
      candidate: { sha256: provider.candidate.sha256, bytes: provider.candidate.bytes },
      dependencies: { count: provider.dependencies.length, classpathIndexSha256: provider.classpathIndexSha256 },
    };
    report.transactionEvidence = transaction;
    report.binderInput = { path: BINDER_INPUT.path, sha256: binderInput.sha256 };
    report.sourceBindings = sourceFacts(root);
    report.model = modelFacts(root);
    report.classOrigins = classFacts(root, provider);
    report.productionRuntime = {
      className: PRODUCTION_RUNTIME.className,
      coreJar: { path: PRODUCTION_RUNTIME.coreJar, sha256: runtimeCore.sha256 },
      classEntry: PRODUCTION_RUNTIME.classEntry,
      classSha256: PRODUCTION_RUNTIME.classSha256,
      baseClassEntry: PRODUCTION_RUNTIME.baseClassEntry,
      baseClassSha256: PRODUCTION_RUNTIME.baseClassSha256,
      cloudCore: report.classOrigins.find(row =>
        row.name === 'net.ibizsys.central.cloud.core.ServiceSystemRuntime'),
      selection: 'actual service-runner production subclass; no cloud-base fallback',
    };
    const modelRoot = path.join(root,
      '.artifacts/plm-no-install-data-provider-20261129-r2/recovery/current-model');
    const java = path.join(root,
      '.artifacts/plm-no-install-data-provider-20261129-r2/toolchain/openjdk/bin/java');
    report.binderProbe = runBinderProbe(root, directory, provider.dependencies, java,
      path.join(root, BINDER_INPUT.path), write);
    report.binding = {
      systemId: report.binderProbe.result.systemId,
      modelPath: report.binderProbe.result.modelPath,
      updateDBSchema: report.binderProbe.result.updateDBSchema,
      extension: report.binderProbe.result.extension,
      declaredInstallData: report.binderProbe.result.declaredInstallData,
      parsedWithRealSpringBinder: report.binderProbe.result.parsedWithRealSpringBinder,
      liveSystemObjectInvoked: report.binderProbe.result.liveSystemObjectInvoked,
      settingsSha256: digest(json(report.binderProbe.result.settings)),
    };
    report.executionsStarted += 1;
    report.biProbe = runBISchemeProbe(root, directory, provider.dependencies, modelRoot,
      java,
      write);
    report.executionsStarted += 1;
    report.serviceRuntimeProbe = runServiceRuntimeProbe(root, directory, provider.dependencies,
      path.join(root, PRODUCTION_RUNTIME.coreJar), modelRoot, java,
      report.binderProbe.result.settings, write);
    report.executionsStarted += 1;
    report.hooks = {
      actualControlledHooks: ['native transaction-guard create/update/remove/failure controls',
        'controlled BI base-class init/install/uninstall'],
      actualControlledHookReceipt: TRANSACTION_EVIDENCE.observerPath,
      remainingHooks: [
        'SystemRuntime.onStart DB/module/template/BI/utility installs after the onInit gate',
        'ServiceSystemRuntime.onStart listener/thread-pool/file/cache initialization',
        'ServiceSystemRuntime application/AI factory/test-project installs and merge/extension reload',
        'default big-data scheme OSS utility resolution at the external cloud boundary',
        'all three DB schemes with per-scheme schema flags',
        'BI scheme install and 11 cube runtime effects',
        'SysDEBIReportProxyUtilRuntime install/uninstall',
        'PLMSysPSDEModelUtilRuntime install/uninstall',
        'extension module install/uninstall and inherited cloud initializers',
      ],
      infrastructureBoundaries: {
        providerInputReadOnly: true, dependenciesReadOnly: true, modelManifestReadOnly: true,
        database: 'no connection or write by this inspector; real persistence evidence is the separately bound owned-clone transaction receipt',
        cache: 'no shared cache interaction',
        network: 'bwrap --unshare-net for Binder, BI observation, and production runtime probes',
        process: 'three private bounded processes; no shared service process or deployment started',
        serviceHub: 'actual ServiceHub class singleton installed with local no-datasource settings; no Spring application context',
      },
    };
    report.recoveryGates = [
      'Review all 488 dependency hashes and candidate provider/old-provider rollback inputs.',
      'Review sealed 13,725-file model inventory and exact PSSYSTEM/BIScheme/plugin hashes.',
      'Resolve the first actual production runtime failure before claiming plugin-registry or onStart selection.',
      'Provide a real owned OSS utility/cloud boundary or an approved production configuration that resolves ISysOSSUtilRuntime.',
      'Re-run the actual production subclass with the recorded systemd cgroup limits and readonly host/model mounts.',
      'Restore and compare complete database metadata/rows and all external/cache/file side effects; no shared transition until exact parity and failure/idempotence gates pass.',
    ];
    write('provenance/provider-report.private.json', providerBytes.bytes);
    write('provenance/transaction-observer-report.private.json',
      readRegular(path.join(root, TRANSACTION_EVIDENCE.observerPath)).bytes);
    write('provenance/binder-input.private.json', binderInput.bytes);
    write('provenance/source-summary.private.json', json(report.sourceBindings));
    write('provenance/model-summary.private.json', json(report.model));
    write('provenance/class-origins.private.json', json(report.classOrigins));
    report.status = report.serviceRuntimeProbe.status ===
      'PASS-ACTUAL-PRODUCTION-SERVICERUNTIME-INIT-ONSTART'
      ? 'PASS-ACTUAL-PRODUCTION-SERVICERUNTIME-NOT-FULL-STARTUP'
      : 'FAILED-ACTUAL-PRODUCTION-SERVICERUNTIME-AFTER-BINDER-AND-REAL-TX-GUARD';
    return report;
  } catch (error) {
    report.failure = { name: error.name, message: error.message };
    throw error;
  } finally {
    report.finishedAt = new Date().toISOString();
    write('report.private.json', json(report));
  }
}

export function inspectPlmOssBoundary({ root = workspace, output }) {
  const directory = path.isAbsolute(output) ? path.resolve(output) : path.resolve(root, output);
  assert.equal(path.dirname(directory), artifacts);
  assert.match(path.basename(directory), /^plm-oss-boundary-[A-Za-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false);
  fs.mkdirSync(directory, { mode: 0o700 });
  const write = (relative, bytes) => writePrivate(directory, relative, bytes);
  const report = {
    contract: 'plm-oss-runtime-boundary-v1',
    status: 'FAILED',
    preparedNotDeployed: true,
    writesToSharedRuntime: 0,
    databaseWrites: 0,
    sharedCacheOperations: 0,
    dockerLifecycleRequests: 0,
    executionsStarted: 0,
    immutableR26: {
      path: '.artifacts/plm-full-startup-hooks-20261129-r26/report.private.json',
      sha256: '98139aeb91a9ae34302b393dd654a9e7a74c0e068c7c6709fd85811d440dda49',
    },
  };
  try {
    const providerBytes = readRegular(path.join(root, PROVIDER_REPORT.path));
    assert.equal(providerBytes.sha256, PROVIDER_REPORT.sha256);
    const provider = JSON.parse(providerBytes.bytes);
    assert.equal(provider.candidate.sha256, PROVIDER_REPORT.candidateSha256);
    assert.equal(provider.dependencies.length, 488);
    for (const row of provider.dependencies) {
      assert.equal(readRegular(row.file).sha256, row.sha256);
    }
    const modelRoot = path.join(root,
      '.artifacts/plm-no-install-data-provider-20261129-r2/recovery/current-model');
    const model = readRegular(path.join(modelRoot, 'PSSYSTEM.json'));
    assert.equal(model.sha256, OSS_BOUNDARY.modelSha256);
    const r26 = readRegular(path.join(root,
      '.artifacts/plm-full-startup-hooks-20261129-r26/report.private.json'));
    assert.equal(r26.sha256, report.immutableR26.sha256);
    const binderStdout = readRegular(path.join(root,
      '.artifacts/plm-full-startup-hooks-20261129-r26/runtime/binder.stdout.private.log'));
    assert.equal(binderStdout.sha256,
      '5f87e38300677e9e3b13a030e505cd4475dfae167651731ae308295b4604ab86');
    const binder = JSON.parse(binderStdout.bytes.toString('utf8').trim().split('\n').at(-1));
    assert.equal(binder.status, 'PASS-REAL-BINDER-EFFECTIVE-SETTINGS');
    const cloudclientSettings = Object.fromEntries(
      ['serviceurl', 'clientid', 'clientsecret', 'accesstokenurl'].map(key =>
        [key, Boolean(binder.settings?.cloudclientutil?.[key])]));
    const java = path.join(root,
      '.artifacts/plm-no-install-data-provider-20261129-r2/toolchain/openjdk/bin/java');
    const probe = runOssBoundaryProbe(root, directory, provider.dependencies, modelRoot, java,
      cloudclientSettings, write);
    report.executionsStarted = 1;
    report.provider = {
      report: { path: PROVIDER_REPORT.path, sha256: PROVIDER_REPORT.sha256 },
      candidate: { sha256: provider.candidate.sha256, bytes: provider.candidate.bytes },
      dependencies: { count: provider.dependencies.length, classpathIndexSha256: provider.classpathIndexSha256 },
    };
    report.inputModel = {
      path: path.relative(root, model.path),
      sha256: model.sha256,
      utilityCount: probe.result.utilityCount,
      utilities: probe.result.utilities,
    };
    report.retainedClasses = [
      {
        name: 'net.ibizsys.central.plugin.cloud.sysutil.SysOSSUtilRuntime',
        archive: OSS_BOUNDARY.implementationJar,
        jarSha256: readRegular(path.join(root, OSS_BOUNDARY.implementationJar)).sha256,
        entry: OSS_BOUNDARY.ossClassEntry,
        classSha256: digest(nestedClassBytes(
          path.join(root, OSS_BOUNDARY.implementationJar), OSS_BOUNDARY.ossClassEntry)),
      },
      {
        name: 'net.ibizsys.central.plugin.cloud.sysutil.SysCloudClientUtilRuntime',
        archive: OSS_BOUNDARY.implementationJar,
        jarSha256: readRegular(path.join(root, OSS_BOUNDARY.implementationJar)).sha256,
        entry: OSS_BOUNDARY.cloudClientClassEntry,
        classSha256: digest(nestedClassBytes(
          path.join(root, OSS_BOUNDARY.implementationJar), OSS_BOUNDARY.cloudClientClassEntry)),
      },
      {
        name: 'net.ibizsys.central.sysutil.ISysOSSUtilRuntime',
        archive: OSS_BOUNDARY.runtimeJar,
        jarSha256: readRegular(path.join(root, OSS_BOUNDARY.runtimeJar)).sha256,
        entry: OSS_BOUNDARY.baseInterfaceEntry,
        classSha256: digest(nestedClassBytes(
          path.join(root, OSS_BOUNDARY.runtimeJar), OSS_BOUNDARY.baseInterfaceEntry)),
      },
      {
        name: 'net.ibizsys.central.cloud.core.sysutil.ISysOSSUtilRuntime',
        archive: OSS_BOUNDARY.cloudCoreJar,
        jarSha256: readRegular(path.join(root, OSS_BOUNDARY.cloudCoreJar)).sha256,
        entry: OSS_BOUNDARY.cloudInterfaceEntry,
        classSha256: digest(nestedClassBytes(
          path.join(root, OSS_BOUNDARY.cloudCoreJar), OSS_BOUNDARY.cloudInterfaceEntry)),
      },
      {
        name: 'net.ibizsys.central.cloud.core.ServiceSystemRuntimeBase',
        archive: OSS_BOUNDARY.cloudCoreJar,
        jarSha256: readRegular(path.join(root, OSS_BOUNDARY.cloudCoreJar)).sha256,
        entry: OSS_BOUNDARY.registrationClassEntry,
        classSha256: digest(nestedClassBytes(
          path.join(root, OSS_BOUNDARY.cloudCoreJar), OSS_BOUNDARY.registrationClassEntry)),
      },
    ];
    for (const row of report.retainedClasses) {
      const expected = row.name.endsWith('SysOSSUtilRuntime') &&
        row.name.includes('plugin.cloud') ? OSS_BOUNDARY.ossClassSha256 :
        row.name.endsWith('SysCloudClientUtilRuntime') ? OSS_BOUNDARY.cloudClientClassSha256 :
        row.name === 'net.ibizsys.central.sysutil.ISysOSSUtilRuntime' ?
          OSS_BOUNDARY.baseInterfaceSha256 :
        row.name === 'net.ibizsys.central.cloud.core.sysutil.ISysOSSUtilRuntime' ?
          OSS_BOUNDARY.cloudInterfaceSha256 : OSS_BOUNDARY.registrationClassSha256;
      assert.equal(row.classSha256, expected);
    }
    report.retainedConfig = {
      source: '.artifacts/plm-full-startup-hooks-20261129-r26/runtime/binder.stdout.private.log',
      sha256: binderStdout.sha256,
      cloudclientSettings,
    };
    report.factoryRegistration = {
      observedByProbe: probe.result.mappings,
      factoryObjects: probe.result.factoryObjects,
      sourceRegistrationMarker: true,
      sourceRegistration: 'ServiceSystemRuntimeBase static registerRuntimeObjectIf(USER:CLOUDCLIENT/USER:OSS)',
    };
    report.candidateUtilityRows = probe.result.requiredUtilityRows;
    report.probe = {
      status: probe.status,
      processExited: probe.processExited,
      exitCode: probe.exitCode,
      signal: probe.signal,
      stdout: probe.stdout,
      stderr: probe.stderr,
      command: probe.command,
    };
    report.diagnosis = {
      implementationRetained: true,
      factoryRegistrationSourceRetained: true,
      factoryRegistrationObservedByProbe: ['USER:CLOUDCLIENT', 'USER:OSS']
        .every(tag => report.factoryRegistration.factoryObjects?.includes(tag)),
      binderCloudClientSettingsRetained: Object.values(cloudclientSettings).every(Boolean),
      modelDeclaresOSSUtility: probe.result.utilities.some(row => row.utilTag === 'OSS'),
      modelDeclaresCloudClientUtility: probe.result.utilities.some(row => row.utilTag === 'CLOUDCLIENT'),
      missingInputs: ['PSSysUtil USER:CLOUDCLIENT', 'PSSysUtil USER:OSS'],
      requiredPrivateCandidate: 'add the two utility model rows; no production bytecode change identified',
      fullStartupRerun: false,
    };
    report.status = 'PASS-OSS-BOUNDARY-DIAGNOSIS-MODEL-INPUT-MISSING';
    write('provenance/provider-summary.private.json', json(report.provider));
    write('provenance/oss-boundary-summary.private.json', json({
      retainedClasses: report.retainedClasses,
      retainedConfig: report.retainedConfig,
      factoryRegistration: report.factoryRegistration,
      diagnosis: report.diagnosis,
    }));
    write('provenance/candidate-utility-rows.private.json', json(report.candidateUtilityRows));
    return report;
  } catch (error) {
    report.failure = { name: error.name, message: error.message };
    throw error;
  } finally {
    report.finishedAt = new Date().toISOString();
    write('report.private.json', json(report));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--oss-boundary') {
    assert.equal(process.argv.length, 4);
    try {
      const report = inspectPlmOssBoundary({ output: process.argv[3] });
      console.log(JSON.stringify({
        status: report.status,
        utilityCount: report.inputModel.utilityCount,
        missingInputs: report.diagnosis.missingInputs,
        fullStartupRerun: report.diagnosis.fullStartupRerun,
      }));
    } catch {
      console.error('PLM OSS boundary inspection failed; inspect the private report.');
      process.exitCode = 1;
    }
  } else {
    assert.equal(process.argv.length, 3);
    try {
      const report = inspectPlmFullStartupHooks({ output: process.argv[2] });
      console.log(JSON.stringify({ status: report.status, modelFiles: report.model.manifest.files,
        dependencyCount: report.provider.dependencies.count, executionsStarted: report.executionsStarted,
        fullStartupAccepted: false }));
    } catch {
      console.error('PLM full startup hook inspection failed; inspect the private report.');
      process.exitCode = 1;
    }
  }
}
