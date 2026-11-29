#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = path.join(workspace, '.artifacts');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => `${JSON.stringify(value, null, 2)}\n`;
const systemPath = 'plm/model/PSSYSTEM.json';
const enginePath = 'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/msg/SysMsgTemplRuntime.java';
const dependencyReceipt = '.artifacts/plm-publication-provider-candidate-20261123-r4/report.private.json';
const dependencyReceiptSha = '57b4be760a3f0ec4e90d14fa851bee318ad337206b65fe5df74fa2fbabe65b24';
export const ideaAssigneeTemplateCodes = Object.freeze([
  'idea_assignee', 'idea_assignee_onchange', 'idea_assignee_cancel',
]);
const expressions = Object.freeze([
  ['data.update_mantext!?right_pad(2)?substring(0,2)?trim', 1],
  ['data.update_mantext', 1], ['data.show_identifier', 1], ['data.title', 2],
  ['data.update_time?string("yyyy-MM-dd HH:mm:ss")', 1], ['data.product_name', 1],
]);

function transformIdeaAssigneeTemplates(source, reverse = false) {
  assert.ok(Buffer.isBuffer(source));
  const sourceText = source.toString('utf8');
  const system = JSON.parse(sourceText);
  const ts = createRequire(path.join(workspace, 'plm-e2e/package.json'))('typescript');
  const ast = ts.parseJsonText(systemPath, sourceText);
  assert.equal(ast.parseDiagnostics.length, 0);
  const root = ast.statements[0].expression;
  const collection = root.properties.find(node => node.name.text === 'getAllPSSysMsgTempls').initializer;
  assert.ok(ts.isArrayLiteralExpression(collection));
  const edits = [];
  const changes = [];
  for (const codeName of ideaAssigneeTemplateCodes) {
    const matches = system.getAllPSSysMsgTempls.filter(row => row.codeName === codeName);
    assert.equal(matches.length, 1, 'Each exact template must be unique');
    const template = matches[0];
    assert.equal(template.contentType, 'HTML');
    assert.equal(template.dynaModelFilePath, `PSMODULES/ProdMgmt/PSSYSMSGTEMPLS/${codeName}.json`);
    const before = template.content;
    let after = before;
    for (const [expression, count] of expressions) {
      const raw = '${' + expression + '}';
      const escaped = '${(' + expression + ')?html}';
      const from = reverse ? escaped : raw;
      assert.equal(before.split(from).length - 1, count, `Unexpected ${codeName} HTML expression drift`);
      after = after.replaceAll(from, reverse ? raw : escaped);
    }
    assert.equal((after.match(/\$\{/g) ?? []).length, 7, 'Unknown interpolation must be reviewed explicitly');
    template.content = after;
    const nodes = collection.elements.filter(node => node.properties?.find(property =>
      property.name?.text === 'codeName')?.initializer?.text === codeName);
    assert.equal(nodes.length, 1);
    const contents = nodes[0].properties.filter(node => node.name?.text === 'content');
    assert.equal(contents.length, 1);
    const content = contents[0].initializer;
    assert.ok(ts.isStringLiteral(content));
    assert.equal(JSON.parse(content.getText(ast)), before);
    edits.push({ start: content.getStart(ast), end: content.end, text: JSON.stringify(after) });
    changes.push({ codeName, beforeSha256: sha(before), afterSha256: sha(after),
      changedFields: ['content'], replacements: 7 });
  }
  let text = sourceText;
  for (const edit of edits.sort((left, right) => right.start - left.start)) {
    text = text.slice(0, edit.start) + edit.text + text.slice(edit.end);
  }
  const candidate = Buffer.from(text);
  assert.deepEqual(JSON.parse(candidate), system);
  const reversed = JSON.parse(candidate);
  const original = JSON.parse(source);
  for (const codeName of ideaAssigneeTemplateCodes) {
    reversed.getAllPSSysMsgTempls.find(row => row.codeName === codeName).content =
      original.getAllPSSysMsgTempls.find(row => row.codeName === codeName).content;
  }
  assert.deepEqual(reversed, original, 'Only the three HTML content properties may change');
  return { candidate, changes };
}

export function escapeIdeaAssigneeTemplates(source) {
  return transformIdeaAssigneeTemplates(source);
}

export function checkEscapedIdeaAssigneeTemplates(source) {
  const original = transformIdeaAssigneeTemplates(source, true);
  const replayed = escapeIdeaAssigneeTemplates(original.candidate);
  assert.ok(replayed.candidate.equals(source), 'Escaping must reproduce the exact current source bytes');
  return { source, original: original.candidate, changes: replayed.changes };
}

export function validateRenderedIdeaTemplate(html, expected) {
  const web = createRequire(path.join(workspace, 'plm-web/package.json'));
  const compiler = createRequire(web.resolve('vue'))('@vue/compiler-dom');
  const tree = compiler.parse(html, { whitespace: 'preserve' });
  const selected = new Map();
  const text = node => node.type === 2 ? node.content : (node.children ?? []).map(text).join('');
  const visit = node => {
    if (node.type === 1) {
      assert.ok(['div', 'span'].includes(node.tag), 'Dynamic text must not create HTML elements');
      assert.ok(node.props.every(prop => prop.type === 6 && ['class', 'style', 'title'].includes(prop.name)),
        'Dynamic text must not create HTML attributes');
      const attributes = Object.fromEntries(node.props.map(prop => [prop.name, prop.value?.content]));
      for (const name of (attributes.class ?? '').split(/\s+/)) {
        if (['notice-card__object-name', 'notice-card__object-id', 'notice-card__event-name',
          'notice-card__avatar-icon', 'notice-pilot-info'].includes(name)) {
          assert.equal(selected.has(name), false);
          selected.set(name, { text: text(node).trim(), title: attributes.title });
        }
      }
    }
    (node.children ?? []).forEach(visit);
  };
  visit(tree);
  assert.deepEqual(selected.get('notice-card__object-name'), { text: expected.title.trim(), title: expected.title });
  assert.equal(selected.get('notice-card__object-id')?.text, expected.show_identifier);
  assert.equal(selected.get('notice-card__event-name')?.text, expected.update_mantext);
  assert.equal(selected.get('notice-card__avatar-icon')?.text, expected.update_mantext.slice(0, 2).trim());
  assert.ok(selected.get('notice-pilot-info')?.text.endsWith(expected.product_name));
  return { htmlValid: true, titleAttributeAndTextRoundtrip: true,
    actorIdentifierProductRoundtrip: true, dynamicElementsOrAttributes: 0 };
}

const groovyProbe = String.raw`
import freemarker.cache.StringTemplateLoader
import freemarker.template.Configuration
import groovy.json.JsonSlurper
import groovy.json.JsonOutput
class NativeMessageTemplateProbe extends net.ibizsys.runtime.msg.SysMsgTemplRuntime {
  NativeMessageTemplateProbe(String source) {
    this.setContent(source)
    this.prepareFreeMarkerEngine()
  }
  @Override
  net.ibizsys.runtime.ISystemRuntime getSystemRuntime() {
    return [getSystemRTScriptContext:{ -> null }] as net.ibizsys.runtime.ISystemRuntime
  }
  String render(Map data) {
    return this.getTemplContent(TEMPL_CONTENT, data, null)
  }
}
def input = new JsonSlurper().parse(new File(args[0]))
def output = []
input.cases.each { example ->
  example.data.update_time = new Date(1795900800000L)
  input.templates.each { row ->
    def rendered = new NativeMessageTemplateProbe(row.content).render(example.data)
    output.add([codeName:row.codeName,fixture:example.id,html:rendered])
  }
}
println JsonOutput.toJson([rows:output,
  freemarkerVersion:Configuration.getVersion().toString(),
  freemarkerOrigin:Configuration.protectionDomain.codeSource.location.toString(),
  runtimeOrigin:net.ibizsys.runtime.msg.SysMsgTemplRuntime.protectionDomain.codeSource.location.toString(),
  engine:'real-SysMsgTemplRuntime.prepareFreeMarkerEngine-and-getTemplContent',
  systemContextFixture:'getSystemRTScriptContext=null-no-system-script-or-business-service'])
`;

export function prepareIdeaAssigneeTemplateEscaping(output, { observeRuntime = false, check = false } = {}) {
  const directory = path.resolve(output);
  assert.equal(path.dirname(directory), artifacts);
  assert.match(path.basename(directory), /^idea-assignee-template-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false);
  assert.equal(fs.realpathSync(artifacts), artifacts);
  const source = fs.readFileSync(path.join(workspace, systemPath));
  const engine = fs.readFileSync(path.join(workspace, enginePath));
  assert.ok(engine.includes('private Configuration config = new Configuration();'));
  assert.ok(engine.includes('config.setTemplateLoader(stringTemplateLoader);'));
  assert.ok(engine.includes('template.process(params, sw);'));
  const transformation = check ? checkEscapedIdeaAssigneeTemplates(source) : escapeIdeaAssigneeTemplates(source);
  const candidate = check ? source : transformation.candidate;
  const original = check ? transformation.original : source;
  const { changes } = transformation;
  fs.mkdirSync(directory, { mode: 0o700 });
  const write = (relative, value) => {
    const filename = path.join(directory, relative);
    fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
    fs.writeFileSync(filename, value, { flag: 'wx', mode: 0o600 });
  };
  write('source/PSSYSTEM.json', source);
  if (check) write('negative-control/PSSYSTEM.json', original);
  write('candidate/PSSYSTEM.json', candidate);
  write('source/SysMsgTemplRuntime.java', engine);
  const receiptBytes = fs.readFileSync(path.join(workspace, dependencyReceipt));
  assert.equal(sha(receiptBytes), dependencyReceiptSha);
  const receipt = JSON.parse(receiptBytes);
  const dependencies = receipt.dependencies;
  for (const dependency of dependencies) assert.equal(sha(fs.readFileSync(dependency.file)), dependency.sha256);
  const java = receipt.compilation.command.executable;
  const data = {
    title: 'PS-00000000-0000-4000-8000-000000000000 需求🙂 e\u0301 \' " \\\n<img src=x onerror="bad"> & &#34;',
    update_mantext: '操作人🙂 e\u0301 \' " \\ <b>&</b>',
    show_identifier: 'IDEA-7 " \'< &',
    product_name: '产品🙂 e\u0301 \' " \\ <script>&</script>',
  };
  const cases = [{ id: 'unicode-and-untrusted-html', data },
    { id: 'literal-entities', data: { ...data, title: '&lt;b&gt; &quot; &#39; &amp; 中文🙂',
      update_mantext: 'AB&lt;x&gt;', show_identifier: 'ID&amp;7', product_name: 'Product &quot;&lt;p&gt;' } }];
  const originalTemplates = JSON.parse(original).getAllPSSysMsgTempls.filter(row => ideaAssigneeTemplateCodes.includes(row.codeName));
  const templates = JSON.parse(candidate).getAllPSSysMsgTempls.filter(row => ideaAssigneeTemplateCodes.includes(row.codeName));
  write('probe.groovy', groovyProbe);
  const execute = (name, selected) => {
    write(`${name}-input.private.json`, json({ cases, templates: selected }));
    const result = spawnSync(java, ['-Xmx512m', '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false',
      '-cp', dependencies.map(row => row.file).join(path.delimiter), 'groovy.ui.GroovyMain',
      path.join(directory, 'probe.groovy'), path.join(directory, `${name}-input.private.json`)],
    { cwd: directory, encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
    write(`${name}.stdout.private.log`, result.stdout ?? '');
    write(`${name}.stderr.private.log`, result.stderr ?? '');
    assert.equal(result.error, undefined);
    assert.equal(result.status, 0, `Native ${name} FreeMarker probe failed`);
    return JSON.parse(result.stdout.trim().split('\n').at(-1));
  };
  const old = execute('original', originalTemplates);
  const current = execute('candidate', templates);
  const accepted = current.rows.map(row => ({ codeName: row.codeName, fixture: row.fixture,
    ...validateRenderedIdeaTemplate(row.html, cases.find(example => example.id === row.fixture).data) }));
  const negativeControls = old.rows.filter(row => row.fixture === 'unicode-and-untrusted-html').map(row => {
    let rejected = false;
    try { validateRenderedIdeaTemplate(row.html, data); } catch { rejected = true; }
    assert.equal(rejected, true, 'The original unsafe template must fail the same renderer contract');
    return { codeName: row.codeName, originalRejected: true };
  });
  const runtime = { observed: false, loadedTemplateInMemoryVerified: false };
  if (observeRuntime) {
    const inspected = spawnSync('docker', ['inspect', 'plmservice'], { encoding: 'utf8', timeout: 10000 });
    assert.equal(inspected.status, 0);
    const service = JSON.parse(inspected.stdout)[0];
    assert.equal(service.State.Status, 'running');
    const mount = service.Mounts.find(row => row.Destination === '/app/model');
    assert.equal(mount?.Source, path.join(workspace, 'plm/model'));
    const model = spawnSync('docker', ['exec', service.Id, 'cat', '/app/model/PSSYSTEM.json'],
      { timeout: 10000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(model.status, 0);
    assert.ok(model.stdout.equals(source));
    Object.assign(runtime, { observed: true, container: service.Id, image: service.Image,
      startedAt: service.State.StartedAt, restartCount: service.RestartCount,
      sourceMountBytesEqual: true, currentMountedModelSha256: sha(model.stdout) });
  }
  assert.ok(fs.readFileSync(path.join(workspace, systemPath)).equals(source));
  const report = { contract: 'idea-assignee-template-escaping-candidate-v1',
    status: check ? 'CHECKED-MAINTAINED-SOURCE-NOT-RUNTIME-ACCEPTED' : 'PREPARED-NOT-PUBLISHED',
    mode: check ? 'check-escaped-current-source-and-reverse-old-negative-control' : 'prepare-exact-candidate',
    source: { path: systemPath, sha256: sha(source) }, candidate: { path: 'candidate/PSSYSTEM.json', sha256: sha(candidate) },
    negativeControlSource: { sha256: sha(original), reconstructedOnlyForLocalProbe: check },
    engineSource: { path: enginePath, sha256: sha(engine) }, changes,
    providerDependencies: { receipt: dependencyReceipt, receiptSha256: dependencyReceiptSha,
      entries: dependencies.length, freemarkerVersion: current.freemarkerVersion,
      freemarkerOrigin: current.freemarkerOrigin, runtimeOrigin: current.runtimeOrigin,
      java: { path: java, sha256: sha(fs.readFileSync(java)) } },
    nativeEngine: { name: current.engine, systemContextFixture: current.systemContextFixture,
      liveRuntimeObjectInvoked: false, fullNotifyDispatchExecuted: false },
    nativeRenderedCases: accepted, negativeControls, runtime, sourceUnchanged: true,
    databaseWriteCount: 0, containerMutations: 0, runtimeAcceptance: false };
  write('report.private.json', json(report));
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = prepareIdeaAssigneeTemplateEscaping(process.argv[2], {
    observeRuntime: process.argv.includes('--observe-runtime'), check: process.argv.includes('--check'),
  });
  console.log(json({ status: report.status, changedTemplates: report.changes.length,
    nativeRenderedCases: report.nativeRenderedCases.length, originalRejected: report.negativeControls.length,
    sourceUnchanged: report.sourceUnchanged, runtimeAcceptance: false }));
}
