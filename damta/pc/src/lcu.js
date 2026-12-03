// 롤 클라이언트(LCU) 찾기와 요청.
// LCU는 내 PC의 127.0.0.1에서만 열리는 클라이언트 내부 API이고, 자체 서명 인증서를 써요.
'use strict';
const https = require('https');
const http = require('http');
const fs = require('fs');
const { execFile } = require('child_process');

const LOCKFILE_PATHS = [
  'C:\\Riot Games\\League of Legends\\lockfile',
  'D:\\Riot Games\\League of Legends\\lockfile',
  'E:\\Riot Games\\League of Legends\\lockfile',
  'C:\\Program Files\\Riot Games\\League of Legends\\lockfile',
  'D:\\Games\\Riot Games\\League of Legends\\lockfile',
];

function parseCommandLine(cmd) {
  const port = /--app-port=["']?(\d+)/.exec(cmd);
  const token = /--remoting-auth-token=["']?([\w-]+)/.exec(cmd);
  if (!port || !token) return null;
  return { port: Number(port[1]), password: token[1], protocol: 'https' };
}

function parseLockfile(text) {
  // 형식: 이름:pid:포트:비밀번호:프로토콜
  const parts = text.trim().split(':');
  if (parts.length < 5) return null;
  return { port: Number(parts[2]), password: parts[3], protocol: parts[4] || 'https' };
}

function fromProcess() {
  if (process.platform !== 'win32') return Promise.resolve(null);
  const ps = "Get-CimInstance Win32_Process -Filter \"name='LeagueClientUx.exe'\" | Select-Object -ExpandProperty CommandLine";
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps],
      { windowsHide: true, timeout: 8000 },
      (err, stdout) => resolve(err ? null : parseCommandLine(String(stdout || ''))));
  });
}

async function findCredentials() {
  // 테스트용: DAMTA_LCU=포트:비밀번호[:프로토콜]
  if (process.env.DAMTA_LCU) {
    const [port, password, protocol] = process.env.DAMTA_LCU.split(':');
    return { port: Number(port), password, protocol: protocol || 'https' };
  }
  // 1순위: 실행 중인 클라이언트 프로세스의 실행 인자(설치 위치와 무관해서 PC방에서도 확실)
  const p = await fromProcess();
  if (p) return p;
  // 2순위: 흔한 설치 위치의 lockfile
  for (const file of LOCKFILE_PATHS) {
    try { const c = parseLockfile(fs.readFileSync(file, 'utf8')); if (c) return c; } catch (_) { /* 없음 */ }
  }
  return null;
}

class Lcu {
  constructor({ port, password, protocol }) {
    this.port = port;
    this.protocol = protocol || 'https';
    this.auth = 'Basic ' + Buffer.from('riot:' + password).toString('base64');
    this.agent = this.protocol === 'https'
      ? new https.Agent({ rejectUnauthorized: false, keepAlive: true }) // 127.0.0.1 전용 자체 서명 인증서
      : new http.Agent({ keepAlive: true });
  }

  request(method, path, body) {
    const lib = this.protocol === 'https' ? https : http;
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
    return new Promise((resolve, reject) => {
      const req = lib.request({
        host: '127.0.0.1', port: this.port, path, method, agent: this.agent, timeout: 5000,
        headers: {
          Authorization: this.auth,
          Accept: 'application/json',
          ...(data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}),
        },
      }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try { json = text ? JSON.parse(text) : null; } catch (_) { json = text; }
          resolve({ status: res.statusCode, ok: res.statusCode >= 200 && res.statusCode < 300, data: json });
        });
      });
      req.on('timeout', () => req.destroy(new Error('timeout')));
      req.on('error', reject);
      if (data) req.write(data);
      req.end();
    });
  }

  get(path) { return this.request('GET', path); }
  post(path, body) { return this.request('POST', path, body); }
  patch(path, body) { return this.request('PATCH', path, body); }
}

module.exports = { Lcu, findCredentials, parseCommandLine, parseLockfile };
