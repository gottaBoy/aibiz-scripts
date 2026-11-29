#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { openDtoRuntimeInputs } from "../plm/doc/tools/api-reference-dto.mjs";
import { captionHtmlEntries } from "./prepare-plm-caption-entry.mjs";

const workspace = path.resolve(import.meta.dirname, "..");
const artifacts = path.join(workspace, ".artifacts");
const filename = fileURLToPath(import.meta.url);
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const encode = (value) => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
const runtimePackages = [
  ...[
    "core",
    "runtime",
    "model-helper",
    "vue3-util",
    "vue3-components",
    "web-theme",
    "devtool",
  ].map((name) => `@ibiz-template/${name}`),
  ...["ai-chat", "gantt", "bi-report", "data-view"].map(
    (name) => `@ibiz-template-plugin/${name}`,
  ),
];

export function inventory(root, ignored = new Set()) {
  const files = [];
  const visit = (relative) => {
    for (const entry of fs.readdirSync(path.join(root, relative), {
      withFileTypes: true,
    })) {
      const name = path.posix.join(relative, entry.name);
      if (ignored.has(name)) continue;
      assert.equal(
        entry.isSymbolicLink(),
        false,
        `Unexpected source/output symlink: ${name}`,
      );
      if (entry.isDirectory()) visit(name);
      else {
        assert.ok(entry.isFile());
        const bytes = fs.readFileSync(path.join(root, name));
        files.push({ path: name, bytes: bytes.length, sha256: digest(bytes) });
      }
    }
  };
  visit("");
  return files.sort((a, b) => a.path.localeCompare(b.path, "en"));
}

export function validateCommittedPlmBuildOutput(files, dictionary, read) {
  assert.ok(files.length > 100);
  assert.equal(new Set(files.map((row) => row.path)).size, files.length);
  const index = files.find((row) => row.path === "index.html");
  assert.ok(index);
  const html = read(index.path).toString();
  const htmlEntries = captionHtmlEntries(html);
  assert.match(
    htmlEntries.appEntry,
    /^static\/js\/index-legacy-[a-f0-9]+\.js$/,
  );
  const entry = files.find((row) => row.path === htmlEntries.appEntry);
  assert.ok(entry);
  const bundle = read(entry.path);
  assert.equal(digest(bundle), entry.sha256);
  assert.ok(bundle.includes(Buffer.from("System.register")));
  for (const key of [
    "业务对象",
    "请选择职位",
    "新建仪表盘",
    "导入缺陷",
    "导出缺陷",
    "导入用例",
    "持续时间（ms）",
    "打开星标项目",
  ]) {
    assert.equal(typeof dictionary[key], "string");
    assert.ok(
      bundle.includes(Buffer.from(dictionary[key])),
      `Missing compiled English label: ${key}`,
    );
  }
  for (const pkg of runtimePackages) {
    const prefix = `extras/js/${pkg}/`;
    assert.ok(
      files.some(
        (row) =>
          row.path.startsWith(prefix) &&
          row.path.endsWith("index.system.min.js"),
      ),
      `Missing published runtime asset: ${pkg}`,
    );
  }
  return {
    appEntry: entry.path,
    sha256: entry.sha256,
    representativeCompiledLabels: 8,
    runtimePackages: runtimePackages.length,
  };
}

async function execute(
  executable,
  args,
  { cwd, env, output, phase, timeout = 60000, acceptedExitCodes = [0] },
) {
  const log = path.join(output, `${phase}.private.log`);
  const descriptor = fs.openSync(log, "wx", 0o600);
  let child;
  try {
    return await new Promise((resolve, reject) => {
      child = spawn(executable, args, {
        cwd,
        env,
        stdio: ["ignore", descriptor, descriptor],
      });
      let timedOut = false;
      const progress = setInterval(
        () => console.log(JSON.stringify({ phase, state: "running" })),
        25000,
      );
      const timer = setTimeout(() => {
        timedOut = true;
        child.kill("SIGTERM");
      }, timeout);
      const force = setTimeout(() => child.kill("SIGKILL"), timeout + 10000);
      const done = () => {
        clearInterval(progress);
        clearTimeout(timer);
        clearTimeout(force);
      };
      child.once("error", (error) => {
        done();
        reject(error);
      });
      child.once("exit", (code, signal) => {
        done();
        acceptedExitCodes.includes(code) && !timedOut
          ? resolve(fs.readFileSync(log, "utf8"))
          : reject(
              new Error(
                `${phase} failed (code=${code}, signal=${signal}, timeout=${timedOut}); inspect private log`,
              ),
            );
      });
    });
  } finally {
    fs.closeSync(descriptor);
  }
}

async function inner(output) {
  assert.equal(path.dirname(output), fs.realpathSync(artifacts));
  assert.match(path.basename(output), /^plm-committed-source-[a-z0-9-]+$/);
  const plan = JSON.parse(
    fs.readFileSync(path.join(output, "plan.private.json")),
  );
  assert.equal(digest(fs.readFileSync(filename)), plan.sourceBuilderSha256);
  const status = fs.readFileSync("/proc/self/status", "utf8");
  assert.match(status, /^NoNewPrivs:\s+1$/m);
  assert.match(status, /^Seccomp:\s+2$/m);
  assert.equal(
    fs.readlinkSync("/proc/self/ns/net") === plan.outerNetworkNamespace,
    false,
  );
  assert.equal(
    fs.readlinkSync("/proc/self/ns/mnt") === plan.outerMountNamespace,
    false,
  );
  const mounts = fs
    .readFileSync("/proc/self/mountinfo", "utf8")
    .trim()
    .split("\n")
    .map((line) => line.split(" "));
  assert.ok(
    mounts.some((row) => row[4] === "/" && row[5].split(",").includes("ro")),
  );
  assert.ok(
    mounts.some((row) => row[4] === output && row[5].split(",").includes("rw")),
  );
  const isolation = {
    noNewPrivileges: true,
    seccompMode2: true,
    separateNetworkNamespace: true,
    separateMountNamespace: true,
    hostRootReadOnly: true,
    ownedOutputWritable: true,
  };
  fs.writeFileSync(
    path.join(output, "isolation-start.private.json"),
    encode(isolation),
    { mode: 0o600, flag: "wx" },
  );
  const app = path.join(output, "workspace/plm-web");
  const vite = path.join(app, "node_modules/vite/bin/vite.js");
  const result = await execute(
    process.execPath,
    [vite, "build", "--outDir", path.join(output, "dist")],
    {
      cwd: app,
      env: {
        ...process.env,
        HOME: path.join(output, "home"),
        TMPDIR: path.join(output, "tmp"),
        XDG_CACHE_HOME: path.join(output, "cache"),
        NODE_OPTIONS: "--max-old-space-size=12288",
        GOMAXPROCS: "2",
        UV_THREADPOOL_SIZE: "2",
        NODE_ENV: "production",
        npm_config_offline: "true",
      },
      output,
      phase: "vite-build",
      timeout: 12 * 60 * 1000,
    },
  );
  assert.ok(result.length > 0);
  fs.writeFileSync(
    path.join(output, "inner.private.json"),
    encode({
      ...isolation,
      buildExited: true,
    }),
    { mode: 0o600, flag: "wx" },
  );
}

export async function buildCommittedPlmSource({ output }) {
  const directory = path.resolve(output);
  assert.equal(path.dirname(directory), fs.realpathSync(artifacts));
  assert.match(path.basename(directory), /^plm-committed-source-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false);
  const previousUmask = process.umask(0o077);
  fs.mkdirSync(directory, { mode: 0o700 });
  const report = {
    contract: "plm-committed-application-private-source-build-v1",
    status: "FAILED",
    startedAt: new Date().toISOString(),
    freshApplicationBuild: false,
    sharedDistUnchanged: false,
    dependenciesFreshlyBuilt: false,
    frameworkPackagesFreshlyBuilt: false,
    deployed: false,
    businessAcceptance: false,
    dockerCreateRequests: 0,
    imagePullRequests: 0,
  };
  let sharedBefore;
  const write = (name, value) =>
    fs.writeFileSync(path.join(directory, name), encode(value), {
      mode: 0o600,
      flag: "wx",
    });
  try {
    const app = path.join(workspace, "plm-web");
    report.commit = (
      await execute("git", ["rev-parse", "HEAD"], {
        cwd: app,
        output: directory,
        phase: "source-commit",
      })
    ).trim();
    assert.match(report.commit, /^[a-f0-9]{40}$/);
    sharedBefore = inventory(path.join(app, "dist"));
    write("shared-dist-before.private.json", sharedBefore);
    const ownedWorkspace = path.join(directory, "workspace");
    const snapshot = path.join(ownedWorkspace, "plm-web");
    fs.mkdirSync(snapshot, { recursive: true, mode: 0o700 });
    const tar = path.join(directory, "source.private.tar");
    await execute(
      "git",
      ["archive", "--format=tar", `--output=${tar}`, report.commit],
      { cwd: app, output: directory, phase: "export-committed-source" },
    );
    await execute("tar", ["-xf", tar, "-C", snapshot], {
      cwd: directory,
      output: directory,
      phase: "extract-committed-source",
    });
    fs.rmSync(tar);
    report.sourceFiles = inventory(snapshot);
    write("source-files.private.json", report.sourceFiles);
    // Documentation generation has explicit model and runtime-source contracts.
    const support = [
      ...["tools", "docsify"].map((name) => `plm/doc/${name}`),
      "plm/model",
      ...openDtoRuntimeInputs().map((row) => row.workspacePath),
    ];
    const inherited = [];
    for (const relative of support) {
      const source = path.join(workspace, relative);
      const destination = path.join(ownedWorkspace, relative);
      assert.equal(fs.realpathSync(source), source);
      fs.mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
      fs.cpSync(source, destination, {
        recursive: true,
        errorOnExist: true,
        force: false,
      });
      const files = fs.statSync(source).isDirectory()
        ? inventory(source)
        : [
            {
              path: path.basename(source),
              bytes: fs.statSync(source).size,
              sha256: digest(fs.readFileSync(source)),
            },
          ];
      inherited.push({ path: relative, files });
    }
    write("inherited-documentation-inputs.private.json", inherited);
    fs.symlinkSync(
      path.join(app, "node_modules"),
      path.join(snapshot, "node_modules"),
    );
    const runtimeInputs = runtimePackages.map((name) => {
      const root = fs.realpathSync(
        path.join(app, "node_modules", name, "dist"),
      );
      return { package: name, root, files: inventory(root) };
    });
    write("runtime-inputs.private.json", runtimeInputs);
    const offline = JSON.parse(
      fs.readFileSync(
        path.join(
          workspace,
          "scripts/records/aibiz-offline-implementation-20261122.json",
        ),
      ),
    );
    const guard = path.join(
      workspace,
      offline.networkIsolation.wrapperBinary.path,
    );
    assert.equal(
      digest(fs.readFileSync(guard)),
      offline.networkIsolation.wrapperBinary.sha256,
    );
    for (const name of ["home", "tmp", "cache"])
      fs.mkdirSync(path.join(directory, name), { mode: 0o700 });
    const plan = {
      commit: report.commit,
      guardSha256: offline.networkIsolation.wrapperBinary.sha256,
      outerNetworkNamespace: fs.readlinkSync("/proc/self/ns/net"),
      outerMountNamespace: fs.readlinkSync("/proc/self/ns/mnt"),
      memoryLimitBytes: 16 * 1024 ** 3,
      swapLimitBytes: 0,
      cpuQuota: "200%",
      sourceBuilderSha256: digest(fs.readFileSync(filename)),
    };
    fs.writeFileSync(
      path.join(directory, "executed-builder.private.mjs"),
      fs.readFileSync(filename),
      { mode: 0o600, flag: "wx" },
    );
    write("plan.private.json", plan);
    const unit = `aibiz-plm-source-${randomUUID().replaceAll("-", "")}`;
    report.ownedUnit = unit;
    await execute(
      "/usr/bin/systemd-run",
      [
        "--user",
        `--unit=${unit}`,
        "--wait",
        "--pipe",
        "--collect",
        "--property=MemoryMax=17179869184",
        "--property=MemorySwapMax=0",
        "--property=CPUQuota=200%",
        "--property=TasksMax=256",
        "--property=LimitCORE=0",
        "/usr/bin/bwrap",
        "--unshare-user",
        "--unshare-net",
        "--unshare-pid",
        "--unshare-ipc",
        "--unshare-uts",
        "--new-session",
        "--die-with-parent",
        "--ro-bind",
        "/",
        "/",
        "--bind",
        directory,
        directory,
        "--proc",
        "/proc",
        "--dev",
        "/dev",
        "--tmpfs",
        "/tmp",
        "--tmpfs",
        "/run",
        guard,
        process.execPath,
        filename,
        "--inner",
        directory,
      ],
      {
        cwd: directory,
        output: directory,
        phase: "bounded-build",
        timeout: 13 * 60 * 1000,
      },
    );
    report.isolation = JSON.parse(
      fs.readFileSync(path.join(directory, "inner.private.json")),
    );
    report.outputFiles = inventory(path.join(directory, "dist"));
    const dictionary = JSON.parse(
      fs.readFileSync(path.join(snapshot, "src/locale/en.json")),
    );
    report.compiledLabels = validateCommittedPlmBuildOutput(
      report.outputFiles,
      dictionary,
      (relative) => fs.readFileSync(path.join(directory, "dist", relative)),
    );
    const sourceAfter = inventory(snapshot, new Set(["node_modules"]));
    assert.deepEqual(
      sourceAfter,
      report.sourceFiles,
      "Committed application source changed during build",
    );
    for (const input of inherited) {
      const source = path.join(workspace, input.path);
      const after = fs.statSync(source).isDirectory()
        ? inventory(source)
        : [
            {
              path: path.basename(source),
              bytes: fs.statSync(source).size,
              sha256: digest(fs.readFileSync(source)),
            },
          ];
      assert.deepEqual(
        after,
        input.files,
        "Inherited documentation source changed",
      );
    }
    for (const input of runtimeInputs)
      assert.deepEqual(inventory(input.root), input.files);
    assert.equal(digest(fs.readFileSync(filename)), plan.sourceBuilderSha256);
    assert.deepEqual(inventory(path.join(app, "dist")), sharedBefore);
    report.sharedDistUnchanged = true;
    report.freshApplicationBuild = true;
    report.status = "BUILT-COMMITTED-APPLICATION-NOT-DEPLOYED";
    write("source-build.json", report);
    return report;
  } catch (error) {
    report.failure = { message: error.message, stack: error.stack };
    throw Object.assign(error, {
      privateReport: path.join(directory, "report.private.json"),
    });
  } finally {
    let cleanupFailure;
    try {
      if (report.ownedUnit) {
        let state = await execute(
          "/usr/bin/systemctl",
          [
            "--user",
            "show",
            report.ownedUnit,
            "--property=ActiveState",
            "--property=MainPID",
          ],
          {
            cwd: directory,
            output: directory,
            phase: "owned-unit-state",
            acceptedExitCodes: [0, 1, 4],
          },
        );
        if (/^ActiveState=(active|activating|deactivating)$/m.test(state)) {
          await execute(
            "/usr/bin/systemctl",
            ["--user", "stop", report.ownedUnit],
            {
              cwd: directory,
              output: directory,
              phase: "stop-only-owned-unit",
            },
          );
          state = await execute(
            "/usr/bin/systemctl",
            [
              "--user",
              "show",
              report.ownedUnit,
              "--property=ActiveState",
              "--property=MainPID",
            ],
            {
              cwd: directory,
              output: directory,
              phase: "owned-unit-exited",
              acceptedExitCodes: [0, 1, 4],
            },
          );
        }
        assert.match(state, /MainPID=0/);
        assert.match(state, /ActiveState=(inactive|failed)/);
        report.ownedUnitExited = true;
      }
      if (sharedBefore) {
        assert.deepEqual(
          inventory(path.join(workspace, "plm-web/dist")),
          sharedBefore,
        );
        report.sharedDistUnchanged = true;
      }
    } catch (error) {
      cleanupFailure = error;
      report.status = "FAILED";
      report.cleanupFailure = { message: error.message, stack: error.stack };
    }
    report.finishedAt = new Date().toISOString();
    write("report.private.json", report);
    process.umask(previousUmask);
    if (cleanupFailure) throw cleanupFailure;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === filename) {
  try {
    const { values } = parseArgs({
      options: { output: { type: "string" }, inner: { type: "string" } },
      strict: true,
    });
    if (values.inner) await inner(path.resolve(values.inner));
    else {
      const report = await buildCommittedPlmSource({ output: values.output });
      console.log(
        JSON.stringify({
          status: report.status,
          commit: report.commit,
          files: report.outputFiles.length,
          compiledLabels: report.compiledLabels,
          deployed: false,
        }),
      );
    }
  } catch (error) {
    console.error(
      error.privateReport
        ? "Committed PLM build failed; inspect the new private report."
        : error.message,
    );
    process.exitCode = 1;
  }
}
