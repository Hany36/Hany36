// 담타 PC 프로그램: 롤 클라이언트에 붙어서 매칭 자동 수락, 챔피언 자동 밴·픽, 소환사 주문 설정.
// 롤 클라이언트 웹소켓으로 상태 변화를 받아서 그때만 움직여요(계속 묻지 않음).
'use strict';
const { Lcu, findCredentials } = require('./lcu');
const { LcuEvents } = require('./events');
const { loadConfig } = require('./config');
const { decide, buildChampionIndex, resolveList, POSITION_LABEL } = require('./champselect');
const { buildSpellIndex, spellsFor, unknownSpellNames } = require('./spells');
const { Recorder } = require('./recorder');

const VERSION = '0.3.0';
const RECONNECT_MS = 3000;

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

  async applySpells(session) {
    const { cfg, st, index, spellIndex, lcu } = this;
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

  async handleChampSelect(session) {
    const { cfg, st, index, lcu } = this;
    await this.applySpells(session);
    if (!(session.actions || []).length) return; // 칼바람 등 밴·픽 순서가 없는 모드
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
  return { failed: new Set(), hovered: new Set(), done: new Set(), pickable: null, bannable: null, listsAt: 0, spellsFor: 0, myChamp: 0 };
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
