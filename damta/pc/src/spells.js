// 소환사 주문 자동 설정. 챔피언이 정해지거나 바뀔 때(카드 선택·예비 픽 교체) 한 번씩 적용해요.
'use strict';

const norm = (s) => String(s || '').toLowerCase().replace(/[\s'._-]/g, '');

// LCU의 summoner-spells.json(id, name)으로 이름 → id. 한글 이름이 없을 때를 위한 기본 표도 둬요.
const FALLBACK = {
  점멸: 4, flash: 4, 유체화: 6, ghost: 6, 회복: 7, heal: 7, 방어막: 21, barrier: 21,
  탈진: 3, exhaust: 3, 점화: 14, ignite: 14, 정화: 1, cleanse: 1, 총명: 13, clarity: 13,
  표식: 32, mark: 32, snowball: 32, 눈덩이: 32,
};

function buildSpellIndex(list) {
  const byKey = new Map(Object.entries(FALLBACK).map(([k, v]) => [norm(k), v]));
  const nameById = new Map();
  for (const s of list || []) {
    if (!s || !(s.id > 0)) continue;
    if (s.name) { byKey.set(norm(s.name), s.id); if (!nameById.has(s.id)) nameById.set(s.id, s.name); }
  }
  for (const [k, v] of Object.entries(FALLBACK)) if (!nameById.has(v) && /[가-힣]/.test(k)) nameById.set(v, k);
  return { byKey, nameById };
}

function resolveSpell(entry, index) {
  if (typeof entry === 'number') return entry;
  return index.byKey.get(norm(entry)) || null;
}

/**
 * 설정 형식: "spells": { "DEFAULT": ["점멸", "표식"], "아리": ["점멸", "점화"] }
 * 앞이 D, 뒤가 F. 챔피언 이름 칸이 있으면 그걸, 없으면 DEFAULT.
 * @returns { spell1Id, spell2Id } | null
 */
function spellsFor(championId, cfg, champIndex, spellIndex) {
  const table = cfg.spells;
  if (!table || !(championId > 0)) return null;
  let pair = null;
  for (const [key, val] of Object.entries(table)) {
    if (key === 'DEFAULT') continue;
    const id = /^\d+$/.test(key) ? Number(key) : champIndex.byKey.get(norm(key));
    if (id === championId) { pair = val; break; }
  }
  if (!pair) pair = table.DEFAULT;
  if (!Array.isArray(pair) || pair.length < 2) return null;
  const a = resolveSpell(pair[0], spellIndex);
  const b = resolveSpell(pair[1], spellIndex);
  if (!a || !b || a === b) return null;
  return { spell1Id: a, spell2Id: b };
}

function unknownSpellNames(cfg, spellIndex) {
  const out = [];
  for (const pair of Object.values(cfg.spells || {})) {
    for (const n of Array.isArray(pair) ? pair : []) if (!resolveSpell(n, spellIndex)) out.push(n);
  }
  return out;
}

module.exports = { buildSpellIndex, spellsFor, unknownSpellNames };
