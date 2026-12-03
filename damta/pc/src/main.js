// 담타 PC 프로그램: 롤 클라이언트에 붙어서 매칭 자동 수락, 챔피언 자동 밴·픽, 소환사 주문 설정.
// 롤 클라이언트 웹소켓으로 상태 변화를 받아서 그때만 움직여요(계속 묻지 않음).
'use strict';
const { Lcu, findCredentials } = require('./lcu');
const { LcuEvents } = require('./events');
const { loadConfig } = require('./config');
const { decide, buildChampionIndex, resolveList, POSITION_LABEL } = require('./champselect');
const { buildSpellIndex, spellsFor, unknownSpellNames } = require('./spells');
const { Recorder } = require('./recorder');
const { getCards, pickCard, swapBench, myCardAction } = require('./aram');

const VERSION = '0.3.3';
const RECONNECT_MS = 3000;
const SPELL_DELAY_MS = Number(process.env.DAMTA_SPELL_DELAY_MS || 800); // 챔피언 확정 직후 기다리는 시간
const SPELL_CHECK_MS = Number(process.env.DAMTA_SPELL_CHECK_MS || 1500); // 적용 확인까지 기다리는 시간

const URI = {
  phase: '/lol-gameflow/v1/gameflow-phase',
  readyCheck: '/lol-matchmaking/v1/ready-check',
  session: '/lol-champ-select/v1/session',
};

const time = () => new Date().toTimeString().slice(0, 8);
const log = (msg) => console.log(`[${time()}] ${msg}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PHASE_LABEL = {
  None: '대기', Lobby: '로비', Matchmaking: '매칭 중', ReadyCheck: '매칭 성사',
  ChampSelect: '챔피언 선택', GameStart: '게임 시작', InProgress: '게임 중',
  WaitingForStats: '결과 대기', PreEndOfGame: '게임 종료', EndOfGame: '게임 종료',
  Reconnect: '재접속 필요',
};

class Damta {
  constructor(cfg, recorder) {
    this.cfg = cfg;
    this.recorder = recorder;
    this.lcu = null;
    this.events = null;
    this.index = null;
    this.spellIndex = null;
    this.phase = null;
    this.st = freshSelectState();
    this.acceptTimer = null;
    // 챔피언 선택 처리는 한 번에 하나씩, 처리 중에 새 상태가 오면 끝난 뒤 최신 상태로 다시
    this.latestSession = null;
    this.busy = false;
    this.dirty = false;
  }

  async run() {
    let waitingLogged = false;
    for (;;) {
      const cred = await findCredentials();
      if (!cred) {
        if (!waitingLogged) { log('롤 클라이언트 대기 중…'); waitingLogged = true; }
        await sleep(RECONNECT_MS);
        continue;
      }
      const conn = await this.connect(cred);
      if (!conn) { await sleep(RECONNECT_MS); continue; } // 클라이언트가 막 켜지는 중
      waitingLogged = false;
      await conn.closed; // 연결이 끊길 때까지 대기(이벤트로만 동작)
      log('롤 클라이언트 연결 끊김');
      this.reset();
      await sleep(1000);
    }
  }

  // 연결에 성공하면 { closed: 끊길 때 끝나는 Promise }를, 실패하면 null을 돌려줘요.
  // (async 함수가 Promise를 그대로 돌려주면 그 Promise를 기다려 버려서 객체로 감쌈)
  async connect(cred) {
    const lcu = new Lcu(cred);
    let onClosed;
    const closed = new Promise((r) => { onClosed = r; });
    try {
      const s = await lcu.get('/lol-game-data/assets/v1/champion-summary.json');
      if (!s.ok) throw new Error('HTTP ' + s.status);
      this.index = buildChampionIndex(s.data);
      const sp = await lcu.get('/lol-game-data/assets/v1/summoner-spells.json');
      this.spellIndex = buildSpellIndex(sp.ok ? sp.data : []);
      this.lcu = lcu;
      this.events = new LcuEvents(cred, Object.values(URI), (uri, type, data) => this.onEvent(uri, type, data), onClosed);
      await this.events.ready;
    } catch (e) {
      if (this.events) this.events.close();
      this.reset();
      return null;
    }
    log(`롤 클라이언트 연결 (포트 ${cred.port}, 챔피언 ${this.index.nameById.size}명, 실시간 알림)`);
    reportUnknownNames(this.cfg, this.index, this.spellIndex);
    // 연결 시점의 현재 상태는 한 번 직접 읽어요(그 뒤로는 바뀔 때만 알림이 옴)
    try {
      const ph = await lcu.get(URI.phase);
      if (ph.ok) await this.onPhase(ph.data);
      if (this.phase === 'ReadyCheck') {
        const rc = await lcu.get(URI.readyCheck);
        if (rc.ok) this.onReadyCheck(rc.data);
      }
      if (this.phase === 'ChampSelect') {
        const ss = await lcu.get(URI.session);
        if (ss.ok) this.onSession(ss.data);
      }
    } catch (_) { /* 끊기면 close에서 처리 */ }
    return { closed };
  }

  reset() {
    if (this.events) this.events.close();
    this.events = null;
    this.lcu = null;
    this.phase = null;
    this.st = freshSelectState();
    this.latestSession = null;
    clearTimeout(this.acceptTimer);
    this.acceptTimer = null;
  }

  onEvent(uri, type, data) {
    if (uri === URI.phase) this.onPhase(data).catch(() => {});
    else if (uri === URI.readyCheck) this.onReadyCheck(type === 'Delete' ? null : data);
    else if (uri === URI.session) this.onSession(type === 'Delete' ? null : data);
  }

  async onPhase(phase) {
    if (phase === this.phase) return;
    this.phase = phase;
    if (phase) log(`상태: ${PHASE_LABEL[phase] || phase}`);
    if (this.recorder && phase) this.recorder.write('phase', phase);
    if (phase !== 'ChampSelect') { this.st = freshSelectState(); this.latestSession = null; }
    if (phase !== 'ReadyCheck') { clearTimeout(this.acceptTimer); this.acceptTimer = null; }
    if (phase === 'ChampSelect') await this.describeQueue();
  }

  onReadyCheck(rc) {
    if (!this.cfg.autoAccept) return;
    if (!rc || rc.state !== 'InProgress' || rc.playerResponse !== 'None') {
      clearTimeout(this.acceptTimer);
      this.acceptTimer = null;
      return;
    }
    if (this.acceptTimer) return; // 이미 예약됨
    const delay = Math.max(0, Number(this.cfg.acceptDelaySec) || 0) * 1000;
    this.acceptTimer = setTimeout(async () => {
      this.acceptTimer = null;
      if (!this.lcu) return;
      try {
        // 기다리는 동안 직접 수락·거절했을 수 있어서 한 번 확인
        const cur = await this.lcu.get(URI.readyCheck);
        if (!cur.ok || cur.data.state !== 'InProgress' || cur.data.playerResponse !== 'None') return;
        const r = await this.lcu.post(URI.readyCheck + '/accept');
        log(r.ok ? '매칭 수락' : `매칭 수락 실패 (HTTP ${r.status})`);
      } catch (_) { /* 끊김 */ }
    }, delay);
  }

  onSession(session) {
    if (this.recorder && session) this.recorder.write('champ-select-session', session);
    this.latestSession = session;
    if (session) this.watchSpells(session);
    this.pump();
  }

  async pump() {
    if (this.busy) { this.dirty = true; return; }
    this.busy = true;
    try {
      do {
        this.dirty = false;
        const s = this.latestSession;
        if (s && this.lcu) await this.handleChampSelect(s);
      } while (this.dirty);
    } catch (_) { /* 끊김은 close에서 처리 */ } finally {
      this.busy = false;
    }
  }

  async describeQueue() {
    try {
      const g = await this.lcu.get('/lol-gameflow/v1/session');
      const q = g.ok && g.data && g.data.gameData && g.data.gameData.queue;
      if (q) log(`큐: ${q.description || q.name || ''} (${q.id}${q.gameMode ? ', ' + q.gameMode : ''})`);
      if (this.recorder && g.ok) {
        this.recorder.write('gameflow-session', g.data);
        await this.recorder.saveHelpOnce(this.lcu);
      }
    } catch (_) { /* 없으면 생략 */ }
  }

  // 챔피언이 정해지거나 바뀌면 주문을 설정해요. 챔피언이 확정되는 순간에는 요청이 '성공'으로 와도
  // 무시되는 일이 있어서(12-03 실제 기록) 잠깐 기다렸다가 보내고, 적용됐는지 확인해서 최대 3번 시도해요.
  // 직접 바꾼 주문은 덮어쓰지 않아요.
  watchSpells(session) {
    const { cfg, st, index, spellIndex } = this;
    const me = (session.myTeam || []).find((p) => p.cellId === session.localPlayerCellId);
    if (!me) return;
    const champ = me.championId;
    const pair = me.spell1Id + '/' + me.spell2Id;
    if (st.lastSpells && st.lastSpells !== pair && spellIndex) log(`현재 주문: ${spellName(spellIndex, me.spell1Id)} + ${spellName(spellIndex, me.spell2Id)}`);
    st.lastSpells = pair;
    if (!(champ > 0)) return;
    if (champ !== st.myChamp) {
      st.myChamp = champ;
      log(`내 챔피언: ${index.nameById.get(champ) || champ}`);
    }
    if (!cfg.autoSpells || !spellIndex || st.spellsFor === champ) return;
    st.spellsFor = champ;
    const want = spellsFor(champ, cfg, index, spellIndex);
    if (!want || (me.spell1Id === want.spell1Id && me.spell2Id === want.spell2Id)) return;
    this.setSpells(champ, want, pair, this.st).catch(() => {});
  }

  async setSpells(champ, want, before, st) {
    const names = `${spellName(this.spellIndex, want.spell1Id)} + ${spellName(this.spellIndex, want.spell2Id)}`;
    const current = () => {
      const s = this.latestSession;
      const me = s && (s.myTeam || []).find((p) => p.cellId === s.localPlayerCellId);
      return me ? { champ: me.championId, pair: me.spell1Id + '/' + me.spell2Id } : null;
    };
    const target = want.spell1Id + '/' + want.spell2Id;
    for (let attempt = 1; attempt <= 3; attempt++) {
      await sleep(attempt === 1 ? SPELL_DELAY_MS : 1000);
      // 그사이 판이 끝났거나, 챔피언이 바뀌었거나, 직접 주문을 바꿨으면 중단
      let cur = current();
      if (st !== this.st || !this.lcu || !cur || cur.champ !== champ) return;
      if (cur.pair === target) return;
      if (cur.pair !== before) return;
      const r = await this.lcu.patch('/lol-champ-select/v1/session/my-selection', want);
      log(r.ok ? `주문 설정 요청: ${names}${attempt > 1 ? ` (${attempt}번째)` : ''}` : `주문 설정 실패: ${names} (HTTP ${r.status})`);
      await sleep(SPELL_CHECK_MS);
      cur = current();
      if (st !== this.st || !cur || cur.champ !== champ || cur.pair !== before) return; // 적용됐거나 상황이 바뀜
    }
    log(`주문 설정 안 됨: ${names} (3번 시도)`);
  }

  // 칼바람: 카드(정해진 몇 명 중에서 고르기)와 예비 픽을 표시해요. 고르기·교체는 pickCard / swapBench(나중엔 폰에서).
  // 주소와 형식은 12-03 실제 클라이언트로 확인(src/aram.js 맨 위).
  async watchAram(session) {
    const { st, index, lcu } = this;
    const name = (id) => index.nameById.get(id) || String(id);
    if (myCardAction(session)) {
      const c = await getCards(lcu);
      if (this.recorder) this.recorder.write('subset-champion-list', { status: c.status, data: c.ids });
      const key = c.ids.join(',');
      if (c.ids.length && key !== st.cardsKey) {
        st.cardsKey = key;
        st.cards = c.ids;
        log(`카드: ${c.ids.map(name).join(', ')}`);
      }
    } else st.cards = [];
    const bench = (session.benchChampions || []).map((b) => b.championId).filter((x) => x > 0);
    st.bench = bench;
    const bkey = bench.join(',');
    if (bkey !== st.benchKey) {
      st.benchKey = bkey;
      if (bench.length) log(`예비 픽: ${bench.map(name).join(', ')}`);
    }
  }

  // 카드 하나를 골라 확정(폰에서 부를 함수)
  async pickCard(championId) {
    const name = this.index.nameById.get(championId) || championId;
    const r = await pickCard(this.lcu, this.latestSession, championId);
    log(r.ok ? `카드 선택: ${name}` : `카드 선택 실패: ${name} (${r.reason})`);
    return r;
  }

  // 예비 픽과 맞바꾸기(폰에서 부를 함수)
  async swapBench(championId) {
    const name = this.index.nameById.get(championId) || championId;
    const r = await swapBench(this.lcu, this.latestSession, championId);
    log(r.ok ? `예비 픽 교체: ${name}` : `예비 픽 교체 실패: ${name} (${r.reason})`);
    return r;
  }

  async handleChampSelect(session) {
    const { cfg, st, index, lcu } = this;
    if (this.recorder) {
      // 칼바람 카드 단계에서 '고를 수 있는 챔피언'이 카드인지 확인하려고 기록
      const p = await lcu.get('/lol-champ-select/v1/pickable-champion-ids');
      if (p.ok) this.recorder.write('pickable-champion-ids', p.data);
    }
    if (session.benchEnabled) { await this.watchAram(session); return; }
    if (!(session.actions || []).length) return;
    // 보유·사용 가능 챔피언 목록은 2초에 한 번만 갱신
    if (Date.now() - st.listsAt > 2000) {
      st.listsAt = Date.now();
      const [p, b] = await Promise.all([
        lcu.get('/lol-champ-select/v1/pickable-champion-ids'),
        lcu.get('/lol-champ-select/v1/bannable-champion-ids'),
      ]);
      st.pickable = p.ok && Array.isArray(p.data) ? new Set(p.data) : null;
      st.bannable = b.ok && Array.isArray(b.data) ? new Set(b.data) : null;
    }
    const d = decide(session, cfg, index, { pickable: st.pickable, bannable: st.bannable, failed: st.failed, hovered: st.hovered });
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
      this.dirty = true; // 같은 상태로 다음 후보를 바로 다시 판단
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
      this.dirty = true;
    }
  }
}

function freshSelectState() {
  return { failed: new Set(), hovered: new Set(), done: new Set(), pickable: null, bannable: null, listsAt: 0, spellsFor: 0, myChamp: 0, lastSpells: null, cardsKey: '', benchKey: '', cards: [], bench: [] };
}

function spellName(spellIndex, id) {
  return (spellIndex && spellIndex.nameById.get(id)) || String(id);
}

function reportUnknownNames(cfg, index, spellIndex) {
  const unknown = new Set();
  for (const table of [cfg.pick, cfg.ban]) {
    for (const list of Object.values(table || {})) for (const n of resolveList(list, index).unknown) unknown.add(n);
  }
  if (unknown.size) log(`설정에서 찾을 수 없는 챔피언: ${[...unknown].join(', ')}`);
  const badSpells = unknownSpellNames(cfg, spellIndex);
  if (badSpells.length) log(`설정에서 찾을 수 없는 주문: ${badSpells.join(', ')}`);
}

async function main() {
  process.title = `담타 ${VERSION}`;
  log(`담타 ${VERSION}`);
  const { cfg, file, created, error, dir } = loadConfig();
  log(`설정 파일: ${file}${created ? ' (새로 생성)' : ''}`);
  if (error) log(`설정 파일 오류 → 기본값 사용: ${error}`);
  log(`자동 수락 ${cfg.autoAccept ? 'ON' : 'OFF'} · 자동 밴 ${cfg.autoBan ? 'ON' : 'OFF'} · 자동 픽 ${cfg.autoPick ? 'ON' : 'OFF'} · 픽 확정 ${cfg.autoLock ? 'ON' : 'OFF'} · 주문 ${cfg.autoSpells ? 'ON' : 'OFF'}`);
  const recorder = cfg.record ? new Recorder(dir) : null;
  if (recorder) log(`기록 모드 ON: ${recorder.dir}`);
  await new Damta(cfg, recorder).run();
}

main().catch((e) => {
  log('오류: ' + (e && e.stack || e));
  // 창이 바로 닫히지 않게 잠시 대기
  setTimeout(() => process.exit(1), 15000);
});
