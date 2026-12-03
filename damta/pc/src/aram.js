// 칼바람(아수라장): 카드 고르기와 예비 픽 교체.
// 12-03 실제 클라이언트에서 확인한 것(사용자 설정 게임, 큐 3270 KIWI):
//  - 카드 목록: GET /lol-lobby-team-builder/champ-select/v1/subset-champion-list → 챔피언 id 배열(예: [78,131]).
//    카드 단계(BAN_PICK 15초)에 생기고, 같은 주소로 웹소켓 Create/Delete 알림도 옴.
//  - 카드 고르기: PATCH /lol-champ-select/v1/session/actions/{내 픽 id} {championId, completed:true} 한 번(204)으로 확정.
//    확정되면 FINALIZATION, 안 고른 카드는 예비 픽(benchChampions)으로.
//  - 예비 픽 교체: POST /lol-champ-select/v1/session/bench/swap/{championId}(204) → 내 챔피언과 맞바꿈.
'use strict';

const CARDS_URI = '/lol-lobby-team-builder/champ-select/v1/subset-champion-list';

// 지금 진행 중인 내 픽 순서(카드 단계), 없으면 null
function myCardAction(session) {
  if (!session) return null;
  return (session.actions || []).flat().find((a) => a.actorCellId === session.localPlayerCellId && a.type === 'pick' && a.isInProgress && !a.completed) || null;
}

// 카드 목록(챔피언 id). 실제는 숫자 배열이지만 객체 배열이 와도 읽어요.
async function getCards(lcu) {
  const r = await lcu.get(CARDS_URI);
  const ids = r.ok && Array.isArray(r.data) ? r.data.map((c) => (typeof c === 'number' ? c : c && (c.championId || c.id))).filter((x) => x > 0) : [];
  return { ok: r.ok, status: r.status, ids };
}

// 카드 하나를 골라 바로 확정. 결과: { ok, reason }
async function pickCard(lcu, session, championId) {
  const a = myCardAction(session);
  if (!a) return { ok: false, reason: '카드를 고를 차례가 아님' };
  const r = await lcu.patch(`/lol-champ-select/v1/session/actions/${a.id}`, { championId, completed: true });
  return r.ok ? { ok: true } : { ok: false, reason: `HTTP ${r.status}` };
}

// 예비 픽의 챔피언과 내 챔피언 맞바꾸기. 결과: { ok, reason }
async function swapBench(lcu, session, championId) {
  const bench = ((session && session.benchChampions) || []).map((b) => b.championId);
  if (!bench.includes(championId)) return { ok: false, reason: '예비 픽에 없는 챔피언' };
  const r = await lcu.post(`/lol-champ-select/v1/session/bench/swap/${championId}`);
  return r.ok ? { ok: true } : { ok: false, reason: `HTTP ${r.status}` };
}

module.exports = { CARDS_URI, myCardAction, getCards, pickCard, swapBench };
