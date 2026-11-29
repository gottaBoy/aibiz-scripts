import com.fasterxml.jackson.databind.ObjectMapper;
import groovy.lang.GroovyClassLoader;
import java.lang.reflect.Proxy;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import net.ibizsys.central.ISystemRuntime;
import net.ibizsys.central.ISystemRuntimeSetting;
import net.ibizsys.central.cloud.core.dataentity.IDataEntityRuntime;
import net.ibizsys.central.cloud.core.dataentity.security.IDataEntityAccessManager;
import net.ibizsys.central.dataentity.IDataEntityRuntimeContext;
import net.ibizsys.central.util.SearchContextDTO;
import net.ibizsys.model.PSModelServiceImpl;
import net.ibizsys.model.dataentity.IPSDataEntity;
import net.ibizsys.model.res.IPSSysSFPlugin;
import net.ibizsys.modeling.core.security.IPSDevUser;
import net.ibizsys.modeling.core.security.PSDevUser;
import net.ibizsys.modeling.core.security.SystemAccessManagerBase;
import net.ibizsys.runtime.ISystemRuntimeContext;
import net.ibizsys.runtime.res.SysSFPluginRuntime;
import net.ibizsys.runtime.util.ISearchFieldCond;

class M02NativeFactoryProbe {
    private interface Invocation {
        Object apply(String name, Object[] arguments) throws Throwable;
    }

    private static <T> T proxy(Class<T> type, Invocation invocation) {
        return type.cast(Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] {type},
                (instance, method, arguments) -> {
                    if ("toString".equals(method.getName())) return type.getSimpleName() + "Fixture";
                    if ("hashCode".equals(method.getName())) return System.identityHashCode(instance);
                    if ("equals".equals(method.getName())) return instance == arguments[0];
                    return invocation.apply(method.getName(), arguments);
                }));
    }

    private static final class Factory extends SystemAccessManagerBase {
        ISystemRuntime runtime;
        IPSDevUser actor;

        @Override
        public ISystemRuntime getSystemRuntime() {
            return runtime;
        }

        @Override
        public IPSDevUser getCurrentPSDevUserIf() {
            return actor;
        }
    }

    private static void check(List<Map<String, Object>> checks, String name, boolean passed) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("name", name);
        row.put("passed", passed);
        checks.add(row);
    }

    public static void main(String[] arguments) throws Exception {
        List<Map<String, Object>> checks = new ArrayList<>();
        PSModelServiceImpl candidateModel = new PSModelServiceImpl();
        candidateModel.setPSModelFolderPath(arguments[0]);
        IPSSysSFPlugin declaration = candidateModel.getPSSystem().getAllPSSysSFPlugins().stream()
                .filter(plugin -> "PSDevCenterDEAccessManager".equals(plugin.getPluginCode()))
                .findFirst().orElseThrow(() -> new AssertionError("Missing native plugin declaration"));
        check(checks, "actual model loader reads external plugin source",
                declaration.getTemplCode().equals(Files.readString(
                        Path.of(arguments[0], "PSSYSSFPLUGINS/PSDevCenterDEAccessManager.json.txt"))));
        IPSDataEntity center = candidateModel.getPSSystem().getAllPSDataEntities().stream()
                .filter(entity -> "PSDEVCENTER".equals(entity.getName()))
                .findFirst().orElseThrow(() -> new AssertionError("Missing PSDevCenter source entity"));
        Factory factory = new Factory();
        List<String> tagLookups = new ArrayList<>();
        SysSFPluginRuntime pluginRuntime = new SysSFPluginRuntime();
        ISystemRuntimeSetting settings = proxy(ISystemRuntimeSetting.class, (name, args) -> {
            if ("getParam".equals(name) && args.length == 2) return args[1];
            if ("getParam".equals(name)) return null;
            if ("containsParam".equals(name)) return false;
            if ("getParams".equals(name)) return args[1];
            throw new AssertionError("Unexpected setting operation: " + name);
        });
        try (GroovyClassLoader groovy = new GroovyClassLoader(M02NativeFactoryProbe.class.getClassLoader())) {
            factory.runtime = proxy(ISystemRuntime.class, (name, args) -> {
                if ("getDeploySystemId".equals(name)) return "owned-m02-native-factory";
                if ("getSystemRuntimeSetting".equals(name)) return settings;
                if ("getGroovyClassLoader".equals(name)) return groovy;
                if ("getPSSystem".equals(name)) return candidateModel.getPSSystem();
                if ("getRuntimeObjects".equals(name)) return Collections.emptyMap();
                if ("getSysSFPluginRuntime".equals(name)) {
                    tagLookups.add(args[0].toString());
                    return "PSDevCenterDEAccessManager".equals(args[0]) ? pluginRuntime : null;
                }
                if ("autowareObject".equals(name)) return null;
                throw new AssertionError("Unexpected system runtime operation: " + name);
            });
            ISystemRuntimeContext systemContext = proxy(ISystemRuntimeContext.class, (name, args) -> {
                if ("getSystemRuntime".equals(name)) return factory.runtime;
                throw new AssertionError("Unexpected system context operation: " + name);
            });
            pluginRuntime.init(systemContext, declaration);
            IDataEntityRuntime entity = proxy(IDataEntityRuntime.class, (name, args) -> {
                if ("getName".equals(name)) return "PSDEVCENTER";
                if ("getPSDataEntity".equals(name)) return center;
                if ("getKeyPSDEField".equals(name)) return center.getKeyPSDEFieldMust();
                if ("getDataAccCtrlMode".equals(name)) return center.getDataAccCtrlMode();
                if ("getSystemRuntime".equals(name)) return factory.runtime;
                throw new AssertionError("Unexpected entity runtime operation: " + name);
            });
            IDataEntityAccessManager manager = factory.createDataEntityAccessManager(entity);
            check(checks, "sealed production factory requests exact entity plugin tag",
                    tagLookups.equals(Collections.singletonList("PSDevCenterDEAccessManager")));
            check(checks, "sealed production factory instantiates the dynamic guard",
                    manager.getClass().getName().equals(
                            "net.ibizsys.modeling.plugin.groovy.security.ScopedPSDevCenterDEAccessManager")
                    && manager.getClass().getClassLoader() != M02NativeFactoryProbe.class.getClassLoader());
            IDataEntityRuntimeContext context = proxy(IDataEntityRuntimeContext.class, (name, args) -> {
                if ("getDataEntityRuntime".equals(name)) return entity;
                throw new AssertionError("Unexpected entity context operation: " + name);
            });
            manager.init(context, factory);
            PSDevUser member = new PSDevUser();
            member.setPSDevUserId("owned-developer");
            member.setPSDevCenterId("center-a");
            factory.actor = member;
            SearchContextDTO request = new SearchContextDTO();
            request.set("n_psdevcenterid_eq", "center-b");
            request.or().eq("psdevcenterid", "center-b").eq("psdevcenterid", "center-c");
            boolean allowed = manager.testDataAccessAction(null, null, null, request, "READ");
            ISearchFieldCond scope = request.getSearchConds().size() == 2
                    && request.getSearchConds().get(1) instanceof ISearchFieldCond
                    ? (ISearchFieldCond) request.getSearchConds().get(1) : null;
            check(checks, "public native manager entry appends trusted scope outside client OR",
                    allowed && scope != null && "psdevcenterid".equals(scope.getFieldName())
                    && "center-a".equals(request.get(scope.getValue().toString()))
                    && "center-b".equals(request.get("n_psdevcenterid_eq")));
            factory.actor = null;
            SearchContextDTO denied = new SearchContextDTO();
            check(checks, "public native manager entry denies missing developer without conditions",
                    !manager.testDataAccessAction(null, null, null, denied, "READ")
                    && (denied.getSearchConds() == null || denied.getSearchConds().isEmpty()));
            Map<String, Object> report = new LinkedHashMap<>();
            report.put("scope", "private-native-model-loader-plugin-runtime-factory-and-public-manager-entry");
            report.put("checks", checks);
            report.put("passed", checks.stream().filter(row -> Boolean.TRUE.equals(row.get("passed"))).count());
            report.put("sharedRuntimeChanged", false);
            report.put("businessHttp", false);
            report.put("database", false);
            report.put("factoryOrigin", SystemAccessManagerBase.class.getProtectionDomain().getCodeSource()
                    .getLocation().toString());
            boolean success = checks.stream().allMatch(row -> Boolean.TRUE.equals(row.get("passed")));
            report.put("status", success ? "PASS_PRIVATE_NATIVE_PLUGIN_FACTORY" : "FAILED");
            System.out.println("M02_NATIVE_FACTORY_JSON=" + new ObjectMapper().writeValueAsString(report));
            if (!success) System.exit(2);
        }
    }
}
