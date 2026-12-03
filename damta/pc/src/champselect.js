// 챔피언 선택 판단(순수 함수). LCU 세션 JSON을 받아 무엇을 할지만 돌려줘요.
'use strict';

const POSITIONS = {
  top: 'TOP', jungle: 'JUNGLE', middle: 'MID', mid: 'MID',
  bottom: 'ADC', adc: 'ADC', utility: 'SUPPORT', support: 'SUPPORT',
};
const POSITION_LABEL = { TOP: '탑', JUNGLE: '정글', MID: '미드', ADC: '원딜', SUPPORT: '서폿', DEFAULT: '기본' };

const norm = (s) => String(s || '').toLowerCase().replace(/[\s'.&_-]/g, '');

// LCU의 champion-summary.json(id, name, alias)으로 이름 → id 표를 만들어요.
// 한글 이름(아리), 영문 이름(Ahri), 숫자 id 모두 받아요.
function buildChampionIndex(summary) {
  const byKey = new Map();
  const nameById = new Map();
  for (const c of summary || []) {
    if (!c || !(c.id > 0)) continue;
    nameById.set(c.id, c.name || c.alias || String(c.id));
    for (const k of [c.name, c.alias, String(c.id)]) if (k) byKey.set(norm(k), c.id);
  }
  return { byKey, nameById };
}

function resolveList(list, index) {
  const ids = [];
  const unknown = [];
  for (const entry of list || []) {
    const id = typeof entry === 'number' ? entry : index.byKey.get(norm(entry));
    if (id) { if (!ids.includes(id)) ids.push(id); } else unknown.push(entry);
  }
  return { ids, unknown };
}

function myPosition(session) {
  const me = (session.myTeam || []).find((p) => p.cellId === session.localPlayerCellId);
  return POSITIONS[norm(me && me.assignedPosition)] || 'DEFAULT';
}

function candidates(table, pos, index) {
  if (!table) return [];
  const own = resolveList(table[pos], index).ids;
  const def = resolveList(table.DEFAULT, index).ids;
  return [...own, ...def.filter((id) => !own.includes(id))];
}

// 이미 픽·밴되어 고를 수 없는 챔피언
function takenChampions(session) {
  const taken = new Set();
  const me = session.localPlayerCellId;
  for (const group of session.actions || []) {
    for (const a of group) if (a.completed && a.championId > 0) taken.add(a.championId);
  }
  for (const p of [...(session.myTeam || []), ...(session.theirTeam || [])]) {
    if (p.cellId !== me && p.championId > 0) taken.add(p.championId);
  }
  const bans = session.bans || {};
  for (const id of [...(bans.myTeamBans || []), ...(bans.theirTeamBans || [])]) if (id > 0) taken.add(id);
  return taken;
}

function allyIntents(session) {
  const s = new Set();
  for (const p of session.myTeam || []) {
    if (p.cellId === session.localPlayerCellId) continue;
    if (p.championPickIntent > 0) s.add(p.championPickIntent);
    if (p.championId > 0) s.add(p.championId);
  }
  return s;
}

function myActions(session) {
  return (session.actions || []).flat().filter((a) => a.actorCellId === session.localPlayerCellId);
}

/**
 * @param session  GET /lol-champ-select/v1/session
 * @param cfg      설정(pick/ban 표, autoPick, autoLock, autoBan)
 * @param index    buildChampionIndex 결과
 * @param opts     { pickable:Set|null, bannable:Set|null, failed:Set, hovered:Set }
 * @returns { kind:'pick'|'ban'|'hover', actionId, championId, complete } | null
 */
function decide(session, cfg, index, opts = {}) {
  if (!session || !Array.isArray(session.actions)) return null;
  const failed = opts.failed || new Set();
  const taken = takenChampions(session);
  const pos = myPosition(session);
  const pickList = candidates(cfg.pick, pos, index);
  const usable = (id, allowed) => !taken.has(id) && !failed.has(id) && (!allowed || allowed.has(id));
  const firstPick = pickList.find((id) => usable(id, opts.pickable));

  const mine = myActions(session);
  const current = mine.find((a) => a.isInProgress && !a.completed);
  const phase = session.timer && session.timer.phase;

  if (current && current.type === 'ban' && cfg.autoBan) {
    const intents = allyIntents(session);
    const banList = candidates(cfg.ban, pos, index);
    const target = banList.find((id) => usable(id, opts.bannable) && !intents.has(id) && id !== firstPick);
    if (!target) return null;
    return { kind: 'ban', actionId: current.id, championId: target, complete: true, position: pos };
  }

  if (current && current.type === 'pick' && cfg.autoPick) {
    if (!firstPick) return null;
    return { kind: 'pick', actionId: current.id, championId: firstPick, complete: !!cfg.autoLock, position: pos };
  }

  // 내 차례 전: 픽 예정 챔피언을 미리 표시(아군에게 보이는 '선택 예정')
  if (cfg.autoPick && cfg.hoverEarly !== false && (phase === 'PLANNING' || phase === 'BAN_PICK')) {
    const pending = mine.find((a) => a.type === 'pick' && !a.completed && !a.isInProgress);
    const hovered = opts.hovered || new Set();
    if (pending && firstPick && pending.championId !== firstPick && !hovered.has(pending.id + ':' + firstPick)) {
      return { kind: 'hover', actionId: pending.id, championId: firstPick, complete: false, position: pos };
    }
  }
  return null;
}

module.exports = {
  decide, buildChampionIndex, resolveList, myPosition, takenChampions, POSITION_LABEL,
};
