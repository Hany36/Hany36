// 롤 클라이언트(LCU)에 직접 요청하거나 실시간 알림을 보는 도구 (개발·확인용)
//
//   node tools/lcu.js GET  /lol-champ-select/v1/session
//   node tools/lcu.js GET  /lol-lobby-team-builder/champ-select/v1/subset-champion-list
//   node tools/lcu.js PATCH /lol-champ-select/v1/session/my-selection "{\"spell1Id\":4,\"spell2Id\":32}"
//   node tools/lcu.js POST /lol-champ-select/v1/session/bench/swap/9
//   node tools/lcu.js watch champ-select         (주소에 champ-select가 들어간 알림을 모두 출력)
//   node tools/lcu.js watch                       (모든 알림, 많음)
//
// 출력에 로그인 토큰이 섞일 수 있어서 chatDetails는 가려요.
'use strict';
const WebSocket = require('ws');
const { Lcu, findCredentials } = require('../src/lcu');

const hide = (k, v) => (k === 'chatDetails' || k === 'jwt' || k === 'multiUserChatPassword' ? '(가림)' : v);
const show = (x) => console.log(typeof x === 'string' ? x : JSON.stringify(x, hide, 2));

(async () => {
  const [method = 'GET', path = '', body] = process.argv.slice(2);
  const cred = await findCredentials();
  if (!cred) { console.error('롤 클라이언트를 찾지 못함 (롤을 켜고 다시 실행)'); process.exit(1); }

  if (method.toLowerCase() === 'watch') {
    const filter = path;
    const ws = new WebSocket(`wss://127.0.0.1:${cred.port}/`, 'wamp', {
      headers: { Authorization: 'Basic ' + Buffer.from('riot:' + cred.password).toString('base64') },
      rejectUnauthorized: false,
    });
    ws.on('open', () => { ws.send(JSON.stringify([5, 'OnJsonApiEvent'])); console.error(`알림 보는 중 (필터: ${filter || '없음'}) — 끝내려면 Ctrl+C`); });
    ws.on('message', (buf) => {
      let m; try { m = JSON.parse(String(buf)); } catch (_) { return; }
      if (m[0] !== 8 || !m[2] || (filter && !String(m[2].uri).includes(filter))) return;
      console.log(`\n[${new Date().toTimeString().slice(0, 8)}] ${m[2].eventType} ${m[2].uri}`);
      show(m[2].data);
    });
    ws.on('close', () => { console.error('연결 끊김'); process.exit(0); });
    return;
  }

  const r = await new Lcu(cred).request(method.toUpperCase(), path, body ? JSON.parse(body) : undefined);
  console.error(`HTTP ${r.status}`);
  if (r.data !== null && r.data !== '') show(r.data);
})().catch((e) => { console.error(e.message); process.exit(1); });
