// 담타 PC 프로그램: 롤 클라이언트에 붙어서 매칭 자동 수락, 챔피언 자동 밴·픽, 소환사 주문 설정.
'use strict';
const { Lcu, findCredentials } = require('./lcu');
const { loadConfig } = require('./config');
const { decide, buildChampionIndex, resolveList, POSITION_LABEL } = require('./champselect');
const { buildSpellIndex, spellsFor, unknownSpellNames } = require('./spells');
const { Recorder } = require('./recorder');

const VERSION = '0.2.0';
const TICK_MS = 500;
const RECONNECT_MS = 3000;

const time = () => new Date().toTimeString().slice(0, 8);
const log = (msg) => console.log(`[${time()}] ${msg}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PHASE_LABEL = {
  None: '대기', Lobby: '로비', Matchmaking: '매칭 중', ReadyCheck: '매칭 성사',
  ChampSelect: '챔피언 선택', GameStart: '게임 시작', InProgress: '게임 중',
  WaitingForStats: '결과 대기', PreEndOfGame: '게임 종료', EndOfGame: '게임 종료',
  Reconnect: '재접속 필요',
};

async function main() {
  process.title = `담타 ${VERSION}`;
  log(`담타 ${VERSION}`);
  const { cfg, file, created, error, dir } = loadConfig();
  const recorder = cfg.record ? new Recorder(dir) : null;
  log(`설정 파일: ${file}${created ? ' (새로 생성)' : ''}`);
  if (error) log(`설정 파일 오류 → 기본값 사용: ${error}`);
  log(`자동 수락 ${cfg.autoAccept ? 'ON' : 'OFF'} · 자동 밴 ${cfg.autoBan ? 'ON' : 'OFF'} · 자동 픽 ${cfg.autoPick ? 'ON' : 'OFF'} · 픽 확정 ${cfg.autoLock ? 'ON' : 'OFF'} · 주문 ${cfg.autoSpells ? 'ON' : 'OFF'}`);
  if (recorder) log(`기록 모드 ON: ${recorder.dir}`);

  let lcu = null;
  let index = null;
  let spellIndex = null;
  let lastPhase = null;
  let waitingLogged = false;
  let st = freshSelectState();

  for (;;) {
    if (!lcu) {
      const cred = await findCredentials();
      if (!cred) {
        if (!waitingLogged) { log('롤 클라이언트 대기 중…'); waitingLogged = true; }
        await sleep(RECONNECT_MS);
        continue;
      }
      lcu = new Lcu(cred);
      try {
        const s = await lcu.get('/lol-game-data/assets/v1/champion-summary.json');
        if (!s.ok) throw new Error('HTTP ' + s.status);
        index = buildChampionIndex(s.data);
        const sp = await lcu.get('/lol-game-data/assets/v1/summoner-spells.json');
        spellIndex = buildSpellIndex(sp.ok ? sp.data : []);
        log(`롤 클라이언트 연결 (포트 ${cred.port}, 챔피언 ${index.nameById.size}명)`);
        waitingLogged = false;
        reportUnknownNames(cfg, index);
        const badSpells = unknownSpellNames(cfg, spellIndex);
        if (badSpells.length) log(`설정에서 찾을 수 없는 주문: ${badSpells.join(', ')}`);
      } catch (e) {
        // 클라이언트가 막 켜지는 중이면 잠시 뒤 다시
        lcu = null;
        await sleep(RECONNECT_MS);
        continue;
      }
    }

    try {
      const ph = await lcu.get('/lol-gameflow/v1/gameflow-phase');
      const phase = ph.ok ? ph.data : null;
      if (phase !== lastPhase) {
        if (phase) log(`상태: ${PHASE_LABEL[phase] || phase}`);
        if (recorder && phase) recorder.write('phase', phase);
        if (phase === 'ChampSelect') await describeQueue(lcu, recorder);
        if (phase !== 'ChampSelect') st = freshSelectState();
        lastPhase = phase;
      }
      if (phase === 'ReadyCheck' && cfg.autoAccept) await handleReadyCheck(lcu, cfg, st);
      if (phase === 'ChampSelect') await handleChampSelect(lcu, cfg, index, spellIndex, st, recorder);
    } catch (e) {
      log('롤 클라이언트 연결 끊김');
      lcu = null;
      lastPhase = null;
      st = freshSelectState();
      continue;
    }
    await sleep(TICK_MS);
  }
}

function freshSelectState() {
  return { failed: new Set(), hovered: new Set(), done: new Set(), acceptAt: 0, pickable: null, bannable: null, listsAt: 0, spellsFor: 0, myChamp: 0 };
}

function reportUnknownNames(cfg, index) {
  const unknown = new Set();
  for (const table of [cfg.pick, cfg.ban]) {
    for (const list of Object.values(table || {})) for (const n of resolveList(list, index).unknown) unknown.add(n);
  }
  if (unknown.size) log(`설정에서 찾을 수 없는 챔피언: ${[...unknown].join(', ')}`);
}

async function handleReadyCheck(lcu, cfg, st) {
  const rc = await lcu.get('/lol-matchmaking/v1/ready-check');
  if (!rc.ok || !rc.data || rc.data.state !== 'InProgress' || rc.data.playerResponse !== 'None') {
    st.acceptAt = 0;
    return;
  }
  const now = Date.now();
  if (!st.acceptAt) st.acceptAt = now + Math.max(0, Number(cfg.acceptDelaySec) || 0) * 1000;
  if (now < st.acceptAt) return;
  const r = await lcu.post('/lol-matchmaking/v1/ready-check/accept');
  log(r.ok ? '매칭 수락' : `매칭 수락 실패 (HTTP ${r.status})`);
  st.acceptAt = 0;
}

async function describeQueue(lcu, recorder) {
  try {
    const g = await lcu.get('/lol-gameflow/v1/session');
    const q = g.ok && g.data && g.data.gameData && g.data.gameData.queue;
    if (q) log(`큐: ${q.description || q.name || ''} (${q.id}${q.gameMode ? ', ' + q.gameMode : ''})`);
    if (recorder && g.ok) {
      recorder.write('gameflow-session', g.data);
      await recorder.saveHelpOnce(lcu);
    }
  } catch (_) { /* 없으면 생략 */ }
}

async function applySpells(lcu, cfg, index, spellIndex, st, session) {
  const me = (session.myTeam || []).find((p) => p.cellId === session.localPlayerCellId);
  const champ = me && me.championId;
  if (!(champ > 0)) return;
  if (champ !== st.myChamp) {
    st.myChamp = champ;
    log(`내 챔피언: ${index.nameById.get(champ) || champ}`);
  }
  // 챔피언마다 한 번만 적용(직접 바꾼 주문을 덮어쓰지 않게)
  if (!cfg.autoSpells || !spellIndex || st.spellsFor === champ) return;
  st.spellsFor = champ;
  const want = spellsFor(champ, cfg, index, spellIndex);
  if (!want || (me.spell1Id === want.spell1Id && me.spell2Id === want.spell2Id)) return;
  const r = await lcu.patch('/lol-champ-select/v1/session/my-selection', want);
  const names = `${spellIndex.nameById.get(want.spell1Id) || want.spell1Id} + ${spellIndex.nameById.get(want.spell2Id) || want.spell2Id}`;
  log(r.ok ? `주문: ${names}` : `주문 설정 실패: ${names} (HTTP ${r.status})`);
}

async function handleChampSelect(lcu, cfg, index, spellIndex, st, recorder) {
  const s = await lcu.get('/lol-champ-select/v1/session');
  if (!s.ok) return;
  if (recorder) recorder.write('champ-select-session', s.data);
  await applySpells(lcu, cfg, index, spellIndex, st, s.data);
  // 보유·사용 가능 챔피언 목록은 2초마다만 갱신
  if (Date.now() - st.listsAt > 2000) {
    st.listsAt = Date.now();
    const [p, b] = await Promise.all([
      lcu.get('/lol-champ-select/v1/pickable-champion-ids'),
      lcu.get('/lol-champ-select/v1/bannable-champion-ids'),
    ]);
    st.pickable = p.ok && Array.isArray(p.data) ? new Set(p.data) : null;
    st.bannable = b.ok && Array.isArray(b.data) ? new Set(b.data) : null;
  }
  const d = decide(s.data, cfg, index, { pickable: st.pickable, bannable: st.bannable, failed: st.failed, hovered: st.hovered });
  if (!d) return;
  const key = d.kind + ':' + d.actionId + ':' + d.championId;
  if (st.done.has(key)) return;
  const name = index.nameById.get(d.championId) || d.championId;
  const pos = POSITION_LABEL[d.position] || d.position;
  const path = `/lol-champ-select/v1/session/actions/${d.actionId}`;

  if (d.kind === 'hover') {
    st.hovered.add(d.actionId + ':' + d.championId);
    const r = await lcu.patch(path, { championId: d.championId });
    if (r.ok) log(`선택 예정: ${name} (${pos})`);
    return;
  }

  const r = await lcu.patch(path, { championId: d.championId });
  if (!r.ok) {
    st.failed.add(d.championId);
    log(`${d.kind === 'ban' ? '밴' : '픽'} 실패: ${name} (HTTP ${r.status}) → 다음 후보`);
    return;
  }
  if (!d.complete) {
    st.done.add(key);
    log(`픽 선택(확정 안 함): ${name} (${pos})`);
    return;
  }
  const c = await lcu.post(path + '/complete');
  if (c.ok) {
    st.done.add(key);
    log(`${d.kind === 'ban' ? '밴' : '픽 확정'}: ${name}${d.kind === 'pick' ? ` (${pos})` : ''}`);
  } else {
    st.failed.add(d.championId);
    log(`${d.kind === 'ban' ? '밴' : '픽'} 확정 실패: ${name} (HTTP ${c.status}) → 다음 후보`);
  }
}

main().catch((e) => {
  log('오류: ' + (e && e.stack || e));
  // 창이 바로 닫히지 않게 잠시 대기
  setTimeout(() => process.exit(1), 15000);
});
