# PRO DRAFT — League Broadcast & SoloQ Draft Overlay

솔로/듀오 랭크와 LCK · Worlds 토너먼트 대회 두 가지 밴픽 포맷을 모두 지원하는 로컬 LCU 연동 방송형 밴픽 오버레이입니다.

## 주요 기능

- **듀오/랭크 버전 vs 대회 버전 선택**:
  - **대회 버전 (`Tournament Draft`)**: LCK / Worlds 공식 20스텝 교차 밴·픽(`1차 밴 3+3 → 1차 픽 6 → 2차 밴 2+2 → 2차 픽 4`), 3+2 분리 밴 슬롯, 실제 Worlds/LCK 명경기(`T1 vs BLG`, `T1 vs DRX`, `T1 vs GEN`, `GEN vs HLE`) 로스터 및 밴픽 결과 재현
  - **듀오/랭크 버전 (`Solo/Duo`)**: 10인 동시 밴(상대 밴 페이즈 종료 시 동시 공개) + 스네이크 픽, 상대팀 포지션 비공개(`PICK 1~5`)
  - **실전 LCU 자동 판별**: 실제 롤 클라이언트(`OnJsonApiEvent_lol-champ-select_v1_session` WebSocket)에서 들어오는 세션 구조에 따라 두 포맷을 자동 전환
- **단색 스위스/오피스 미니멀 UI & 월즈 스타일 모션**:
  - 상단 블랙 레이어(타이머 + 6px 진행 게이지 + 리그 로고 + `◀ BLUE PICK` / `RED PICK ▶` 턴 화살표)
  - 중앙 풀컬러 피처드 스테이지: 픽 확정 시 `clip-path` 마스크 스윕 & 자간 스냅, 밴 확정 시 수직 중앙선 좌우 분할 이탈 모션
  - 하단 `5 : 중앙 매치업 : 5` 가로형 HUD (스펠 숨김, 세로 로딩 일러스트)
- **키네틱 슬로건 인트로 & 랜덤 대회 BGM**:
  - `LCK`, `LPL`, `MSI`, `Worlds` 역대 공식 슬로건 단어별 슬램 인트로 → 리그 아이콘 등장과 동시에 랜덤 BGM 재생
  - 픽·밴 확정 시 한국어 챔피언 대사(VO) 연속 재생 지원, 밴픽 종료 시 부드러운 페이드 아웃
- **LCU 디버거 (`D` 키)**:
  - 토너먼트 단계별 데이터 주입 및 실제 `/lol-champ-select/v1/session` JSON 인스펙터

## 실행 방법

1. [Node.js](https://nodejs.org/) 설치 (외부 npm 패키지 설치 불필요)
2. `start.bat` 실행 또는 터미널에서:
   ```bash
   node server.js
   ```
3. 브라우저에서 `http://localhost:3456` 접속

## 단축키

- `Space`: 미리보기 재시작 (인트로 + 새 랜덤 BGM)
- `L` / `S`: 실전 중계 / 미리보기 전환
- `I`: 인트로 다시보기
- `D`: LCU 디버그 패널 열기/닫기
- `F`: 전체화면 전환
- 마우스를 화면 최상단으로 올리면 컨트롤 바가 나타납니다.
