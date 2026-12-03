---
name: travel-photo-curator
description: >-
  여행지 히어로 커버와 5대 명소별 현장 사진을 웹 검색(Wikipedia PageImages,
  Wikimedia Commons API)으로 수집하고 품질·해상도·저작권을 필터링할 때 사용합니다.
---

# 여행지 사진 웹 검색 및 큐레이션 스킬

이 스킬은 입력된 여행지와 선정된 5곳의 명소에 어울리는 **실제 현장 사진**을 웹 검색으로 수집하고, 블로그에 적합하지 않은 이미지(지도, 로고, 아이콘, 저해상도)를 걸러내는 절차를 정의합니다.

## 핵심 구현 위치

- 사진 검색 및 필터링 엔진: [photoSearch.js](../../../js/photoSearch.js)
- 라이트박스 및 이미지 폴백 렌더링: [renderer.js](../../../js/renderer.js)

## 사진 수집 및 품질 검증 절차

1. **히어로 커버 사진 확보**
   - 여행지 메인 Wikipedia 문서의 고화질 대표 사진(`pithumbsize=1600`)을 우선 조회합니다.
   - 가로 비율(landscape, `width >= height * 1.1`)의 고화질 풍경 사진을 선호하며, 부적합할 경우 Wikimedia Commons에서 `"<여행지> landscape OR view OR skyline"` 쿼리로 보강합니다.
2. **명소별 사진 세트 수집 (명소당 1~3장)**
   - 1순위: 해당 명소 Wikipedia 문서의 `pageimages` (`pithumbsize=1200`).
   - 2순위: Wikimedia Commons `generator=search&gsrnamespace=6`으로 `"<명소명>"` 및 `"<명소명> <여행지>"`를 검색해 추가 현장 사진을 확보합니다.
3. **비사진 이미지 차단 규칙**
   - 파일명/MIME 검사: `.svg`, `.pdf`, `.ogv`, `.webm`, `.tif` 제외 (`image/jpeg`, `image/png`, `image/webp`만 허용).
   - 패턴 차단: 파일명에 `map`, `locator`, `flag`, `coat_of_arms`, `emblem`, `logo`, `icon`, `diagram`, `chart`, `stamp`, `seal`, `signature`, `route`, `지도`, `노선도`, `휘장`, `로고` 등이 포함된 이미지는 제외합니다.
   - 최소 해상도 기준: 가로 480px 이상, 세로 300px 이상을 권장합니다.
4. **출처 표기 및 안전 폴백**
   - Wikimedia Commons `extmetadata`에서 작가(`Artist`) 및 라이선스(`LicenseShortName`)를 추출해 사진 캡션과 라이트박스에 표기합니다.
   - 네트워크 오류 등으로 이미지 로드가 실패하면 동일 여행지 사진 풀 또는 내장 SVG 일러스트로 자동 폴백합니다.

## 검증 체크리스트

- 생성된 블로그에서 깨진 이미지(`naturalWidth === 0`)가 0건인지 확인합니다.
- 히어로 커버 및 5개 명소 모두에 지도/로고가 아닌 실제 여행지 사진이 표시되는지 확인합니다.
- 사진 클릭 시 라이트박스가 열리고 출처 정보가 올바르게 표시되는지 확인합니다.
