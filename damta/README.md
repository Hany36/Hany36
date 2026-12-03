# 담타

롤(League of Legends) 챔피언 선택을 대신 해 주는 개인용 프로그램입니다. 배포하지 않습니다.

- **매칭 자동 수락** (설정한 초만큼 기다렸다가 수락)
- **자동 밴**: 우선순위대로. 이미 밴·픽된 챔피언, 아군이 고르려는 챔피언, 내가 고를 챔피언은 건너뜀
- **자동 픽**: 내 포지션(탑·정글·미드·원딜·서폿)별 우선순위대로, 막히면 다음 후보 → `DEFAULT` 목록. 보유하지 않은 챔피언은 건너뜀
- **선택 예정 표시**: 내 차례 전에 고를 챔피언을 미리 띄워 아군에게 보여 줌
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

## 구조

- `pc/` — PC 프로그램 (Node.js, 의존성 없음). 롤 클라이언트 내부 API(LCU, `127.0.0.1`)에 연결
  - `src/lcu.js` 클라이언트 찾기(실행 중인 `LeagueClientUx.exe`의 실행 인자 → 없으면 `lockfile`)와 요청
  - `src/champselect.js` 밴·픽 판단 (순수 함수)
  - `src/main.js` 0.5초마다 상태 확인 후 수락·밴·픽
  - `test/` 가짜 롤 클라이언트로 자동 테스트: `npm test`
- exe 빌드: Actions → `담타 PC 빌드` → Run workflow (`.github/workflows/damta.yml`, Node 단일 실행 파일)

## 주의

- LCU는 Riot이 공식 지원하지 않는 내부 API라서 패치 때 바뀔 수 있습니다.
- 다음 단계: 중계 서버 + 폰 웹앱(원격 수락·픽창 보기), 룬·스펠 자동 설정.
