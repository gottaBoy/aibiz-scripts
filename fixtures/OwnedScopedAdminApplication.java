import cn.ibizlab.BootApplication;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.Connection;
import java.util.Map;
import javax.sql.DataSource;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.ApplicationListener;
import org.springframework.core.env.ConfigurableEnvironment;

/**
 * Runs the native application unchanged, with a fail-closed datasource guard.
 * No controllers, authentication providers, identities or grants are supplied.
 */
public final class OwnedScopedAdminApplication {
    public static void main(String[] args) {
        final String schema = args[0];
        final Path evidence = Paths.get(args[1]);
        if (!schema.matches("scoped_admin_[a-f0-9]{12}")) {
            throw new IllegalArgumentException("OWNED_SCHEMA_REQUIRED");
        }
        SpringApplication app = new SpringApplication(BootApplication.class);
        app.addInitializers(context -> {
            ConfigurableEnvironment environment = context.getEnvironment();
            for (String key : new String[] {
                "spring.datasource.url", "spring.datasource.dynamic.datasource.master.url"
            }) {
                String value = environment.getProperty(key, "");
                if (!value.startsWith("jdbc:mysql://127.0.0.1:13306/" + schema + "?")) {
                    throw new IllegalStateException("FOREIGN_DATASOURCE_CONFIGURATION");
                }
            }
            context.getBeanFactory().addBeanPostProcessor(new BeanPostProcessor() {
                @Override
                public Object postProcessAfterInitialization(Object bean, String name) {
                    if (bean instanceof DataSource) {
                        verify((DataSource) bean, schema, evidence, name);
                        try {
                            java.lang.reflect.Method method = bean.getClass().getMethod("getCurrentDataSources");
                            for (Object source : ((Map<?, ?>) method.invoke(bean)).values()) {
                                verify((DataSource) source, schema, evidence, name + "-dynamic");
                            }
                        } catch (NoSuchMethodException ignored) {
                            // Ordinary JDBC pools have no nested datasource registry.
                        } catch (Exception error) {
                            throw new IllegalStateException("OWNED_DYNAMIC_DATASOURCE_GUARD_FAILED", error);
                        }
                    }
                    return bean;
                }
            });
        });
        app.addListeners((ApplicationListener<ApplicationReadyEvent>) event -> {
            Map<String, DataSource> sources = event.getApplicationContext().getBeansOfType(DataSource.class);
            if (sources.isEmpty()) throw new IllegalStateException("NATIVE_DATASOURCES_MISSING");
            sources.forEach((name, source) -> verify(source, schema, evidence, "ready-" + name));
        });
        app.run();
    }

    private static void verify(DataSource dataSource, String schema, Path evidence, String name) {
        try (Connection connection = dataSource.getConnection()) {
            if (!schema.equals(connection.getCatalog())
                || !connection.getMetaData().getURL().startsWith(
                    "jdbc:mysql://127.0.0.1:13306/" + schema + "?")) {
                throw new IllegalStateException("FOREIGN_DATASOURCE_CONNECTION");
            }
            String line = name.replaceAll("[^A-Za-z0-9_.-]", "_") + "\t" + schema
                + "\t" + dataSource.getClass().getName() + "\n";
            Files.write(evidence, line.getBytes(StandardCharsets.UTF_8),
                java.nio.file.StandardOpenOption.CREATE, java.nio.file.StandardOpenOption.APPEND);
        } catch (Exception error) {
            throw new IllegalStateException("OWNED_DATASOURCE_GUARD_FAILED", error);
        }
    }
}
