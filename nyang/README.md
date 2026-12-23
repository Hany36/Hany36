# 냥배달 (개발 중)

갤럭시에서 사진이나 링크를 공유하면, 3D 랙돌 고양이가 앞발로 톡톡 건드리다 냥냥펀치로 떨어뜨리고 PC에서 받는 개인용 전송 앱입니다. 메신저의 "나에게 보내기"처럼 기록이 남는 것이 번거로워서 만들고 있습니다.

**[고양이 바로 만나기](https://hany36.github.io/Hany36/nyang/cat/)** (약 5MB)

| 털과 눈 | 톡톡, 냥냥펀치 |
|---|---|
| ![털을 심은 랙돌](docs/cat.jpg) | ![앞발로 사진을 건드리다 떨어뜨리는 장면](docs/punch.jpg) |

## 고양이 (`cat/`)

영상이 아니라 브라우저에서 실시간으로 움직이는 3D입니다. three.js와 직접 쓴 셰이더로 만들었습니다.

- **털**: PC에서 최대 33만 가닥, 휴대폰에서 9만 가닥을 인스턴싱으로 그립니다. 가닥마다 표면의 털 방향을 따라 휘고 뭉칩니다.
- **찰랑임**: 몸 표면의 스프링 700개가 움직임, 바람, 쓰다듬기에 반응하고, 털은 가까운 스프링 3개를 따라갑니다.
- **뼈대**: 뼈 19개. 다리는 2관절 역운동학(IK)으로 계산해 걸을 때 발이 바닥에 붙습니다.
- **접촉**: 앞발 끝의 실제 위치를 재서, 사진을 뚫지 않고 밀어냅니다.

고치기: `cat/src`에서 `npm install`, `npm run build`. 털 방향, 길이, 뼈 연결은 `prep.py`(numpy, scipy, pillow)로 다시 계산합니다.

## 전송 (`transfer/`)

- 휴대폰은 공유 메뉴에 등록되는 PWA(Web Share Target), 서버는 Cloudflare Worker와 R2입니다.
- 사진은 휴대폰에서 AES-GCM으로 암호화한 뒤 보냅니다. 열쇠는 PC가 띄운 QR 코드로만 전달되어 서버는 내용을 볼 수 없습니다.
- PC가 받으면 서버에서 바로 지웁니다.

간단히 켜기(Windows): `transfer`에서 `npm install`을 한 번 하고 [cloudflared](https://github.com/cloudflare/cloudflared/releases/latest)를 다운로드 폴더에 둔 뒤, `nyang.vbs`를 더블클릭합니다. 시계 옆에 고양이 아이콘이 생기고(오른쪽 클릭으로 끄기), 브라우저에 뜬 QR을 폰으로 찍고 사진을 고르면 됩니다.

개발용 실행: `transfer`에서 `npm install`, `npm run build`, `npm run dev`를 한 뒤 `http://localhost:8787/pc`를 엽니다.

## 진행 상황

- [x] 랙돌 모델, 털, 뼈대, 걷기, 점프, 냥냥펀치
- [x] 암호화 전송 시험판 (PC 안에서 확인)
- [x] 실제 갤럭시의 공유 메뉴에서 보내기 (Chrome으로 설치)
- [x] 고양이와 전송 합치기
- [ ] PC 바탕화면 앱

이어서 작업할 때는 [HANDOFF.md](HANDOFF.md)를 보세요.

## 만든 도구

기획과 디자인 방향은 Hany36이 정했고, 코드는 Claude Code와 함께 만들었습니다. 고양이의 원본 그림은 Gemini, 첫 3D 모델은 Tripo로 생성한 뒤 Blender와 코드로 고쳤습니다. 저장소의 MIT 라이선스는 코드에만 적용되고, 생성된 그림과 모델(`cat/src/m.npz`, `d.json`, `tex_fix.png`, `cat/index.html`에 포함된 모델, 아이콘)에는 각 서비스의 약관이 적용됩니다.
