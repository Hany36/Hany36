// 롤 클라이언트(LCU) 웹소켓: 상태가 바뀌는 순간 클라이언트가 먼저 알려 줘요.
// 프로토콜은 WAMP 1.0 형식: 구독 [5, 이벤트], 수신 [8, 이벤트, { uri, eventType, data }]
'use strict';
const WebSocket = require('ws');

class LcuEvents {
  /**
   * @param cred  { port, password, protocol }
   * @param uris  구독할 주소 목록 (예: '/lol-gameflow/v1/gameflow-phase')
   * @param onEvent (uri, eventType, data) => void
   * @param onClose () => void
   */
  constructor(cred, uris, onEvent, onClose) {
    const scheme = (cred.protocol || 'https') === 'https' ? 'wss' : 'ws';
    const auth = 'Basic ' + Buffer.from('riot:' + cred.password).toString('base64');
    this.uris = uris;
    this.onEvent = onEvent;
    this.closed = false;
    this.ws = new WebSocket(`${scheme}://127.0.0.1:${cred.port}/`, 'wamp', {
      headers: { Authorization: auth },
      rejectUnauthorized: false, // 127.0.0.1 전용 자체 서명 인증서
    });
    this.ready = new Promise((resolve, reject) => {
      this.ws.once('open', () => {
        for (const uri of uris) this.ws.send(JSON.stringify([5, eventName(uri)]));
        resolve();
      });
      this.ws.once('error', reject);
    });
    this.ws.on('message', (buf) => this._message(buf));
    this.ws.on('error', () => { /* close에서 처리 */ });
    this.ws.on('close', () => {
      clearInterval(this.ping);
      if (!this.closed) { this.closed = true; onClose(); }
    });
    // 응답 없는 연결을 알아채기 위한 핑(30초)
    this.alive = true;
    this.ws.on('pong', () => { this.alive = true; });
    this.ping = setInterval(() => {
      if (!this.alive) { this.ws.terminate(); return; }
      this.alive = false;
      try { this.ws.ping(); } catch (_) { /* 닫히는 중 */ }
    }, 30000);
  }

  _message(buf) {
    let msg;
    try { msg = JSON.parse(String(buf)); } catch (_) { return; }
    if (!Array.isArray(msg) || msg[0] !== 8 || !msg[2]) return;
    const { uri, eventType, data } = msg[2];
    if (this.uris.includes(uri)) this.onEvent(uri, eventType, data);
  }

  close() {
    this.closed = true;
    clearInterval(this.ping);
    try { this.ws.terminate(); } catch (_) { /* 이미 닫힘 */ }
  }
}

// '/lol-gameflow/v1/gameflow-phase' → 'OnJsonApiEvent_lol-gameflow_v1_gameflow-phase'
function eventName(uri) {
  return 'OnJsonApiEvent' + uri.replace(/\//g, '_');
}

module.exports = { LcuEvents, eventName };
