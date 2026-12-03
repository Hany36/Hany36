// 설정 파일(damta-config.json)을 exe 옆에 두고 읽어요. 없으면 기본값으로 만들어요.
'use strict';
const fs = require('fs');
const path = require('path');

const DEFAULT_CONFIG = {
  _설명: [
    '챔피언 이름은 한글(아리) · 영문(Ahri) 모두 가능. 앞에 있을수록 먼저 고름.',
    'pick/ban의 DEFAULT는 포지션 목록이 다 막혔을 때와 칼바람·일반(블라인드)에서 씀.',
    '포지션: TOP, JUNGLE, MID, ADC, SUPPORT',
    'spells: 앞이 D, 뒤가 F. 챔피언 이름 칸("아리": ["점멸", "점화"])이 있으면 그걸, 없으면 DEFAULT.',
    'record: 챔피언 선택 화면 데이터를 damta-record 폴더에 저장(기능 개발용).',
  ],
  autoAccept: true,
  acceptDelaySec: 1,
  autoPick: true,
  autoLock: true,
  hoverEarly: true,
  autoBan: true,
  pick: {
    TOP: ['가렌', '다리우스'],
    JUNGLE: ['워윅', '람머스'],
    MID: ['아리', '애니'],
    ADC: ['미스 포츈', '애쉬'],
    SUPPORT: ['룰루', '소나'],
    DEFAULT: ['아리', '애쉬'],
  },
  ban: {
    DEFAULT: ['요네', '야스오', '제드'],
  },
  autoSpells: true,
  spells: {
    DEFAULT: ['점멸', '표식'],
  },
  record: true,
};

function baseDir() {
  if (process.env.DAMTA_HOME) return process.env.DAMTA_HOME;
  try {
    // 단일 exe(SEA)로 실행 중이면 exe가 있는 폴더
    if (require('node:sea').isSea()) return path.dirname(process.execPath);
  } catch (_) { /* 일반 node 실행 */ }
  return path.resolve(__dirname, '..');
}

function loadConfig() {
  const file = path.join(baseDir(), 'damta-config.json');
  let created = false;
  if (!fs.existsSync(file)) {
    try { fs.writeFileSync(file, JSON.stringify(DEFAULT_CONFIG, null, 2), 'utf8'); created = true; } catch (_) { /* 쓰기 불가 폴더 */ }
  }
  let user = {};
  let error = null;
  try {
    const text = fs.readFileSync(file, 'utf8').replace(/^﻿/, ''); // 메모장 BOM 제거
    user = JSON.parse(text);
  } catch (e) {
    if (fs.existsSync(file)) error = e.message;
  }
  const cfg = { ...DEFAULT_CONFIG, ...user };
  cfg.pick = user.pick || DEFAULT_CONFIG.pick;
  cfg.ban = user.ban || DEFAULT_CONFIG.ban;
  cfg.spells = user.spells || DEFAULT_CONFIG.spells;
  return { cfg, file, created, error, dir: baseDir() };
}

module.exports = { loadConfig, DEFAULT_CONFIG };
