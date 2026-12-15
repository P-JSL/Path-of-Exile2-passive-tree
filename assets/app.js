import { importPobCode, resolvePobTree } from './pob-import.js';
import { recordPobAppliedScope, clearImportedPobPlans, safeImportedPobScopes } from './pob-reset.js';
import { renderPobProfile } from './pob-profile.js';
import {LiveComparison,comparisonRows,makePlanContext,makePlan} from './pob-live.js';
import {localizeCalculatedMetric} from './pob-localize.js';
import {localizePobName,localizePobSlot,localizePobMetric,localizePobItemText,localizePobGem,formatPobValue} from './pob-localize.js';
import { partitionPobWeaponSets } from './weapon-sets.js';
import { oracleDifference } from './oracle-difference.js';
import { socketedJewelDetails } from './pob-jewels.js';
import { buildTree, applyClassOptions, visibleNodes, shortestAllocationPath, pruneAllocations } from './tree-model.js';
import { TreeRenderer } from './renderer.js';
import { buildPassiveSearchIndex, searchPassiveIndex } from './passive-search.js';
import { buildExtraTree } from './extra-model.js';
import { DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES, tr, passiveName, passiveStat } from './i18n.js';
import { ATTRIBUTES, isAnyAttributeNode, selectedAttributeStat, validAttributeChoices, encodeAttributeChoices, decodeAttributeChoices } from './attributes.js';
import { parseSkillKeywords, verifiedSkillMarkup, lookupKeyword, builtInKeywordDescription } from './skill-notes.js';
import { validateAllocationRoute, auditAllocations, countUsedPoints, blockedChoiceOptions } from './allocation-rules.js';

const $ = id => document.getElementById(id);
const DATA_FILES = { passive: './data/tree.json', atlas: './data/atlas.json', genesis: './data/genesis.json' };
const VALID_MODES = ['passive', 'ascendancy', 'atlas', 'genesis'];
// Character allocations from pre-1.0 trees cannot be silently reused.
const KEY = 'exile-tree-plans-1_0';
const LEGACY_KEY = 'exile-tree-plans-v1';
const POB_SOURCE_KEY = 'exile-tree-pob2-source-v1';
let importedPob = null;
let liveTarget=null,liveContext=null,liveResult={status:'idle'},liveEnabled=true;
const live=new LiveComparison(result=>{liveResult=result;renderLive();});
// Imported plans remain editable in this page, but must never become saved plans.
let transientPobScopes = {classes:[],ascendancies:[]};
let initialPobResetDone = false;
let pobBuildView = false;
let pobWeaponView = 'all';
let pobProfileBuild = null, pobProfileItemSet = '', pobProfileSkillSet = '';
let tree = null, renderer = null, extraTrees = {};
let oracleDiff = null;
let localeCatalog = { names: {}, stats: {} };
let pobKoCatalog = {};
let extraLoadPromise = null;
let glossaryPromise = null;
function loadKeywordGlossary() {
  if (!glossaryPromise) {
    // Version the separately generated dictionary alongside the deployed app.
    const revision = APP_REVISION;
    const path = './data/keyword-notes.json' + (revision ? '?v=' + encodeURIComponent(revision) : '');
    glossaryPromise = fetchJSON(path).catch(error => {
      console.warn('Optional keyword glossary unavailable:', error);
      return null;
    });
  }
  return glossaryPromise;
}
const APP_REVISION = new URL(import.meta.url).searchParams.get('v');
const localeDataFiles = ['./data/ko.json', './data/ko-passives.json', './data/ko-stats.json', './data/pob-ko.json']
  .map(path => APP_REVISION ? path + '?v=' + encodeURIComponent(APP_REVISION) : path);
async function fetchJSON(path) {
  // Respect browser HTTP caching: no-cache revalidated multi-megabyte trees on every visit.
  const response = await fetch(path);
  if (!response.ok) throw new Error(`HTTP ${response.status} · ${path}`);
  return response.json();
}
async function loadTranslations() {
  const responses = await Promise.allSettled(localeDataFiles.map(fetchJSON));
  const base = responses[0].status === 'fulfilled' ? responses[0].value : {};
  const extended = responses[1].status === 'fulfilled' ? responses[1].value : {};
  const generated = responses[2].status === 'fulfilled' ? responses[2].value : {};
  pobKoCatalog = responses[3].status === 'fulfilled' ? responses[3].value : {};
  // Existing verified game names win over fallback dictionaries.
  localeCatalog = { names: { ...(generated.names || {}), ...(extended.names || {}), ...(base.names || {}) }, stats: { ...(extended.names || {}), ...(generated.stats || {}), ...(base.stats || {}) }, nodes: generated.nodes || {}, fallbackNames: base.fallbackNames || {}, fallbackStats: base.fallbackStats || {} };
  searchCache = null;
  if (responses.every(r => r.status === 'rejected')) console.warn('Korean language files were unavailable.', responses.map(r => r.reason));
  if (tree && renderer) {
    populateClasses(); populateAscendancies();
    renderer.update({ localizeName: localName });
    showDetail(state.selectedId ? activeTree().nodes.get(state.selectedId) : null);
    renderAllocatedList(); refreshSearch(false); updateHeader();
    if (importedPob) {renderPobOverview();renderLive();}
  }
}
async function loadExtraTrees() {
  if (!extraLoadPromise) extraLoadPromise = Promise.all([fetchJSON(DATA_FILES.atlas), fetchJSON(DATA_FILES.genesis)])
    .then(([atlas, genesis]) => {
      extraTrees = { atlas: buildExtraTree(atlas, 'atlas'), genesis: buildExtraTree(genesis, 'genesis') };
      updateDataSummary(); renderAllocatedList();
      return extraTrees;
    }).catch(error => { extraLoadPromise = null; throw error; });
  return extraLoadPromise;
}
function updateDataSummary() {
  if (!tree) return;
  const format = x => Number(x || 0).toLocaleString(state.language);
  $('data-summary').textContent = t('summary', { nodes: format(tree.nodes.size), asc: tree.ascendancies.length, atlas: format(extraTrees.atlas?.nodes.size), genesis: format(extraTrees.genesis?.nodes.size) });
}
const state = { language: DEFAULT_LANGUAGE, mode: 'passive', className: 'Druid', ascendancy: 'Oracle', showOracle: true, selectedId: null, search: '', allocations: {}, ascAllocations: {}, extraAllocations: {}, attributeChoices: {}, budgets: {} };
let currentNodes = [], currentIds = new Set(), blockedOptions = new Set();
let searchCache = null;
let searchResults = [], searchIndex = -1, searchTimer = null;
let lastSceneViewKey = null;
let toastTimeout;
const t = (key, values = {}) => tr(key, state.language, values);
function directLocaleNode(item, mode = state.mode) {
  if (!item || typeof item !== 'object') return null;
  const kind = item.overrideSkillId != null ? 'overrides' : mode === 'ascendancy' ? 'passive' : mode;
  return localeCatalog.nodes?.[kind]?.[item.overrideSkillId ?? item.id];
}
function localName(item, mode = state.mode) {
  const source = typeof item === 'string' ? item : item?.name;
  const direct = directLocaleNode(item,mode)?.name;
  return state.language === 'ko' && direct ? direct : passiveName(source, state.language, localeCatalog);
}
const localStat = line => passiveStat(line, state.language, localeCatalog);
function attributeSelection(id) {
  return state.attributeChoices[state.className]?.[id] || '';
}
/** Prefer a verified same-ID bilingual tree entry, preserving unselected original attributes. */
function localizedStats(n, mode = state.mode) {
  const raw = n?.stats || [];
  // Machine keys are preserved byte-for-byte; an ID or text-dictionary hit
  // cannot convert opaque Genesis data into a verified game tooltip.
  if (n?.statsSource === 'internalKeys') return directLocaleNode(n,mode)?.externalStats?.[state.language] || raw;
  if (n?.statsSource === 'none') return [];
  const direct = state.language === 'ko' ? directLocaleNode(n,mode)?.stats : null;
  if (direct?.length === raw.length && raw.length) return raw.map((original, index) => {
    const chosen = mode === 'passive' ? selectedAttributeStat(raw[index], attributeSelection(n.id), state.language) : null;
    return chosen || direct[index] || localStat(original);
  });
  return raw.map(line => (mode === 'passive' ? selectedAttributeStat(line, attributeSelection(n.id), state.language) : null) || localStat(line));
}
let activeKeywordTrigger = null;
function closeKeywordNote(restoreFocus = false) {
  const trigger = activeKeywordTrigger;
  if (trigger?.isConnected) trigger.setAttribute('aria-expanded', 'false');
  $('keyword-note').hidden = true;
  activeKeywordTrigger = null;
  if (restoreFocus && trigger?.isConnected) trigger.focus();
}
function openKeywordNote(key, label, statLine, trigger) {
  if (activeKeywordTrigger === trigger && !$('keyword-note').hidden) {
    closeKeywordNote(true);
    return;
  }
  closeKeywordNote();
  const explanation = builtInKeywordDescription(key, state.language);
  $('keyword-note-title').textContent = label;
  $('keyword-note-body').textContent = explanation || t('keywordFallback');
  $('keyword-note-context').textContent = t('keywordContext', {text:statLine});
  $('keyword-note-source').href = state.language === 'ko'
    ? 'https://poe2db.tw/kr/Keywords'
    : 'https://poe2db.tw/us/Keywords';
  $('keyword-note').hidden = false;
  trigger.setAttribute('aria-expanded', 'true');
  activeKeywordTrigger = trigger;
  // The built-in summary is available immediately; augment it from the bundled
  // bilingual PoE2DB glossary without delaying tree or detail rendering.
  void loadKeywordGlossary().then(catalog => {
    if (activeKeywordTrigger !== trigger || $('keyword-note').hidden) return;
    const note = lookupKeyword(catalog, key, state.language);
    if (!note) return;
    $('keyword-note-body').textContent = note.description;
    if (/^[A-Za-z0-9_-]+$/.test(note.path || '')) {
      $('keyword-note-source').href = 'https://poe2db.tw/' +
        (state.language === 'ko' ? 'kr' : 'us') + '/' + encodeURIComponent(note.path);
    }
  });
  if (window.matchMedia('(max-width:850px)').matches)
    $('keyword-note').scrollIntoView({block:'nearest', behavior:'smooth'});
}
/** Preserve game-provided keyword links, without parsing game data as HTML. */
function appendSkillDescription(container, visible, markup) {
  const annotated = verifiedSkillMarkup(visible, markup) || verifiedSkillMarkup(visible, visible);
  if (!annotated) { container.textContent = visible; return; }
  for (const part of parseSkillKeywords(annotated)) {
    if (!part.key) { container.append(document.createTextNode(part.text)); continue; }
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'keyword-term';
    button.textContent = part.text; button.title = t('keywordOpen', {term:part.text});
    button.setAttribute('aria-label', t('keywordOpen', {term:part.text}));
    button.setAttribute('aria-controls', 'keyword-note');
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', () => openKeywordNote(part.key, part.text, visible, button));
    container.append(button);
  }
}
function keywordMarkupForNode(node, index) {
  const entry = directLocaleNode(node);
  return entry?.externalStats?.richStats?.[state.language]?.[index] || entry?.richStats?.[state.language]?.[index]
    || node.stats?.[index] || null;
}
function applyLanguageText() {
  document.documentElement.lang = state.language;
  document.title = t('docTitle');
  if (tree) $('version-label').textContent = t('version');
  $('language-select').value = state.language;
  for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = t(node.dataset.i18n);
  const layout = document.querySelector('.workspace');
  if (layout) {
    $('toggle-filters').textContent = t(layout.classList.contains('filters-collapsed') ? 'showFilters' : 'hideFilters');
    $('toggle-details').textContent = t(layout.classList.contains('details-collapsed') ? 'showDetails' : 'hideDetails');
  }
  for (const node of document.querySelectorAll('[data-i18n-placeholder]')) node.placeholder = t(node.dataset.i18nPlaceholder);
  for (const node of document.querySelectorAll('[data-i18n-aria]')) node.setAttribute('aria-label', t(node.dataset.i18nAria));
  if ($('pob-view-toggle')) $('pob-view-toggle').textContent = t(pobBuildView ? 'pobShowTree' : 'pobShowProfile');
}

function toast(message) {
  const el = $('toast'); el.textContent = message; el.classList.add('visible');
  clearTimeout(toastTimeout); toastTimeout = setTimeout(() => el.classList.remove('visible'), 2900);
}
function loadSaved() {
  try {
    const current = localStorage.getItem(KEY);
    const saved = JSON.parse(current || localStorage.getItem(LEGACY_KEY) || '{}');
    if (!current) { delete saved.allocations; delete saved.ascAllocations; delete saved.attributeChoices; }
    if (saved && typeof saved === 'object') {
      state.allocations = validAllocationRecord(saved.allocations);
      state.ascAllocations = validAllocationRecord(saved.ascAllocations);
      state.extraAllocations = validAllocationRecord(saved.extraAllocations);
      state.attributeChoices = validAttributeChoices(saved.attributeChoices);
      if (saved.budgets && typeof saved.budgets === 'object' && !Array.isArray(saved.budgets)) {
        for (const mode of VALID_MODES) {
          const value = saved.budgets[mode];
          if (Number.isSafeInteger(value) && value >= 0 && value <= 999) state.budgets[mode] = value;
        }
      }
      if (saved.className && typeof saved.className === 'string') state.className = saved.className;
      if (saved.ascendancy && typeof saved.ascendancy === 'string') state.ascendancy = saved.ascendancy;
      if (VALID_MODES.includes(saved.mode)) state.mode = saved.mode;
      if (typeof saved.showOracle === 'boolean') state.showOracle = saved.showOracle;
      if (SUPPORTED_LANGUAGES.includes(saved.language)) state.language = saved.language;
    }
  } catch { /* Storage may be disabled in private mode or embedded browsers. */ }
  const params = new URLSearchParams(location.search);
  if (params.has('class')) state.className = params.get('class');
  if (params.has('asc')) state.ascendancy = params.get('asc');
  if (VALID_MODES.includes(params.get('view'))) state.mode = params.get('view');
  if (SUPPORTED_LANGUAGES.includes(params.get('lang'))) state.language = params.get('lang');
}
function applySharedPlan() {
  // Share links are intentionally opt-in and independent of personal local plans.
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
  const version = new URLSearchParams(location.search).get('version');
  if (version && version !== tree.version) { toast(t('pobVersionWarning',{version,local:tree.version})); return; }
  if (hash.has('p') || hash.has('a') || hash.has('x')) {
    state.allocations = {}; state.ascAllocations = {}; state.extraAllocations = {};
    state.allocations[state.className] = hash.get('p')?.split('.').map(Number).filter(Number.isSafeInteger) ?? [];
    state.ascAllocations[state.ascendancy] = hash.get('a')?.split('.').map(Number).filter(Number.isSafeInteger) ?? [];
    if (state.mode === 'atlas' || state.mode === 'genesis') state.extraAllocations[state.mode] = hash.get('x')?.split('.').map(Number).filter(Number.isSafeInteger) ?? [];
    if (hash.has('c')) state.attributeChoices[state.className] = decodeAttributeChoices(hash.get('c'), state.allocations[state.className]);
  }
}
function validAllocationRecord(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const out = {};
  for (const [key, ids] of Object.entries(input)) if (Array.isArray(ids)) out[key] = ids.filter(Number.isSafeInteger).slice(0, 1500);
  return out;
}
function persist() {
  const plans = clearImportedPobPlans(state, transientPobScopes);
  try { localStorage.setItem(KEY, JSON.stringify({ className: state.className, ascendancy: state.ascendancy, mode: state.mode, showOracle: state.showOracle, language: state.language, allocations: plans.allocations, ascAllocations: plans.ascAllocations, extraAllocations: state.extraAllocations, attributeChoices: plans.attributeChoices, budgets: state.budgets })); return true; } catch { return false; }
}
function isExtraMode() { return state.mode === 'atlas' || state.mode === 'genesis'; }
function activeTree() { return isExtraMode() ? extraTrees[state.mode] : tree; }
function rootId() {
  if (isExtraMode()) return extraTrees[state.mode].roots;
  return state.mode === 'passive' ? tree.classStarts.get(state.className) : tree.ascStarts.get(state.ascendancy);
}
function rootIds() { const root = rootId(); return Array.isArray(root) ? root : [root]; }
function allocatedSet() {
  const record = state.mode === 'passive' ? state.allocations : state.mode === 'ascendancy' ? state.ascAllocations : state.extraAllocations;
  const key = state.mode === 'passive' ? state.className : state.mode === 'ascendancy' ? state.ascendancy : state.mode;
  return new Set(record[key] || []);
}
/** Imported PoB allocations remain read-only while a weapon view is selected. */
function importedWeaponPartition() {
  if (!importedPob || state.mode !== 'passive' ||
      importedPob.build.className !== state.className) return null;
  return partitionPobWeaponSets(importedPob.build.specs[importedPob.selectedIndex]);
}
function isWeaponPreview() {
  return pobWeaponView !== 'all' && !!importedWeaponPartition();
}
function displayedAllocatedSet() {
  const partition = importedWeaponPartition();
  if (!partition || pobWeaponView === 'all') return allocatedSet();
  return new Set(pobWeaponView === '1' ? partition.active1 : partition.active2);
}
function updateWeaponSetControls() {
  const partition = importedWeaponPartition();
  const element = $('weapon-set-controls');
  element.hidden = !partition;
  if (!partition) return;
  const input = $('pob-weapon-view');
  input.value = pobWeaponView;
  const count = pobWeaponView === '1' ? partition.active1.size :
    pobWeaponView === '2' ? partition.active2.size : partition.all.size;
  $('pob-weapon-count').textContent = t('pobWeaponCount', {count});
}
function ruleContext() {
  return {
    mode:state.mode, className:state.className, ascendancy:state.ascendancy,
    roots:rootIds(), visibleIds:currentIds, ascendancyAllocated:state.ascAllocations,
    maxPoints:state.budgets[state.mode]
  };
}
function ruleMessage(outcome) {
  const key = {
    unavailable:'ruleUnavailable',unallocatable:'ruleUnallocatable',
    otherAscendancy:'ruleOtherAscendancy',locked:'ruleLocked',
    prerequisite:'rulePrerequisite',exclusiveChoice:'ruleExclusiveChoice',
    disconnected:'ruleDisconnected',
    pointBudget:'rulePointBudget'
  }[outcome.reason] || 'prerequisite';
  return t(key, {id:outcome.requiredId,used:outcome.used,max:outcome.max});
}
function refreshBudgetAudit() {
  const model = activeTree();
  if (!model) return;
  const budget = state.budgets[state.mode];
  $('point-budget').value = Number.isSafeInteger(budget) ? String(budget) : '';
  const used = countUsedPoints(model, allocatedSet());
  $('budget-usage').textContent = Number.isSafeInteger(budget)
    ? t('budgetUsage',{used,max:budget}) : t('budgetNoLimit',{used});
  const findings = auditAllocations(model,allocatedSet(),ruleContext());
  const notice = $('plan-audit');
  notice.hidden = !findings.length;
  if (findings.length) {
    notice.textContent = t('budgetIssues',{
      count:findings.length,reason:ruleMessage(findings[0])
    });
  }
}
function updatePoints() {
  const extra = isExtraMode();
  $('normal-points').textContent = extra ? allocatedSet().size : (state.allocations[state.className] || []).length;
  $('ascendancy-points').textContent = extra ? '-' : (state.ascAllocations[state.ascendancy] || []).length;
  $('normal-points-label').textContent = extra ? t(state.mode === 'atlas' ? 'tabAtlas' : 'tabGenesis') : t('normal');
  $('ascendancy-points-label').textContent = extra ? t('independent') : t('ascPoints');
  refreshBudgetAudit();
}
function saveAllocated(set) {
  const record = state.mode === 'passive' ? state.allocations : state.mode === 'ascendancy' ? state.ascAllocations : state.extraAllocations;
  const key = state.mode === 'passive' ? state.className : state.mode === 'ascendancy' ? state.ascendancy : state.mode;
  record[key] = [...set];
  if (state.mode === 'passive') {
    const selected = state.attributeChoices[state.className];
    if (selected) for (const id of Object.keys(selected)) if (!set.has(Number(id))) delete selected[id];
  }
  blockedOptions = blockedChoiceOptions(activeTree(), set);
  persist(); updatePoints(); renderAllocatedList();
  if(!isExtraMode())queueLive();
}
function oracleUnlocked() { return (state.ascAllocations.Oracle || []).includes(5571); }
function nodeAllowed(n) {
  return !!n && !blockedOptions.has(n.id) && (!n.hiddenOracle || (state.ascendancy === 'Oracle' && oracleUnlocked())) && !n.isOnlyImage && !n.isAscendancyStart && !n.classesStart && !rootIds().includes(n.id);
}
function populateClasses() {
  $('class-select').replaceChildren();
  for (const name of tree.classes) { const o = document.createElement('option'); o.value = name; o.textContent = localName(name); $('class-select').append(o); }
  if (!tree.classes.includes(state.className)) state.className = tree.classes[0];
  $('class-select').value = state.className;
  populateAscendancies();
}
function populateAscendancies() {
  const list = tree.ascendancies.filter(a => a.className === state.className);
  const prev = state.ascendancy;
  if (!list.some(a => a.name === prev)) state.ascendancy = list[0]?.name || '';
  const select = $('ascendancy-select'); select.replaceChildren();
  for (const asc of list) { const o = document.createElement('option'); o.value = asc.name; o.textContent = localName(asc.name); select.append(o); }
  select.value = state.ascendancy;
  $('oracle-settings').hidden = state.ascendancy !== 'Oracle' || state.mode !== 'passive';
  $('oracle-legend').hidden = $('oracle-settings').hidden ||
    !(state.showOracle || $('oracle-compare').checked);
  $('oracle-legend-label').textContent = t(state.showOracle ?
    'oracleDiffShownLegend' : 'oracleDiffHiddenLegend');
  $('oracle-toggle').checked = state.showOracle;
  $('class-description').textContent = t('classSummary', {name:localName(state.className),count:list.length});
}
function updateHeader() {
  for (const mode of VALID_MODES) {
    const tab = $('tab-' + mode); tab.classList.toggle('active', state.mode === mode);
    tab.setAttribute('aria-pressed', String(state.mode === mode));
  }
  const text = {
    passive: [t('fullPassive'),t('passiveTitle',{name:localName(state.className)}),t('passiveSubtitle')],
    ascendancy: [t('fullAsc'),t('ascTitle',{name:localName(state.ascendancy)}),t('ascSubtitle')],
    atlas: [t('fullAtlas'),t('atlasTitle'),t('atlasSubtitle')],
    genesis: [t('fullGenesis'),t('genesisTitle'),t('genesisSubtitle')]
  }[state.mode];
  $('stage-eyebrow').textContent = text[0]; $('stage-title').textContent = text[1]; $('stage-subtitle').textContent = text[2];
  $('class-controls').hidden = isExtraMode();
  updatePoints();
}
/**
 * Source data comparison stays separate from the actual allocation set.
 * Expanded node lists identify all new positions without moving the camera.
 */
function renderOracleDifference() {
  const active = state.mode === 'passive' && state.ascendancy === 'Oracle' && !!oracleDiff;
  const summary = $('oracle-diff-summary'), list = $('oracle-diff-list');
  const banner = $('oracle-diff-banner');
  banner.hidden = !active || !$('oracle-compare').checked;
  if (!active) { summary.textContent = ''; list.replaceChildren(); return; }
  summary.textContent = t('oracleDiffCount',{
    base:oracleDiff.baseCount.toLocaleString(state.language),
    extra:oracleDiff.nodes.length.toLocaleString(state.language),
    edges:oracleDiff.edges.length.toLocaleString(state.language)
  });
  banner.dataset.view = state.showOracle ? 'shown' : 'preview';
  // Compact status chip: the settings panel retains the complete counts.
  banner.textContent = (state.showOracle ?
    t('oracleDiffShownLegend') : t('oracleDiffHiddenLegend')) +
    ' · ' + oracleDiff.nodes.length.toLocaleString(state.language);
  const fragment=document.createDocumentFragment();
  for (const group of oracleDiff.groups) {
    const heading=document.createElement('div');
    heading.className='oracle-diff-group';
    heading.textContent=t('oracleDiffGroup',{group:group.id,count:group.nodes.length});
    fragment.append(heading);
    for (const node of group.nodes) {
      const item=document.createElement('button');
      item.type='button';item.className='oracle-node-entry';
      item.dataset.nodeId=String(node.id);
      if (node.id === state.selectedId) item.classList.add('active');
      const name=document.createElement('strong');
      name.textContent=localName(node);
      const detail=document.createElement('small');
      detail.textContent=t('oracleDiffNodeStatus',{id:node.id});
      item.append(name,detail);
      item.addEventListener('click',()=>{
        // Choosing a hidden result reveals that source node in the live map.
        // No auto-focus or implicit zoom: PR #23/#24 camera behavior persists.
        if (!state.showOracle) {
          state.showOracle=true;
          $('oracle-toggle').checked=true;
          scene();
        }
        selectSearchNode(node.id);
        for (const button of list.querySelectorAll('.oracle-node-entry'))
          button.classList.toggle('active',button.dataset.nodeId===String(node.id));
      });
      fragment.append(item);
    }
  }
  if (!oracleDiff.groups.length) {
    const empty=document.createElement('p');
    empty.textContent=t('oracleDiffEmpty');fragment.append(empty);
  }
  list.replaceChildren(fragment);
  $('oracle-legend').hidden = !($('oracle-compare').checked || state.showOracle);
  $('oracle-legend-label').textContent=t(state.showOracle ?
    'oracleDiffShownLegend':'oracleDiffHiddenLegend');
}
function scene() {
  applyClassOptions(tree, state.className);
  const model = activeTree();
  // Keep the same camera when refreshing data for an already displayed tree.
  // A different class/ascendancy/tab is a genuinely different map and retains
  // the original initial positioning rules.
  const viewKey = state.mode === 'passive' ? 'passive:' + state.className :
    state.mode === 'ascendancy' ? 'ascendancy:' + state.ascendancy : state.mode;
  const preserveViewport = viewKey === lastSceneViewKey && renderer.nodes.length > 0;
  currentNodes = isExtraMode() ? [...model.nodes.values()] : visibleNodes(tree, state.mode, state.ascendancy, state.showOracle);
  currentIds = new Set(currentNodes.map(n => n.id));
  blockedOptions = blockedChoiceOptions(model, allocatedSet());
  searchCache = null;
  if (state.selectedId && !currentIds.has(state.selectedId)) state.selectedId = null;
  applyLanguageText(); populateAscendancies(); updateHeader(); renderOracleDifference();
  const count = currentNodes.length;
  $('scene-count').textContent = t('nodeCount',{count:count.toLocaleString(state.language)});
  // Displayed link count is based on visible physical connectors after filtering.
  $('status-badge').textContent = state.mode === 'passive' && state.ascendancy === 'Oracle' && state.showOracle
    ? t('oracleStatus',{status:t(oracleUnlocked()?'oracleReady':'oracleLocked')})
    : t('sceneDefault');
  if (state.selectedId) showDetail(model.nodes.get(state.selectedId)); else showDetail(null);
  const importSpec = state.mode === 'passive' && importedPob?.build.className === state.className
    ? importedPob.build.specs[importedPob.selectedIndex] : null;
  updateWeaponSetControls();
  renderer.setScene(currentNodes, model.edges, { allocated: displayedAllocatedSet(), rootId: rootId(), selectedId: state.selectedId, lockedOracle: !oracleUnlocked(), orbitRadii: model.orbitRadii ?? [], localizeName: localName, mode: state.mode, className: state.className, classStart: tree.classStarts.get(state.className), preserveViewport,
    weaponSet1: new Set(importSpec?.weaponSets[0] || []), weaponSet2: new Set(importSpec?.weaponSets[1] || []),
    socketedJewelIds: new Set(socketedJewelDetails(importSpec).keys()),
    oracleDifference: state.mode === 'passive' && state.ascendancy === 'Oracle' ? oracleDiff : null,
    oracleShown:state.showOracle,
    oracleComparison:$('oracle-compare').checked });
  // PoE2's character tree is read from the class origin, not as 4,000 tiny dots.
  // Keep the entire world rendered and the existing Fit All control available.
  if (!preserveViewport && (state.mode === 'passive' || state.mode === 'ascendancy')) {
    const start = model.nodes.get(rootIds()[0]);
    if (start) renderer.focus(start.x, start.y, state.mode === 'ascendancy' ? .27 : .19);
  }
  lastSceneViewKey = viewKey;
  $('connection-count').textContent = t('edgeCount',{count:renderer.edges.length.toLocaleString(state.language)});
  if (state.selectedId) refreshAllocationPreview(model.nodes.get(state.selectedId));
  renderAllocatedList(); refreshSearch(false); persist();
  queueLive();
}
function allocationGroups() {
  if (!tree) return [];
  return [
    { mode:'passive', title:t('tabPassive'), model:tree, ids:state.allocations[state.className] || [] },
    { mode:'ascendancy', title:t('tabAscendancy'), model:tree, ids:state.ascAllocations[state.ascendancy] || [] },
    { mode:'atlas', title:t('tabAtlas'), model:extraTrees.atlas, ids:state.extraAllocations.atlas || [] },
    { mode:'genesis', title:t('tabGenesis'), model:extraTrees.genesis, ids:state.extraAllocations.genesis || [] }
  ];
}
function renderAllocatedList() {
  const panel = $('allocated-list');
  if (!panel || !tree) return;
  const priorOpened = new Set([...panel.querySelectorAll('details[open]')].map(element => element.dataset.mode));
  const fragment = document.createDocumentFragment();
  let total = 0;
  for (const group of allocationGroups()) {
    const ids = [...new Set(group.ids)].filter(id => group.model?.nodes.has(id));
    total += ids.length;
    const details = document.createElement('details'); details.className = 'allocated-group';
    details.dataset.mode = group.mode; details.open = priorOpened.has(group.mode) || state.mode === group.mode;
    const heading = document.createElement('summary');
    const label = document.createElement('span'); label.textContent = group.title;
    const count = document.createElement('span'); count.className = 'allocated-group-count';
    count.textContent = ids.length.toLocaleString(state.language);
    heading.append(label, count); details.append(heading);
    const items = document.createElement('div'); items.className = 'allocated-items';
    if (!ids.length) {
      const empty = document.createElement('p'); empty.className = 'allocated-empty';
      empty.textContent = t('allocatedEmpty'); items.append(empty);
    }
    for (const id of ids) {
      const node = group.model.nodes.get(id);
      const b = document.createElement('button'); b.type = 'button'; b.className = 'allocated-item';
      if (state.mode === group.mode && state.selectedId === id) b.classList.add('active');
      const title = document.createElement('strong'); title.className = 'allocated-item-name'; title.textContent = localName(node, group.mode) || t('noName');
      const type = document.createElement('small'); type.className = 'allocated-item-meta';
      type.textContent = t(node.category === 'keystone' ? 'keystonePassive' : node.category === 'notable' ? 'notablePassive' : node.category === 'socket' ? 'socketPassive' : 'normalPassive') + ' · ID ' + id;
      b.append(title, type);
      const displayLines = localizedStats(node, group.mode);
      if (displayLines.length) {
        const stat = document.createElement('span'); stat.className = 'allocated-item-desc';
        stat.textContent = displayLines.slice(0, 2).join('\n'); b.append(stat);
      }
      if (group.mode === 'passive' && isAnyAttributeNode(node) && !state.attributeChoices[state.className]?.[id]) {
        const missing = document.createElement('span'); missing.className = 'allocated-item-meta missing-attribute'; missing.textContent = t('attributeUnset'); b.append(missing);
      }
      b.addEventListener('click', async () => {
        if (state.mode !== group.mode && !(await selectMode(group.mode))) return;
        selectSearchNode(id);
      });
      items.append(b);
    }
    details.append(items); fragment.append(details);
  }
  panel.replaceChildren(fragment);
  $('allocated-total').textContent = total.toLocaleString(state.language);
  $('details-placeholder').hidden = total > 0 || !!state.selectedId;
}
async function selectMode(mode) {
  if (!VALID_MODES.includes(mode)) return false;
  if ((mode === 'atlas' || mode === 'genesis') && !extraTrees[mode]) {
    $('loading-overlay').hidden = false;
    try { await loadExtraTrees(); }
    catch (error) {
      $('error-overlay').hidden = false;
      $('error-message').textContent = error.message;
      return false;
    } finally { $('loading-overlay').hidden = true; }
  }
  setPobBuildView(false);
  state.mode = mode; state.selectedId = null; state.search = '';
  clearTimeout(searchTimer);
  $('search-input').value = '';
  scene(); closeOverlay();
  return true;
}
function refreshAllocationPreview(n) {
  const element = $('allocation-preview');
  element.hidden = true;
  if (!renderer || !n || !currentIds.has(n.id) || isWeaponPreview()) {
    renderer?.update({ previewPath:new Set() });
    return;
  }
  const model = activeTree(), selected = allocatedSet(), preview = new Set();
  if (selected.has(n.id)) {
    element.textContent = t('previewAllocated');
    element.hidden = false;
  } else if (nodeAllowed(n)) {
    const route = n.isFreeAllocate ? [n.id] :
      shortestAllocationPath(model, n.id, currentIds, selected, rootId(), nodeAllowed);
    if (route === null) {
      element.textContent = t('pathFail');
      element.hidden = false;
    } else {
      const check = validateAllocationRoute(model, selected, route, ruleContext());
      if (check.ok) {
        for (const id of route) preview.add(id);
        const addedPoints = countUsedPoints(model, check.allocated) - countUsedPoints(model, selected);
        element.textContent = t('previewRoute', {nodes:route.length,points:addedPoints});
      } else element.textContent = ruleMessage(check);
      element.hidden = false;
    }
  }
  renderer.update({ previewPath:preview });
}
function showDetail(n) {
  closeKeywordNote();
  refreshAllocationPreview(n);
  $('details-placeholder').hidden = !!n;
  $('details-content').hidden = !n;
  if (!n) return;
  const types = { normal:'normalPassive', notable:'notablePassive', keystone:'keystonePassive', socket:'socketPassive', start:'startPassive' };
  $('detail-type').textContent = isExtraMode() ? (localName(n.subtree) || t(state.mode === 'atlas' ? 'tabAtlas':'tabGenesis'))
    : n.hiddenOracle ? t('oracleDetail') : n.ascendancyName ? localName(n.ascendancyName)+' · '+t('ascPoints') : t(types[n.category] || 'normalPassive');
  $('detail-name').textContent = localName(n) || t('noName');
  $('detail-stats').replaceChildren();
  $('stat-source-notice').hidden = n.statsSource !== 'internalKeys';
  $('stat-source-notice').textContent = n.statsSource === 'internalKeys' ? t(directLocaleNode(n)?.externalStats ? 'externalStatNotice' : 'internalStatWarning') : '';
  const translatedLines = localizedStats(n);
  const displayLines = translatedLines.length ? translatedLines : [t('noStats')];
  displayLines.forEach((line, index) => {
    const p = document.createElement('p'); p.className = 'stat-line';
    appendSkillDescription(p, line, translatedLines.length ? keywordMarkupForNode(n, index) : null);
    $('detail-stats').append(p);
  });
  const importSpec = state.mode === 'passive' &&
    importedPob?.build.className === state.className
      ? importedPob.build.specs[importedPob.selectedIndex] : null;
  const jewels = socketedJewelDetails(importSpec).get(n.id) || [];
  $('pob-jewel-detail').hidden = !jewels.length;
  $('pob-jewel-text').textContent = jewels.map(item =>
    localizePobItemText(item.text,state.language,pobKoCatalog) ||
    (state.language === 'ko' ? '아이템 ID ' : 'Item ID ') + item.itemId).join('\n\n');
  const control = $('attribute-control');
  const choice = $('attribute-select');
  const selectable = state.mode === 'passive' && isAnyAttributeNode(n);
  control.hidden = !selectable;
  if (selectable) {
    const allocatedNow = allocatedSet().has(n.id);
    choice.value = attributeSelection(n.id);
    choice.disabled = !allocatedNow;
    $('attribute-hint').hidden = allocatedNow;
  }
  $('detail-id').textContent = String(n.id);
  const notice = $('detail-notice'); notice.hidden = true;
  const button = $('allocate-button'), allocated = allocatedSet();
  if (isWeaponPreview()) {
    button.disabled = true; button.textContent = t('pobWeaponReadOnly');
    notice.hidden = false; notice.textContent = t('pobWeaponReadOnlyHelp');
  } else if (rootIds().includes(n.id) || n.isAscendancyStart || n.classesStart || n.isOnlyImage) {
    button.disabled = true; button.textContent = t('noAlloc');
  } else if (n.hiddenOracle && !oracleUnlocked()) {
    button.disabled = true; button.textContent = t('lockedAlloc');
    notice.hidden = false; notice.textContent = t('lockedNotice');
  } else if (!allocated.has(n.id) && blockedOptions.has(n.id)) {
    button.disabled = true; button.textContent = t('ruleExclusiveChoice');
    notice.hidden = false; notice.textContent = t('ruleExclusiveChoice');
  } else {
    button.disabled = false; button.textContent = t(allocated.has(n.id) ? 'refund' : 'allocate');
  }
  $('allocation-message').textContent = t(n.isMultipleChoice ? 'extraWarning' : 'planWarning');
}
function onNodeSelected(n) {
  if (!n) return;
  state.selectedId = n.id;
  renderer.update({ selectedId: n.id });
  showDetail(n); renderAllocatedList();
  if (window.matchMedia('(max-width:850px)').matches) openOverlay('details');
}
function updateSearchNavigator() {
  const nav = $('search-navigator');
  nav.hidden = !state.search.trim();
  if (nav.hidden) return;
  const current = searchResults[searchIndex];
  $('search-nav-name').textContent = current ? current.name : (searchResults.length ? t('search') : t('searchNoResult'));
  $('search-nav-count').textContent = t('searchNavigate', {index:current ? searchIndex + 1 : 0,total:searchResults.length});
  $('search-prev').disabled = !searchResults.length;
  $('search-next').disabled = !searchResults.length;
  for (const result of $('search-results').querySelectorAll('.result-item')) {
    const active = current && Number(result.dataset.nodeId) === current.id;
    result.classList.toggle('active', !!active);
    result.setAttribute('aria-selected', String(!!active));
  }
}
function selectSearchNode(id) {
  const n = activeTree().nodes.get(id); if (!n) return;
  state.selectedId = n.id;
  searchIndex = searchResults.findIndex(entry => entry.id === n.id);
  // Searching or selecting an allocated passive updates details/highlighting
  // in place. Never hijack the user's pan/zoom state; the dedicated
  // "Focus start" and "Fit all" controls are the only viewport resets.
  renderer.update({ selectedId:id });
  showDetail(n); renderAllocatedList();
  updateSearchNavigator();
  // On a phone, keep the located passive visible instead of covering it
  // immediately with the bottom-sheet details panel.
  closeOverlay();
}
function moveSearch(step) {
  if (!searchResults.length) return;
  const next = (searchIndex + step + searchResults.length) % searchResults.length;
  selectSearchNode(searchResults[next].id);
}
function clearSearch() {
  clearTimeout(searchTimer);
  state.search = '';
  $('search-input').value = '';
  refreshSearch();
}
function refreshSearch(show = true) {
  const q = state.search.trim();
  const results = $('search-results');
  const fragment = document.createDocumentFragment();
  if (q) {
    // Translation and search documents are computed only once per scene and language.
    if (!searchCache) searchCache = buildPassiveSearchIndex(currentNodes.map(n => ({
      id:n.id, name:localName(n), originalName:n.name,
      stats:localizedStats(n), originalStats:n.stats
    })));
    searchResults = searchPassiveIndex(searchCache, q);
  } else searchResults = [];
  searchIndex = searchResults.findIndex(entry => entry.id === state.selectedId);
  if (q && show) {
    const visible = searchResults.slice(0, 40);
    for (const entry of visible) {
      const n = activeTree().nodes.get(entry.id);
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'result-item';
      b.setAttribute('role', 'option'); b.dataset.nodeId = String(entry.id);
      const title = document.createElement('strong'); title.textContent = entry.name;
      const details = document.createElement('small');
      details.textContent = n?.stats?.[0] ? localizedStats(n)[0] : String(entry.id);
      b.append(title, details);
      b.addEventListener('click', () => selectSearchNode(entry.id));
      fragment.append(b);
    }
  }
  results.replaceChildren(fragment);
  results.classList.toggle('visible', !!q && show);
  $('search-hint').textContent = q ? t('resultCount',{count:searchResults.length}) : t('searchHint');
  renderer?.update({ searchMatches:new Set(searchResults.map(n => n.id)), searchActive:!!q });
  updateSearchNavigator();
}
function toggleAllocation() {
  if (isWeaponPreview()) { toast(t('pobWeaponReadOnlyHelp')); return; }
  const id = state.selectedId, model = activeTree(), n = model?.nodes.get(id);
  if (!n || !currentIds.has(id)) return;
  if (!nodeAllowed(n)) { toast(t('prerequisite')); return; }
  const set = allocatedSet(), root = rootId();
  if (set.has(id)) {
    set.delete(id);
    const { result, removed } = pruneAllocations(model, set, root, currentIds);
    saveAllocated(result);
    toast(t('refundSuccess',{count:removed}));
  } else {
    // GGG marks three special nodes as free; one of them has no physical graph edge.
    const route = n.isFreeAllocate ? [id] : shortestAllocationPath(model, id, currentIds, set, root, nodeAllowed);
    if (route === null) { toast(t('pathFail')); return; }
    const check = validateAllocationRoute(model, set, route, ruleContext());
    if (!check.ok) { toast(ruleMessage(check)); return; }
    saveAllocated(check.allocated);
    toast(t('allocSuccess',{count:route.length}));
  }
  renderer.update({ allocated: allocatedSet(), lockedOracle: !oracleUnlocked() });
  if (id === 5571 || state.mode === 'ascendancy' && state.ascendancy === 'Oracle') {
    $('status-badge').textContent = t('oracleStatus',{status:t(oracleUnlocked()?'oracleReady':'oracleLocked')});
  }
  showDetail(n);
}
function focusStart() {
  const n = activeTree().nodes.get(rootIds()[0]); if (!n) { renderer.fitAll(); return; }
  renderer.focus(n.x, n.y, Math.max(renderer.zoom, state.mode === 'ascendancy' ? .22 : .13));
}
function sharePlan() {
  const url = new URL(location.href); url.search = '';
  url.searchParams.set('version', tree.version); url.searchParams.set('lang', state.language); url.searchParams.set('class', state.className); url.searchParams.set('asc', state.ascendancy); url.searchParams.set('view', state.mode);

  // Encoded attribute choices are scoped to the selected class and allocated node IDs.
  url.hash = new URLSearchParams({
    p: (state.allocations[state.className] || []).join('.'),
    a: (state.ascAllocations[state.ascendancy] || []).join('.'),
    x: isExtraMode() ? (state.extraAllocations[state.mode] || []).join('.') : '',
    c: encodeAttributeChoices(state.attributeChoices[state.className], state.allocations[state.className] || [])
  }).toString();
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(url.href).then(() => toast(t('shareCopied')), () => showCopyFallback(url.href));
  } else showCopyFallback(url.href);
}
function showCopyFallback(url) {
  // Safari file:// and private-context fallback without clipboard permission.
  window.prompt(t('shareFallback'), url);
}

// PoB source is kept separately from editable allocations: the original export
// cannot honestly claim to include changes made in this web planner.
function addPobSection(container, title, blocks, empty = '', expand = false) {
  const section = document.createElement('details');
  section.open = expand;
  section.className = 'pob-section';
  const heading = document.createElement('summary');
  heading.textContent = title + ' (' + blocks.length + ')';
  section.append(heading);
  if (!blocks.length) {
    const p = document.createElement('p'); p.textContent = empty;
    section.append(p);
  }
  for (const [headingText, bodyText] of blocks) {
    const group = document.createElement('div'); group.className = 'pob-entry';
    const label = document.createElement('strong'); label.textContent = headingText;
    const content = document.createElement('pre'); content.textContent = bodyText;
    group.append(label, content); section.append(group);
  }
  container.append(section);
}
function setPobBuildView(enabled) {
  pobBuildView = !!(enabled && importedPob);
  $('pob-build-stage').hidden = !pobBuildView;
  $('canvas-wrap').hidden = pobBuildView;
  $('pob-view-toggle').hidden = !importedPob;
  $('pob-view-toggle').textContent = t(pobBuildView ? 'pobShowTree' : 'pobShowProfile');
  $('pob-view-toggle').setAttribute('aria-pressed', String(pobBuildView));
  if (!pobBuildView) {
    // Canvas backing dimensions are retained while hidden; schedule a fresh
    // paint even if ResizeObserver reports an unchanged width on return.
    renderer?.resize();
    renderer?.schedule();
  }
}
function populatePobProfileSetSelect(id, sets, preferred, original) {
  const control = $(id);
  const selected = sets.find(s => s.id === preferred)?.id ||
    sets.find(s => s.id === original)?.id || sets[0]?.id || '';
  const fragment = document.createDocumentFragment();
  for (const [index, set] of sets.entries()) {
    const option = document.createElement('option');
    option.value = set.id;
    option.textContent = localizePobName(set.title,state.language,pobKoCatalog) || set.id || String(index + 1);
    fragment.append(option);
  }
  control.replaceChildren(fragment);
  control.value = selected;
  control.disabled = sets.length <= 1;
  return selected;
}

const primaryMetrics=['FullDPS','CombinedDPS','TotalDPS','CritChance','TotalEHP','Life','EnergyShield','Mana'];
const metricOrder=['FullDPS','CombinedDPS','TotalDPS','AverageHit','CritChance','CritMultiplier','TotalEHP','Life','EnergyShield','Mana','Str','Dex','Int','Spirit','Armour','Evasion','BlockChance','FireResist','ColdResist','LightningResist','ChaosResist'];
const ltext=(ko,en)=>state.language==='ko'?ko:en;
function liveMatches(){return !!(importedPob&&liveTarget&&state.className===liveTarget.className&&(liveTarget.ascendancy?state.ascendancy===liveTarget.ascendancy:!(state.ascAllocations[state.ascendancy]||[]).length));}
function livePlan(){return makePlan(tree,liveContext,state.allocations[liveTarget.className]||[],state.ascAllocations[liveTarget.ascendancy]||[],state.attributeChoices[liveTarget.className]||{});}
function queueLive(){if(liveEnabled&&liveMatches()&&liveContext&&!isExtraMode())live.update(livePlan());renderLive();}
function startLive(){
  if(!liveEnabled||!liveMatches()||!liveContext)return;
  if(liveTarget.spec.treeVersion!=='1_0'||liveTarget.unknown.length||liveTarget.incompatible.length){
    liveResult={status:'error',error:ltext('1.0 원본과 일치하는 패시브 구성이 필요합니다.','A matching 1.0 passive specification is required.')};renderLive();return;
  }
  void live.start(importedPob.source,importedPob.selectedIndex,liveContext.roots,livePlan());
}
function renderLive(){
  const panel=$('pob-live-panel');if(!panel)return;
  panel.hidden=!importedPob||isExtraMode();
  if(panel.hidden)return;
  const active=liveMatches()&&liveEnabled;
  const valid=active&&liveResult.status==='ready';
  const status=$('pob-live-status');
  status.textContent=!liveMatches()?ltext('불러온 직업·전직만 비교 가능','Imported class / ascendancy only'):
    !liveEnabled?ltext('계산 중지','Paused'):
    liveResult.status==='error'?ltext('계산 실패: ','Calculation failed: ')+liveResult.error:
    valid?ltext('자동 계산 완료 · 원본 대비','Live · vs. original'):
    liveResult.status==='calculating'?ltext('변경 후 계산 중…','Recalculating…'):
    ltext('PoB2 엔진 준비 중…','Preparing PoB2 engine…');
  const button=$('pob-live-toggle');
  button.textContent=!liveEnabled?ltext('시작','Start'):liveResult.status==='error'?ltext('재시도','Retry'):ltext('중지','Pause');
  button.disabled=!liveMatches();
  const all=comparisonRows(active?liveResult.before:undefined,valid?liveResult.after:undefined);
  all.sort((a,b)=>(metricOrder.indexOf(a.key)<0?999:metricOrder.indexOf(a.key))-(metricOrder.indexOf(b.key)<0?999:metricOrder.indexOf(b.key)));
  const showAll=$('pob-live-expand').checked;
  let rows=showAll?all:all.filter(r=>r.before!==0||r.after!==0);
  if(!showAll){
    const dps=['FullDPS','CombinedDPS','TotalDPS'].find(k=>rows.some(r=>r.key===k&&(r.before>0||r.after>0)));
    rows=rows.filter(r=>r.key===dps||primaryMetrics.includes(r.key)&&!['FullDPS','CombinedDPS','TotalDPS'].includes(r.key));
  }
  const f=v=>v===null||v===undefined?'—':formatPobValue(String(v),state.language);
  const signed=v=>v===null?'—':(v>0?'+':'')+f(v);
  const percentageMetrics=new Set(['CritChance','HitChance','BlockChance','SpellBlockChance','EffectiveBlockChance','EffectiveSpellBlockChance','EvadeChance','MeleeEvadeChance','AttackDodgeChance','SpellDodgeChance','PhysicalDamageReduction','FireResist','ColdResist','LightningResist','ChaosResist','FireResistTotal','ColdResistTotal','LightningResistTotal','ChaosResistTotal','FireResistOverCap','ColdResistOverCap','LightningResistOverCap','ChaosResistOverCap']);
  const body=$('pob-live-rows'),fragment=document.createDocumentFragment();
  for(const row of rows){
    const tr=document.createElement('tr');tr.dataset.metric=row.key;
    const unit=percentageMetrics.has(row.key)?'%':'';
    const val=v=>v===null?'—':f(v)+unit;
    const change=row.delta===null?'—':signed(row.delta)+(unit?'%p':'');
    for(const [i,value] of [localizeCalculatedMetric(row.key,state.language,pobKoCatalog),val(row.before),val(row.after),change,row.percent===null?'—':signed(row.percent)+'%'].entries()){
      const td=document.createElement(i===0?'th':'td');td.textContent=value;
      if(i===0){td.scope='row';td.title=row.key;}
      if(i>=3&&row.delta!==null)td.className=row.delta>0?'live-up':row.delta<0?'live-down':'';
      tr.append(td);
    }
    fragment.append(tr);
  }
  body.replaceChildren(fragment);
  $('pob-live-table').hidden=!rows.length;
}

function renderPobCurrentProfile() {
  if (!importedPob) return;
  renderPobProfile(importedPob.build, importedPob.selectedIndex, state.language, {
    itemSetId:pobProfileItemSet,skillSetId:pobProfileSkillSet
  }, { dictionary:pobKoCatalog, characterName:name=>localName(name,'passive') });
}
function renderPobOverview() {
  const panel = $('pob-overview');
  $('pob-import-reset').disabled = !importedPob || $('pob-import').disabled;
  if (!importedPob || !tree) { panel.hidden = true; pobProfileBuild = null; return; }
  const { build, selectedIndex } = importedPob;
  if (pobProfileBuild !== build) {
    pobProfileBuild = build;
    pobProfileItemSet = build.activeItemSet;
    pobProfileSkillSet = build.activeSkillSet;
  }
  panel.hidden = false;
  const spec = build.specs[selectedIndex];
  const select = $('pob-spec-select');
  const previous = select.value;
  select.replaceChildren();
  for (const [index, item] of build.specs.entries()) {
    const option = document.createElement('option');
    option.value = String(index);
    option.textContent = (index + 1) + '. ' + (localizePobName(item.title,state.language,pobKoCatalog) || item.treeVersion || (state.language==='ko'?'트리':'Tree'));
    select.append(option);
  }
  select.value = String(selectedIndex);
  $('pob-meta').textContent = [localName(build.className,'passive'),localName(build.ascendancyName,'passive'),
    build.level ? (state.language==='ko'?'레벨 ':'Lv ')+build.level : '',
    state.language==='ko'?'패시브 '+spec.nodeIds.length+'개':'Nodes '+spec.nodeIds.length]
    .filter(Boolean).join(' · ') + ' · W1 ' + spec.weaponSets[0].length + ' / W2 ' + spec.weaponSets[1].length;
  const resolution = resolvePobTree(build, tree, selectedIndex);
  const partition = partitionPobWeaponSets(spec);
  const issues = [];
  if (partition.overlaps.length || partition.orphaned.length)
    issues.push(t('pobWeaponInconsistent', {
      overlap:partition.overlaps.length,orphan:partition.orphaned.length
    }));
  if (resolution.unknown.length) issues.push(t('pobMissing',{count:resolution.unknown.length}));
  if (resolution.incompatible.length) issues.push(t('pobIncompatible',{count:resolution.incompatible.length}));
  // The parser supports multiple historical PoB tree versions. Never silently
  // imply that a mismatched snapshot recreates the same game state.
  if (spec.treeVersion && spec.treeVersion !== tree.version)
    issues.push(t('pobVersionWarning',{version:spec.treeVersion,local:tree.version}));
  issues.push(t('pobReadOnly'));
  $('pob-warning').textContent = issues.join('\n');
  const groups = $('pob-summary-lists');
  groups.replaceChildren();
  addPobSection(groups, t('pobSkills'), build.skillSets.flatMap(set =>
    set.groups.map((group, index) => [
      localizePobName(set.title || set.id || (state.language==='ko'?'구성':'Set'),state.language,pobKoCatalog)
        + ' · ' + localizePobName(group.label || group.slot || (state.language==='ko'?'그룹 ':'Group ')+(index+1),state.language,pobKoCatalog),
      group.gems.map(gem=>localizePobGem(gem,state.language,pobKoCatalog)).join('\n')
    ])), t('pobNoSkills'));
  addPobSection(groups, t('pobItems'), build.itemSets.flatMap(set =>
    set.slots.filter(slot => slot.text).map(slot => [
      localizePobName(set.title || set.id || (state.language==='ko'?'구성':'Set'),state.language,pobKoCatalog)
        + ' · ' + localizePobSlot(slot.name,state.language),
      localizePobItemText(slot.text,state.language,pobKoCatalog)
    ])), t('pobNoGear'), state.language==='ko');
  addPobSection(groups, t('pobJewels'), spec.sockets.filter(socket => socket.text).map(socket =>
    [(state.language==='ko'?'주얼 노드 ID ':'ID ')+socket.nodeId,
      localizePobItemText(socket.text,state.language,pobKoCatalog)]), t('pobNoJewels'));
  addPobSection(groups, t('pobConfig'), build.configSets.flatMap(set =>
    set.inputs.map(input => [
      localizePobName(set.title || set.id || (state.language==='ko'?'구성':'Set'),state.language,pobKoCatalog)
        + ' · ' + localizePobMetric(input.name||'Input',state.language,pobKoCatalog),
      Object.entries(input).filter(([key]) => key !== 'name').map(([key,value]) =>
        localizePobMetric(key,state.language,pobKoCatalog) + ': ' + (state.language==='ko' ? ({true:'참',false:'거짓'}[value]||value) : value)).join(', ')
    ])), t('pobNoConfig'));
  addPobSection(groups,t('pobStats'),build.stats.map(stat=>[
    localizePobMetric(stat.name,state.language,pobKoCatalog),formatPobValue(stat.value,state.language)
  ]));
  if (build.notes) addPobSection(groups, t('pobNotes'), [[t('pobNotes'), build.notes]]);
  pobProfileItemSet = populatePobProfileSetSelect(
    'pob-profile-gear-select', build.itemSets, pobProfileItemSet, build.activeItemSet);
  pobProfileSkillSet = populatePobProfileSetSelect(
    'pob-profile-skills-select', build.skillSets, pobProfileSkillSet, build.activeSkillSet);
  renderPobCurrentProfile();
  $('pob-view-toggle').hidden = false;
}
function applyImportedPobSelection(index, requireConfirmation = true) {
  if (!importedPob || !tree) return false;
  const target = resolvePobTree(importedPob.build, tree, index);
  if (target.spec.nodeIds.length && !target.ordinary.length && !target.specialized.length)
    throw new Error('현재 트리 데이터와 일치하는 배분 노드가 없습니다. 다른 패치 버전의 PoB 코드일 수 있습니다.');
  const existing = state.allocations[target.className] || [];
  const priorAsc = target.ascendancy ? (state.ascAllocations[target.ascendancy] || []) : [];
  if (requireConfirmation && (existing.length || priorAsc.length) && !confirm(t('pobConfirm'))) return false;
  state.className = target.className;
  state.ascendancy = target.ascendancy ||
    tree.ascendancies.find(a => a.className === target.className)?.name || '';
  state.mode = 'passive';
  pobWeaponView = 'all';
  state.selectedId = null;
  state.search = '';
  $('search-input').value = '';
  state.allocations[state.className] = target.ordinary;
  if (target.ascendancy) state.ascAllocations[target.ascendancy] = target.specialized;
  state.attributeChoices[state.className] = Object.fromEntries(
    Object.entries(target.spec.attributeChoices).filter(([id]) => target.ordinary.includes(Number(id))));
  // Track every original class/ascendancy whose plan this import overwrote.
  // Switching between source specifications can affect different ascendancies.
  importedPob.appliedScopes = recordPobAppliedScope(importedPob.appliedScopes, target);
  transientPobScopes = recordPobAppliedScope(transientPobScopes, target);
  importedPob.selectedIndex = index;
  live.stop();liveTarget=target;liveContext=makePlanContext(tree,target);liveEnabled=true;
  searchCache = null;
  persist();
  populateClasses(); scene(); renderPobOverview();
  startLive();
  $('pob-import-result').textContent = t('pobImported');
  return true;
}
async function importPobFromInput() {
  const button = $('pob-import'), result = $('pob-import-result');
  const source = $('pob-code').value.trim();
  button.disabled = true;
  $('pob-import-reset').disabled = true;
  result.textContent = '';
  try {
    const data = await importPobCode(source);
    const previous = importedPob;
    importedPob = {build:data, selectedIndex:data.activeIndex, source,
      appliedScopes:{classes:[],ascendancies:[]}};
    try {
      if (!applyImportedPobSelection(data.activeIndex, true)) {
        importedPob = previous;
        renderPobOverview();
        return;
      }
    } catch(error) {
      importedPob = previous;
      renderPobOverview();
      throw error;
    }
    try { sessionStorage.setItem(POB_SOURCE_KEY, JSON.stringify({
      source, selectedIndex:data.activeIndex, appliedScopes:importedPob.appliedScopes
    })); }
    catch { result.textContent = t('pobImported') + ' · Session storage unavailable'; }
    $('pob-code').value = '';
    closeOverlay();
    setPobBuildView(true);
  } catch (error) {
    result.textContent = error.message;
  } finally {
    button.disabled = false;
    $('pob-import-reset').disabled = !importedPob;
  }
}
/**
 * Migrate the former persistent import before the first tree paint.
 * Only recorded imported scopes (or a decoded legacy source) are removed.
 * A fresh visit must not decode or restore a current-session build.
 */
async function resetPobOnEntry() {
  if (initialPobResetDone) return;
  try { sessionStorage.removeItem(POB_SOURCE_KEY); } catch {}
  $('pob-code').value = '';
  try {
    const raw = localStorage.getItem(POB_SOURCE_KEY);
    if (raw !== null) {
      let saved;
      try { saved = JSON.parse(raw); } catch { saved = null; }
      let scopes = {classes:[],ascendancies:[]};
      const classes = Array.isArray(saved?.appliedScopes?.classes)
        ? [...new Set(saved.appliedScopes.classes.filter(name => tree.classes.includes(name)))] : [];
      if (classes.length) {
        const eligible = tree.ascendancies.filter(a => classes.includes(a.className)).map(a => a.name);
        scopes = {classes,ascendancies:Array.isArray(saved.appliedScopes.ascendancies)
          ? saved.appliedScopes.ascendancies.filter(name => eligible.includes(name)) : []};
      } else if (saved?.source) {
        try {
          const data = await importPobCode(saved.source);
          const index = Number.isInteger(saved.selectedIndex) && data.specs[saved.selectedIndex]
            ? saved.selectedIndex : data.activeIndex;
          const target = resolvePobTree(data,tree,index);
          const eligible = tree.ascendancies.filter(a => a.className === target.className).map(a => a.name);
          scopes = safeImportedPobScopes(saved.appliedScopes,target.className,eligible,target.ascendancy);
        } catch(error) {
          console.warn('Legacy PoB import scope could not be identified:', error);
        }
      }
      Object.assign(state, clearImportedPobPlans(state, scopes));
      if (persist()) localStorage.removeItem(POB_SOURCE_KEY);
    }
  } catch(error) {
    console.warn('Legacy PoB import could not be cleared:', error);
  }
  // Explicitly opened share links remain independent of old imported data.
  applySharedPlan();
  initialPobResetDone = true;
}

/** Remove the saved original but leave all editable passive plans untouched. */
function discardImportedPobSource() {
  importedPob = null;liveTarget=null;liveContext=null;live.stop();renderLive();
  pobWeaponView = 'all';
  pobProfileBuild = null;
  pobProfileItemSet = '';
  pobProfileSkillSet = '';
  renderer?.update({allocated:allocatedSet(),weaponSet1:new Set(),weaponSet2:new Set(),
    socketedJewelIds:new Set(),previewPath:new Set()});
  updateWeaponSetControls();
  setPobBuildView(false);
  try { sessionStorage.removeItem(POB_SOURCE_KEY); } catch {}
  $('pob-import-result').textContent = '';
  // Clear stale build details from the DOM, not just their visibility.
  for (const id of [
    'pob-meta','pob-warning','pob-summary-lists','pob-spec-select',
    'pob-profile-name','pob-profile-version','pob-profile-equipment',
    'pob-profile-stat-list','pob-profile-skill-list','pob-profile-jewel-list',
    'pob-profile-gear-select','pob-profile-skills-select','pob-jewel-text'
  ]) $(id).replaceChildren();
  renderPobOverview();
  // Imported socket texts must disappear from the selected node detail.
  showDetail(state.selectedId ? activeTree().nodes.get(state.selectedId) : null);
}
/**
 * Explicit complete reset: clear only plans that the current PoB source
 * replaced. Other classes, other ascendancies, Atlas, Genesis and budgets
 * remain untouched. Subsequent manual edits in those imported scopes will
 * also be cleared; the confirmation text says so before changing anything.
 */
function resetImportedBuild() {
  if (!importedPob || !tree || !confirm(t('pobResetConfirm'))) return;
  const target=resolvePobTree(importedPob.build,tree,importedPob.selectedIndex);
  const eligible=tree.ascendancies.filter(a=>a.className===target.className).map(a=>a.name);
  const scopes=safeImportedPobScopes(importedPob.appliedScopes,
    target.className,eligible,target.ascendancy);
  const cleared=clearImportedPobPlans(state,scopes);
  state.allocations=cleared.allocations;
  state.ascAllocations=cleared.ascAllocations;
  state.attributeChoices=cleared.attributeChoices;
  state.selectedId=null;
  persist();
  discardImportedPobSource();
  $('pob-code').value='';
  scene(); // Recalculate the current map and allocation audit; keep its camera.
  closeOverlay();
  toast(t('pobResetSuccess'));
}

function openOverlay(which) {
  const sidebar = which === 'sidebar', details = which === 'details';
  // Dismiss the mobile keyboard before moving from search to the detail sheet.
  if (!sidebar && $('sidebar').contains(document.activeElement)) document.activeElement.blur();
  if (!details && $('details-panel').contains(document.activeElement)) document.activeElement.blur();
  $('sidebar').classList.toggle('open', sidebar);
  $('details-panel').classList.toggle('open', details);
  $('scrim').hidden = !(sidebar || details);
  $('sidebar-toggle').setAttribute('aria-expanded', String(sidebar));
  $('mobile-settings').setAttribute('aria-pressed', String(sidebar));
  $('mobile-details').setAttribute('aria-pressed', String(details));
}
function closeOverlay() { openOverlay('none'); }
/** Open a hidden desktop filter panel before focusing its search input. */
function focusSearch() {
  const workspace = document.querySelector('.workspace');
  if (window.matchMedia('(max-width:850px)').matches) openOverlay('sidebar');
  else if (workspace.classList.contains('filters-collapsed')) toggleDesktopPanel('filters');
  $('search-input').focus({preventScroll:true});
}
function toggleDesktopPanel(side) {
  const workspace = document.querySelector('.workspace');
  const filters = side === 'filters';
  const className = filters ? 'filters-collapsed' : 'details-collapsed';
  const collapsed = workspace.classList.toggle(className);
  const button = $(filters ? 'toggle-filters' : 'toggle-details');
  button.textContent = t(filters ? (collapsed ? 'showFilters' : 'hideFilters') :
    (collapsed ? 'showDetails' : 'hideDetails'));
  button.setAttribute('aria-expanded', String(!collapsed));
  // ResizeObserver will recalculate the canvas backing store exactly once.
}
function wireUI() {
  $('language-select').addEventListener('change', e => {
    if (!SUPPORTED_LANGUAGES.includes(e.target.value)) return;
    state.language = e.target.value; searchCache = null; applyLanguageText();
    if (tree && renderer) {
      populateClasses(); updateHeader();
      $('scene-count').textContent = t('nodeCount',{count:currentNodes.length.toLocaleString(state.language)});
      $('connection-count').textContent = t('edgeCount',{count:renderer.edges.length.toLocaleString(state.language)});
      $('status-badge').textContent = state.mode === 'passive' && state.ascendancy === 'Oracle' && state.showOracle
        ? t('oracleStatus',{status:t(oracleUnlocked()?'oracleReady':'oracleLocked')}) : t('sceneDefault');
      renderer.update({localizeName:localName});
      showDetail(state.selectedId ? activeTree().nodes.get(state.selectedId) : null);
      renderAllocatedList(); refreshSearch(); updateDataSummary();
      renderOracleDifference(); renderPobOverview(); renderLive();
    }
    persist();
  });
  for (const tab of document.querySelectorAll('.tree-tab')) tab.addEventListener('click', () => { void selectMode(tab.dataset.mode); });
  $('class-select').addEventListener('change', e => { state.className = e.target.value; state.selectedId = null; populateAscendancies(); scene(); });
  $('ascendancy-select').addEventListener('change', e => { state.ascendancy = e.target.value; state.selectedId = null; scene(); });
  $('oracle-toggle').addEventListener('change', e => { state.showOracle = e.target.checked; scene(); });
  $('oracle-compare').addEventListener('change', e => {
    renderer?.update({oracleComparison:e.target.checked});
    renderOracleDifference();
  });
  $('search-input').addEventListener('input', e => {
    state.search = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => refreshSearch(), 85);
  });
  $('search-input').addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); clearTimeout(searchTimer); refreshSearch();
      moveSearch(e.key === 'ArrowDown' ? 1 : -1);
    } else if (e.key === 'Enter') {
      e.preventDefault(); clearTimeout(searchTimer); refreshSearch();
      if (searchResults.length) moveSearch(1);
    } else if (e.key === 'Escape') {
      e.preventDefault(); clearSearch();
    }
  });
  $('search-clear').addEventListener('click', clearSearch);
  $('search-nav-clear').addEventListener('click', clearSearch);
  $('search-prev').addEventListener('click', () => moveSearch(-1));
  $('search-next').addEventListener('click', () => moveSearch(1));
  $('allocate-button').addEventListener('click', toggleAllocation);
  $('point-budget').addEventListener('change', e => {
    const value = e.target.value.trim();
    if (value === '') delete state.budgets[state.mode];
    else if (/^\d+$/.test(value)) {
      const amount = Number(value);
      if (!Number.isSafeInteger(amount) || amount > 999) { refreshBudgetAudit(); return; }
      state.budgets[state.mode] = amount;
    } else { refreshBudgetAudit(); return; }
    persist(); refreshBudgetAudit();
  });
  $('attribute-select').addEventListener('change', e => {
    const id = state.selectedId, node = activeTree()?.nodes.get(id);
    if (state.mode !== 'passive' || !node || !isAnyAttributeNode(node) || !allocatedSet().has(id)) return;
    const choice = e.target.value;
    if (choice && !ATTRIBUTES.includes(choice)) return;
    state.attributeChoices[state.className] ||= {};
    if (choice) state.attributeChoices[state.className][id] = choice;
    else delete state.attributeChoices[state.className][id];
    searchCache = null; persist(); showDetail(node); renderAllocatedList(); queueLive();
  });
  $('zoom-in').addEventListener('click', () => renderer.zoomBy(1.5));
  $('zoom-out').addEventListener('click', () => renderer.zoomBy(1 / 1.5));
  $('fit-all').addEventListener('click', () => renderer.fitAll());
  $('focus-start').addEventListener('click', focusStart);
  $('share-plan').addEventListener('click', sharePlan);
  $('pob-import').addEventListener('click', () => { void importPobFromInput(); });
  $('pob-live-toggle').addEventListener('click',()=>{if(liveResult.status==='error'){startLive();return;}liveEnabled=!liveEnabled;if(liveEnabled)startLive();else live.stop();renderLive();});
  $('pob-live-expand').addEventListener('change',renderLive);
  $('pob-view-toggle').addEventListener('click', () => setPobBuildView(!pobBuildView));
  $('pob-back-tree').addEventListener('click', () => setPobBuildView(false));
  $('pob-profile-gear-select').addEventListener('change', e => {
    if (!importedPob) return;
    pobProfileItemSet = e.target.value;
    renderPobCurrentProfile();
  });
  $('pob-profile-skills-select').addEventListener('change', e => {
    if (!importedPob) return;
    pobProfileSkillSet = e.target.value;
    renderPobCurrentProfile();
  });
  $('pob-weapon-view').addEventListener('change', e => {
    const mode = e.target.value;
    if (!['all','1','2'].includes(mode)) return;
    pobWeaponView = mode;
    updateWeaponSetControls();
    renderer?.update({ allocated:displayedAllocatedSet(), previewPath:new Set() });
    if (state.selectedId) showDetail(activeTree().nodes.get(state.selectedId));
  });
  $('pob-spec-select').addEventListener('change', e => {
    try {
      if (!applyImportedPobSelection(Number(e.target.value))) e.target.value = String(importedPob.selectedIndex);
      else {
        const saved = JSON.parse(sessionStorage.getItem(POB_SOURCE_KEY) || 'null');
        if (saved) {
          saved.selectedIndex = importedPob.selectedIndex;
          saved.appliedScopes = importedPob.appliedScopes;
          sessionStorage.setItem(POB_SOURCE_KEY, JSON.stringify(saved));
        }
      }
    } catch (error) { $('pob-warning').textContent = error.message; e.target.value = String(importedPob.selectedIndex); }
  });
  $('pob-copy-source').addEventListener('click', () => {
    if (!importedPob) return;
    const code = importedPob.source;
    if (navigator.clipboard && window.isSecureContext)
      navigator.clipboard.writeText(code).then(() => toast(t('pobOriginalCopied')), () => showCopyFallback(code));
    else showCopyFallback(code);
  });
  $('pob-delete').addEventListener('click', () => {
    if (!importedPob || !confirm(t('pobDeleteConfirm'))) return;
    discardImportedPobSource();
  });
  $('pob-reset').addEventListener('click', resetImportedBuild);
  $('pob-profile-reset').addEventListener('click', resetImportedBuild);
  $('pob-import-reset').addEventListener('click', resetImportedBuild);
  $('quick-search').addEventListener('click', focusSearch);
  $('toggle-filters').addEventListener('click', () => toggleDesktopPanel('filters'));
  $('toggle-details').addEventListener('click', () => toggleDesktopPanel('details'));
  $('clear-plan').addEventListener('click', () => { if (confirm(t('clearPrompt'))) { saveAllocated(new Set()); renderer.update({ allocated: new Set() }); showDetail(state.selectedId ? activeTree().nodes.get(state.selectedId) : null); toast(t('cleared')); } });
  $('sidebar-toggle').addEventListener('click', () => openOverlay('sidebar'));
  $('sidebar-close').addEventListener('click', closeOverlay);
  $('details-close').addEventListener('click', () => { closeKeywordNote(); closeOverlay(); });
  $('keyword-note-close').addEventListener('click', () => closeKeywordNote(true));
  $('scrim').addEventListener('click', closeOverlay);
  $('mobile-settings').addEventListener('click', () => openOverlay('sidebar'));
  $('mobile-search').addEventListener('click', focusSearch);
  $('mobile-details').addEventListener('click', () => openOverlay('details'));
  document.addEventListener('keydown', e => {
    const typing = e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      e.target instanceof HTMLSelectElement || e.target.isContentEditable;
    const shortcut = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
    if (shortcut || (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey)) {
      e.preventDefault();
      focusSearch();
      return;
    }
    if (e.key === 'Escape') {
      if (!$('keyword-note').hidden) closeKeywordNote(true);
      else closeOverlay();
    }
    if (typing || e.altKey || e.ctrlKey || e.metaKey || !renderer) return;
    if (e.key === '+' || e.key === '=') renderer.zoomBy(1.3);
    else if (e.key === '-') renderer.zoomBy(1 / 1.3);
    else if (e.key.toLowerCase() === 'f') renderer.fitAll();
  });
  window.matchMedia('(max-width:850px)').addEventListener('change', e => {
    if (!e.matches && !$('scrim').hidden) closeOverlay();
  });
}
async function loadTree() {
  $('loading-overlay').hidden = false; $('error-overlay').hidden = true;
  const localePromise = loadTranslations();
  // Start independent tree downloads without blocking the first character-tree paint.
  const extraPromise = loadExtraTrees();
  extraPromise.catch(error => console.warn('Optional Atlas/Genesis data unavailable:', error));
  try {
    tree = buildTree(await fetchJSON(DATA_FILES.passive + (APP_REVISION ? '?v=' + encodeURIComponent(APP_REVISION) : '')));
    oracleDiff = oracleDifference(tree);
    if (tree.nodes.size < 4000 || tree.ascendancies.length < 20 || tree.classes.length < 8)
      throw new Error('트리 데이터가 불완전합니다.');
    await resetPobOnEntry();
    if (isExtraMode()) await extraPromise;
    if (!renderer) renderer = new TreeRenderer($('tree-canvas'), { onSelect: onNodeSelected });
    populateClasses(); scene(); updateDataSummary();
    $('loading-overlay').hidden = true;
    // Translation loading is optional; render using the source data immediately.
    await localePromise;
  } catch (err) {
    $('loading-overlay').hidden = true; $('error-overlay').hidden = false;
    $('error-message').textContent = `${err.message}. ${t('loadFailedSuffix')}`;
    console.error('Failed to load passive tree:', err);
  }
}
$('retry-button').addEventListener('click', loadTree);
// Back/forward cache can restore a whole document without running startup again.
window.addEventListener('pagehide',()=>live.stop());
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
loadSaved(); applyLanguageText(); wireUI(); loadTree();
