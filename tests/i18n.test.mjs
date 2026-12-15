import test from 'node:test';
import assert from 'node:assert/strict';
import { tr, passiveName, passiveStat, SUPPORTED_LANGUAGES } from '../assets/i18n.js';

test('language options have localized labels and English remains available', () => {
  assert.deepEqual(SUPPORTED_LANGUAGES, ['ko', 'en']);
  assert.equal(tr('language', 'ko'), '언어');
  assert.equal(tr('language', 'en'), 'Language');
  assert.equal(tr('nodeCount', 'en', { count: 11 }), '11 nodes');
  assert.equal(tr('nodeCount', 'ko', { count: 11 }), '11개 노드');
});
test('localization keeps IDs and game stat values unmodified', () => {
  const catalog = { names: { 'Oracle': '오라클' } };
  assert.equal(passiveName('Oracle', 'ko', catalog), '오라클');
  assert.equal(passiveName('Oracle', 'en', catalog), 'Oracle');
  assert.equal(passiveName('Unknown node', 'ko', catalog), 'Unknown node');
  assert.equal(passiveStat('12% increased Fire Damage', 'ko'), '화염 피해 12% 증가');
  assert.equal(passiveStat('12% increased Fire Damage', 'en'), '12% increased Fire Damage');
  assert.equal(passiveStat('Unknown game-specific modifier', 'ko'), 'Unknown game-specific modifier');
});


test('provisional Korean names never override source-backed names or English mode', () => {
  const catalog={names:{'New node':'공식 명칭'},fallbackNames:{'New node':'임시 명칭','Unknown node':'한국어 임시 명칭'}};
  assert.equal(passiveName('New node','ko',catalog),'공식 명칭');
  assert.equal(passiveName('Unknown node','ko',catalog),'한국어 임시 명칭');
  assert.equal(passiveName('Unknown node','en',catalog),'Unknown node');
});


test('provisional exact effects preserve numbers and English mode',()=>{
  const catalog={fallbackStats:{'50% chance to Pierce an Enemy':'50% 확률로 적 관통'},stats:{'50% chance to Pierce an Enemy':'적 관통 확률 50%'}};
  assert.equal(passiveStat('50% chance to Pierce an Enemy','ko',catalog),'적 관통 확률 50%');
  assert.equal(passiveStat('50% chance to [Pierce] an Enemy','ko',{fallbackStats:catalog.fallbackStats}),'50% 확률로 적 관통');
  assert.equal(passiveStat('50% chance to Pierce an Enemy','en',catalog),'50% chance to Pierce an Enemy');
  assert.equal(passiveName('SIX','ko',{names:{SIX:'SIX'},fallbackNames:{SIX:'식스'}}),'식스');
});
