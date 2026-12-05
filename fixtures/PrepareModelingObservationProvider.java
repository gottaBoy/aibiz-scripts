import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.MessageDigest;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Enumeration;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.zip.CRC32;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;

/** Offline additions-only Modeling package builder. It never loads application classes. */
public final class PrepareModelingObservationProvider {
    private static final String MODULE = "BOOT-INF/lib/ibiz-modeling-core-8.1.0.584.1.jar";
    private static final String BASE = "b8d04a0fde6bfcfaef15479f0b502e0ec85c065a0b49e9983fc47ded5d6d6a4c";
    private static final String OLD_MODULE = "a92ca5b0aaed4670c1ee85bf3cfae2c12aea6dd94cb8e0712fd6ea98995998af";
    private static final String PREFIX = "net/ibizsys/modeling/core/sysutil/";
    private static final List<String> CLASSES = List.of(
            PREFIX + "ModelingNativeProvisioningSysUtilRuntime.class",
            PREFIX + "ModelingNativeProvisioningDevOpsUtilRuntime.class");
    private static final List<String> CLASS_HASHES = List.of(
            "ed8bbc6b907a5d370f62d1b53c8231fd40169a57f1e937a94d95d96275f4c20d",
            "26f7aebc722dc605cde5e4c1d3c7929f37b2c8240bb0ba9397c240d998c5d6e9");
    private static final long MAX_ARCHIVE_BYTES = 512L * 1024 * 1024;
    private static final long MAX_EXPANDED_BYTES = 1024L * 1024 * 1024;
    private record Sum(String sha256, long bytes, long crc) {}
    private record Inventory(String comment, List<Map<String, Object>> entries) {}

    private static void require(boolean value, String code) {
        if (!value) throw new IllegalArgumentException(code);
    }

    private static String hex(byte[] data) {
        return java.util.HexFormat.of().formatHex(data);
    }

    private static Sum stream(InputStream input, OutputStream output, long bound) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        CRC32 crc = new CRC32();
        byte[] buffer = new byte[65536];
        long size = 0;
        int count;
        while ((count = input.read(buffer)) != -1) {
            size += count;
            require(size <= bound, "STREAM_BYTE_BOUND");
            digest.update(buffer, 0, count);
            crc.update(buffer, 0, count);
            if (output != null) output.write(buffer, 0, count);
        }
        return new Sum(hex(digest.digest()), size, crc.getValue());
    }

    private static Path regular(Path path) throws Exception {
        Path absolute = path.toAbsolutePath().normalize();
        require(path.toAbsolutePath().equals(absolute) && absolute.toRealPath().equals(absolute),
                "NONCANONICAL_OR_SYMLINK_INPUT");
        require(Files.isRegularFile(absolute, LinkOption.NOFOLLOW_LINKS)
                && ((Number) Files.getAttribute(absolute, "unix:nlink")).longValue() == 1, "NOT_SINGLE_LINK_FILE");
        return absolute;
    }

    private static Sum sum(Path file) throws Exception {
        regular(file);
        try (InputStream input = Files.newInputStream(file)) {
            return stream(input, null, MAX_ARCHIVE_BYTES);
        }
    }

    private static void privateFile(Path file) throws Exception {
        Files.setPosixFilePermissions(file, PosixFilePermissions.fromString("rw-------"));
    }

    private static void freshDirectory(Path directory) throws Exception {
        require(!Files.exists(directory, LinkOption.NOFOLLOW_LINKS), "OUTPUT_NOT_FRESH");
        require(directory.toAbsolutePath().normalize().equals(directory.toAbsolutePath())
                && directory.getParent().toRealPath().equals(directory.getParent()), "UNSAFE_OUTPUT_PARENT");
        Files.createDirectory(directory, PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rwx------")));
    }

    private static void safeName(String name) {
        require(!name.isEmpty() && name.length() <= 4096 && !name.startsWith("/")
                && !name.contains("\\") && !name.contains(":") && name.chars().noneMatch(c -> c < 32 || c == 127),
                "UNSAFE_ARCHIVE_NAME");
        String normalized = name.endsWith("/") ? name.substring(0, name.length() - 1) : name;
        require(!normalized.isEmpty(), "UNSAFE_ARCHIVE_NAME");
        for (String part : normalized.split("/", -1))
            require(!part.isEmpty() && !part.equals(".") && !part.equals(".."), "UNSAFE_ARCHIVE_NAME");
        require(!name.matches("(?i)META-INF/(?:[^/]+\\.(?:SF|RSA|DSA|EC)|SIG-[^/]+)"),
                "SIGNED_ARCHIVE_REQUIRES_REVIEW");
    }

    private static List<ZipEntry> entries(ZipFile zip) {
        List<ZipEntry> rows = new ArrayList<>();
        Set<String> names = new HashSet<>();
        Enumeration<? extends ZipEntry> source = zip.entries();
        while (source.hasMoreElements()) {
            ZipEntry entry = source.nextElement();
            safeName(entry.getName());
            require(names.add(entry.getName()), "DUPLICATE_ARCHIVE_ENTRY");
            require(entry.getMethod() == ZipEntry.STORED || entry.getMethod() == ZipEntry.DEFLATED,
                    "UNSUPPORTED_ZIP_METHOD");
            require(entry.getSize() >= 0 && entry.getSize() <= MAX_ARCHIVE_BYTES && entry.getCrc() >= 0,
                    "UNKNOWN_OR_OVERSIZED_ENTRY");
            rows.add(entry);
            require(rows.size() <= 30000, "ARCHIVE_ENTRY_BOUND");
        }
        return rows;
    }

    private static void unsignedManifest(ZipFile zip) throws Exception {
        ZipEntry entry = zip.getEntry("META-INF/MANIFEST.MF");
        if (entry == null) return;
        require(entry.getSize() <= 256 * 1024, "MANIFEST_BYTE_BOUND");
        try (InputStream input = zip.getInputStream(entry)) {
            java.util.jar.Manifest manifest = new java.util.jar.Manifest(input);
            List<java.util.jar.Attributes> all = new ArrayList<>();
            all.add(manifest.getMainAttributes()); all.addAll(manifest.getEntries().values());
            for (java.util.jar.Attributes attributes : all) for (Object key : attributes.keySet()) {
                String name = key.toString().toLowerCase(java.util.Locale.ROOT);
                require(!name.equals("signature-version") && !name.contains("-digest"), "SIGNED_MANIFEST_REQUIRES_REVIEW");
            }
        }
    }

    private static Sum payload(ZipFile zip, ZipEntry entry, OutputStream output) throws Exception {
        Sum actual;
        try (InputStream input = zip.getInputStream(entry)) {
            actual = stream(input, output, MAX_ARCHIVE_BYTES);
        }
        require(actual.bytes == entry.getSize() && actual.crc == entry.getCrc(), "ZIP_SIZE_OR_CRC_MISMATCH");
        return actual;
    }

    private static Map<String, Object> metadata(ZipEntry entry) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("entry", entry.getName());
        row.put("method", entry.getMethod());
        row.put("time", entry.getTime());
        row.put("timeLocal", entry.getTimeLocal() == null ? null : entry.getTimeLocal().toString());
        row.put("modified", entry.getLastModifiedTime() == null ? null : entry.getLastModifiedTime().toString());
        row.put("access", entry.getLastAccessTime() == null ? null : entry.getLastAccessTime().toString());
        row.put("created", entry.getCreationTime() == null ? null : entry.getCreationTime().toString());
        row.put("comment", entry.getComment());
        row.put("extra", entry.getExtra() == null ? null : Base64.getEncoder().encodeToString(entry.getExtra()));
        return row;
    }

    private static Inventory inventory(Path archive) throws Exception {
        regular(archive);
        try (InputStream input = Files.newInputStream(archive)) {
            byte[] header = input.readNBytes(4);
            require(Arrays.equals(header, new byte[] {'P', 'K', 3, 4}), "UNSUPPORTED_ZIP_PREAMBLE_OR_EMPTY_ARCHIVE");
        }
        List<Map<String, Object>> rows = new ArrayList<>();
        long expanded = 0;
        try (ZipFile zip = new ZipFile(archive.toFile())) {
            unsignedManifest(zip);
            for (ZipEntry entry : entries(zip)) {
                Sum actual = payload(zip, entry, null);
                expanded += actual.bytes;
                require(expanded <= MAX_EXPANDED_BYTES, "EXPANDED_ARCHIVE_BOUND");
                Map<String, Object> row = metadata(entry);
                row.put("bytes", actual.bytes);
                row.put("crc", actual.crc);
                row.put("sha256", actual.sha256);
                row.put("compressedBytes", entry.getCompressedSize());
                rows.add(row);
            }
            return new Inventory(zip.getComment(), rows);
        }
    }

    private static Map<String, Object> inventoryValue(Inventory inventory) {
        return Map.of("archiveComment", inventory.comment == null ? "" : inventory.comment,
                "archiveCommentWasNull", inventory.comment == null, "entries", inventory.entries);
    }

    private static Map<String, Object> comparable(Map<String, Object> row, boolean target) {
        Map<String, Object> result = new LinkedHashMap<>(row);
        result.remove("compressedBytes");
        if (target) for (String field : List.of("bytes", "crc", "sha256")) result.remove(field);
        return result;
    }

    private static void delta(Inventory before, Inventory after, Map<String, String> targets, boolean additions) {
        require(java.util.Objects.equals(before.comment, after.comment), "ARCHIVE_COMMENT_DRIFT");
        require(after.entries.size() == before.entries.size() + (additions ? targets.size() : 0), "ENTRY_SET_DRIFT");
        Set<String> visited = new HashSet<>();
        for (int i = 0; i < before.entries.size(); i++) {
            Map<String, Object> old = before.entries.get(i), next = after.entries.get(i);
            String name = (String) old.get("entry");
            require(name.equals(next.get("entry")), "ENTRY_ORDER_DRIFT");
            boolean target = !additions && targets.containsKey(name);
            require(comparable(old, target).equals(comparable(next, target)), "PAYLOAD_OR_METADATA_DRIFT");
            if (target) {
                require(targets.get(name).equals(next.get("sha256"))
                        && !old.get("sha256").equals(next.get("sha256")), "REPLACEMENT_BYTES_DRIFT");
                visited.add(name);
            }
        }
        if (additions) {
            int index = before.entries.size();
            Set<String> oldNames = new HashSet<>();
            for (Map<String, Object> row : before.entries) oldNames.add((String) row.get("entry"));
            for (Map.Entry<String, String> target : targets.entrySet()) {
                require(!oldNames.contains(target.getKey()), "ADDITION_ALREADY_EXISTS");
                Map<String, Object> row = after.entries.get(index++);
                require(target.getKey().equals(row.get("entry")) && target.getValue().equals(row.get("sha256"))
                        && Integer.valueOf(ZipEntry.DEFLATED).equals(row.get("method")), "ADDITION_DELTA_DRIFT");
                visited.add(target.getKey());
            }
        }
        require(visited.equals(targets.keySet()), "MISSING_REQUIRED_DELTA");
    }

    private static LinkedHashMap<String, Path> production(Path classes) throws Exception {
        LinkedHashMap<String, Path> result = new LinkedHashMap<>();
        for (int i = 0; i < CLASSES.size(); i++) {
            Path file = regular(classes.resolve(CLASSES.get(i)));
            byte[] header;
            try (InputStream input = Files.newInputStream(file)) { header = input.readNBytes(8); }
            require(header.length == 8 && header[0] == (byte) 0xca && header[1] == (byte) 0xfe
                    && header[2] == (byte) 0xba && header[3] == (byte) 0xbe
                    && header[6] == 0 && header[7] == 61, "PRODUCTION_CLASS_MAJOR61_REQUIRED");
            require(sum(file).sha256.equals(CLASS_HASHES.get(i)), "COMPILED_BYTES_DIFFER_FROM_REVIEW");
            result.put(CLASSES.get(i), file);
        }
        return result;
    }

    private static LinkedHashMap<String, String> targetHashes(Map<String, Path> targets) throws Exception {
        LinkedHashMap<String, String> result = new LinkedHashMap<>();
        for (Map.Entry<String, Path> row : targets.entrySet()) result.put(row.getKey(), sum(row.getValue()).sha256);
        return result;
    }

    private static void overlay(Path archive, Path output, LinkedHashMap<String, Path> targets, boolean additions) throws Exception {
        require(!targets.isEmpty() && !Files.exists(output, LinkOption.NOFOLLOW_LINKS), "OUTPUT_OR_DELTA_NOT_FRESH");
        Inventory before = inventory(archive);
        Set<String> names = new HashSet<>();
        for (Map<String, Object> row : before.entries) names.add((String) row.get("entry"));
        for (String name : targets.keySet()) {
            safeName(name);
            require(additions != names.contains(name), additions ? "ADDITION_ALREADY_EXISTS" : "REPLACEMENT_MISSING");
        }
        try (ZipFile zip = new ZipFile(archive.toFile());
                OutputStream file = Files.newOutputStream(output, StandardOpenOption.CREATE_NEW);
                ZipOutputStream target = new ZipOutputStream(file)) {
            if (zip.getComment() != null) target.setComment(zip.getComment());
            for (ZipEntry old : entries(zip)) {
                Path replacement = additions ? null : targets.get(old.getName());
                ZipEntry next = new ZipEntry(old);
                if (next.getMethod() == ZipEntry.DEFLATED) next.setCompressedSize(-1);
                if (replacement != null) {
                    Sum actual = sum(replacement);
                    next.setSize(actual.bytes); next.setCrc(actual.crc);
                    next.setCompressedSize(next.getMethod() == ZipEntry.STORED ? actual.bytes : -1);
                }
                target.putNextEntry(next);
                if (replacement == null) payload(zip, old, target);
                else try (InputStream input = Files.newInputStream(regular(replacement))) {
                    stream(input, target, MAX_ARCHIVE_BYTES);
                }
                target.closeEntry();
            }
            if (additions) for (Map.Entry<String, Path> row : targets.entrySet()) {
                ZipEntry next = new ZipEntry(row.getKey());
                next.setMethod(ZipEntry.DEFLATED);
                next.setTimeLocal(LocalDateTime.of(1980, 1, 1, 0, 0));
                target.putNextEntry(next);
                try (InputStream input = Files.newInputStream(regular(row.getValue()))) {
                    stream(input, target, 1024 * 1024);
                }
                target.closeEntry();
            }
        }
        privateFile(output);
        delta(before, inventory(output), targetHashes(targets), additions);
    }

    private static LinkedHashMap<String, String> dependencyPins(Path file) throws Exception {
        require(Files.size(regular(file)) <= 256 * 1024, "DEPENDENCY_PIN_BOUND");
        LinkedHashMap<String, String> result = new LinkedHashMap<>();
        for (String line : Files.readAllLines(file, StandardCharsets.UTF_8)) {
            String[] pair = line.split("\t", -1);
            require(pair.length == 2 && pair[0].matches("BOOT-INF/lib/[A-Za-z0-9_.+\\-]+\\.jar")
                    && pair[1].matches("[a-f0-9]{64}") && result.put(pair[0], pair[1]) == null, "DEPENDENCY_PIN_FORMAT");
        }
        require(result.size() == 496, "EXACT_496_DEPENDENCIES_REQUIRED");
        return result;
    }

    private static List<String> classpath(String text, Set<String> dependencies) {
        List<String> result = new ArrayList<>();
        for (String line : text.split("\\r?\\n")) {
            require(line.matches("- \"(?:BOOT-INF/lib/)?[A-Za-z0-9_.+\\-]+\\.jar\""), "CLASSPATH_INDEX_FORMAT");
            String name = line.substring(3, line.length() - 1);
            if (!name.startsWith("BOOT-INF/lib/")) name = "BOOT-INF/lib/" + name;
            require(dependencies.contains(name) && !result.contains(name), "CLASSPATH_INDEX_SUBSTITUTION");
            result.add(name);
        }
        require(new HashSet<>(result).equals(dependencies), "CLASSPATH_INDEX_COMPLETENESS");
        return result;
    }

    private static List<String> providerInputs(Path provider, Inventory inventory,
            LinkedHashMap<String, String> dependencies) throws Exception {
        require(sum(provider).sha256.equals(BASE), "EXACT_BASELINE_PROVIDER_REQUIRED");
        Set<String> found = new HashSet<>();
        for (Map<String, Object> row : inventory.entries) {
            String name = (String) row.get("entry");
            if (name.startsWith("BOOT-INF/lib/") && name.endsWith(".jar")) {
                require(dependencies.containsKey(name) && dependencies.get(name).equals(row.get("sha256")),
                        "PROVIDER_DEPENDENCY_PIN_DRIFT");
                require(Integer.valueOf(ZipEntry.STORED).equals(row.get("method")), "NESTED_LIBRARY_NOT_STORED");
                found.add(name);
            }
        }
        require(found.equals(dependencies.keySet()), "PROVIDER_DEPENDENCY_SET_DRIFT");
        try (ZipFile zip = new ZipFile(provider.toFile())) {
            ZipEntry entry = zip.getEntry("BOOT-INF/classpath.idx");
            require(entry != null && entry.getSize() <= 256 * 1024, "CLASSPATH_INDEX_REQUIRED");
            try (InputStream input = zip.getInputStream(entry)) {
                return classpath(new String(input.readNBytes(256 * 1024), StandardCharsets.UTF_8), found);
            }
        }
    }

    private static void extractModule(Path provider, Path output) throws Exception {
        try (ZipFile zip = new ZipFile(provider.toFile())) {
            entries(zip);
            ZipEntry entry = zip.getEntry(MODULE);
            require(entry != null && entry.getSize() <= 16 * 1024 * 1024, "EXACT_MODULE_REQUIRED");
            try (OutputStream target = Files.newOutputStream(output, StandardOpenOption.CREATE_NEW)) {
                require(payload(zip, entry, target).sha256.equals(OLD_MODULE), "EXACT_MODULE_BYTES_REQUIRED");
            }
        }
        privateFile(output);
    }

    private static String json(Object value) {
        if (value == null) return "null";
        if (value instanceof Map<?, ?> map) {
            List<String> values = new ArrayList<>();
            for (Map.Entry<?, ?> row : map.entrySet()) values.add(json(row.getKey().toString()) + ":" + json(row.getValue()));
            return "{" + String.join(",", values) + "}";
        }
        if (value instanceof Iterable<?> list) {
            List<String> values = new ArrayList<>();
            for (Object item : list) values.add(json(item));
            return "[" + String.join(",", values) + "]";
        }
        if (value instanceof Number || value instanceof Boolean) return value.toString();
        String text = value.toString();
        StringBuilder result = new StringBuilder("\"");
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c == '\\' || c == '"') result.append('\\').append(c);
            else if (c < 32) result.append(String.format("\\u%04x", (int) c));
            else result.append(c);
        }
        return result.append('"').toString();
    }

    private static void save(Path file, Object data) throws Exception {
        String text = json(data) + "\n";
        require(text.getBytes(StandardCharsets.UTF_8).length <= 2 * 1024 * 1024, "INVENTORY_OUTPUT_BOUND");
        Files.writeString(file, text, StandardCharsets.UTF_8, StandardOpenOption.CREATE_NEW);
        privateFile(file);
    }

    private static Map<String, Object> fileValue(Path file) throws Exception {
        Sum value = sum(file);
        return Map.of("path", file.toString(), "bytes", value.bytes, "sha256", value.sha256);
    }

    private static void build(Path provider, Path classes, Path output, Path pins) throws Exception {
        LinkedHashMap<String, Path> additions = production(classes);
        Inventory before = inventory(provider);
        List<String> classpath = providerInputs(provider, before, dependencyPins(pins));
        freshDirectory(output);
        Path original = output.resolve("original-modeling.jar"), module = output.resolve("modeling-observation.jar");
        extractModule(provider, original);
        Inventory oldModule = inventory(original);
        overlay(original, module, additions, true);
        Path candidate = output.resolve("ibizservicerunner-provider.jar");
        LinkedHashMap<String, Path> replacement = new LinkedHashMap<>();
        replacement.put(MODULE, module);
        overlay(provider, candidate, replacement, false);
        save(output.resolve("outer-before.private.json"), inventoryValue(before));
        save(output.resolve("outer-after.private.json"), inventoryValue(inventory(candidate)));
        save(output.resolve("module-before.private.json"), inventoryValue(oldModule));
        save(output.resolve("module-after.private.json"), inventoryValue(inventory(module)));
        save(output.resolve("result.private.json"), Map.of("baseline", fileValue(provider),
                "originalModule", fileValue(original), "module", fileValue(module), "candidate", fileValue(candidate),
                "addedClasses", targetHashes(additions), "classpathIndexOrder", classpath,
                "classMajor", 61, "loadedRuntimeVerified", false));
        System.out.println(json(Map.of("status", "BUILT_AND_COMPLETE_DELTA_VERIFIED", "output", output.toString())));
    }

    private static void verify(Path provider, Path classes, Path first, Path second, Path pins) throws Exception {
        Inventory original = inventory(provider);
        List<String> order = providerInputs(provider, original, dependencyPins(pins));
        LinkedHashMap<String, Path> additions = production(classes);
        for (Path output : List.of(first, second)) {
            Path old = output.resolve("original-modeling.jar"), module = output.resolve("modeling-observation.jar");
            require(sum(old).sha256.equals(OLD_MODULE), "ORIGINAL_MODULE_DRIFT");
            delta(inventory(old), inventory(module), targetHashes(additions), true);
            delta(original, inventory(output.resolve("ibizservicerunner-provider.jar")),
                    Map.of(MODULE, sum(module).sha256), false);
        }
        for (String name : List.of("modeling-observation.jar", "ibizservicerunner-provider.jar"))
            require(Files.mismatch(first.resolve(name), second.resolve(name)) == -1, "REPLAY_BYTES_DIFFER");
        save(first.getParent().resolve("artifact-verification.private.json"),
                Map.of("candidate", fileValue(first.resolve("ibizservicerunner-provider.jar")),
                        "replay", fileValue(second.resolve("ibizservicerunner-provider.jar")),
                        "byteEquality", true, "classpathIndexOrder", order, "originalPayloadAndMetadataPreserved", true,
                        "outerReplacementOnly", MODULE, "nestedAdditionsOnly", CLASSES,
                        "loadedRuntimeOrTargetJdkVerified", false));
        System.out.println("{\"status\":\"PASS_COMPLETE_DELTA_AND_REPLAY_BYTE_EQUALITY\"}");
    }

    private interface Checked { void run() throws Exception; }
    private static void refusal(Checked operation) throws Exception {
        boolean refused = false;
        try { operation.run(); } catch (IllegalArgumentException expected) { refused = true; }
        require(refused, "SELF_TEST_EXPECTED_REFUSAL");
    }

    private static void fixture(Path path, List<String> names, int method, String suffix) throws Exception {
        try (OutputStream file = Files.newOutputStream(path, StandardOpenOption.CREATE_NEW);
                ZipOutputStream zip = new ZipOutputStream(file)) {
            zip.setComment("fixture-comment");
            for (String name : names) {
                byte[] bytes = (name.equals("META-INF/MANIFEST.MF")
                        ? "Manifest-Version: 1.0\r\nX-Own: fixture" + suffix + "\r\n"
                            + (suffix.equals("signed") ? "Signature-Version: 1.0\r\n" : "") + "\r\n"
                        : "tiny:" + name + suffix).getBytes(StandardCharsets.UTF_8);
                ZipEntry entry = new ZipEntry(name); entry.setMethod(method);
                entry.setTimeLocal(LocalDateTime.of(2020, 1, 2, 3, 4, 6));
                entry.setComment("entry-comment"); entry.setExtra(new byte[] {(byte) 0xfe, (byte) 0xca, 0, 0});
                if (method == ZipEntry.STORED) {
                    CRC32 crc = new CRC32(); crc.update(bytes);
                    entry.setSize(bytes.length); entry.setCompressedSize(bytes.length); entry.setCrc(crc.getValue());
                }
                zip.putNextEntry(entry); zip.write(bytes); zip.closeEntry();
            }
        }
        privateFile(path);
    }

    private static void selfTest(Path classes, Path output) throws Exception {
        freshDirectory(output);
        LinkedHashMap<String, Path> additions = production(classes);
        List<String> outcomes = new ArrayList<>();
        for (int method : List.of(ZipEntry.STORED, ZipEntry.DEFLATED)) {
            Path base = output.resolve("base-" + method + ".jar"), next = output.resolve("next-" + method + ".jar");
            fixture(base, List.of("META-INF/MANIFEST.MF", "old.class", "config.properties"), method, "");
            overlay(base, next, additions, true);
            Path replay = output.resolve("replay-" + method + ".jar");
            overlay(base, replay, additions, true);
            require(Files.mismatch(next, replay) == -1, "SELF_TEST_REPLAY_DIFFERENCE");
            outcomes.add("real-zip-method-" + method + "-metadata-payload-order-additions-and-byte-replay");
        }
        for (String unsafe : List.of("../escape", "/absolute", "a//b", "a\\b", "META-INF/X.SF")) {
            Path bad = output.resolve("bad-" + outcomes.size() + ".jar");
            fixture(bad, List.of(unsafe), ZipEntry.STORED, "");
            refusal(() -> inventory(bad)); outcomes.add("refused-" + unsafe);
        }
        Path signedManifest = output.resolve("signed-manifest.jar");
        fixture(signedManifest, List.of("META-INF/MANIFEST.MF"), ZipEntry.STORED, "signed");
        refusal(() -> inventory(signedManifest)); outcomes.add("signed-manifest-refusal");
        Path drift = output.resolve("drift.jar");
        fixture(drift, List.of("META-INF/MANIFEST.MF", "old.class", "config.properties"), ZipEntry.STORED, "changed");
        Inventory base = inventory(output.resolve("base-0.jar"));
        refusal(() -> delta(base, inventory(drift), Map.of(), false)); outcomes.add("unrelated-payload-drift");
        Path reordered = output.resolve("reordered.jar");
        fixture(reordered, List.of("old.class", "META-INF/MANIFEST.MF", "config.properties"), ZipEntry.STORED, "");
        refusal(() -> delta(base, inventory(reordered), Map.of(), false)); outcomes.add("entry-order-drift");
        refusal(() -> delta(base, inventory(output.resolve("base-8.jar")), Map.of(), false));
        outcomes.add("method-metadata-drift");
        refusal(() -> overlay(output.resolve("next-0.jar"), output.resolve("existing.jar"), additions, true));
        outcomes.add("already-present-production-class");
        refusal(() -> classpath("- \"a.jar\"\n- \"a.jar\"\n", Set.of("BOOT-INF/lib/a.jar", "BOOT-INF/lib/b.jar")));
        refusal(() -> classpath("- \"../a.jar\"\n", Set.of("BOOT-INF/lib/a.jar")));
        refusal(() -> classpath("- \"a.jar\"\n", Set.of("BOOT-INF/lib/a.jar", "BOOT-INF/lib/b.jar")));
        outcomes.add("duplicate-traversal-missing-classpath-role");
        Map<String, Object> duplicate = new LinkedHashMap<>(base.entries.get(0));
        Inventory badSet = new Inventory(base.comment, List.of(duplicate, duplicate, base.entries.get(2)));
        refusal(() -> delta(base, badSet, Map.of(), false)); outcomes.add("duplicate-inventory-role-refusal");
        byte[] original = Files.readAllBytes(additions.values().iterator().next());
        Path badClasses = output.resolve("bad-classes"); freshDirectory(badClasses);
        for (int i = 0; i < CLASSES.size(); i++) {
            Path target = badClasses.resolve(CLASSES.get(i)); Files.createDirectories(target.getParent());
            byte[] bytes = Files.readAllBytes(additions.get(CLASSES.get(i)));
            if (i == 0) bytes[7] = 55;
            Files.write(target, bytes, StandardOpenOption.CREATE_NEW);
        }
        refusal(() -> production(badClasses)); outcomes.add("wrong-class-major");
        Path changedClass = badClasses.resolve(CLASSES.get(0));
        byte[] changed = Files.readAllBytes(changedClass);
        changed[7] = 61; changed[changed.length - 1] ^= 1;
        Files.write(changedClass, changed, StandardOpenOption.TRUNCATE_EXISTING, StandardOpenOption.WRITE);
        refusal(() -> production(badClasses)); outcomes.add("same-major-class-byte-drift");
        require(Arrays.equals(original, Files.readAllBytes(additions.values().iterator().next())), "SELF_TEST_MUTATED_INPUT");
        save(output.resolve("self-test.private.json"), Map.of("passed", outcomes, "count", outcomes.size(),
                "applicationClassLoading", false, "productionInputsUnchanged", true));
        System.out.println(json(Map.of("status", "PASS_REAL_TINY_ZIP_CONTROLS", "controls", outcomes.size())));
    }

    public static void main(String[] args) throws Exception {
        if (args.length == 3 && args[0].equals("self-test")) selfTest(Path.of(args[1]), Path.of(args[2]));
        else if (args.length == 5 && args[0].equals("build"))
            build(Path.of(args[1]), Path.of(args[2]), Path.of(args[3]), Path.of(args[4]));
        else if (args.length == 6 && args[0].equals("verify"))
            verify(Path.of(args[1]), Path.of(args[2]), Path.of(args[3]), Path.of(args[4]), Path.of(args[5]));
        else throw new IllegalArgumentException("Use exact self-test, build or verify arguments");
    }
}
