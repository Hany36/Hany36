// 자동 테스트: 가짜 롤 클라이언트를 띄우고 실제 프로그램(src/main.js)을 붙여서
// 매칭 수락 → 선택 예정 표시 → 밴 → 픽 확정 흐름을 확인해요.
// 실행: node test/run.js   (openssl 필요)
//       DAMTA_EXE=build/damta node test/run.js   (빌드한 실행 파일로)
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawn } = require('child_process');
const { createMockLcu } = require('./mock-lcu');
const { decide, buildChampionIndex } = require('../src/champselect');
const { CHAMPIONS } = require('./mock-lcu');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(label, fn, timeoutMs = 8000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const v = fn();
    if (v) return v;
    await sleep(50);
  }
  throw new Error('시간 초과: ' + label);
}

function unitTests() {
  const index = buildChampionIndex(CHAMPIONS);
  const cfg = { autoPick: true, autoLock: true, autoBan: true, pick: { MID: ['Ahri', '애니'], DEFAULT: ['애쉬'] }, ban: { DEFAULT: ['요네', 'yasuo'] } };
  const base = (over) => ({
    localPlayerCellId: 0,
    myTeam: [{ cellId: 0, assignedPosition: 'middle', championId: 0 }, { cellId: 1, championPickIntent: 0, championId: 0 }],
    theirTeam: [{ cellId: 5, championId: 0 }],
    bans: { myTeamBans: [], theirTeamBans: [] },
    timer: { phase: 'BAN_PICK' },
    actions: [],
    ...over,
  });
  // 1. 내 픽 차례: 1순위
  let d = decide(base({ actions: [[{ id: 1, actorCellId: 0, type: 'pick', isInProgress: true, completed: false, championId: 0 }]] }), cfg, index);
  assert.deepStrictEqual([d.kind, d.championId, d.complete], ['pick', 103, true]);
  // 2. 1순위가 상대에게 픽됨 → 2순위
  d = decide(base({ theirTeam: [{ cellId: 5, championId: 103 }], actions: [[{ id: 1, actorCellId: 0, type: 'pick', isInProgress: true, completed: false, championId: 0 }]] }), cfg, index);
  assert.strictEqual(d.championId, 1);
  // 3. 포지션 목록이 다 막히면 DEFAULT
  d = decide(base({ bans: { myTeamBans: [103], theirTeamBans: [1] }, actions: [[{ id: 1, actorCellId: 0, type: 'pick', isInProgress: true, completed: false, championId: 0 }]] }), cfg, index);
  assert.strictEqual(d.championId, 22);
  // 4. 보유하지 않은 챔피언(pickable에 없음)은 건너뜀
  d = decide(base({ actions: [[{ id: 1, actorCellId: 0, type: 'pick', isInProgress: true, completed: false, championId: 0 }]] }), cfg, index, { pickable: new Set([1, 22]) });
  assert.strictEqual(d.championId, 1);
  // 5. 밴: 아군이 고르려는 챔피언은 밴하지 않음
  d = decide(base({ myTeam: [{ cellId: 0, assignedPosition: 'middle' }, { cellId: 1, championPickIntent: 777 }], actions: [[{ id: 2, actorCellId: 0, type: 'ban', isInProgress: true, completed: false, championId: 0 }]] }), cfg, index);
  assert.deepStrictEqual([d.kind, d.championId], ['ban', 157]);
  // 6. 자동 픽 꺼짐 → 아무것도 안 함
  d = decide(base({ actions: [[{ id: 1, actorCellId: 0, type: 'pick', isInProgress: true, completed: false, championId: 0 }]] }), { ...cfg, autoPick: false }, index);
  assert.strictEqual(d, null);
  // 7. 확정 끔 → 고르기만
  d = decide(base({ actions: [[{ id: 1, actorCellId: 0, type: 'pick', isInProgress: true, completed: false, championId: 0 }]] }), { ...cfg, autoLock: false }, index);
  assert.strictEqual(d.complete, false);
  // 8. 내 차례 전 선택 예정 표시
  d = decide(base({ timer: { phase: 'PLANNING' }, actions: [[{ id: 1, actorCellId: 0, type: 'pick', isInProgress: false, completed: false, championId: 0 }]] }), cfg, index);
  assert.deepStrictEqual([d.kind, d.championId], ['hover', 103]);
  console.log('단위 테스트 8개 통과');
}

async function integration() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'damta-test-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=127.0.0.1',
    '-keyout', path.join(dir, 'key.pem'), '-out', path.join(dir, 'cert.pem')], { stdio: 'ignore' });
  const password = 'test-pw-123';
  const { server, state, dropClients, stop } = createMockLcu({
    key: fs.readFileSync(path.join(dir, 'key.pem')), cert: fs.readFileSync(path.join(dir, 'cert.pem')), password,
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  fs.writeFileSync(path.join(dir, 'damta-config.json'), JSON.stringify({
    autoAccept: true, acceptDelaySec: 0, autoPick: true, autoLock: true, autoBan: true,
    pick: { MID: ['아리', '애니'], DEFAULT: ['애쉬'] },
    ban: { DEFAULT: ['요네', '야스오', '제드', '없는챔피언'] },
    spells: { DEFAULT: ['점멸', '표식'], 애니: ['점멸', 'Ignite'] },
    record: true,
  }));

  const out = [];
  // DAMTA_EXE를 주면 빌드한 단일 실행 파일로 테스트
  const [cmd, args] = process.env.DAMTA_EXE
    ? [path.resolve(process.env.DAMTA_EXE), []]
    : [process.execPath, [path.join(__dirname, '..', 'src', 'main.js')]];
  const child = spawn(cmd, args, {
    env: { ...process.env, DAMTA_LCU: `${port}:${password}:https`, DAMTA_HOME: dir },
  });
  child.stdout.on('data', (b) => { out.push(String(b)); process.stdout.write('  │ ' + String(b).trimEnd().replace(/\n/g, '\n  │ ') + '\n'); });
  child.stderr.on('data', (b) => process.stderr.write(String(b)));
  const has = (re) => out.join('').match(re);

  try {
    await waitFor('연결', () => has(/롤 클라이언트 연결.*실시간 알림/));
    // 0. 아무 일도 없을 때는 클라이언트에 묻지 않음(웹소켓 알림만 기다림)
    await sleep(300);
    const g0 = state.gets;
    await sleep(2000);
    assert.strictEqual(state.gets, g0, '대기 중 요청 0개');
    console.log('✔ 대기 중 요청 없음 (2초 동안 0개, 알림으로만 동작)');
    assert.ok(has(/찾을 수 없는 챔피언: 없는챔피언/), '잘못된 이름 알림');

    // 1. 매칭 성사 → 자동 수락
    state.phase = 'ReadyCheck';
    state.readyCheck = { state: 'InProgress', playerResponse: 'None' };
    const t0 = Date.now();
    await waitFor('매칭 수락', () => state.readyCheck.playerResponse === 'Accepted');
    console.log(`✔ 매칭 자동 수락 (${Date.now() - t0}ms, 가짜 클라이언트 알림 간격 50ms 포함)`);

    // 2. 챔피언 선택 (나는 cell 2, 미드). 상대 cell 5가 이미 요네 밴, 아군 cell 1이 야스오 선택 예정
    const P = (id, cell, type, extra = {}) => ({ id, actorCellId: cell, type, completed: false, isInProgress: false, championId: 0, ...extra });
    state.session = {
      localPlayerCellId: 2,
      myTeam: [0, 1, 2, 3, 4].map((c) => ({ cellId: c, assignedPosition: c === 2 ? 'middle' : '', championId: 0, championPickIntent: c === 1 ? 157 : 0 })),
      theirTeam: [5, 6, 7, 8, 9].map((c) => ({ cellId: c, championId: 0 })),
      bans: { myTeamBans: [], theirTeamBans: [] },
      timer: { phase: 'PLANNING' },
      actions: [
        [P(10, 5, 'ban', { completed: true, championId: 777 }), P(12, 2, 'ban')],
        [P(20, 7, 'pick'), P(22, 2, 'pick')],
      ],
    };
    state.phase = 'ChampSelect';
    await waitFor('선택 예정', () => state.log.find((l) => l.method === 'PATCH' && l.url.endsWith('/actions/22') && l.body.championId === 103));
    console.log('✔ 내 차례 전 선택 예정 표시: 아리');

    // 3. 내 밴 차례
    state.session.timer.phase = 'BAN_PICK';
    state.session.actions[0][1].isInProgress = true;
    await waitFor('밴 확정', () => state.session.actions[0][1].completed);
    assert.strictEqual(state.session.actions[0][1].championId, 238, '요네(이미 밴)·야스오(아군 선택 예정) 건너뛰고 제드');
    console.log('✔ 자동 밴: 제드 (요네 이미 밴됨, 야스오는 아군 선택 예정이라 건너뜀)');

    // 4. 상대가 아리를 먼저 픽 → 내 픽 차례
    Object.assign(state.session.actions[1][0], { championId: 103, completed: true });
    state.session.theirTeam.find((p) => p.cellId === 7).championId = 103;
    state.session.actions[1][1].isInProgress = true;
    await waitFor('픽 확정', () => state.session.actions[1][1].completed);
    assert.strictEqual(state.session.actions[1][1].championId, 1, '아리를 뺏겼으니 애니');
    console.log('✔ 자동 픽 확정: 애니 (아리는 상대가 먼저 가져감)');

    // 5. 같은 판에서 중복 요청이 없는지
    await sleep(1500);
    const completes = state.log.filter((l) => l.url.endsWith('/complete'));
    assert.strictEqual(completes.length, 2, '확정 요청은 밴 1 + 픽 1');
    console.log('✔ 중복 요청 없음');

    // 6. 게임 시작 → 다음 판 매칭도 다시 수락
    state.phase = 'InProgress';
    state.session = null;
    await sleep(800);
    state.phase = 'ReadyCheck';
    state.readyCheck = { state: 'InProgress', playerResponse: 'None' };
    await waitFor('두 번째 매칭 수락', () => state.readyCheck.playerResponse === 'Accepted');
    console.log('✔ 다음 판 매칭도 자동 수락');

    // 7. 칼바람: 밴·픽 순서 없음, 챔피언이 정해지면 주문 설정, 예비 픽으로 바꾸면 그 챔피언 주문
    state.phase = 'InProgress';
    await sleep(700);
    state.session = null;
    state.queue = { id: 450, description: '칼바람 나락', gameMode: 'ARAM' };
    state.session = {
      localPlayerCellId: 0, actions: [], benchEnabled: true,
      benchChampions: [{ championId: 1, isPriority: false }],
      myTeam: [0, 1, 2, 3, 4].map((c) => ({ cellId: c, assignedPosition: '', championId: c === 0 ? 103 : 0, spell1Id: 4, spell2Id: 7 })),
      theirTeam: [], bans: { myTeamBans: [], theirTeamBans: [] }, timer: { phase: 'BAN_PICK' },
    };
    state.phase = 'ChampSelect';
    const before = state.log.length; // 앞 판(랭크)의 요청은 빼고 셈
    const mySel = () => state.log.slice(before).filter((l) => l.url === '/lol-champ-select/v1/session/my-selection');
    await waitFor('주문 설정', () => mySel().length === 1);
    assert.deepStrictEqual(mySel()[0].body, { spell1Id: 4, spell2Id: 32 });
    assert.ok(has(/큐: 칼바람 나락 \(450, ARAM\)/), '큐 이름 표시');
    console.log('✔ 칼바람: 아리 → 주문 점멸 + 표식');
    // 사용자가 직접 주문을 바꾸면 덮어쓰지 않음
    Object.assign(state.session.myTeam[0], { spell1Id: 3, spell2Id: 4 });
    await sleep(1200);
    assert.strictEqual(mySel().length, 1, '직접 바꾼 주문 유지');
    // 예비 픽에서 애니로 교체
    state.session.myTeam[0].championId = 1;
    await waitFor('교체 후 주문', () => mySel().length === 2);
    assert.deepStrictEqual(mySel()[1].body, { spell1Id: 4, spell2Id: 14 });
    console.log('✔ 예비 픽 교체(애니) → 챔피언별 주문 점멸 + 점화, 직접 바꾼 주문은 덮어쓰지 않음');
    const recDir = path.join(dir, 'damta-record');
    const recFile = fs.readdirSync(recDir).find((f) => f.endsWith('.jsonl'));
    const lines = fs.readFileSync(path.join(recDir, recFile), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.ok(lines.some((l) => l.kind === 'champ-select-session' && l.data.benchEnabled), '기록에 칼바람 세션');
    assert.ok(fs.existsSync(path.join(recDir, 'lcu-help.json')), 'API 목록 저장');
    console.log(`✔ 기록 모드: ${lines.length}줄 + API 목록 저장`);

    // 8. 클라이언트 꺼짐 → 연결 끊김 표시 후 다시 연결
    await new Promise((r) => { server.close(r); server.closeAllConnections(); dropClients(); });
    await waitFor('연결 끊김', () => has(/연결 끊김/));
    server.listen(port, '127.0.0.1');
    await waitFor('다시 연결', () => (out.join('').match(/롤 클라이언트 연결/g) || []).length >= 2, 12000);
    console.log('✔ 클라이언트 재시작 후 다시 연결');
  } finally {
    child.kill();
    stop();
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

(async () => {
  unitTests();
  await integration();
  console.log('\n모든 테스트 통과');
})().catch((e) => { console.error('\n테스트 실패:', e.message); process.exit(1); });
