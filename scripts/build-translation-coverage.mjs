/**
 * Generate a deployment-local report of source-backed Korean coverage.
 * Untranslated strings are retained verbatim; no inferred game terminology.
 * Execute AFTER scripts/build-ko-stats.mjs.
 */
import {readFileSync,writeFileSync} from 'node:fs';
import {passiveName,passiveStat} from '../assets/i18n.js';
import {auditTranslationRows,simplifyGameText,describeEffectSources} from './translation-coverage.mjs';

const read = path => JSON.parse(readFileSync(path,'utf8'));
const original=read('data/tree.json');
const atlas=read('data/atlas.json');
const genesis=read('data/genesis.json');
const base=read('data/ko.json');
const extended=read('data/ko-passives.json');
const generated=read('data/ko-stats.json');
const catalog={
  names:{...(generated.names || {}),...(extended.names || {}),...(base.names || {})},
  stats:{...(extended.names || {}),...(generated.stats || {}),...(base.stats || {})}
};

function sourceRows(nodes,extra=false) {
  return Object.values(nodes).map(node=>({
    id:Number(node.skill ?? node.hash),
    name:String(node.name || ''),
    // Modifier identifiers are machine data, not English effect descriptions.
    // Including them would incorrectly report 100% Korean translation coverage.
    stats:!extra ? (node.stats || []) :
      (Array.isArray(node.stat_text) ? node.stat_text : [])
  }));
}
// Structural start nodes have no game name; audit only game-provided names.
const modes={
  passive:sourceRows(original.nodes),
  overrides:sourceRows(original.skillOverrides || {}),
  classes:original.classes.flatMap(c=>[c,...c.ascendancies]).map((n,id)=>({id,name:n.name,stats:[]})),
  atlas:sourceRows(atlas.passives,true),
  genesis:sourceRows(genesis.passives,true)
};
const report={
  schemaVersion:1,
  treeVersion:'1_0',
  measurement:'All named nodes and readable effect lines must have Korean display text. Internal-only effect nodes must have bilingual source text; semantic accuracy is not independently verified',
  sources:{names:[base.source,extended.source],stats:generated.source},
  modes:{}
};
for(const [mode,rows] of Object.entries(modes)) {
  const direct=generated.nodes?.[mode] || {};
  const sourceCoverage=auditTranslationRows(rows,
    row=>direct[row.id]?.name || passiveName(row.name,'ko',catalog),
    (row,index)=>{
      const translated=direct[row.id]?.stats?.[index];
      return translated || passiveStat(simplifyGameText(row.stats[index]),'ko',catalog);
    });
  const provisionalNames = sourceCoverage.untranslatedNames.filter(row=>/[가-힣]/.test(base.fallbackNames?.[row.english] || ''));
  const provisionalNameOccurrences = provisionalNames.reduce((sum,row)=>sum+row.occurrences,0);
  const effectiveCatalog={...catalog,fallbackNames:base.fallbackNames || {},fallbackStats:base.fallbackStats || {}};
  const effectiveRows=rows.map(row=>({...row,stats:row.stats.length ? row.stats : direct[row.id]?.externalStats?.en || []}));
  const coverage=auditTranslationRows(effectiveRows,
    row=>direct[row.id]?.name || passiveName(row.name,'ko',effectiveCatalog),
    (row,index)=>direct[row.id]?.externalStats?.ko?.[index] || direct[row.id]?.stats?.[index] || passiveStat(row.stats[index],'ko',effectiveCatalog));
  const raw = mode === 'passive' ? original.nodes : mode === 'atlas' ? atlas.passives : mode === 'genesis' ? genesis.passives : mode === 'overrides' ? original.skillOverrides : {};
  const provenance=describeEffectSources(raw,mode === 'atlas' || mode === 'genesis');
  report.modes[mode]={
    ...coverage,
    sourceCoverage,
    provisionalNameOccurrences,
    provisionalNames,
    externalEffectNodes:Object.values(direct).filter(n=>n.externalStats).length,
    remainingUntranslatedNames:coverage.untranslatedNames,
    ...provenance,
    effectTextStatus:coverage.statLines ? 'display-text-measured' :
      provenance.internalKeyNodes ? 'internal-keys-only' : 'no-effect-text',
    statCoveragePercent:coverage.statLines ? coverage.statCoveragePercent : null
  };
  console.log('[Korean coverage] '+mode+': names '+
    coverage.translatedNames+'/'+coverage.namedNodes+
    ' ('+coverage.nameCoveragePercent+'%), effects '+
    coverage.translatedStats+'/'+coverage.statLines+
    (coverage.statLines ? ' ('+coverage.statCoveragePercent+'%)' :
      ' (N/A: no human-readable source lines; internal-only nodes='+provenance.internalKeyNodes+')'));
}
writeFileSync('data/translation-coverage.json',JSON.stringify(report,null,2)+'\n','utf8');
console.log('[Korean coverage] Unmatched originals saved to data/translation-coverage.json');
const incomplete=Object.entries(report.modes).filter(([mode,x])=>x.untranslatedNames.length || x.untranslatedStats.length || (x.internalKeyNodes > x.externalEffectNodes));
for(const [mode,x] of incomplete) console.error('[Korean coverage] Remaining '+mode+': '+JSON.stringify({names:x.untranslatedNames,stats:x.untranslatedStats,unresolvedInternalNodes:x.internalKeyNodes-x.externalEffectNodes}));
if (process.argv.includes('--require-complete') && incomplete.length) throw Error('Korean localization incomplete: '+incomplete.map(([mode])=>mode).join(', '));
