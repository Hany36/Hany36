# 냥배달 인수인계

다른 PC나 다른 Claude 세션에서 pull한 뒤 바로 이어가기 위한 메모입니다. 앱 소개는 [README.md](README.md)에 있습니다.

## 바로 시작

```
git clone https://github.com/Hany36/Hany36.git
cd Hany36/nyang/transfer
npm install
npm run build
npm run dev
```

Node.js가 필요합니다. 고양이만 볼 때는 `nyang/cat/index.html`을 더블클릭하면 됩니다.

## 정해진 것

- 폰은 갤럭시. 같은 Wi-Fi가 아니어도 되도록 인터넷으로 전송하고, 전송 기록은 남기지 않기.
- 고양이는 랙돌. 앞발로 톡톡 두 번 건드리다 냥냥펀치로 떨어뜨리면 PC에 통 하고 떨어지기.
- 분위기는 밤하늘 남색과 살구색, 말랑하고 부드러운 움직임.
- 부르르 털기는 어색해서 뺐음. 다시 넣지 않기.
- 털 기본값: 길이 최대, 찰랑임 0.9, 양 최대.
- 모델 수정은 Tripo를 다시 돌리지 않고 코드나 Blender로 하기.

## 지금 상태

| 부분 | 상태 |
|---|---|
| 3D 고양이 (`cat/`) | 완료. PC(내장 그래픽)에서 약 60fps |
| 암호화 전송 (`transfer/`) | PC 안에서 공유를 흉내 내 사진 2장과 링크 1개 도착 확인 |
| 실제 갤럭시에서 사진 보내기 | 임시 주소로 PC에 도착함 (2026-12-23) |
| 실제 갤럭시 설치와 공유 메뉴 | Chrome으로 열어 설치하면 갤러리 공유로 바로 보내짐 (2026-12-23). 링크 공유는 시험 전 |
| 고양이와 전송 합치기 | 시작 전. 폰 화면의 고양이는 그림이고, 펀치로 떨어지는 사진은 연습용 |
| PC 바탕화면 앱 (Electron) | 시작 전 |

## 다음 순서

1~6번의 갤럭시 시험은 2026-12-23에 끝났습니다. 이제 7번부터 진행합니다. 1~6번은 다시 시험할 때 참고합니다.

1. 갤럭시에서 https://hany36.github.io/Hany36/nyang/cat/ 를 열어 고양이가 부드러운지 보기
2. 위의 "바로 시작"으로 전송 서버 켜기
3. 사용자에게 확인받고 [cloudflared](https://github.com/cloudflare/cloudflared/releases)를 받아 임시 주소 열기: `cloudflared tunnel --url http://127.0.0.1:8787`
4. PC에서 `http://localhost:8787/pc#host=<임시 주소>`를 열어 QR 띄우기
5. 갤럭시 Chrome으로 QR을 열고 홈 화면에 설치한 뒤, 갤러리에서 공유 → 냥배달
6. 시험이 끝나면 임시 주소 끄기
7. 고양이와 전송 합치기 (다음 작업)
8. 계속 쓸 서버는 Cloudflare에 올리기. R2에 카드 등록이 필요한지는 확인 전

## 코드 길잡이

- `cat/src/main.js`: 털, 눈, 뼈대, 동작 전부. 펀치 순서와 시간은 `pose()`의 `TAP1`, `TAP2`, `HITT`, 다리 계산은 `solve()`.
- `cat/src/prep.py`: 매끈하게 편 몸, 털 방향과 길이, 색 보정, 뼈 가중치를 계산해 `d.json` 생성. `cat/src`에서 실행(numpy, scipy, pillow).
- `cat/src/build.mjs`: 전부 합쳐 `cat/index.html` 생성. `index.html`은 직접 고치지 않기.
- `transfer/public/sw.js`: 갤럭시 공유를 폰 안에서 먼저 받아 두는 곳.
- `transfer/src/box.js`: 암호화와 전송 형식. `worker.js`: 임시 보관 서버. `phone.js`, `pc.js`: 양쪽 화면.

## 알려진 문제

- 삼성 인터넷으로 열면 홈 화면 설치가 안 되어 공유 메뉴도 쓸 수 없었음. 갤럭시의 기본 브라우저를 Chrome으로 바꾸고 QR을 찍으면 됨. Chrome으로 열라는 안내를 폰 화면에 넣을 예정.
- PC 받기 화면을 새로고침하면 받은 사진이 사라짐. 자동 저장 필요.
- 임시 주소는 켤 때마다 바뀌어, 폰에서 다시 설치해야 함.
- 못 받은 사진은 PC가 목록을 확인할 때 7일 지난 것만 지움. 실제 서버에는 R2 수명 규칙도 걸기.
- 볼 옆에 어두운 털이 조금 남아 있음.
