// 테스트용 가짜 롤 클라이언트(LCU). 실제 클라이언트처럼 https + Basic 인증으로 응답해요.
'use strict';
const https = require('https');
const { WebSocketServer } = require('ws');

const CHAMPIONS = [
  { id: -1, name: '없음', alias: 'None' },
  { id: 103, name: '아리', alias: 'Ahri' },
  { id: 1, name: '애니', alias: 'Annie' },
  { id: 777, name: '요네', alias: 'Yone' },
  { id: 157, name: '야스오', alias: 'Yasuo' },
  { id: 238, name: '제드', alias: 'Zed' },
  { id: 86, name: '가렌', alias: 'Garen' },
  { id: 21, name: '미스 포츈', alias: 'MissFortune' },
  { id: 22, name: '애쉬', alias: 'Ashe' },
  { id: 136, name: '아우렐리온 솔', alias: 'AurelionSol' },
  { id: 56, name: '녹턴', alias: 'Nocturne' },
  { id: 154, name: '자크', alias: 'Zac' },
];

const SPELLS = [
  { id: 4, name: '점멸' }, { id: 32, name: '표식' }, { id: 14, name: '점화' },
  { id: 7, name: '회복' }, { id: 3, name: '탈진' },
];

function createMockLcu({ key, cert, password }) {
  const state = {
    phase: 'None',
    readyCheck: { state: 'Invalid', playerResponse: 'None' },
    session: null,
    pickable: CHAMPIONS.filter((c) => c.id > 0).map((c) => c.id),
    bannable: CHAMPIONS.filter((c) => c.id > 0).map((c) => c.id),
    queue: { id: 420, description: '솔로 랭크', gameMode: 'CLASSIC' },
    log: [], // 프로그램이 보낸 변경 요청 기록
  };
  const expected = 'Basic ' + Buffer.from('riot:' + password).toString('base64');

  const server = https.createServer({ key, cert }, (req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const send = (status, data) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(data === undefined ? '' : JSON.stringify(data));
      };
      if (req.headers.authorization !== expected) return send(401, { message: 'unauthorized' });
      const json = body ? JSON.parse(body) : null;
      const { method, url } = req;
      if (method !== 'GET') state.log.push({ method, url, body: json });
      else state.gets = (state.gets || 0) + 1;

      if (method === 'GET' && url === '/lol-game-data/assets/v1/champion-summary.json') return send(200, CHAMPIONS);
      if (method === 'GET' && url === '/lol-gameflow/v1/gameflow-phase') return send(200, state.phase);
      if (method === 'GET' && url === '/lol-game-data/assets/v1/summoner-spells.json') return send(200, SPELLS);
      if (method === 'GET' && url === '/lol-gameflow/v1/session') return send(200, { phase: state.phase, gameData: { queue: state.queue } });
      if (method === 'GET' && url === '/help') return send(200, { functions: { GetLolChampSelectV1Session: 'test' } });
      if (method === 'PATCH' && url === '/lol-champ-select/v1/session/my-selection' && state.session) {
        // 실제 클라이언트에서 본 현상: 챔피언 확정 순간의 요청은 성공(204)으로 대답하고 무시됨
        if (state.ignoreSpellPatches > 0) { state.ignoreSpellPatches--; return send(204); }
        const me = state.session.myTeam.find((p) => p.cellId === state.session.localPlayerCellId);
        Object.assign(me, json);
        return send(204);
      }
      if (method === 'GET' && url === '/lol-matchmaking/v1/ready-check') return send(200, state.readyCheck);
      if (method === 'POST' && url === '/lol-matchmaking/v1/ready-check/accept') {
        state.readyCheck.playerResponse = 'Accepted';
        return send(204);
      }
      if (method === 'GET' && url === '/lol-champ-select/v1/session') {
        return state.session ? send(200, state.session) : send(404, { message: 'no session' });
      }
      if (method === 'GET' && url === '/lol-champ-select/v1/pickable-champion-ids') return send(200, state.pickable);
      if (method === 'GET' && url === '/lol-lobby-team-builder/champ-select/v1/subset-champion-list') return send(200, state.subset || []);
      if (method === 'GET' && url === '/lol-champ-select/v1/bannable-champion-ids') return send(200, state.bannable);

      const m = /^\/lol-champ-select\/v1\/session\/actions\/(\d+)(\/complete)?$/.exec(url);
      if (m && state.session) {
        const action = state.session.actions.flat().find((a) => a.id === Number(m[1]));
        if (!action) return send(404, { message: 'no action' });
        if (method === 'PATCH') {
          const taken = state.session.actions.flat().some((a) => a.completed && a.championId === json.championId);
          if (taken) return send(500, { message: 'champion unavailable' });
          // 칼바람 카드 단계: 카드에 없는 챔피언은 못 고름
          if (state.session.benchEnabled && state.subset && !state.subset.includes(json.championId)) return send(500, { message: 'not a card' });
          action.championId = json.championId;
          const me = state.session.myTeam.find((p) => p.cellId === action.actorCellId);
          if (me && action.type === 'pick') me.championPickIntent = json.championId;
          if (json.completed) {
            action.completed = true;
            // 12-03 실제: completed:true 한 번으로 확정, 칼바람은 안 고른 카드가 예비 픽으로 + FINALIZATION
            if (state.session.benchEnabled) {
              action.isInProgress = false;
              if (me) me.championId = json.championId;
              state.session.benchChampions = (state.subset || []).filter((id) => id !== json.championId).map((championId) => ({ championId, isPriority: false }));
              state.session.timer = { phase: 'FINALIZATION', totalTimeInPhase: 30000 };
              state.subset = null;
            }
          }
          return send(204);
        }
        if (method === 'POST' && m[2]) {
          if (!action.isInProgress) return send(500, { message: 'not your turn' });
          if (!(action.championId > 0)) return send(500, { message: 'no champion' });
          action.completed = true;
          action.isInProgress = false;
          const me = state.session.myTeam.find((p) => p.cellId === action.actorCellId);
          if (me && action.type === 'pick') me.championId = action.championId;
          return send(204);
        }
      }
      // 예비 픽 교체: 내 챔피언과 맞바꿈
      const sw = /^\/lol-champ-select\/v1\/session\/bench\/swap\/(\d+)$/.exec(url);
      if (sw && method === 'POST' && state.session && state.session.benchEnabled) {
        const id = Number(sw[1]);
        const bench = state.session.benchChampions;
        const i = bench.findIndex((b) => b.championId === id);
        const me = state.session.myTeam.find((p) => p.cellId === state.session.localPlayerCellId);
        if (i < 0 || !me || !(me.championId > 0)) return send(500, { message: 'cannot swap' });
        bench[i] = { championId: me.championId, isPriority: false };
        me.championId = id;
        return send(204);
      }
      return send(404, { message: 'not found: ' + url });
    });
  });

  // 웹소켓: 실제 클라이언트처럼 상태가 바뀌면 구독한 쪽에 [8, 이벤트, {uri, eventType, data}]를 보내요.
  // 테스트가 state를 직접 바꿔도 알림이 가도록 0.05초마다 이전 값과 비교해요.
  const wss = new WebSocketServer({
    server,
    handleProtocols: (protocols) => (protocols.has('wamp') ? 'wamp' : false),
    verifyClient: (info) => info.req.headers.authorization === expected,
  });
  const subs = new Map();
  wss.on('connection', (ws) => {
    subs.set(ws, new Set());
    ws.on('message', (buf) => {
      const msg = JSON.parse(String(buf));
      if (msg[0] === 5) subs.get(ws).add(msg[1]);
    });
    ws.on('close', () => subs.delete(ws));
  });
  const watched = {
    '/lol-gameflow/v1/gameflow-phase': () => state.phase,
    '/lol-matchmaking/v1/ready-check': () => (state.phase === 'ReadyCheck' ? state.readyCheck : null),
    '/lol-champ-select/v1/session': () => state.session,
  };
  const last = {};
  state.events = 0;
  const tick = setInterval(() => {
    for (const [uri, get] of Object.entries(watched)) {
      const val = get();
      const text = JSON.stringify(val === undefined ? null : val);
      if (last[uri] === undefined) { last[uri] = text; continue; }
      if (last[uri] === text) continue;
      const eventType = val == null ? 'Delete' : last[uri] === 'null' ? 'Create' : 'Update';
      last[uri] = text;
      const name = 'OnJsonApiEvent' + uri.replace(/\//g, '_');
      for (const [ws, names] of subs) {
        if (names.has(name) || names.has('OnJsonApiEvent')) {
          ws.send(JSON.stringify([8, name, { uri, eventType, data: val }]));
          state.events++;
        }
      }
    }
  }, 50);
  const dropClients = () => { for (const ws of wss.clients) ws.terminate(); };

  return { server, state, dropClients, stop: () => { clearInterval(tick); dropClients(); } };
}

module.exports = { createMockLcu, CHAMPIONS, SPELLS };
