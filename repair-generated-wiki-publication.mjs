#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { PinnedDirectories, readPinnedFile } from './native-candidate-files.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hash = value => createHash('sha256').update(value).digest('hex');
const sourceBase = 'plm/backend/plm-core/src/main/groovy/cn/ibizlab/plm/wiki/articlepage';
const modelBase = 'plm/model/PSMODULES/Wiki/PSDATAENTITIES/article_page';
const entityPath = `${modelBase}.json`;
const entitySha256 = 'a3cee13f5c103219e092c67358a956d8c35fdae9bf73c61da66ffb8c11966cba';
export const wikiPublicationReplayTargets = Object.freeze([
  Object.freeze({ name: 'ArticlePage', kind: 'page', sourcePath: `${sourceBase}/ArticlePage.groovy`,
    generatedSha256: '90c98bb2433f046dbeabeed74c8c2bf8140d2d311935d73b98a511d02dcb3d25',
    repairedSha256: '3884bcd4c07047cf235b15c36fa91a7e152960fbfb7ed0c6a1a4f2776e15dfa4' }),
  Object.freeze({ name: 'ArticlePageDTO', kind: 'dto', sourcePath: `${sourceBase}/dto/ArticlePageDTO.groovy`,
    generatedSha256: 'cfa10b065a8c6302945dc83c2c875fce233cf0343e89e78ac3e9253b820fdc54',
    repairedSha256: '67cb4b3eb5e8498a3908728f833da11d8fba0a4a50b1781566297ee5d2e0ab00' }),
  Object.freeze({ name: 'PublishPage', kind: 'logic', sourcePath: `${sourceBase}/logic/PublishPage.groovy`,
    logicName: 'publish_page', node: 'RAWSFCODE_01', method: 'executeRawsfcode01', caption: '设置默认排序值',
    successorCaption: '设置发布状态', originalComment: '执行逻辑节点[设置默认排序值]',
    repairedComment: 'The framework executes the model script and follows its publication links.',
    modelPath: `${modelBase}/PSDELOGICS/publish_page.json`,
    modelSha256: 'bfe90868f57c4e34664d47d2b8b758df879e77f955778e85ee7675f4c23a12d1',
    generatedSha256: 'b84a272dd1fad54544d17eaa79bdd5fd69f3c5838100a4aebe36cc91161c8450',
    repairedSha256: 'c8aa7e4e84e7328cc19e40ee0918976c3775981916659585a8566ebd885d36db' }),
  Object.freeze({ name: 'SharedUrl', kind: 'logic', sourcePath: `${sourceBase}/logic/SharedUrl.groovy`,
    logicName: 'shared_url', node: 'RAWSFCODE1', method: 'executeRAWSFCODE1', caption: '拼接共享链接',
    successorCaption: '结束', originalComment: '执行逻辑节点[拼接共享链接]',
    repairedComment: 'Let the framework execute the model script and follow the END return link.',
    modelPath: `${modelBase}/PSDELOGICS/shared_url.json`,
    modelSha256: '582aeed13731a078a0f204cefcb8880203ad48be3b729ae8342db47a721789fc',
    generatedSha256: '0f9e0368c5b14b4359a71a2fc5b7e2450a2c4130d256d290fa68e41e25415503',
    repairedSha256: 'be375e1b23ea2f0ea1889a852fe35d3c413887842a5c6011dc7362ecf09bc9d3' }),
]);
export const wikiPublicationReplayEntity = Object.freeze({ path: entityPath, sha256: entitySha256 });
const publicationImports = `import net.ibizsys.central.util.IEntityDTO
import net.ibizsys.model.dataentity.action.IPSDEAction
import net.ibizsys.model.dataentity.action.IPSDELogicAction
`;
const pageAnchor = 'class ArticlePage extends GroovyDynaDataEntityRuntime<ArticlePage,ArticlePageDTO,ArticlePageFilterDTO> {\n\n';
const frame = `    private static final class PublicationFrame {
        final IEntityDTO source
        final Object key
        final Object title
        final Object body
        final String format

        PublicationFrame(IEntityDTO source) {
            this.source = source
            this.key = source.get('id') == 'undefined' ? null : source.get('id')
            this.title = source.get('name')
            this.body = source.get('content')
            Object format = source.get('format_type')
            this.format = ['MD', 'HTML', 'EXCEL'].contains(format) ? (String) format : null
        }
    }

    private final ThreadLocal<PublicationFrame> publicationScope = new ThreadLocal<>()

    @Override
    protected Object onExecuteAction(String name, IPSDEAction action, Object[] args, Object actionData) throws Throwable {
        boolean publishing = name?.equalsIgnoreCase('publish_page') && action instanceof IPSDELogicAction
                && action.is(getPSDEAction('publish_page')) && action.getActionType() == 'DELOGIC'
                && action.getPSDELogic()?.getCodeName() == 'publish_page'
                && args != null && args.length > 0 && args[0] instanceof IEntityDTO
        PublicationFrame previous = publicationScope.get()
        if (publishing) publicationScope.set(new PublicationFrame((IEntityDTO) args[0]))
        try {
            if (['create', 'save', 'update'].contains(name?.toLowerCase(Locale.ROOT))
                    && args != null && args.length > 0) {
                List inputs = args[0] instanceof List ? (List) args[0] : [args[0]]
                for (Object input : inputs) {
                    if (!(input instanceof IEntityDTO)) continue
                    IEntityDTO dto = (IEntityDTO) input
                    PublicationFrame frame = publicationScope.get()
                    boolean matches = frame != null && frame.source.is(dto)
                            && (frame.key == null ? ['create', 'save'].contains(name.toLowerCase(Locale.ROOT))
                                : frame.key == dto.get('id'))
                            && frame.title == dto.get('publish_name') && frame.body == dto.get('publish_content')
                            && frame.format == dto.get('format_type')
                    dto.reset('publish_format_type')
                    if (matches) dto.set('publish_format_type', frame.format)
                    else if (dto.contains('publish_name') || dto.contains('publish_content')) {
                        // Recover/copy or generic published-field writes lack a format publication proof.
                        dto.set('publish_format_type', null)
                    }
                }
            }
            return super.onExecuteAction(name, action, args, actionData)
        } finally {
            if (publishing) {
                if (previous == null) publicationScope.remove()
                else publicationScope.set(previous)
            }
        }
    }

`;
const dtoAnchor = '    @JsonProperty("shared_by")\n    String sharedBy\n';
const dtoField = `
    /**
     * 本次共享链接动作生成的临时链接。
     * 该值不落库，仅用于动作返回和共享设置表单回填。
     */
    @JsonProperty("shared_page_url")
    String sharedPageUrl
`;

function replaceOnce(source, before, after) {
  assert.equal(source.split(before).length, 2, 'Exactly one reviewed source anchor is required');
  return source.replace(before, () => after);
}

function authority(target, models) {
  assert.ok(wikiPublicationReplayTargets.includes(target), 'Only the four reviewed publication targets are allowed');
  assert.ok(models instanceof Map);
  assert.equal(hash(models.get(entityPath)), entitySha256, 'Authority entity changed');
  const entity = JSON.parse(models.get(entityPath));
  const action = entity.getAllPSDEActions.find(row => row.codeName === 'publish_page');
  assert.equal(action.actionType, 'DELOGIC');
  assert.equal(action.dataAccessAction, 'UPDATE');
  if (target.kind !== 'logic') return null;
  assert.equal(hash(models.get(target.modelPath)), target.modelSha256, 'Authority logic changed');
  const model = JSON.parse(models.get(target.modelPath));
  const embedded = entity.getAllPSDELogics.filter(row => row.codeName === target.logicName);
  assert.equal(embedded.length, 1);
  assert.deepEqual(embedded[0], model, 'Embedded and standalone publication logic must agree');
  const nodes = model.getPSDELogicNodes.filter(row => row.codeName === target.node);
  assert.equal(nodes.length, 1);
  assert.equal(nodes[0].logicNodeType, 'RAWSFCODE');
  assert.equal(nodes[0].codeType, 'Groovy');
  return nodes[0];
}

function originalRawMethod(target, node) {
  const code = node.code.replaceAll('\r\n', '\n').replaceAll('\n', '\n\t\t\t');
  return `    /**
     * 执行逻辑节点[${target.caption}]，逻辑类型[RAWSFCODE]
     * @param iDELogicSession
     * @param iPSDELogicNode
     * @throws Throwable
     */
    private void ${target.method}(IDELogicSession iDELogicSession, IPSDELogicNode iPSDELogicNode) throws Throwable {
        // 执行Groovy脚本代码
        def objRet = { sys,logic ->
            ${code}
        }.call(iDELogicSession.getDELogicRuntime().getSystemRuntime(), iDELogicSession.getDELogicRuntime())
        //设置返回值
        iDELogicSession.setLastReturn(objRet);
        if(iPSDELogicNode.getRetPSDELogicParam() != null) {
            def retDELogicParamRuntime = this.getDELogicParamRuntime(iPSDELogicNode.getRetPSDELogicParam().getCodeName(), false);
            retDELogicParamRuntime.bind(iDELogicSession, objRet);
        }
        //super.onExecutePSDELogicNode(iDELogicSession, iPSDELogicNode, true)
    }

`;
}

function rawCase(target, repaired) {
  return `            case "${target.node}":
                //${repaired ? ' ' + target.repairedComment : target.originalComment}
                ${repaired ? 'super.onExecutePSDELogicNode(iDELogicSession, iPSDELogicNode, true)'
    : `${target.method}(iDELogicSession, iPSDELogicNode)`}
                break`;
}

export function originalGeneratedWikiPublicationSource({ target, source, models }) {
  assert.equal(typeof source, 'string');
  const node = authority(target, models), before = hash(source);
  assert.ok([target.generatedSha256, target.repairedSha256].includes(before), 'Unknown publication source');
  if (before === target.generatedSha256) return source;
  let result = source;
  if (target.kind === 'page') {
    result = replaceOnce(result, publicationImports, '');
    result = replaceOnce(result, frame, '');
    assert.ok(result.endsWith('\n'));
    result = result.slice(0, -1);
  } else if (target.kind === 'dto') result = replaceOnce(result, dtoField, '');
  else {
    result = replaceOnce(result, rawCase(target, true), rawCase(target, false));
    const anchor = `    /**\n     * 执行逻辑节点[${target.successorCaption}]`;
    result = replaceOnce(result, anchor, originalRawMethod(target, node) + anchor);
  }
  assert.equal(hash(result), target.generatedSha256, 'Reconstructed original differs from reviewed generator bytes');
  return result;
}

export function repairGeneratedWikiPublicationSource({ target, source, models }) {
  assert.equal(typeof source, 'string');
  const node = authority(target, models), before = hash(source);
  assert.ok([target.generatedSha256, target.repairedSha256].includes(before), 'Unknown publication source');
  if (before === target.repairedSha256) return { source, changed: false };
  let result = source;
  if (target.kind === 'page') {
    const anchor = 'import cn.ibizlab.central.plugin.groovy.dataentity.*\n';
    result = replaceOnce(result, anchor, anchor + publicationImports);
    result = replaceOnce(result, pageAnchor, pageAnchor + frame);
    assert.ok(!result.endsWith('\n'));
    result += '\n';
  } else if (target.kind === 'dto') result = replaceOnce(result, dtoAnchor, dtoAnchor + dtoField);
  else {
    result = replaceOnce(result, rawCase(target, false), rawCase(target, true));
    result = replaceOnce(result, originalRawMethod(target, node), '');
  }
  assert.equal(hash(result), target.repairedSha256, 'Publication repair differs from reviewed final bytes');
  return { source: result, changed: true };
}

function readInput(directories, root, relative) {
  const file = path.join(root, relative), directory = directories.open(path.dirname(file));
  const result = readPinnedFile(directories, directory, path.basename(file));
  assert.equal(result.identity.nlink, 1, `Hard-linked input rejected: ${relative}`);
  assert.ok(result.data.length <= 2 * 1024 * 1024, `Input too large: ${relative}`);
  return { file, directory, ...result };
}

// Apply is a preflighted per-file update in a trusted quiescent source directory.
export function repairGeneratedWikiPublication({ root = workspace, apply = false } = {}) {
  assert.equal(typeof apply, 'boolean', 'Apply must be an explicit boolean');
  root = path.resolve(root);
  const directories = new PinnedDirectories();
  try {
    const modelPaths = [entityPath, ...wikiPublicationReplayTargets.filter(row => row.modelPath).map(row => row.modelPath)];
    const modelInputs = new Map(modelPaths.map(file => [file, readInput(directories, root, file)]));
    const models = new Map([...modelInputs].map(([file, value]) => [file, value.data]));
    const plan = wikiPublicationReplayTargets.map(target => {
      const input = readInput(directories, root, target.sourcePath), source = input.data.toString('utf8');
      assert.ok(Buffer.from(source).equals(input.data), 'Source must be valid UTF-8');
      return { target, input, ...repairGeneratedWikiPublicationSource({ target, source, models }) };
    });
    for (const [file, before] of modelInputs)
      assert.ok(readInput(directories, root, file).data.equals(before.data), 'Model changed during preflight');
    for (const row of plan)
      assert.ok(readInput(directories, root, row.target.sourcePath).data.equals(row.input.data), 'Source changed during preflight');
    if (apply) for (const row of plan.filter(item => item.changed)) {
      directories.verify(row.input.directory);
      const file = directories.entry(row.input.directory, path.basename(row.input.file));
      const descriptor = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
      try {
        const current = fs.fstatSync(descriptor);
        assert.ok(current.dev === row.input.identity.dev && current.ino === row.input.identity.ino
          && current.nlink === 1 && current.size === row.input.identity.size
          && current.mtimeMs === row.input.identity.mtimeMs && current.ctimeMs === row.input.identity.ctimeMs,
        'Source identity changed before apply');
        fs.ftruncateSync(descriptor, 0);
        fs.writeFileSync(descriptor, row.source);
      } finally { fs.closeSync(descriptor); }
      assert.equal(hash(readInput(directories, root, row.target.sourcePath).data), row.target.repairedSha256);
    }
    return { status: apply ? 'APPLIED_REVIEWED_WIKI_PUBLICATION_REPLAY' : 'CHECKED_REVIEWED_WIKI_PUBLICATION_REPLAY',
      targets: plan.map(row => ({ path: row.target.sourcePath, beforeSha256: hash(row.input.data),
        afterSha256: hash(row.source), writeRequired: row.changed, written: apply && row.changed })),
      modelsWritten: false, nativeOrHttpOrDatabaseExecuted: false };
  } finally { directories.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { apply: { type: 'boolean', default: false } }, strict: true });
  console.log(JSON.stringify(repairGeneratedWikiPublication({ apply: values.apply }), null, 2));
}
