// 테스트용 가짜 롤 클라이언트(LCU). 실제 클라이언트처럼 https + Basic 인증으로 응답해요.
'use strict';
const https = require('https');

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

      if (method === 'GET' && url === '/lol-game-data/assets/v1/champion-summary.json') return send(200, CHAMPIONS);
      if (method === 'GET' && url === '/lol-gameflow/v1/gameflow-phase') return send(200, state.phase);
      if (method === 'GET' && url === '/lol-game-data/assets/v1/summoner-spells.json') return send(200, SPELLS);
      if (method === 'GET' && url === '/lol-gameflow/v1/session') return send(200, { phase: state.phase, gameData: { queue: state.queue } });
      if (method === 'GET' && url === '/help') return send(200, { functions: { GetLolChampSelectV1Session: 'test' } });
      if (method === 'PATCH' && url === '/lol-champ-select/v1/session/my-selection' && state.session) {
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
      if (method === 'GET' && url === '/lol-champ-select/v1/bannable-champion-ids') return send(200, state.bannable);

      const m = /^\/lol-champ-select\/v1\/session\/actions\/(\d+)(\/complete)?$/.exec(url);
      if (m && state.session) {
        const action = state.session.actions.flat().find((a) => a.id === Number(m[1]));
        if (!action) return send(404, { message: 'no action' });
        if (method === 'PATCH') {
          const taken = state.session.actions.flat().some((a) => a.completed && a.championId === json.championId);
          if (taken) return send(500, { message: 'champion unavailable' });
          action.championId = json.championId;
          if (json.completed) action.completed = true;
          const me = state.session.myTeam.find((p) => p.cellId === action.actorCellId);
          if (me && action.type === 'pick') me.championPickIntent = json.championId;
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
      return send(404, { message: 'not found: ' + url });
    });
  });

  return { server, state };
}

module.exports = { createMockLcu, CHAMPIONS, SPELLS };
