#!/usr/bin/env node
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { PinnedDirectories, readPinnedFile } from './native-candidate-files.mjs';

const workspaceDefault = resolve(import.meta.dirname, '..');
const parserRoot = join(workspaceDefault,
  'ibiz-app-hub/node_modules/.pnpm/@xmldom+xmldom@0.8.11/node_modules/@xmldom/xmldom');
const require = createRequire(import.meta.url);
const hash = data => createHash('sha256').update(data).digest('hex');
const fingerprint = value => hash(JSON.stringify(value));
const canonical = path => typeof path === 'string' && path.length > 0
  && !/[\0\r\n\\]/.test(path) && !path.startsWith('/')
  && path.split('/').every(part => part && part !== '.' && part !== '..');
const inside = (path, root) => path === root || path.startsWith(`${root}/`);
const field = value => typeof value === 'string' && /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(value)
  && value.split('.').every(part => part && part !== '..');
const exactVersion = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value)
  && !/SNAPSHOT|^(?:LATEST|RELEASE)$/i.test(value) && !/-\d{8}\.\d{6}-\d+$/.test(value);
const gav = value => `${value.groupId}:${value.artifactId}:${value.version}`;
const key = value => `${value.groupId}:${value.artifactId}:${value.type ?? 'jar'}:${value.classifier ?? ''}`;
const children = (node, name) => Array.from(node?.childNodes ?? [])
  .filter(child => child.nodeType === 1 && (!name || child.localName === name));
function failure(code) { throw Object.assign(new Error(code), { auditCode: code }); }
function need(condition, code) { if (!condition) failure(code); }
function one(node, name) {
  const found = children(node, name);
  need(found.length <= 1, 'ambiguous-xml-element');
  return found[0] ?? null;
}
function text(node, name) {
  const found = one(node, name);
  need(!found || children(found).length === 0, 'structured-scalar-not-supported');
  return found ? found.textContent.trim() : null;
}
function allowed(node, names) {
  need(children(node).every(child => names.includes(child.localName)), 'unsupported-model-element');
}
const coordinate = node => Object.fromEntries(['groupId', 'artifactId', 'version', 'type', 'classifier',
  'scope', 'optional', 'systemPath'].map(name => [name, text(node, name)]));
function dependency(node) {
  allowed(node, ['groupId', 'artifactId', 'version', 'type', 'classifier', 'scope', 'optional',
    'systemPath', 'exclusions']);
  const exclusions = one(node, 'exclusions');
  if (exclusions) allowed(exclusions, ['exclusion']);
  return { ...coordinate(node), exclusions: children(exclusions).map(exclusion => {
    allowed(exclusion, ['groupId', 'artifactId']);
    return { groupId: text(exclusion, 'groupId'), artifactId: text(exclusion, 'artifactId') };
  }) };
}
function dependencies(node) {
  const container = one(node, 'dependencies');
  if (container) allowed(container, ['dependency']);
  return children(container).map(dependency);
}
function plugins(node) {
  const container = one(node, 'plugins');
  if (container) allowed(container, ['plugin']);
  return children(container).map(plugin => {
    allowed(plugin, ['groupId', 'artifactId', 'version', 'inherited', 'extensions',
      'configuration', 'executions', 'dependencies']);
    return { groupId: text(plugin, 'groupId') ?? 'org.apache.maven.plugins',
      artifactId: text(plugin, 'artifactId'), version: text(plugin, 'version'),
      inherited: text(plugin, 'inherited'), extensions: text(plugin, 'extensions'),
      dependencies: dependencies(plugin),
      configurationPresent: Boolean(one(plugin, 'configuration') || one(plugin, 'executions')),
      declarationSha256: hash(plugin.toString()) };
  });
}

export function parseMavenPom(data) {
  need(data.length <= 512 * 1024, 'pom-byte-budget-exceeded');
  const xml = new TextDecoder('utf-8', { fatal: true }).decode(data);
  need(!/<!DOCTYPE|<!ENTITY/i.test(xml), 'xml-doctype-or-entity-forbidden');
  need(require(join(parserRoot, 'package.json')).version === '0.8.11', 'xml-parser-version-mismatch');
  const { DOMParser } = require(parserRoot), errors = [];
  const document = new DOMParser({ errorHandler: {
    warning: () => errors.push(true), error: () => errors.push(true), fatalError: () => errors.push(true),
  } }).parseFromString(xml, 'application/xml');
  need(!errors.length && !document.doctype && document.documentElement?.localName === 'project',
    'invalid-project-xml');
  need(Array.from(document.childNodes).filter(node => node.nodeType === 1).length === 1,
    'ambiguous-project-xml');
  const project = document.documentElement, namespace = project.namespaceURI ?? '';
  need(['', 'http://maven.apache.org/POM/4.0.0'].includes(namespace), 'unsupported-xml-namespace');
  let nodes = 0;
  const visit = (node, depth, opaqueConfiguration = false) => {
    opaqueConfiguration ||= node.localName === 'configuration';
    nodes += 1;
    need(nodes <= 50000 && depth <= 64, 'xml-structure-budget-exceeded');
    need((node.namespaceURI ?? '') === namespace, 'mixed-xml-namespace');
    for (const attribute of Array.from(node.attributes ?? [])) {
      need(!attribute.name.startsWith('combine.'), 'unsupported-xml-merge-semantics');
      need(opaqueConfiguration || attribute.namespaceURI === 'http://www.w3.org/2000/xmlns/'
        || (node === project && attribute.namespaceURI === 'http://www.w3.org/2001/XMLSchema-instance'
          && attribute.localName === 'schemaLocation'), 'unsupported-model-attribute');
    }
    for (const child of children(node)) visit(child, depth + 1, opaqueConfiguration);
  };
  visit(project, 0);
  allowed(project, ['modelVersion', 'parent', 'groupId', 'artifactId', 'version', 'packaging', 'name',
    'description', 'url', 'inceptionYear', 'organization', 'licenses', 'developers', 'contributors',
    'mailingLists', 'prerequisites', 'modules', 'scm', 'issueManagement', 'ciManagement',
    'properties', 'dependencyManagement', 'dependencies', 'repositories', 'pluginRepositories',
    'build', 'reporting', 'profiles', 'distributionManagement']);
  need(text(project, 'modelVersion') === '4.0.0', 'unsupported-model-version');
  const properties = new Map(), propertyNode = one(project, 'properties');
  for (const property of children(propertyNode)) {
    need(!properties.has(property.localName) && !children(property).length, 'ambiguous-property');
    need((!/^(?:project|pom|parent|env|settings)\./.test(property.localName)
      || ['project.build.sourceEncoding', 'project.reporting.outputEncoding'].includes(property.localName))
      && !['basedir', 'revision', 'changelist', 'sha1'].includes(property.localName),
    'unsupported-reserved-property');
    properties.set(property.localName, property.textContent.trim());
  }
  const parent = one(project, 'parent'), management = one(project, 'dependencyManagement');
  if (parent) allowed(parent, ['groupId', 'artifactId', 'version', 'relativePath']);
  if (management) allowed(management, ['dependencies']);
  const build = one(project, 'build'), pluginManagement = one(build, 'pluginManagement');
  if (build) allowed(build, ['sourceDirectory', 'scriptSourceDirectory', 'testSourceDirectory',
    'outputDirectory', 'testOutputDirectory', 'resources', 'testResources', 'directory', 'defaultGoal',
    'finalName', 'filters', 'pluginManagement', 'plugins', 'extensions']);
  if (pluginManagement) allowed(pluginManagement, ['plugins']);
  const profiles = one(project, 'profiles');
  if (profiles) allowed(profiles, ['profile']);
  const licenses = one(project, 'licenses');
  if (licenses) allowed(licenses, ['license']);
  return { groupId: text(project, 'groupId'), artifactId: text(project, 'artifactId'),
    version: text(project, 'version'), packaging: text(project, 'packaging') ?? 'jar',
    parent: parent ? { groupId: text(parent, 'groupId'), artifactId: text(parent, 'artifactId'),
      version: text(parent, 'version'), relativePath: text(parent, 'relativePath') } : null,
    properties, dependencies: dependencies(project), management: management ? dependencies(management) : [],
    plugins: plugins(build), pluginManagement: plugins(pluginManagement),
    profiles: children(profiles).map(profile => hash(profile.toString())),
    buildExtensions: Boolean(one(build, 'extensions')),
    reporting: Boolean(one(project, 'reporting')),
    relocation: Boolean(one(one(project, 'distributionManagement'), 'relocation')),
    licenses: children(licenses).map(license => {
      allowed(license, ['name', 'url', 'distribution', 'comments']);
      return Object.fromEntries(['name', 'url', 'distribution', 'comments'].map(name => [name, text(license, name)]));
    }),
    repositoryDeclarationsSha256: fingerprint(['repositories', 'pluginRepositories']
      .map(name => one(project, name)?.toString() ?? null)),
    moduleDeclarationsSha256: hash(one(project, 'modules')?.toString() ?? ''),
    buildConfigurationSha256: hash(build?.toString() ?? '') };
}

function expand(value, properties, active = []) {
  need(typeof value === 'string' && value.length <= 16384, 'missing-or-oversized-property-value');
  need(active.length <= 64, 'property-expansion-budget-exceeded');
  const result = value.replace(/\$\{([^{}]+)\}/g, (_, name) => {
    need(properties.has(name), 'unresolved-property');
    need(!active.includes(name), 'property-cycle');
    return expand(properties.get(name), properties, [...active, name]);
  });
  need(!result.includes('${') && result.length <= 16384, 'unsupported-property-expression');
  return result;
}
function exactCoordinate(value) {
  need(field(value.groupId) && field(value.artifactId), 'invalid-artifact-coordinate');
  need(exactVersion(value.version), 'missing-or-unsupported-exact-version');
  return value;
}
function renderDependency(raw, properties) {
  const value = Object.fromEntries(Object.entries(raw).filter(([name]) => name !== 'exclusions')
    .map(([name, item]) => [name, item === null ? null : expand(item, properties)]));
  value.type ??= 'jar';
  value.classifier ??= '';
  value.exclusions = raw.exclusions.map(exclusion => Object.fromEntries(Object.entries(exclusion)
    .map(([name, item]) => [name, expand(item, properties)])));
  need(value.exclusions.every(row => field(row.groupId) && field(row.artifactId)),
    'unsupported-exclusion-pattern');
  need(!value.systemPath, 'system-dependency-forbidden');
  need(value.type === 'jar' || value.type === 'pom', 'unsupported-dependency-type');
  need(value.classifier === '', 'unsupported-dependency-classifier');
  need(value.optional === null || ['true', 'false'].includes(value.optional), 'unsupported-optional-value');
  return value;
}
function managedDependency(value, management, override = false) {
  const managed = management.get(key(value));
  const result = { ...value };
  if (managed) {
    for (const name of ['version', 'scope', 'optional']) {
      if ((result[name] === null || override) && managed[name] !== null) result[name] = managed[name];
    }
    if (!result.exclusions.length) result.exclusions = managed.exclusions;
    else if (managed.exclusions.length) need(fingerprint(result.exclusions) === fingerprint(managed.exclusions),
      'unsupported-managed-exclusion-conflict');
  }
  result.scope ??= 'compile';
  result.optional = result.optional === 'true' || result.optional === true;
  need(['compile', 'runtime', 'provided', 'test'].includes(result.scope), 'unsupported-dependency-scope');
  return exactCoordinate(result);
}
function mergeDefinitions(layers, properties, render) {
  const result = new Map();
  for (const layer of layers) {
    const seen = new Set();
    for (const raw of layer) {
      const value = render(raw, properties), identity = key(value);
      need(!seen.has(identity), 'ambiguous-duplicate-dependency');
      seen.add(identity);
      result.set(identity, value);
    }
  }
  return [...result.values()];
}
const propagatedScope = (outer, inner) => {
  if (!['compile', 'runtime'].includes(inner)) return null;
  return outer === 'compile' ? inner : outer;
};

export function auditMavenSourceClosure({ workspace = workspaceDefault, entryPom,
  sourceRoots = [], repositoryRoots = [], artifactInputs = [], licenseInputs = [] } = {}) {
  workspace = resolve(workspace);
  need(canonical(entryPom), 'canonical-entry-pom-required');
  need(sourceRoots.length > 0 && [...sourceRoots, ...repositoryRoots].every(canonical),
    'canonical-explicit-input-roots-required');
  need(sourceRoots.some(root => inside(entryPom, root)), 'entry-outside-source-root');
  const roots = [...new Set([...sourceRoots, ...repositoryRoots])];
  const pins = new PinnedDirectories(), inputs = new Map(), rawModels = new Map(), models = new Map();
  const activeModels = new Set(), relations = [], blockers = [], dependencyEdges = [], graphNodes = new Map();
  const parserInputs = new Map(), coordinateProbes = new Map();
  let inputBytes = 0;
  const block = (code, input, category = 'model', detail = null) => {
    const item = { code, category, inputSha256: hash(input ?? ''), detailSha256: fingerprint(detail) };
    if (!blockers.some(row => fingerprint(row) === fingerprint(item))) blockers.push(item);
  };
  const attempt = (input, run) => {
    try { return run(); }
    catch (error) { block(error.auditCode ?? 'unreadable-or-invalid-local-input', input); return null; }
  };
  const read = path => {
    need(canonical(path) && roots.some(root => inside(path, root)), 'input-outside-explicit-root');
    const absolute = join(workspace, path);
    const { data } = readPinnedFile(pins, pins.open(dirname(absolute)), basename(absolute));
    const item = { path, bytes: data.length, sha256: hash(data) };
    for (const declared of artifactInputs.filter(row => row.pomPath === path && row.sha256)) {
      need(item.sha256 === declared.sha256, 'artifact-input-digest-mismatch');
    }
    if (inputs.has(path)) need(fingerprint(item) === fingerprint(inputs.get(path)), 'input-changed-during-audit');
    else {
      inputBytes += data.length;
      need(inputs.size < 1000 && inputBytes <= 32 * 1024 ** 2, 'local-input-budget-exceeded');
      inputs.set(path, item);
    }
    return data;
  };
  const exists = path => {
    need(canonical(path) && roots.some(root => inside(path, root)), 'input-outside-explicit-root');
    try {
      const root = roots.filter(root => inside(path, root)).sort((a, b) => b.length - a.length)[0];
      let parent = pins.open(join(workspace, root));
      const components = path.slice(root.length + 1).split('/');
      for (const component of components.slice(0, -1)) {
        const info = fs.lstatSync(pins.entry(parent, component));
        need(info.isDirectory() && !info.isSymbolicLink(), 'nonregular-or-symlink-pom-ancestor');
        parent = pins.open(join(parent.path, component));
      }
      const info = fs.lstatSync(pins.entry(parent, components.at(-1)));
      need(!info.isSymbolicLink() && info.isFile(), 'nonregular-or-symlink-pom-input');
      pins.verify(parent);
      return true;
    }
    catch (error) { if (error.code === 'ENOENT') return false; throw error; }
  };
  for (const row of artifactInputs) {
    exactCoordinate(row);
    need(Object.keys(row).every(name => ['groupId', 'artifactId', 'version', 'pomPath', 'sha256'].includes(name))
      && (!row.sha256 || /^[a-f0-9]{64}$/.test(row.sha256)), 'unsupported-artifact-input-schema');
    need(canonical(row.pomPath) && roots.some(root => inside(row.pomPath, root)), 'artifact-map-path-escape');
  }
  for (const row of licenseInputs) {
    need(canonical(row.pomPath) && Array.isArray(row.paths)
      && row.paths.every(path => canonical(path) && sourceRoots.some(root => inside(path, root))),
    'license-map-path-escape');
  }
  const raw = path => {
    if (!rawModels.has(path)) rawModels.set(path, parseMavenPom(read(path)));
    return rawModels.get(path);
  };
  const locate = coordinate => {
    exactCoordinate(coordinate);
    const candidates = new Set(artifactInputs.filter(row => gav(row) === gav(coordinate)).map(row => row.pomPath));
    for (const [path, model] of models) if (gav(model) === gav(coordinate)) candidates.add(path);
    for (const root of repositoryRoots) {
      const path = `${root}/${coordinate.groupId.replaceAll('.', '/')}/${coordinate.artifactId}/${coordinate.version}/${coordinate.artifactId}-${coordinate.version}.pom`;
      if (exists(path)) candidates.add(path);
    }
    need(candidates.size <= 1, 'ambiguous-local-coordinate-input');
    const found = [...candidates][0] ?? null;
    coordinateProbes.set(gav(coordinate), { coordinate, path: found });
    return found;
  };
  const modelForCoordinate = (coordinate, from, kind) => attempt(from, () => {
    const path = locate(coordinate);
    relations.push({ kind, from, to: path, coordinate: gav(coordinate) });
    if (!path) { block(`missing-${kind}-pom`, from, 'model', coordinate); return null; }
    const model = effective(path);
    need(model && gav(model) === gav(coordinate), 'coordinate-input-mismatch');
    return model;
  });
  const effective = path => {
    if (models.has(path)) return models.get(path);
    if (activeModels.has(path)) { block('parent-or-bom-cycle', path); return null; }
    need(activeModels.size < 64, 'model-inheritance-depth-budget-exceeded');
    activeModels.add(path);
    try {
      const value = attempt(path, () => raw(path));
      if (!value) return null;
      if (value.profiles.length) block('unsupported-profile-semantics', path, 'model', value.profiles);
      if (value.buildExtensions) block('unsupported-build-extensions', path, 'build');
      if (value.reporting) block('unsupported-reporting-plugins', path, 'build');
      if (value.relocation) block('unsupported-artifact-relocation', path);
      let parent = null;
      if (value.parent) {
        const declaration = attempt(path, () => exactCoordinate(Object.fromEntries(
          ['groupId', 'artifactId', 'version'].map(name => [name, expand(value.parent[name], value.properties)]))));
        if (declaration) {
          const relativeText = value.parent.relativePath;
          if (relativeText !== '') {
            const root = roots.filter(root => inside(path, root)).sort((a, b) => b.length - a.length)[0];
            const parentPath = posix.normalize(posix.join(dirname(path), relativeText ?? '../pom.xml'));
            if (!canonical(parentPath) || !inside(parentPath, root) || (relativeText ?? '').startsWith('/')
              || /[\\\0\r\n$:]/.test(relativeText ?? '')) {
              if (relativeText !== null) block('parent-relative-path-escape', path);
            } else if (exists(parentPath)) {
              parent = effective(parentPath);
              if (!parent || gav(parent) !== gav(declaration)) {
                block('relative-parent-coordinate-mismatch', path);
                parent = null;
              } else relations.push({ kind: 'relative-parent', from: path, to: parentPath,
                coordinate: gav(declaration) });
            }
          }
          parent ??= modelForCoordinate(declaration, path, 'parent');
        }
      }
      const properties = new Map([...(parent?.properties ?? []), ...value.properties]);
      const identity = attempt(path, () => {
        const result = { groupId: value.groupId ?? parent?.groupId ?? value.parent?.groupId,
          artifactId: value.artifactId, version: value.version ?? parent?.version ?? value.parent?.version };
        for (const name of ['groupId', 'artifactId', 'version']) {
          const rawValue = result[name];
          properties.set(`project.${name}`, rawValue);
          properties.set(`pom.${name}`, rawValue);
        }
        if (parent) for (const name of ['groupId', 'artifactId', 'version']) {
          properties.set(`project.parent.${name}`, parent[name]);
          properties.set(`parent.${name}`, parent[name]);
        }
        for (const name of ['groupId', 'artifactId', 'version']) result[name] = expand(result[name], properties);
        return exactCoordinate(result);
      });
      if (!identity) return null;
      const packaging = attempt(path, () => {
        const result = expand(value.packaging, properties);
        need(['jar', 'pom', 'maven-plugin'].includes(result), 'unsupported-artifact-packaging');
        return result;
      });
      // Keep inherited raw declarations until child properties have been overlaid.
      const managementLayers = [...(parent?.managementLayers ?? []), value.management];
      const dependencyLayers = [...(parent?.dependencyLayers ?? []), value.dependencies];
      const pluginLayers = [...(parent?.pluginLayers ?? []).map(layer => layer.filter(row => row.inherited !== 'false')), value.plugins];
      const pluginManagementLayers = [...(parent?.pluginManagementLayers ?? []), value.pluginManagement];
      for (const [layers, code] of [[managementLayers, 'unsupported-inherited-management-merge'],
        [dependencyLayers, 'unsupported-inherited-dependency-merge'],
        [pluginLayers, 'unsupported-inherited-plugin-merge'],
        [pluginManagementLayers, 'unsupported-inherited-plugin-management-merge']]) {
        const seen = new Set();
        for (const layer of layers) for (const declaration of layer) {
          const rendered = attempt(path, () => {
            const groupId = expand(declaration.groupId, properties),
              artifactId = expand(declaration.artifactId, properties);
            return key({ groupId, artifactId, type: declaration.type ? expand(declaration.type, properties) : 'jar',
              classifier: declaration.classifier ? expand(declaration.classifier, properties) : '' });
          });
          if (rendered && seen.has(rendered)) block(code, path);
          if (rendered) seen.add(rendered);
        }
      }
      const management = new Map();
      for (const layer of managementLayers) {
        const direct = new Map(), imported = new Map(), seen = new Set();
        for (const declaration of layer) attempt(path, () => {
          const item = renderDependency(declaration, properties), identity = key(item);
          need(!seen.has(identity), 'ambiguous-management-declaration');
          seen.add(identity);
          if (item.scope === 'import') {
            need(item.type === 'pom' && item.classifier === '' && !item.optional && !item.exclusions.length,
              'unsupported-bom-import');
            exactCoordinate(item);
            const bom = modelForCoordinate(item, path, 'bom');
            need(bom?.packaging === 'pom', 'imported-bom-packaging-mismatch');
            for (const [identity, managed] of bom.management) {
              need(!imported.has(identity) || fingerprint(imported.get(identity)) === fingerprint(managed),
                'ambiguous-imported-management');
              imported.set(identity, managed);
            }
          } else {
            if (item.version !== null) exactCoordinate(item);
            need(item.scope === null || ['compile', 'runtime', 'provided', 'test'].includes(item.scope),
              'unsupported-management-scope');
            direct.set(identity, item);
          }
        });
        for (const [identity, managed] of imported) {
          if (management.has(identity) && fingerprint(management.get(identity)) !== fingerprint(managed)
            && !direct.has(identity)) block('unsupported-import-parent-management-conflict', path);
          else management.set(identity, managed);
        }
        for (const [identity, managed] of direct) management.set(identity, managed);
      }
      const deps = attempt(path, () => mergeDefinitions(dependencyLayers, properties, renderDependency)) ?? [];
      const pluginRender = (plugin, properties) => {
        const result = { ...plugin };
        for (const name of ['groupId', 'artifactId', 'version']) {
          if (result[name] !== null) result[name] = expand(result[name], properties);
        }
        return result;
      };
      const pluginManagement = attempt(path, () => mergeDefinitions(pluginManagementLayers,
        properties, pluginRender)) ?? [];
      const declaredPlugins = attempt(path, () => mergeDefinitions(pluginLayers, properties, pluginRender)) ?? [];
      const model = { path, ...identity, packaging, properties, management,
        managementLayers, dependencyLayers, pluginLayers, pluginManagementLayers,
        dependencies: [], plugins: [], licenses: value.licenses.length ? value.licenses : parent?.licenses ?? [],
        declaredLicenses: value.licenses, licenseDeclarationInherited: !value.licenses.length
          && Boolean(parent?.licenses.length),
        repositoryDeclarationsSha256: value.repositoryDeclarationsSha256,
        moduleDeclarationsSha256: value.moduleDeclarationsSha256 };
      for (const dep of deps) {
        const result = attempt(path, () => managedDependency(dep, management));
        if (result) model.dependencies.push(result);
      }
      for (const plugin of declaredPlugins) attempt(path, () => {
        const managed = pluginManagement.find(row => key(row) === key(plugin));
        const mergePluginDependencies = source => {
          const merged = new Map();
          for (const layer of source) {
            const seen = new Set();
            for (const raw of layer) {
              const rendered = renderDependency(raw, properties), identity = key(rendered);
              need(!seen.has(identity), 'ambiguous-plugin-dependency');
              seen.add(identity);
              merged.set(identity, rendered);
            }
          }
          return [...merged.values()];
        };
        const result = { ...plugin, version: plugin.version ?? managed?.version ?? null,
          dependencies: mergePluginDependencies([managed?.dependencies ?? [], plugin.dependencies]) };
        exactCoordinate(result);
        need(!result.extensions || result.extensions === 'false', 'unsupported-plugin-extension');
        if (plugin.configurationPresent || managed?.configurationPresent) {
          block('plugin-configuration-or-execution-unproven', path, 'build', plugin.declarationSha256);
        }
        result.dependencies = result.dependencies.map(dep => managedDependency(dep, new Map()));
        model.plugins.push(result);
      });
      // Validate every property, including currently unused values, without reading environment/settings.
      for (const name of properties.keys()) attempt(path, () => expand(properties.get(name), properties, [name]));
      models.set(path, model);
      return model;
    } finally { activeModels.delete(path); }
  };
  const observeModel = model => {
    if (graphNodes.has(model.path)) return;
    const files = [];
    for (const row of licenseInputs.filter(row => row.pomPath === model.path)) {
      for (const path of row.paths) attempt(path, () => { read(path); files.push(inputs.get(path)); });
    }
    block('missing-exact-source-revision-and-tree', model.path, 'source');
    if (!files.length) block('missing-license-notice-byte-input', model.path, 'license');
    if (!model.licenses.length) block('missing-pom-license-declaration', model.path, 'license');
    graphNodes.set(model.path, { coordinate: gav(model), pomPath: model.path,
      pomSha256: inputs.get(model.path).sha256, packaging: model.packaging,
      licenses: model.licenses, declaredLicenses: model.declaredLicenses,
      licenseDeclarationInherited: model.licenseDeclarationInherited, licenseFiles: files,
      licenseVerdict: files.length && model.licenses.length ? 'declarations-and-supplied-bytes-unreviewed'
        : files.length ? 'supplied-bytes-without-pom-declaration-unreviewed'
          : 'declaration-only-or-missing-license-bytes',
      sourceRevisionBound: false, sourceTreeBound: false, authenticityAccepted: false,
      licenseLegalReviewAccepted: false });
  };
  const states = new Set(), selectedVersions = new Map();
  const walk = (model, realm, scope, exclusions, stack, rootManagement, extra = []) => {
    observeModel(model);
    need(stack.length <= 64 && states.size <= 10000 && dependencyEdges.length <= 20000,
      'dependency-traversal-budget-exceeded');
    const identity = gav(model), cycle = `${realm}:${identity}`;
    if (stack.includes(cycle)) { block('dependency-cycle', model.path); return; }
    const state = fingerprint([model.path, realm, scope, [...exclusions].sort(), extra]);
    if (states.has(state)) return;
    states.add(state);
    const all = new Map(model.dependencies.map(dep => [key(dep), dep]));
    for (const dep of extra) all.set(key(dep), dep);
    for (const original of all.values()) {
      const dep = attempt(model.path, () => realm === 'project' && stack.length > 0
        ? managedDependency({ ...original, optional: original.optional ? 'true' : 'false' }, rootManagement, true)
        : original);
      if (!dep) continue;
      const ga = `${dep.groupId}:${dep.artifactId}`;
      const omit = exclusions.has(ga) ? 'excluded-on-this-path'
        : stack.length > 0 && dep.optional ? 'optional-transitive'
          : stack.length > 0 && !propagatedScope(scope, dep.scope) ? 'nontransitive-scope' : null;
      const effectiveScope = stack.length === 0 ? dep.scope : propagatedScope(scope, dep.scope);
      const edge = { from: identity, to: gav(dep), realm, declaredScope: dep.scope,
        effectiveScope, optional: dep.optional, exclusions: dep.exclusions,
        omitted: omit, sourcePomSha256: inputs.get(model.path).sha256 };
      dependencyEdges.push(edge);
      if (omit) continue;
      const versionKey = `${realm}:${key(dep)}`, prior = selectedVersions.get(versionKey);
      if (prior && prior !== dep.version) block('ambiguous-version-mediation', model.path, 'model', versionKey);
      selectedVersions.set(versionKey, dep.version);
      const target = modelForCoordinate(dep, model.path, 'dependency');
      if (target) walk(target, realm, effectiveScope,
        new Set([...exclusions, ...dep.exclusions.map(row => `${row.groupId}:${row.artifactId}`)]),
        [...stack, cycle], rootManagement);
    }
  };
  try {
    const entry = attempt(entryPom, () => effective(entryPom));
    if (entry) {
      attempt(entryPom, () => walk(entry, 'project', 'compile', new Set(), [], entry.management));
      if (entry.packaging !== 'pom') block('implicit-maven-lifecycle-unproven', entryPom, 'build');
      for (const plugin of entry.plugins) {
        dependencyEdges.push({ from: gav(entry), to: gav(plugin), realm: 'build', declaredScope: 'plugin',
          effectiveScope: 'build', optional: false, exclusions: [], omitted: null,
          sourcePomSha256: inputs.get(entry.path).sha256 });
        const target = modelForCoordinate(plugin, entryPom, 'plugin');
        if (target) attempt(entryPom, () => walk(target, 'build', 'compile', new Set(), [], new Map(), plugin.dependencies));
      }
    }
    for (const model of models.values()) observeModel(model);
    for (const { coordinate, path } of [...coordinateProbes.values()]) attempt(path ?? entryPom, () => {
      need(locate(coordinate) === path, 'coordinate-input-set-changed-during-audit');
    });
    for (const path of inputs.keys()) read(path);
    for (const path of [join(parserRoot, 'package.json'), ...Object.keys(require.cache)
      .filter(path => path.startsWith(`${parserRoot}/`))]) {
      const { data } = readPinnedFile(pins, pins.open(dirname(path)), basename(path));
      parserInputs.set(path.slice(parserRoot.length + 1), { bytes: data.length, sha256: hash(data) });
    }
    const inputBindings = [...inputs.values()];
    return { contract: 'k01-offline-maven-declared-closure-v1',
      observedAt: new Date().toISOString(), entry: entry ? gav(entry) : null,
      inputs: inputBindings, parserInputs: [...parserInputs].map(([path, item]) => ({ path, ...item })),
      nodes: [...graphNodes.values()], relations, edges: dependencyEdges, blockers,
      effectiveModels: [...models.values()].map(model => ({ coordinate: gav(model), pomPath: model.path,
        dependencies: model.dependencies, plugins: model.plugins,
        management: [...model.management.values()], properties: Object.fromEntries(model.properties) })),
      declaredGraphResolved: Boolean(entry) && !blockers.some(row => row.category === 'model'),
      sourceAndLicenseClosure: false, effectiveMavenBuildAccepted: false, fullK01Acceptance: false,
      fullD01Acceptance: false, topLevelItemsClosed: [],
      graphFingerprint: fingerprint({ inputBindings, relations, dependencyEdges, blockers }),
      boundaries: { networkRequests: false, mavenOrPluginsExecuted: false, repositoryScriptsExecuted: false,
        downloadsOrInstalls: false, sharedWrites: false, servicesOrDocker: false,
        localCachePresencePromotedToSourceOrLicense: false } };
  } finally { pins.close(); }
}

export function summarizeMavenSourceClosure(report) {
  return { contract: report.contract, observedAt: report.observedAt,
    entryCoordinateSha256: report.entry ? hash(report.entry) : null,
    inputs: report.inputs.map(({ path, ...item }) => ({ pathSha256: hash(path), ...item })),
    parserInputs: report.parserInputs, graphFingerprint: report.graphFingerprint,
    counts: { consumedInputs: report.inputs.length, poms: report.nodes.length,
      relations: report.relations.length, dependencyEdges: report.edges.length,
      projectEdges: report.edges.filter(row => row.realm === 'project').length,
      buildEdges: report.edges.filter(row => row.realm === 'build').length,
      omittedEdges: report.edges.filter(row => row.omitted).length },
    nodes: report.nodes.map(node => ({ coordinateSha256: hash(node.coordinate),
      pomSha256: node.pomSha256, licenseDeclarationsSha256: fingerprint(node.licenses),
      ownLicenseDeclarationsSha256: fingerprint(node.declaredLicenses),
      licenseDeclarationInherited: node.licenseDeclarationInherited,
      licenseVerdict: node.licenseVerdict,
      licenseInputSha256s: node.licenseFiles.map(row => row.sha256),
      sourceRevisionBound: false, sourceTreeBound: false, authenticityAccepted: false,
      licenseLegalReviewAccepted: false })),
    blockers: report.blockers, blockerCodes: [...new Set(report.blockers.map(row => row.code))].sort(),
    declaredGraphResolved: report.declaredGraphResolved, sourceAndLicenseClosure: false,
    effectiveMavenBuildAccepted: false, fullK01Acceptance: false, fullD01Acceptance: false,
    topLevelItemsClosed: [], boundaries: report.boundaries };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ strict: true, allowPositionals: false, options: {
    workspace: { type: 'string' }, pom: { type: 'string' },
    'source-root': { type: 'string', multiple: true }, 'repository-root': { type: 'string', multiple: true },
  } });
  const report = auditMavenSourceClosure({ workspace: values.workspace, entryPom: values.pom,
    sourceRoots: values['source-root'], repositoryRoots: values['repository-root'] });
  process.stdout.write(`${JSON.stringify(summarizeMavenSourceClosure(report), null, 2)}\n`);
  process.exitCode = report.sourceAndLicenseClosure ? 0 : 2;
}
