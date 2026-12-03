/**
 * 실시간 사진 웹 검색 및 큐레이션 엔진 (Wikipedia PageImages + Wikimedia Commons API)
 * 여행지 히어로 커버와 5대 명소별 현장 사진을 검색하고 비사진(지도/로고/아이콘)을 제거합니다.
 */
(function (global) {
  'use strict';

  const GoodPlace = (global.GoodPlace = global.GoodPlace || {});
  const Config = GoodPlace.Config;
  const WebSearch = GoodPlace.WebSearch;

  /**
   * HTML 태그 제거 유틸리티 (Wikimedia Commons 메타데이터 정제용)
   */
  function stripHtmlTags(raw) {
    if (!raw) {
      return '';
    }
    return String(raw)
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * URL 및 파일명이 실제 현장 사진인지 검증 (지도, SVG, 아이콘, 로고 차단)
   */
  function isValidPhotoUrl(url, title) {
    if (!url || typeof url !== 'string') {
      return false;
    }
    const target = (url + ' ' + (title || '')).toLowerCase();
    for (let i = 0; i < Config.BAD_IMAGE_PATTERNS.length; i += 1) {
      if (Config.BAD_IMAGE_PATTERNS[i].test(target)) {
        return false;
      }
    }
    return true;
  }

  /**
   * Wikimedia Commons 이미지 검색 API 호출
   * @param {string} searchQuery 검색 키워드
   * @param {number} limit 최대 조회 개수
   * @param {boolean} preferLandscape 가로형 사진 우선 여부
   * @returns {Promise<Array<{url:string, thumbUrl:string, width:number, height:number, title:string, artist:string, license:string}>>}
   */
  async function searchCommonsPhotos(searchQuery, limit, preferLandscape) {
    if (!searchQuery) {
      return [];
    }

    try {
      const url = WebSearch.buildWikiUrl(Config.API.COMMONS, {
        action: 'query',
        generator: 'search',
        gsrnamespace: '6',
        gsrsearch: searchQuery,
        gsrlimit: String(limit || 10),
        prop: 'imageinfo',
        iiprop: 'url|mime|size|extmetadata',
        iiurlwidth: '1280',
      });

      const res = await WebSearch.fetchJson(url, 8500);
      const pages = (res && res.query && res.query.pages) || [];
      const photos = [];

      pages.forEach(function (page) {
        const info = Array.isArray(page.imageinfo) && page.imageinfo[0];
        if (!info) {
          return;
        }

        // JPEG, PNG, WEBP 사진 포맷만 허용
        const mime = (info.mime || '').toLowerCase();
        if (mime !== 'image/jpeg' && mime !== 'image/png' && mime !== 'image/webp') {
          return;
        }

        const photoUrl = info.thumburl || info.url;
        if (!isValidPhotoUrl(photoUrl, page.title)) {
          return;
        }

        const width = info.thumbwidth || info.width || 0;
        const height = info.thumbheight || info.height || 0;

        // 너무 작거나 극단적인 비율(배너/세로줄) 제외
        if (width < 460 || height < 260) {
          return;
        }
        const ratio = width / height;
        if (ratio < 0.55 || ratio > 2.65) {
          return;
        }

        const meta = info.extmetadata || {};
        const artist = stripHtmlTags(meta.Artist && meta.Artist.value) || 'Wikimedia Commons';
        const license = stripHtmlTags(meta.LicenseShortName && meta.LicenseShortName.value) || 'CC';
        const cleanTitle = (page.title || '')
          .replace(/^File:/i, '')
          .replace(/\.[a-z0-9]+$/i, '')
          .replace(/_/g, ' ')
          .trim();

        photos.push({
          url: photoUrl,
          originalUrl: info.url || photoUrl,
          width: width,
          height: height,
          ratio: ratio,
          title: cleanTitle,
          artist: artist.slice(0, 50),
          license: license,
          source: 'Wikimedia Commons',
        });
      });

      // 가로형 & 고해상도 우선 정렬
      photos.sort(function (a, b) {
        const scoreA =
          (preferLandscape && a.ratio >= 1.15 ? 40 : 0) +
          (a.width >= 900 ? 15 : 0) -
          Math.abs(a.ratio - 1.5) * 10;
        const scoreB =
          (preferLandscape && b.ratio >= 1.15 ? 40 : 0) +
          (b.width >= 900 ? 15 : 0) -
          Math.abs(b.ratio - 1.5) * 10;
        return scoreB - scoreA;
      });

      return photos;
    } catch (_err) {
      return [];
    }
  }

  /**
   * 이미지 로드 실패 시 사용할 내장 여행 감성 SVG 플레이스홀더 Data URI 생성
   */
  function createFallbackSvg(labelText) {
    const safeLabel = String(labelText || 'GoodPlace Travel')
      .replace(/[<>&"']/g, '')
      .slice(0, 26);
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 750">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0%" stop-color="#234e42"/><stop offset="55%" stop-color="#3c6e60"/><stop offset="100%" stop-color="#c85a32"/>' +
      '</linearGradient></defs>' +
      '<rect width="1200" height="750" fill="url(#g)"/>' +
      '<circle cx="960" cy="180" r="95" fill="rgba(255,244,214,0.22)"/>' +
      '<path d="M0 560 Q 320 420 620 530 T 1200 470 L 1200 750 L 0 750 Z" fill="rgba(24,23,20,0.28)"/>' +
      '<path d="M0 630 Q 420 510 780 610 T 1200 570 L 1200 750 L 0 750 Z" fill="rgba(24,23,20,0.45)"/>' +
      '<text x="600" y="395" fill="#faf8f4" font-family="sans-serif" font-size="44" font-weight="600" text-anchor="middle">' +
      safeLabel +
      '</text>' +
      '<text x="600" y="448" fill="rgba(250,248,244,0.78)" font-family="sans-serif" font-size="22" text-anchor="middle">GoodPlace Travelogue</text>' +
      '</svg>';
    return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
  }

  /**
   * Commons 사진 제목/URL이 대상 키워드와 실제로 관련 있는지 점수 계산
   */
  function scorePhotoRelevance(photo, keywords) {
    if (!photo || !keywords || keywords.length === 0) return 0;
    const haystack = ((photo.title || '') + ' ' + (photo.url || '')).toLowerCase();
    let hits = 0;
    keywords.forEach(function (kw) {
      const token = String(kw || '').trim().toLowerCase();
      if (token.length >= 2 && haystack.indexOf(token) !== -1) {
        hits += 1;
      }
    });
    return hits;
  }

  /**
   * 여행지 히어로 커버 및 5대 명소별 현장 사진 일괄 수집
   * @param {object} searchResult WebSearch.searchDestinationAndTop5 반환 객체
   * @param {function} onProgress 진행 콜백
   */
  async function enrichWithPhotos(searchResult, onProgress) {
    const notify = typeof onProgress === 'function' ? onProgress : function () {};
    const dest = searchResult.destination;
    const enDest = (searchResult.enDestination || '').replace(/\s*\([^)]*\)$/, '').trim();
    const spots = searchResult.spots || [];

    notify(3, '"' + dest + '"와 5대 명소에 어울리는 실제 현장 사진을 웹에서 수집하고 있습니다...');

    // 1. 여행지 대표 풍경 사진 풀 검색 (영문명 따옴표 구문 검색으로 주제 일치 극대화)
    const destQuery = enDest
      ? '"' + enDest + '" panorama OR skyline OR view OR cityscape'
      : '"' + dest + '"';
    const destPoolRaw = await searchCommonsPhotos(destQuery, 12, true);
    const destKeywords = [enDest, dest].filter(Boolean);
    const destPool = destPoolRaw.filter(function (p) {
      return !enDest || scorePhotoRelevance(p, destKeywords) > 0;
    });

    // 2. 각 명소별 Commons 현장 사진 병렬 검색
    const spotPhotoPromises = spots.map(async function (spot) {
      const photos = [];
      const seenUrls = new Set();

      const addPhoto = function (photoObj) {
        if (!photoObj || !photoObj.url || seenUrls.has(photoObj.url)) {
          return;
        }
        seenUrls.add(photoObj.url);
        photos.push(photoObj);
      };

      // 1순위: Wikipedia 대표 이미지 (이미 유효성 필터 통과)
      if (spot.wikiThumbnail && isValidPhotoUrl(spot.wikiThumbnail, spot.title)) {
        addPhoto({
          url: spot.wikiThumbnail,
          originalUrl: spot.wikiThumbnail,
          width: spot.wikiThumbnailWidth || 1200,
          height: spot.wikiThumbnailHeight || 800,
          title: spot.title + ' 대표 전경',
          artist: 'Wikipedia',
          license: 'CC BY-SA',
          source: 'Wikipedia',
        });
      }

      // 2순위: Wikimedia Commons에서 명소 현장 사진 검색 (영문명 정확 구문 우선)
      const cleanEnSpot = (spot.enTitle || '').replace(/\s*\([^)]*\)$/, '').trim();
      const queryPrimary = cleanEnSpot
        ? '"' + cleanEnSpot + '"'
        : '"' + spot.title + '"';
      let commonsResults = await searchCommonsPhotos(queryPrimary, 8, true);

      // 파일명/제목에 명소 핵심 토큰이 포함된 고관련성 사진 우선 필터링
      const relevanceTokens = [];
      if (cleanEnSpot) {
        cleanEnSpot.split(/[\s,-]+/).forEach(function (tok) {
          if (tok.length >= 4 && !/^(the|and|of|in|de|la|le|du|des|saint)$/i.test(tok)) {
            relevanceTokens.push(tok);
          }
        });
      }
      relevanceTokens.push(spot.title);

      const relevantCommons = commonsResults.filter(function (item) {
        return scorePhotoRelevance(item, relevanceTokens) > 0;
      });

      const finalCommons = relevantCommons.length > 0 ? relevantCommons : photos.length === 0 ? commonsResults : [];
      finalCommons.slice(0, 3).forEach(function (item) {
        addPhoto(item);
      });

      return photos.slice(0, 3);
    });

    const spotPhotoLists = await Promise.all(spotPhotoPromises);

    // 각 명소에 사진 바인딩 (사진이 0장인 명소는 여행지 사진 풀에서 안전하게 보강)
    let poolCursor = 0;
    const enrichedSpots = spots.map(function (spot, idx) {
      const list = spotPhotoLists[idx] || [];
      if (list.length === 0 && destPool.length > 0) {
        const picked = destPool[poolCursor % destPool.length];
        poolCursor += 1;
        list.push(
          Object.assign({}, picked, {
            title: spot.title + ' · ' + dest + ' 풍경',
          })
        );
      }

      if (list.length === 0) {
        const svgFallback = createFallbackSvg(spot.title);
        list.push({
          url: svgFallback,
          originalUrl: svgFallback,
          width: 1200,
          height: 750,
          title: spot.title,
          artist: 'GoodPlace',
          license: '',
          source: 'GoodPlace',
        });
      }

      return Object.assign({}, spot, {
        mainPhoto: list[0],
        subPhotos: list.slice(1, 3),
        allPhotos: list,
      });
    });

    // 히어로 커버 사진 선정 (여행지 대표 위키 이미지 → Commons 가로형 풍경 → 1번 명소 대표 사진)
    let heroPhoto = null;
    const mainArt = searchResult.mainArticle;

    if (
      mainArt &&
      mainArt.thumbnail &&
      isValidPhotoUrl(mainArt.thumbnail, mainArt.pageImageName || mainArt.title) &&
      (!mainArt.thumbnailWidth ||
        !mainArt.thumbnailHeight ||
        mainArt.thumbnailWidth >= mainArt.thumbnailHeight * 1.05)
    ) {
      heroPhoto = {
        url: mainArt.thumbnail,
        originalUrl: mainArt.thumbnail,
        title: dest + ' 대표 전경',
        artist: 'Wikipedia',
        license: 'CC BY-SA',
        source: 'Wikipedia',
      };
    }

    if (!heroPhoto && destPool.length > 0) {
      heroPhoto = destPool[0];
    }

    if (!heroPhoto && enrichedSpots[0] && enrichedSpots[0].mainPhoto) {
      heroPhoto = enrichedSpots[0].mainPhoto;
    }

    if (!heroPhoto) {
      const heroFallback = createFallbackSvg(dest);
      heroPhoto = {
        url: heroFallback,
        originalUrl: heroFallback,
        title: dest,
        artist: 'GoodPlace',
        license: '',
        source: 'GoodPlace',
      };
    }

    // 전체 블로그 포토 갤러리 구성 (중복 URL 제거, 최대 9장)
    const gallerySeen = new Set();
    const gallery = [];
    const pushGallery = function (photo, spotName) {
      if (!photo || !photo.url || photo.url.indexOf('data:image/svg') === 0) {
        return;
      }
      if (gallerySeen.has(photo.url)) {
        return;
      }
      gallerySeen.add(photo.url);
      gallery.push({
        url: photo.url,
        title: spotName + (photo.title ? ' — ' + photo.title : ''),
        spotName: spotName,
        artist: photo.artist || 'Wikimedia Commons',
        license: photo.license || 'CC',
      });
    };

    enrichedSpots.forEach(function (spot) {
      spot.allPhotos.forEach(function (p) {
        pushGallery(p, spot.title);
      });
    });
    destPool.slice(0, 4).forEach(function (p) {
      pushGallery(p, dest);
    });

    return Object.assign({}, searchResult, {
      heroPhoto: heroPhoto,
      spots: enrichedSpots,
      gallery: gallery.slice(0, 9),
      fallbackPool: destPool.map(function (p) {
        return p.url;
      }),
    });
  }

  GoodPlace.PhotoSearch = {
    isValidPhotoUrl: isValidPhotoUrl,
    searchCommonsPhotos: searchCommonsPhotos,
    createFallbackSvg: createFallbackSvg,
    enrichWithPhotos: enrichWithPhotos,
  };
})(window);
