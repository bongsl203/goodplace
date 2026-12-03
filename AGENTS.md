# GoodPlace 프로젝트 에이전트 가이드라인 (AGENTS.md)

이 문서는 `goodplace` 여행지 추천 웹 블로그 프로젝트를 유지보수·확장할 때 준수해야 하는 기술 규칙과 작업 기준을 정의합니다.

## 1. 기술 스택 제약

- **순수 웹 표준 전용**: 프레임워크(React, Vue 등), 번들러(Webpack, Vite 등), CSS 전처리기를 도입하지 않고 순수 **HTML5, CSS3, Vanilla JavaScript(ES6+)** 만 사용합니다.
- **무설치 실행 보장**: 로컬 정적 서버(`http://localhost`)와 파일 직접 열기(`file://`) 양쪽 모두에서 오류 없이 동작하도록 전역 네임스페이스(`window.GoodPlace`) 기반 스크립트 로딩을 유지합니다.
- **API 키 무의존 원칙**: 기본 검색 기능은 브라우저에서 CORS를 지원하는 무료 공개 API(Wikipedia Action API, Wikimedia REST Pageviews API, Wikimedia Commons API, OpenStreetMap Nominatim API)를 사용합니다.

## 2. 핵심 기능 불변 조건

1. 랜딩 페이지에는 여행 장소를 입력받는 검색 창이 항상 명확하게 노출되어야 합니다.
2. 사용자가 여행지를 입력하면 실시간 웹 검색을 수행하여 대중적으로 인기 있는 명소 **5곳**을 선정합니다.
3. 선정된 5곳의 명소와 실제 웹 검색 사진으로 1인칭 여행기 형식의 블로그 페이지를 렌더링합니다.
4. 행정구역·학교·병원·정치인·사건 등 비관광 문서 및 지도·아이콘·SVG 같은 비사진 이미지는 자동 필터링합니다.

## 3. 코드 및 UI 스타일 기준

- 모든 UI 텍스트, 주석, 문서, 에러 메시지는 자연스러운 **한국어**로 작성합니다.
- 외부 데이터(위키백과 요약, 이미지 캡션 등)를 DOM에 삽입할 때는 반드시 HTML 이스케이프 처리하여 XSS를 방지합니다.
- 모든 사진에는 `alt` 속성과 로드 실패(`onerror`) 대비 폴백 처리, 그리고 저작권/출처 표시를 제공합니다.
- 모바일(375px), 태블릿(768px), 데스크톱(1280px+) 반응형 레이아웃을 유지합니다.

## 4. 프로젝트 스킬 활용

작업 성격에 따라 `.agents/skills/` 아래의 전용 스킬을 참조하여 일관된 품질을 유지합니다.

- 명소 검색 알고리즘 개선 시: `.agents/skills/travel-place-research/SKILL.md`
- 사진 수집 및 품질 필터링 개선 시: `.agents/skills/travel-photo-curator/SKILL.md`
- 블로그 스토리텔링·레이아웃 개선 시: `.agents/skills/travel-blog-generator/SKILL.md`
