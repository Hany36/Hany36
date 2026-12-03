# 담타

롤(League of Legends) 챔피언 선택을 대신 해 주는 개인용 프로그램입니다. 배포하지 않습니다.

- **매칭 자동 수락** (설정한 초만큼 기다렸다가 수락)
- **자동 밴**: 우선순위대로. 이미 밴·픽된 챔피언, 아군이 고르려는 챔피언, 내가 고를 챔피언은 건너뜀
- **자동 픽**: 내 포지션(탑·정글·미드·원딜·서폿)별 우선순위대로, 막히면 다음 후보 → `DEFAULT` 목록. 보유하지 않은 챔피언은 건너뜀
- **선택 예정 표시**: 내 차례 전에 고를 챔피언을 미리 띄워 아군에게 보여 줌
- **소환사 주문 자동 설정**: 챔피언이 정해질 때(칼바람 카드 선택·예비 픽 교체 포함) 챔피언별 또는 기본 주문으로. 챔피언 확정 직후 0.8초 기다렸다가 보내고, 적용이 안 됐으면 최대 3번 다시 보냄. 직접 바꾼 주문은 덮어쓰지 않고 `현재 주문`으로 표시만 함
- **칼바람·아수라장**(예비 픽이 있는 모드)에서는 자동 밴·픽을 하지 않음 (카드·예비 픽은 직접 고름)
- **기록 모드**: 챔피언 선택 화면 데이터를 exe 옆 `damta-record/`에 저장 (칼바람 카드 선택 기능 개발용, 공개 저장소에 올리지 않음)
- 롤 클라이언트를 껐다 켜도 자동으로 다시 연결

## 사용법 (PC)

1. [Damta.exe 받기](https://github.com/Hany36/Hany36/releases/download/damta/Damta.exe) → 실행 (설치 없음, 롤보다 먼저 켜도 됨)
2. 처음 실행하면 exe 옆에 `damta-config.json`이 생깁니다. 메모장으로 열어 챔피언 이름을 바꾸고 저장한 뒤 담타를 다시 켭니다.

```json
"pick": {
  "MID": ["아리", "애니"],
  "DEFAULT": ["아리", "애쉬"]
},
"ban": { "DEFAULT": ["요네", "야스오", "제드"] }
```

| 설정 | 뜻 |
|---|---|
| `autoAccept` | 매칭 자동 수락 |
| `acceptDelaySec` | 수락 전 기다리는 초 |
| `autoBan` / `autoPick` | 자동 밴 / 자동 픽 |
| `autoLock` | 픽을 확정까지 할지 (`false`면 고르기만) |
| `hoverEarly` | 내 차례 전에 선택 예정 표시 |
| `autoSpells` / `spells` | 주문 자동 설정 / `"DEFAULT": ["점멸", "표식"]`, `"아리": ["점멸", "점화"]` (앞이 D, 뒤가 F) |
| `record` | 기록 모드 |

## 구조

- `pc/` — PC 프로그램 (Node.js, 의존성 `ws` 하나). 롤 클라이언트 내부 API(LCU, `127.0.0.1`)에 연결
  - 롤 클라이언트 **웹소켓**으로 상태 변화(게임 흐름·매칭 성사·챔피언 선택)를 구독해서 바뀔 때만 동작. 대기 중에는 클라이언트에 요청을 보내지 않음
  - `src/lcu.js` 클라이언트 찾기(실행 중인 `LeagueClientUx.exe`의 실행 인자 → 없으면 `lockfile`)와 요청
  - `src/champselect.js` 밴·픽 판단 (순수 함수)
  - `src/spells.js` 주문 설정, `src/recorder.js` 기록 모드
  - `src/events.js` 웹소켓 구독(WAMP: 구독 `[5, 이벤트]`, 수신 `[8, 이벤트, {uri, eventType, data}]`)
  - `src/main.js` 알림을 받으면 수락·밴·픽·주문 처리, 끊기면 3초마다 다시 찾기
  - `tools/lcu.js` 롤 클라이언트에 직접 요청·실시간 알림 보기 (개발용): `node tools/lcu.js GET /lol-champ-select/v1/session`, `node tools/lcu.js watch champ-select`
  - `test/` 가짜 롤 클라이언트(https + 웹소켓 알림)로 자동 테스트: `npm test`
- exe 빌드: Actions → `담타 PC 빌드` → Run workflow (`.github/workflows/damta.yml`, Node 단일 실행 파일)

## 주의

- LCU는 Riot이 공식 지원하지 않는 내부 API라서 패치 때 바뀔 수 있습니다.
- 다음 단계: 칼바람 챔피언 카드·예비 픽 교체, 중계 서버 + 폰 웹앱(QR 연결, 원격 수락, 카드·예비 픽 고르기, 주문 설정).
