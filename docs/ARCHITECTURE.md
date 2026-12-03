# GoodPlace 아키텍처 설계 문서

## 1. 시스템 개요

GoodPlace는 백엔드 서버 없이 클라이언트 브라우저(HTML/CSS/JS)에서 직접 실시간 웹 검색과 콘텐츠 조합을 수행하는 4단계 파이프라인 아키텍처로 구성됩니다.

```text
[사용자 여행지 입력]
        │
        ▼
(1) js/webSearch.js ────▶ Nominatim API (좌표/행정 위치 확인)
        │                 + ko/en Wikipedia Search & Geosearch API
        │                 + Wikimedia Pageviews API (대중 인기도)
        │                 ──▶ 비관광 문서 필터링 & 스코어링 ──▶ 인기 명소 Top 5 선정
        ▼
(2) js/photoSearch.js ──▶ Wikipedia PageImages (명소 대표 실사)
        │                 + Wikimedia Commons Image Search API
        │                 ──▶ 비사진(지도/SVG/로고) 제거 & 해상도 검증 ──▶ 히어로 + 명소별 갤러리 확보
        ▼
(3) js/blogComposer.js ─▶ 5대 명소 팩트 추출 + 시간대별 동선 배치(아침~노을)
        │                 + 1인칭 여행기 스토리텔링 생성 + 여행 꿀팁/지도 링크 조합
        ▼
(4) js/renderer.js ─────▶ 매거진 스타일 블로그 DOM 렌더링 + 라이트박스 + 인쇄/히스토리
```

---

## 2. 모듈별 역할 명세

| 파일 | 네임스페이스 | 핵심 책임 |
| :--- | :--- | :--- |
| `js/config.js` | `GoodPlace.Config` | API 베이스 URL, 검색 파라미터, 노이즈 제외 키워드, 관광지 가산 키워드, 추천 여행지 목록 |
| `js/webSearch.js` | `GoodPlace.WebSearch` | 여행지 기본 정보 탐색, 병렬 다중 쿼리 검색, 지오서치, 월간 조회수 기반 인기도 정렬, 5대 명소 확정 |
| `js/photoSearch.js` | `GoodPlace.PhotoSearch` | 대표 이미지 추출, Commons 고화질 현장 사진 검색, 확장자·비율·메타데이터 기반 품질 필터링 |
| `js/blogComposer.js` | `GoodPlace.BlogComposer` | 위키 팩트를 자연스러운 1인칭 여행 에세이로 변환, 5단계 하루 여행 코스(시간대·포토팁·소요시간) 생성 |
| `js/renderer.js` | `GoodPlace.Renderer` | 랜딩 뷰/로딩 타임라인/블로그 뷰 전환, HTML 이스케이프 기반 안전한 DOM 렌더링, 라이트박스 모달 |
| `js/app.js` | `GoodPlace.App` | 폼 제출·추천 태그 클릭·URL 해시(`#q=제주도`)·최근 블로그 히스토리(`localStorage`)·공유/인쇄 제어 |

---

## 3. 외부 공개 웹 검색 API 연동 전략

모든 외부 호출은 브라우저 CORS 정책을 공식 지원하는 무료 공개 엔드포인트만 사용합니다.

1. **OpenStreetMap Nominatim** (`https://nominatim.openstreetmap.org/search`)
   - 입력된 여행지의 중심 좌표(`lat`, `lon`), 영문/한국어 정규 지명, 국가 정보를 조회합니다.
2. **Wikipedia Action API** (`https://ko.wikipedia.org/w/api.php?origin=*` / `en.wikipedia.org`)
   - `list=search`: `<여행지> 관광지`, `<여행지> 명소` 등 주제별 검색으로 대표 랜드마크 후보 수집
   - `list=geosearch`: 여행지 중심 반경 내 실제 등재된 랜드마크 후보 수집
   - `prop=extracts|pageimages|coordinates|info|categories|pageprops`: 본문 요약, 대표 사진, 좌표, 문서 길이, 분류 일괄 조회
3. **Wikimedia Pageviews REST API** (`https://wikimedia.org/api/rest_v1/metrics/pageviews/...`)
   - 후보 명소의 최근 월간 조회수를 조회하여 대중적 인기도를 수치화합니다.
4. **Wikimedia Commons Action API** (`https://commons.wikimedia.org/w/api.php?origin=*`)
   - `generator=search&gsrnamespace=6`: 여행지 히어로 이미지 및 각 명소별 현장 사진 추가 수집

---

## 4. 장애 대응 및 품질 가드레일

- **부분 실패 허용 (`Promise.allSettled`)**: Nominatim 또는 Pageviews API 중 일부가 일시 지연되거나 응답하지 않더라도 Wikipedia 기본 검색 결과와 문서 길이/이미지 점수로 중단 없이 5대 명소를 선정합니다.
- **중복 및 비관광 문서 제거**: 동일 명소의 중복 표기, 행정구역(시/군/구/읍/면/동), 학교, 역/공항, 인물, 사건, 목록 문서를 정규식과 위키 분류(categories)로 다중 필터링합니다.
- **이미지 안전망**: 이미지 URL 로드 실패 시 동일 여행지 갤러리 풀 → SVG 여행 일러스트 폴백 순으로 대체하여 깨진 이미지가 화면에 노출되지 않도록 합니다.
