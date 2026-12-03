// 기록 모드: 챔피언 선택 화면의 실제 데이터를 파일로 남겨요.
// 칼바람 '챔피언 카드' 선택처럼 공개 자료가 없는 부분의 구조를 실제 클라이언트에서 확인하려는 용도예요.
// 파일에는 소환사 이름 등이 들어갈 수 있어서 공개 저장소에 올리지 않아요(.gitignore).
'use strict';
const fs = require('fs');
const path = require('path');

const MAX_BYTES = 20 * 1024 * 1024;

class Recorder {
  constructor(dir) {
    this.dir = path.join(dir, 'damta-record');
    this.file = null;
    this.bytes = 0;
    this.last = new Map();
    this.helpSaved = false;
    this.failed = false;
  }

  _open() {
    if (this.file || this.failed) return !!this.file;
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
      this.file = path.join(this.dir, `record-${stamp}.jsonl`);
      return true;
    } catch (_) { this.failed = true; return false; }
  }

  // 같은 내용이 반복되면 적지 않아요(바뀔 때만).
  write(kind, data) {
    const text = JSON.stringify(data);
    if (this.last.get(kind) === text) return false;
    this.last.set(kind, text);
    if (this.bytes > MAX_BYTES || !this._open()) return false;
    const line = JSON.stringify({ t: new Date().toISOString(), kind, data }) + '\n';
    try { fs.appendFileSync(this.file, line, 'utf8'); this.bytes += line.length; return true; } catch (_) { return false; }
  }

  // 클라이언트가 가진 API 목록(/help)을 한 번 저장. 카드 선택 주소를 찾는 데 써요.
  async saveHelpOnce(lcu) {
    if (this.helpSaved || !this._open()) return;
    this.helpSaved = true;
    try {
      const r = await lcu.get('/help');
      if (r.ok && r.data) {
        fs.writeFileSync(path.join(this.dir, 'lcu-help.json'), JSON.stringify(r.data), 'utf8');
      }
    } catch (_) { /* 없으면 생략 */ }
  }
}

module.exports = { Recorder };
