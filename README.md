# GoodPlace — AI 감성 실시간 여행지 추천 웹 블로그

순수 **HTML, CSS, JavaScript(Vanilla)** 만으로 구현된 실시간 여행지 추천 웹 블로그 프로젝트입니다.
랜딩 페이지에서 원하는 국내·해외 여행지를 입력하면, 별도의 백엔드 서버나 유료 API 키 없이 브라우저에서 직접 공개 웹 검색 API를 호출하여 **대중적으로 인기 있는 명소 5곳과 실제 현장 사진**을 수집하고, 마치 직접 다녀온 것처럼 생생한 1인칭 여행 블로그 페이지로 완성해 출력합니다.

---

## 주요 기능

1. **랜딩 페이지 & 실시간 여행지 검색**
   - 국내(제주도, 경주, 부산, 여수, 강릉 등) 및 해외(교토, 파리, 로마, 방콕 등) 어떤 여행지든 자유롭게 입력 가능
   - 인기 추천 여행지 퀵 태그 제공 및 최근 생성한 여행 블로그 기록(`localStorage`) 지원
2. **실시간 웹 검색 기반 인기 명소 5곳 선정**
   - OpenStreetMap Nominatim(좌표·지역 식별) + 한국어/영어 Wikipedia Search & Geosearch API 결합
   - Wikimedia 월간 조회수(Pageviews) 및 관광 명소 적합도 스코어링을 통해 행정구역·비관광 문서를 자동 제외하고 대중적으로 사랑받는 명소 5곳 선별
3. **실시간 현장 사진 웹 검색 & 갤러리**
   - Wikipedia PageImages 및 Wikimedia Commons 이미지 검색 API를 통해 여행지 히어로 커버와 명소별 고화질 현장 사진 수집
   - 지도/아이콘/로고/저해상도 이미지를 자동 필터링하고 라이트박스(확대 보기) 및 사진 출처 표기 제공
4. **1인칭 매거진 스타일 여행 블로그 생성**
   - 시간대별 동선(아침 → 오전 → 점심 → 오후 → 노을)으로 구성된 5개 챕터 스토리텔링
   - 명소별 팩트 요약 카드, 여행 꿀팁, 지도 링크(Google Maps / OpenStreetMap), 인쇄·PDF 저장 기능

---

## 프로젝트 폴더 구조

```text
goodplace/
├── AGENTS.md                         # 프로젝트 에이전트 개발 규칙
├── README.md                         # 프로젝트 개요 및 실행 안내
├── .gitignore                        # Git 제외 패턴
├── docs/
│   ├── ARCHITECTURE.md               # 웹 검색·사진 수집·블로그 생성 아키텍처
│   └── DESIGN_SYSTEM.md              # 타이포그래피·컬러·레이아웃 디자인 시스템
├── .agents/
│   └── skills/
│       ├── travel-place-research/
│       │   └── SKILL.md              # 여행지 웹 검색 및 인기 명소 5곳 선정 스킬
│       ├── travel-photo-curator/
│       │   └── SKILL.md              # 여행지·명소 사진 웹 검색 및 품질 필터링 스킬
│       └── travel-blog-generator/
│           └── SKILL.md              # 1인칭 여행기 블로그 생성 및 검수 스킬
├── index.html                        # 메인 HTML 진입점
├── css/
│   ├── reset.css                     # 브라우저 기본 스타일 초기화
│   ├── tokens.css                    # 컬러·폰트·간격 디자인 토큰
│   ├── layout.css                    # 헤더·랜딩 히어로·반응형 그리드
│   └── blog.css                      # 블로그 본문·명소 챕터·라이트박스·인쇄 스타일
└── js/
    ├── config.js                     # API 설정, 노이즈 필터, 추천 여행지, 스토리 템플릿
    ├── webSearch.js                  # 실시간 여행지·인기 명소 5곳 웹 검색 엔진
    ├── photoSearch.js                # 실시간 사진 웹 검색 및 품질 필터링 엔진
    ├── blogComposer.js               # 5대 명소 데이터 기반 1인칭 여행 블로그 작성기
    ├── renderer.js                   # DOM 렌더링, 진행 단계 UI, 라이트박스 제어
    └── app.js                        # 앱 상태 관리, 이벤트 바인딩, 히스토리/공유 제어
```

---

## 실행 방법

순수 정적 웹 페이지이므로 별도의 빌드 과정이 필요 없습니다.

### 방법 1: 로컬 정적 서버 실행 (권장)
프로젝트 루트(`goodplace/`)에서 아래 명령 중 하나로 서버를 실행한 뒤 브라우저로 접속합니다.

```powershell
# Python 내장 서버
python -m http.server 8080
```

접속 주소: `http://localhost:8080`

### 방법 2: 브라우저에서 직접 열기
`index.html` 파일을 Chrome, Edge, Safari 등 최신 브라우저로 직접 열어도 정상 동작하도록 설계되었습니다(ES 모듈 CORS 제약을 피한 네임스페이스 스크립트 구조 적용).

> **참고**: 실시간 웹 검색 및 이미지 로드를 위해 인터넷 연결이 필요합니다.

---

## 관련 문서

- [아키텍처 설계 문서](docs/ARCHITECTURE.md)
- [디자인 시스템 명세](docs/DESIGN_SYSTEM.md)
- [에이전트 프로젝트 규칙](AGENTS.md)
