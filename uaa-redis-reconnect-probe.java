import com.fasterxml.jackson.databind.ObjectMapper;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.boot.autoconfigure.data.redis.RedisAutoConfiguration;
import org.springframework.cloud.autoconfigure.RefreshAutoConfiguration;
import org.springframework.cloud.context.refresh.ContextRefresher;
import org.springframework.cloud.context.scope.refresh.RefreshScope;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Scope;
import org.springframework.core.annotation.AnnotationUtils;
import org.springframework.core.env.MapPropertySource;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.jmx.export.annotation.AnnotationJmxAttributeSource;

class UaaRedisReconnectProbe {
    public static void main(String[] args) throws Exception {
        List<Map<String, Object>> checks = new ArrayList<>();
        try (AnnotationConfigApplicationContext context = new AnnotationConfigApplicationContext()) {
            Map<String, Object> properties = new LinkedHashMap<>();
            properties.put("spring.cloud.bootstrap.enabled", false);
            properties.put("spring.redis.host", "127.0.0.1");
            properties.put("spring.redis.port", 1);
            context.getEnvironment().getPropertySources()
                    .addFirst(new MapPropertySource("owned-no-network-fixture", properties));
            context.register(RedisAutoConfiguration.class, RefreshAutoConfiguration.class);
            context.refresh();
            RedisConnectionFactory factory = context.getBean(RedisConnectionFactory.class);
            RefreshScope scope = context.getBean(RefreshScope.class);
            String beanName = context.getBeanNamesForType(RedisConnectionFactory.class)[0];
            check(checks, "actual Redis auto-configuration creates Lettuce factory",
                    factory instanceof LettuceConnectionFactory);
            check(checks, "actual factory is not in refresh scope",
                    !"refresh".equals(context.getBeanFactory().getBeanDefinition(beanName).getScope())
                    && !context.containsBean("scopedTarget." + beanName));
            scope.refreshAll();
            check(checks, "RefreshScope.refreshAll preserves ordinary Redis factory",
                    factory == context.getBean(RedisConnectionFactory.class));
            ContextRefresher refresher = new ContextRefresher(context, scope) {
                @Override
                protected void updateEnvironment() {
                    // The fixture changes no environment and contacts no external bootstrap service.
                }
            };
            refresher.refresh();
            check(checks, "actual ContextRefresher.refresh preserves ordinary Redis factory",
                    factory == context.getBean(RedisConnectionFactory.class));
            AnnotationJmxAttributeSource metadata = new AnnotationJmxAttributeSource();
            Method reset = LettuceConnectionFactory.class.getMethod("resetConnection");
            check(checks, "resetConnection exists as a Java method", reset.getReturnType() == void.class);
            check(checks, "Lettuce factory has no annotation-managed JMX resource",
                    metadata.getManagedResource(LettuceConnectionFactory.class) == null);
            check(checks, "resetConnection has no annotation-managed JMX operation",
                    metadata.getManagedOperation(reset) == null);
            Class<?> cacheConfiguration = Class.forName("cn.ibizlab.util.cache.RedisCacheConfig");
            check(checks, "actual starter cache configuration has no refresh scope",
                    AnnotationUtils.findAnnotation(cacheConfiguration, Scope.class) == null);
            check(checks, "actual starter cache bean methods have no refresh scope",
                    Arrays.stream(cacheConfiguration.getDeclaredMethods())
                            .allMatch(method -> AnnotationUtils.findAnnotation(method, Scope.class) == null));
            Map<String, Object> report = new LinkedHashMap<>();
            report.put("scope", "private-local-Spring-context-with-actual-sealed-framework");
            report.put("checks", checks);
            report.put("passed", checks.stream().filter(row -> Boolean.TRUE.equals(row.get("passed"))).count());
            report.put("factoryOrigin", LettuceConnectionFactory.class.getProtectionDomain()
                    .getCodeSource().getLocation().toString());
            report.put("refreshOrigin", ContextRefresher.class.getProtectionDomain()
                    .getCodeSource().getLocation().toString());
            report.put("sharedRuntimeChanged", false);
            report.put("redisConnectionRequested", false);
            boolean success = checks.stream().allMatch(row -> Boolean.TRUE.equals(row.get("passed")));
            report.put("status", success ? "PASS_REFRESH_IS_NOT_SINGLETON_RECONNECT" : "FAILED");
            System.out.println("UAA_REDIS_PROBE_JSON=" + new ObjectMapper().writeValueAsString(report));
            if (!success) System.exit(2);
        }
    }

    private static void check(List<Map<String, Object>> checks, String name, boolean passed) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("name", name);
        row.put("passed", passed);
        checks.add(row);
    }
}
