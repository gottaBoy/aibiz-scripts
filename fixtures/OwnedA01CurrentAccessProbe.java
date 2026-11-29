import com.sun.tools.attach.VirtualMachine;
import java.io.InputStream;
import java.lang.instrument.Instrumentation;
import java.lang.reflect.Method;
import java.net.URL;
import java.net.URLClassLoader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

public final class OwnedA01CurrentAccessProbe {
    private static final String[] TARGETS = {
        "net.ibizsys.modeling.core.security.SystemAccessManagerBase",
        "net.ibizsys.modeling.core.util.PSDevSysUserHolder",
        "net.ibizsys.modeling.core.util.PSDevSysUserHolder$Entry"
    };

    private static String quote(String value) {
        return "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"")
            .replace("\n", "\\n").replace("\r", "\\r").replace("\t", "\\t") + "\"";
    }

    private static String digest(InputStream input) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        byte[] buffer = new byte[1024 * 1024];
        long total = 0;
        for (int size; (size = input.read(buffer)) >= 0;) {
            total += size;
            if (total > 128L * 1024 * 1024) throw new IllegalArgumentException("Oversized archive entry");
            digest.update(buffer, 0, size);
        }
        StringBuilder result = new StringBuilder();
        for (byte value : digest.digest()) result.append(String.format("%02x", value & 255));
        return result.toString();
    }

    private static String manifest(Path file) throws Exception {
        List<String> rows = new ArrayList<>();
        Set<String> names = new HashSet<>();
        long total = 0;
        try (ZipFile zip = new ZipFile(file.toFile())) {
            var entries = zip.entries();
            while (entries.hasMoreElements()) {
                ZipEntry entry = entries.nextElement();
                String name = entry.getName();
                if (!names.add(name) || name.startsWith("/") || name.contains("../")) {
                    throw new IllegalArgumentException("Unsafe or duplicate ZIP entry");
                }
                if (name.matches("(?i)META-INF/[^/]+\\.(SF|RSA|DSA|EC)")) {
                    throw new IllegalArgumentException("Signed archive needs a separate signing plan");
                }
                total += entry.getSize();
                if (total > 1024L * 1024 * 1024) throw new IllegalArgumentException("Oversized archive payload");
                String sha;
                try (InputStream input = zip.getInputStream(entry)) { sha = digest(input); }
                rows.add("{\"entry\":" + quote(name) + ",\"sha256\":" + quote(sha)
                    + ",\"bytes\":" + entry.getSize() + ",\"method\":" + entry.getMethod() + "}");
            }
        }
        return "{\"entries\":[" + String.join(",", rows) + "]}";
    }

    private static String origins(Instrumentation instrumentation, ClassLoader fallback) throws Exception {
        Map<String, Class<?>> loaded = new HashMap<>();
        if (instrumentation != null) {
            for (Class<?> type : instrumentation.getAllLoadedClasses()) loaded.put(type.getName(), type);
        }
        Class<?> manager = loaded.get(TARGETS[0]);
        if (instrumentation != null && manager == null) {
            throw new IllegalStateException("Runtime manager must already be loaded by the actual provider");
        }
        if (manager == null) manager = Class.forName(TARGETS[0], false, fallback);
        ClassLoader loader = manager.getClassLoader();
        List<String> rows = new ArrayList<>();
        for (String name : TARGETS) {
            boolean alreadyLoaded = loaded.containsKey(name);
            Class<?> type = loaded.get(name);
            if (type == null) type = Class.forName(name, false, loader);
            String entry = name.replace('.', '/') + ".class";
            String sha;
            try (InputStream input = type.getResourceAsStream("/" + entry)) {
                if (input == null) throw new IllegalStateException("Loaded class resource missing");
                sha = digest(input);
            }
            if (type.getProtectionDomain().getCodeSource() == null) {
                throw new IllegalStateException("Target class code source missing");
            }
            rows.add("{\"name\":" + quote(name) + ",\"entry\":" + quote(entry)
                + ",\"sha256\":" + quote(sha)
                + ",\"origin\":" + quote(type.getProtectionDomain().getCodeSource().getLocation().toString())
                + ",\"resource\":" + quote(type.getResource("/" + entry).toString())
                + ",\"loader\":" + quote(type.getClassLoader().getClass().getName())
                + ",\"alreadyLoaded\":" + alreadyLoaded + "}");
        }
        return "{\"contract\":\"owned-a01-current-access-class-origins-v1\",\"pid\":"
            + ProcessHandle.current().pid() + ",\"runtimeObservation\":" + (instrumentation != null)
            + ",\"classes\":[" + String.join(",", rows) + "]}";
    }

    private static Method inheritedMethod(Class<?> type, String name, Class<?>... arguments) throws Exception {
        while (type != null) {
            try {
                Method method = type.getDeclaredMethod(name, arguments);
                method.setAccessible(true);
                return method;
            } catch (NoSuchMethodException missing) { type = type.getSuperclass(); }
        }
        throw new NoSuchMethodException(name);
    }

    private static String bootOrigins(Path candidate) throws Exception {
        try (URLClassLoader bootstrap = new URLClassLoader(new URL[] { candidate.toUri().toURL() },
                ClassLoader.getPlatformClassLoader())) {
            Class<?> jarFile = Class.forName("org.springframework.boot.loader.jar.JarFile", true, bootstrap);
            jarFile.getMethod("registerUrlProtocolHandler").invoke(null);
            Class<?> archiveType = Class.forName("org.springframework.boot.loader.archive.Archive", true, bootstrap);
            Class<?> fileArchive = Class.forName("org.springframework.boot.loader.archive.JarFileArchive", true, bootstrap);
            Object archive = fileArchive.getConstructor(java.io.File.class).newInstance(candidate.toFile());
            Class<?> launcherType = Class.forName("org.springframework.boot.loader.JarLauncher", true, bootstrap);
            var constructor = launcherType.getDeclaredConstructor(archiveType);
            constructor.setAccessible(true);
            Object launcher = constructor.newInstance(archive);
            Object archives = inheritedMethod(launcherType, "getClassPathArchivesIterator").invoke(launcher);
            ClassLoader loader = (ClassLoader) inheritedMethod(launcherType, "createClassLoader", java.util.Iterator.class)
                .invoke(launcher, archives);
            if (!loader.getClass().getName().equals("org.springframework.boot.loader.LaunchedURLClassLoader")) {
                throw new IllegalStateException("Actual Boot class loader required");
            }
            try { return origins(null, loader); }
            finally { if (loader instanceof java.io.Closeable) ((java.io.Closeable) loader).close(); }
        }
    }

    public static void agentmain(String options, Instrumentation instrumentation) throws Exception {
        Path output = Path.of(options).toAbsolutePath().normalize();
        if (!output.getFileName().toString().equals("provider-current-access-origins.private.json")
            || !output.toString().contains("/.artifacts/native-nonadmin-fixtures/")) {
            throw new IllegalArgumentException("Only an explicit owned runtime origin output is allowed");
        }
        Files.writeString(output, origins(instrumentation, null) + "\n", StandardOpenOption.CREATE_NEW);
        Files.setPosixFilePermissions(output, PosixFilePermissions.fromString("rw-------"));
    }

    public static void main(String[] args) throws Exception {
        if (args.length == 2 && args[0].equals("manifest")) {
            System.out.println(manifest(Path.of(args[1])));
        } else if (args.length == 1 && args[0].equals("origins")) {
            System.out.println(origins(null, OwnedA01CurrentAccessProbe.class.getClassLoader()));
        } else if (args.length == 2 && args[0].equals("boot-origins")) {
            System.out.println(bootOrigins(Path.of(args[1]).toAbsolutePath()));
        } else if (args.length == 4 && args[0].equals("attach")) {
            if (!args[1].matches("[1-9][0-9]+")) throw new IllegalArgumentException("Exact owned PID required");
            VirtualMachine target = VirtualMachine.attach(args[1]);
            try { target.loadAgent(Path.of(args[2]).toAbsolutePath().toString(), args[3]); }
            finally { target.detach(); }
        } else throw new IllegalArgumentException("Use manifest, origins or explicit owned attach");
    }
}
