/**
 * 실시간 웹 검색 엔진 (OpenStreetMap Nominatim + 한국어/영어 Wikipedia + Wikimedia Pageviews)
 * 입력된 여행지의 기본 정보와 대중적으로 인기 있는 대표 명소 5곳을 선별합니다.
 */
(function (global) {
  'use strict';

  const GoodPlace = (global.GoodPlace = global.GoodPlace || {});
  const Config = GoodPlace.Config;

  /**
   * 타임아웃을 적용한 JSON fetch 유틸리티
   * @param {string} url 요청 URL
   * @param {number} timeoutMs 타임아웃(ms)
   * @returns {Promise<any>}
   */
  async function fetchJson(url, timeoutMs) {
    const ms = timeoutMs || 9000;
    const controller = new AbortController();
    const timer = setTimeout(function () {
      controller.abort();
    }, ms);

    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
        },
      });
      if (!response.ok) {
        throw new Error('HTTP ' + response.status);
      }
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Wikipedia Action API URL 빌더
   */
  function buildWikiUrl(baseUrl, params) {
    const query = new URLSearchParams(
      Object.assign(
        {
          format: 'json',
          formatversion: '2',
          origin: '*',
        },
        params
      )
    );
    return baseUrl + '?' + query.toString();
  }

  /**
   * 사용자 입력 여행지 문자열 정제
   */
  function normalizeDestination(rawInput) {
    let cleaned = String(rawInput || '').trim().replace(/\s+/g, ' ');
    Config.QUERY_CLEAN_PATTERNS.forEach(function (pattern) {
      cleaned = cleaned.replace(pattern, '').trim();
    });
    return cleaned;
  }

  /**
   * OpenStreetMap Nominatim API로 여행지 중심 좌표 및 위치 메타데이터 조회
   */
  async function fetchDestinationGeo(destination) {
    try {
      const url =
        Config.API.NOMINATIM +
        '?' +
        new URLSearchParams({
          q: destination,
          format: 'jsonv2',
          limit: '3',
          'accept-language': 'ko,en',
          addressdetails: '1',
        }).toString();

      const data = await fetchJson(url, 7000);
      if (!Array.isArray(data) || data.length === 0) {
        return null;
      }

      // 도시/행정구역/섬/관광지역 성격의 결과 우선 선택
      const best =
        data.find(function (item) {
          return (
            item.class === 'boundary' ||
            item.class === 'place' ||
            item.type === 'island' ||
            item.type === 'city'
          );
        }) || data[0];

      return {
        lat: parseFloat(best.lat),
        lon: parseFloat(best.lon),
        displayName: best.display_name || destination,
        country: (best.address && best.address.country) || '',
        countryCode: (best.address && best.address.country_code) || '',
        state: (best.address && (best.address.state || best.address.province || best.address.city)) || '',
      };
    } catch (_err) {
      return null;
    }
  }

  /**
   * 여행지 자체의 한국어 위키백과 대표 문서 조회 (동음이의어 자동 회피 + 시/군/도 직접 매칭 + 좌표 일치 우선)
   */
  async function fetchDestinationMainArticle(destination, geoInfo) {
    try {
      const searchQueries = [destination, destination + ' 도시 OR 지역 OR 행정구역 OR 섬'];
      const searchPromises = searchQueries.map(function (q) {
        const url = buildWikiUrl(Config.API.KO_WIKI, {
          action: 'query',
          list: 'search',
          srsearch: q,
          srlimit: '6',
        });
        return fetchJson(url, 8000);
      });

      const searchResults = await Promise.allSettled(searchPromises);
      const titleSet = new Set();

      // 정확한 행정 지명 문서(예: 경주시, 부산광역시, 제주특별자치도, 파리 (프랑스))를 최우선 후보로 직결 포함
      const directCandidates = [
        destination,
        destination + '시',
        destination + '군',
        destination + '광역시',
        destination + '특별시',
        destination + '특별자치도',
        destination + '특별자치시',
      ];
      if (geoInfo && geoInfo.country) {
        directCandidates.push(destination + ' (' + geoInfo.country + ')');
      }
      directCandidates.forEach(function (t) {
        titleSet.add(t);
      });

      searchResults.forEach(function (res) {
        if (res.status !== 'fulfilled' || !res.value || !res.value.query) return;
        (res.value.query.search || []).forEach(function (hit) {
          if (hit.title) titleSet.add(hit.title);
        });
      });

      const candidateTitles = Array.from(titleSet).slice(0, 18);
      if (candidateTitles.length === 0) {
        return null;
      }

      const detailUrl = buildWikiUrl(Config.API.KO_WIKI, {
        action: 'query',
        titles: candidateTitles.join('|'),
        prop: 'extracts|pageimages|coordinates|langlinks|info|pageprops|categories',
        exintro: '1',
        explaintext: '1',
        exsentences: '4',
        piprop: 'thumbnail|name',
        pithumbsize: '1600',
        lllang: 'en',
        cllimit: '20',
        clshow: '!hidden',
        inprop: 'url',
        redirects: '1',
      });

      const detailRes = await fetchJson(detailUrl, 8000);
      const pages = (detailRes && detailRes.query && detailRes.query.pages) || [];
      const normalized = destination.replace(/\s+/g, '');

      let bestPage = null;
      let bestScore = -9999;

      pages.forEach(function (page) {
        if (!page || page.missing || !page.title) return;

        // 동음이의어 문서 강력 제외
        if (page.pageprops && Object.prototype.hasOwnProperty.call(page.pageprops, 'disambiguation')) {
          return;
        }
        const extract = (page.extract || '').trim();
        const cats = (page.categories || [])
          .map(function (c) {
            return (c.title || '').replace(/^분류:/, '');
          })
          .join(' ');

        if (
          cats.indexOf('동음이의') !== -1 ||
          /다음을\s*가리킨다|다음을\s*뜻한다|동음이의어/.test(extract)
        ) {
          return;
        }
        // 생물/인물/작품 문서 제외
        if (/(곤충|포유류|조류|생물|출생|사망|영화|드라마|소설|음반|노래)/.test(cats)) {
          return;
        }

        let score = 0;
        const cleanTitle = page.title.replace(/\s+/g, '');
        const baseTitle = page.title.replace(/\s*\([^)]*\)$/, '').replace(/\s+/g, '');

        if (cleanTitle === normalized || baseTitle === normalized) {
          score += 150;
        } else if (
          cleanTitle === normalized + '시' ||
          cleanTitle === normalized + '군' ||
          cleanTitle === normalized + '광역시' ||
          cleanTitle === normalized + '특별시' ||
          cleanTitle === normalized + '특별자치도' ||
          cleanTitle === normalized + '특별자치시'
        ) {
          score += 190;
        } else if (cleanTitle.indexOf(normalized) === 0) {
          score += 15;
        }

        const pageCoord =
          Array.isArray(page.coordinates) && page.coordinates[0]
            ? { lat: page.coordinates[0].lat, lon: page.coordinates[0].lon }
            : null;

        if (pageCoord) {
          score += 30;
          if (geoInfo && Number.isFinite(geoInfo.lat) && Number.isFinite(geoInfo.lon)) {
            const dist = haversineKm(geoInfo.lat, geoInfo.lon, pageCoord.lat, pageCoord.lon);
            if (dist <= 60) {
              score += 110;
            } else if (dist <= 200) {
              score += 45;
            } else {
              score -= 60;
            }
          }
        }

        // 국가명 일치 가산 (예: 파리 (프랑스) + geoInfo.country === '프랑스')
        if (geoInfo && geoInfo.country) {
          if (page.title.indexOf(geoInfo.country) !== -1 || extract.indexOf(geoInfo.country) !== -1) {
            score += 45;
          }
        }

        if (/(도시|수도|섬|행정|관광|특별자치도|광역시|특별시|자치시|프랑스|일본|대한민국|이탈리아|스페인)/.test(cats + ' ' + extract.slice(0, 120))) {
          score += 25;
        }

        if (score > bestScore) {
          bestScore = score;
          bestPage = page;
        }
      });

      if (!bestPage || bestScore < 10) {
        return null;
      }

      const enTitle =
        Array.isArray(bestPage.langlinks) && bestPage.langlinks[0] ? bestPage.langlinks[0].title : '';
      const coord =
        Array.isArray(bestPage.coordinates) && bestPage.coordinates[0]
          ? { lat: bestPage.coordinates[0].lat, lon: bestPage.coordinates[0].lon }
          : null;

      return {
        title: bestPage.title,
        enTitle: enTitle,
        extract: (bestPage.extract || '').trim(),
        pageUrl:
          bestPage.fullurl || 'https://ko.wikipedia.org/wiki/' + encodeURIComponent(bestPage.title),
        thumbnail: bestPage.thumbnail ? bestPage.thumbnail.source : '',
        thumbnailWidth: bestPage.thumbnail ? bestPage.thumbnail.width : 0,
        thumbnailHeight: bestPage.thumbnail ? bestPage.thumbnail.height : 0,
        pageImageName: bestPage.pageimage || '',
        coord: coord,
      };
    } catch (_err) {
      return null;
    }
  }

  /**
   * 여행지 대표 위키 문서의 '관광/명소/문화재' 섹션에 걸린 내부 링크를 추출
   * 대중적으로 가장 대표적인 랜드마크 후보를 높은 정확도로 확보합니다.
   */
  async function fetchTourismSectionLinks(mainArticleTitle) {
    if (!mainArticleTitle) {
      return [];
    }

    try {
      const secUrl = buildWikiUrl(Config.API.KO_WIKI, {
        action: 'parse',
        page: mainArticleTitle,
        prop: 'sections',
        redirects: '1',
      });
      const secRes = await fetchJson(secUrl, 7000);
      const sections = (secRes && secRes.parse && secRes.parse.sections) || [];

      const tourismSections = sections
        .filter(function (s) {
          return Config.TOURISM_SECTION_PATTERN.test(s.line || '');
        })
        .slice(0, 3);

      if (tourismSections.length === 0) {
        return [];
      }

      const linkPromises = tourismSections.map(function (sec) {
        const parseUrl = buildWikiUrl(Config.API.KO_WIKI, {
          action: 'parse',
          page: mainArticleTitle,
          section: sec.index,
          prop: 'links',
          redirects: '1',
        });
        return fetchJson(parseUrl, 7000);
      });

      const results = await Promise.allSettled(linkPromises);
      const titles = [];
      const tourismSubPages = [];

      results.forEach(function (res) {
        if (res.status !== 'fulfilled' || !res.value || !res.value.parse) {
          return;
        }
        const links = res.value.parse.links || [];
        links.forEach(function (link) {
          if (link.ns === 0 && link.exists && link.title) {
            if (/의\s*(관광|명소|문화재)/.test(link.title)) {
              tourismSubPages.push(link.title);
            } else {
              titles.push(link.title);
            }
          }
        });
      });

      // '파리의 관광' 같은 전용 관광 하위 문서가 연결돼 있으면 내부 명소 링크까지 자동 확장 수집
      if (tourismSubPages.length > 0) {
        const subUrl = buildWikiUrl(Config.API.KO_WIKI, {
          action: 'parse',
          page: tourismSubPages[0],
          prop: 'links',
          redirects: '1',
        });
        try {
          const subRes = await fetchJson(subUrl, 7000);
          const subLinks = (subRes && subRes.parse && subRes.parse.links) || [];
          subLinks.forEach(function (link) {
            if (link.ns === 0 && link.exists && link.title) {
              titles.push(link.title);
            }
          });
        } catch (_err) {
          // 무시
        }
      }

      return Array.from(new Set(titles)).slice(0, 35);
    } catch (_err) {
      return [];
    }
  }

  /**
   * 한국어 Wikipedia 다중 텍스트 검색으로 명소 후보 수집
   */
  async function searchKoWikiCandidates(destination) {
    const queries = [
      destination + ' 관광지 명소',
      destination + ' 해수욕장 OR 박물관 OR 공원 OR 사찰 OR 전망대 OR 유적',
      destination + ' 타워 OR 궁전 OR 성당 OR 시장 OR 마을 OR 거리 OR 폭포 OR 산',
    ];

    const promises = queries.map(function (q) {
      const url = buildWikiUrl(Config.API.KO_WIKI, {
        action: 'query',
        list: 'search',
        srsearch: q,
        srlimit: '15',
      });
      return fetchJson(url, 8000);
    });

    const results = await Promise.allSettled(promises);
    const titles = [];

    results.forEach(function (res) {
      if (res.status !== 'fulfilled' || !res.value || !res.value.query) {
        return;
      }
      const hits = res.value.query.search || [];
      hits.forEach(function (hit) {
        if (hit.title) {
          titles.push(hit.title);
        }
      });
    });

    return Array.from(new Set(titles));
  }

  /**
   * 좌표 기반 Wikipedia Geosearch로 주변 실제 랜드마크 후보 수집
   */
  async function searchGeoCandidates(coord) {
    if (!coord || !Number.isFinite(coord.lat) || !Number.isFinite(coord.lon)) {
      return [];
    }

    try {
      const url = buildWikiUrl(Config.API.KO_WIKI, {
        action: 'query',
        list: 'geosearch',
        gscoord: coord.lat + '|' + coord.lon,
        gsradius: '10000',
        gslimit: '35',
      });
      const res = await fetchJson(url, 7000);
      const list = (res && res.query && res.query.geosearch) || [];
      return list.map(function (item) {
        return item.title;
      });
    } catch (_err) {
      return [];
    }
  }

  /**
   * 해외 여행지이거나 한국어 후보가 부족할 때 영어 Wikipedia에서 명소 검색 후 한국어 제목 매핑
   */
  async function searchEnWikiFallback(enDestination) {
    if (!enDestination) {
      return [];
    }

    try {
      const searchUrl = buildWikiUrl(Config.API.EN_WIKI, {
        action: 'query',
        list: 'search',
        srsearch: enDestination + ' tourist attraction OR landmark OR museum OR temple OR palace',
        srlimit: '15',
      });
      const res = await fetchJson(searchUrl, 8000);
      const hits = (res && res.query && res.query.search) || [];
      if (hits.length === 0) {
        return [];
      }

      const titles = hits.map(function (h) {
        return h.title;
      });

      const langUrl = buildWikiUrl(Config.API.EN_WIKI, {
        action: 'query',
        titles: titles.join('|'),
        prop: 'langlinks',
        lllang: 'ko',
        lllimit: '50',
      });
      const langRes = await fetchJson(langUrl, 8000);
      const pages = (langRes && langRes.query && langRes.query.pages) || [];

      const koTitles = [];
      pages.forEach(function (p) {
        if (Array.isArray(p.langlinks) && p.langlinks[0] && p.langlinks[0].title) {
          koTitles.push(p.langlinks[0].title);
        }
      });

      return Array.from(new Set(koTitles));
    } catch (_err) {
      return [];
    }
  }

  /**
   * 제목 기준 비관광 문서 빠른 1차 필터링
   */
  function isExcludedTitle(title, destination, mainArticleTitle) {
    if (!title || title.length < 2) {
      return true;
    }

    const cleanTitle = title.replace(/\s+/g, '');
    const cleanDest = destination.replace(/\s+/g, '');
    const cleanMain = (mainArticleTitle || '').replace(/\s+/g, '');

    // 여행지 본인 문서 제외
    if (cleanTitle === cleanDest || (cleanMain && cleanTitle === cleanMain)) {
      return true;
    }

    // 대표 제외 패턴 검사
    for (let i = 0; i < Config.EXCLUDE_TITLE_PATTERNS.length; i += 1) {
      if (Config.EXCLUDE_TITLE_PATTERNS[i].test(title)) {
        return true;
      }
    }

    // 일반 행정구역 제외 (단, 유명 관광 거리/섬은 예외 허용)
    const isAdminException = Config.ADMIN_EXCEPTION_KEYWORDS.some(function (kw) {
      return title.indexOf(kw) !== -1;
    });
    if (!isAdminException && Config.ADMIN_AREA_PATTERN.test(title)) {
      return true;
    }

    return false;
  }

  /**
   * 후보 타이틀 목록의 상세 메타데이터 일괄 조회 (20개 단위 배치)
   */
  async function fetchCandidateDetails(titles) {
    const batches = [];
    for (let i = 0; i < titles.length; i += 20) {
      batches.push(titles.slice(i, i + 20));
    }

    const promises = batches.map(function (batch) {
      const url = buildWikiUrl(Config.API.KO_WIKI, {
        action: 'query',
        titles: batch.join('|'),
        prop: 'extracts|pageimages|coordinates|info|categories|langlinks|pageprops',
        exintro: '1',
        explaintext: '1',
        exchars: '650',
        piprop: 'thumbnail|name',
        pithumbsize: '1200',
        cllimit: '30',
        clshow: '!hidden',
        lllang: 'en',
        inprop: 'url',
        redirects: '1',
      });
      return fetchJson(url, 9000);
    });

    const results = await Promise.allSettled(promises);
    const pageMap = new Map();

    results.forEach(function (res) {
      if (res.status !== 'fulfilled' || !res.value || !res.value.query) {
        return;
      }
      const pages = res.value.query.pages || [];
      pages.forEach(function (page) {
        if (!page || page.missing || !page.title) {
          return;
        }
        if (page.pageprops && Object.prototype.hasOwnProperty.call(page.pageprops, 'disambiguation')) {
          return;
        }
        if (!pageMap.has(page.title)) {
          pageMap.set(page.title, page);
        }
      });
    });

    return Array.from(pageMap.values());
  }

  /**
   * 두 위경도 좌표 사이의 거리(km) 계산 (하버사인 공식)
   */
  function haversineKm(lat1, lon1, lat2, lon2) {
    const toRad = function (deg) {
      return (deg * Math.PI) / 180;
    };
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  /**
   * Wikimedia Pageviews API로 최근 30일 월간 조회수(대중 인기도) 조회
   */
  async function fetchMonthlyPageviews(title) {
    try {
      const end = new Date();
      end.setDate(end.getDate() - 2);
      const start = new Date(end.getTime());
      start.setDate(start.getDate() - 30);

      const fmt = function (d) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return '' + y + m + day;
      };

      const encodedTitle = encodeURIComponent(title.replace(/\s+/g, '_'));
      const url =
        Config.API.PAGEVIEWS +
        '/ko.wikipedia/all-access/user/' +
        encodedTitle +
        '/daily/' +
        fmt(start) +
        '/' +
        fmt(end);

      const data = await fetchJson(url, 3500);
      const items = (data && data.items) || [];
      return items.reduce(function (sum, item) {
        return sum + (item.views || 0);
      }, 0);
    } catch (_err) {
      return 0;
    }
  }

  /**
   * 위키 상세 문서를 바탕으로 관광 명소 적합성 검증 및 1차 점수 산정
   */
  function evaluateCandidate(page, context) {
    const title = page.title || '';
    const extract = (page.extract || '').trim();
    const categories = (page.categories || []).map(function (c) {
      return (c.title || '').replace(/^분류:/, '');
    });

    if (isExcludedTitle(title, context.destination, context.mainArticleTitle)) {
      return null;
    }

    if (extract.length < 35) {
      return null;
    }

    // 카테고리 기반 비관광 문서 제외
    const catJoined = categories.join(' ');
    const hasExcludedCat = Config.EXCLUDE_CATEGORY_KEYWORDS.some(function (kw) {
      return catJoined.indexOf(kw) !== -1;
    });
    const hasPositiveCat = Config.POSITIVE_CATEGORY_KEYWORDS.some(function (kw) {
      return catJoined.indexOf(kw) !== -1;
    });

    if (hasExcludedCat && !hasPositiveCat) {
      return null;
    }

    // 본문 첫 문장에 인물/기업/행정구역/철도역/발전소/혁명 정의가 나오면 제외
    const firstSentence = extract.split(/[.。!?\n]/)[0] || '';
    if (/(출신의|정치인|배우이다|가수이다|기업이다|철도역이다|지하철역이다|학교이다|선거구이다|행정구역이다|행정 구역이다|사건이다|전투이다|혁명이다|발전소이다|경마장이다)/.test(firstSentence)) {
      return null;
    }

    // 지리적 연관성 검증: 좌표가 있는 경우 여행지 중심에서 너무 먼(55km 초과) 다른 지역 제외
    const pageCoord =
      Array.isArray(page.coordinates) && page.coordinates[0]
        ? { lat: page.coordinates[0].lat, lon: page.coordinates[0].lon }
        : null;

    let distanceKm = null;
    if (pageCoord && context.destCoord) {
      distanceKm = haversineKm(
        context.destCoord.lat,
        context.destCoord.lon,
        pageCoord.lat,
        pageCoord.lon
      );
      if (distanceKm > 55) {
        return null;
      }
    }

    // 텍스트에 여행지명 언급 여부 확인 (좌표가 없을 때 관련 없는 문서 차단)
    const destCore = context.destination.replace(/(도|시|군|특별시|광역시|특별자치도)$/, '');
    const mentionsDest =
      extract.indexOf(context.destination) !== -1 ||
      (destCore.length >= 2 && extract.indexOf(destCore) !== -1) ||
      catJoined.indexOf(destCore) !== -1 ||
      context.sectionLinksSet.has(title) ||
      context.geoSet.has(title);

    if (!mentionsDest && distanceKm === null) {
      return null;
    }

    // 기본 스코어링
    let score = 0;

    // 1. 출처 가산점 (여행지 문서의 '관광/명소' 섹션 링크는 최고 신뢰도)
    if (context.sectionLinksSet.has(title)) {
      score += 34;
    }
    if (context.searchSet.has(title)) {
      score += 14;
    }
    if (context.geoSet.has(title)) {
      score += 12;
    }

    // 2. 카테고리 관광 명소 가산점
    let positiveCatHits = 0;
    Config.POSITIVE_CATEGORY_KEYWORDS.forEach(function (kw) {
      if (catJoined.indexOf(kw) !== -1) {
        positiveCatHits += 1;
      }
    });
    score += Math.min(positiveCatHits * 11, 33);

    // 3. 제목/본문 관광 키워드 가산점
    const titleHasAttractionKw = Config.ATTRACTION_KEYWORDS.some(function (kw) {
      return title.indexOf(kw) !== -1;
    });
    if (titleHasAttractionKw) {
      score += 16;
    }

    let extractKwHits = 0;
    Config.ATTRACTION_KEYWORDS.forEach(function (kw) {
      if (extract.indexOf(kw) !== -1) {
        extractKwHits += 1;
      }
    });
    score += Math.min(extractKwHits * 3, 18);

    // 4. 위키 문서 길이 (대중적 유명도와 높은 상관관계)
    const docLength = page.length || extract.length;
    score += Math.log10(docLength + 100) * 12;

    // 5. 대표 실사 이미지 보유 가산점
    const thumbUrl = page.thumbnail ? page.thumbnail.source : '';
    const hasCleanPhoto =
      Boolean(thumbUrl) &&
      !Config.BAD_IMAGE_PATTERNS.some(function (pattern) {
        return pattern.test(thumbUrl);
      });
    if (hasCleanPhoto) {
      score += 16;
    }

    // 6. 좌표 및 근접도 보정
    if (pageCoord) {
      score += 6;
      if (distanceKm !== null && distanceKm <= 25) {
        score += 8;
      }
    }

    const enTitle =
      Array.isArray(page.langlinks) && page.langlinks[0] ? page.langlinks[0].title : '';

    return {
      title: title,
      enTitle: enTitle,
      extract: extract,
      pageUrl: page.fullurl || 'https://ko.wikipedia.org/wiki/' + encodeURIComponent(title),
      coord: pageCoord,
      distanceKm: distanceKm,
      categories: categories,
      docLength: docLength,
      wikiThumbnail: hasCleanPhoto ? thumbUrl : '',
      wikiThumbnailWidth: page.thumbnail ? page.thumbnail.width : 0,
      wikiThumbnailHeight: page.thumbnail ? page.thumbnail.height : 0,
      baseScore: score,
      monthlyViews: 0,
      totalScore: score,
    };
  }

  /**
   * 메인 진입 함수: 여행지 검색 → 대중 인기 명소 5곳 선정
   * @param {string} rawInput 사용자 입력 여행지
   * @param {function} onProgress 진행 단계 콜백 (stepNumber, statusText)
   */
  async function searchDestinationAndTop5(rawInput, onProgress) {
    const notify = typeof onProgress === 'function' ? onProgress : function () {};
    const destination = normalizeDestination(rawInput);

    if (!destination) {
      throw new Error('여행 장소를 입력해 주세요.');
    }

    // [1단계] 여행지 기본 정보 & 좌표 검색 (Nominatim 좌표를 참조해 동음이의어 문서 회피)
    notify(1, '"' + destination + '"의 지리 정보와 여행지 개요를 웹에서 검색하고 있습니다...');

    const geoInfo = await fetchDestinationGeo(destination);
    const mainArticle = await fetchDestinationMainArticle(destination, geoInfo);

    const destCoord = (mainArticle && mainArticle.coord) || (geoInfo && { lat: geoInfo.lat, lon: geoInfo.lon }) || null;
    const enDestination = (mainArticle && mainArticle.enTitle) || '';

    // [2단계] 다중 소스 기반 인기 명소 후보 수집 & 5곳 선별
    notify(2, '"' + destination + '"에서 대중적으로 사랑받는 인기 명소 5곳을 찾고 있습니다...');

    const [sectionLinks, searchTitles, geoTitles] = await Promise.all([
      fetchTourismSectionLinks(mainArticle ? mainArticle.title : ''),
      searchKoWikiCandidates(destination),
      searchGeoCandidates(destCoord),
    ]);

    // 후보 통합 (우선순위: 관광섹션 링크 > 텍스트 검색 > 지오서치)
    const mergedSet = new Set();
    const pushUnique = function (arr) {
      arr.forEach(function (t) {
        if (t && !isExcludedTitle(t, destination, mainArticle ? mainArticle.title : '')) {
          mergedSet.add(t);
        }
      });
    };

    pushUnique(sectionLinks);
    pushUnique(searchTitles);
    pushUnique(geoTitles);

    // 후보가 부족할 경우 영어 Wikipedia 보강 검색 수행
    if (mergedSet.size < 12 && enDestination) {
      const enFallbackTitles = await searchEnWikiFallback(enDestination);
      pushUnique(enFallbackTitles);
    }

    // 그래도 부족하면 광범위 단일 쿼리 추가
    if (mergedSet.size < 10) {
      try {
        const broadUrl = buildWikiUrl(Config.API.KO_WIKI, {
          action: 'query',
          list: 'search',
          srsearch: destination,
          srlimit: '25',
        });
        const broadRes = await fetchJson(broadUrl, 8000);
        const broadHits = (broadRes && broadRes.query && broadRes.query.search) || [];
        pushUnique(
          broadHits.map(function (h) {
            return h.title;
          })
        );
      } catch (_err) {
        // 무시
      }
    }

    const candidateTitles = Array.from(mergedSet).slice(0, 40);
    if (candidateTitles.length === 0) {
      throw new Error(
        '"' + destination + '"에 대한 여행 명소를 찾지 못했습니다. 도시나 지역 이름으로 다시 검색해 보세요. (예: 제주도, 경주, 부산, 교토, 파리)'
      );
    }

    const detailedPages = await fetchCandidateDetails(candidateTitles);

    const context = {
      destination: destination,
      mainArticleTitle: mainArticle ? mainArticle.title : '',
      destCoord: destCoord,
      sectionLinksSet: new Set(sectionLinks),
      searchSet: new Set(searchTitles),
      geoSet: new Set(geoTitles),
    };

    let evaluated = detailedPages
      .map(function (page) {
        return evaluateCandidate(page, context);
      })
      .filter(Boolean);

    // 만약 엄격 필터 후 5곳 미만이면 거리/언급 조건을 완화한 2차 폴백 평가
    if (evaluated.length < Config.TARGET_SPOT_COUNT) {
      const existingTitles = new Set(
        evaluated.map(function (e) {
          return e.title;
        })
      );

      detailedPages.forEach(function (page) {
        if (existingTitles.has(page.title)) {
          return;
        }
        if (isExcludedTitle(page.title, destination, context.mainArticleTitle)) {
          return;
        }
        const extract = (page.extract || '').trim();
        if (extract.length < 25) {
          return;
        }
        const thumbUrl = page.thumbnail ? page.thumbnail.source : '';
        const hasCleanPhoto =
          Boolean(thumbUrl) &&
          !Config.BAD_IMAGE_PATTERNS.some(function (p) {
            return p.test(thumbUrl);
          });

        evaluated.push({
          title: page.title,
          enTitle: Array.isArray(page.langlinks) && page.langlinks[0] ? page.langlinks[0].title : '',
          extract: extract,
          pageUrl: page.fullurl || 'https://ko.wikipedia.org/wiki/' + encodeURIComponent(page.title),
          coord:
            Array.isArray(page.coordinates) && page.coordinates[0]
              ? { lat: page.coordinates[0].lat, lon: page.coordinates[0].lon }
              : null,
          distanceKm: null,
          categories: (page.categories || []).map(function (c) {
            return (c.title || '').replace(/^분류:/, '');
          }),
          docLength: page.length || extract.length,
          wikiThumbnail: hasCleanPhoto ? thumbUrl : '',
          wikiThumbnailWidth: page.thumbnail ? page.thumbnail.width : 0,
          wikiThumbnailHeight: page.thumbnail ? page.thumbnail.height : 0,
          baseScore: 20 + Math.log10((page.length || 100) + 100) * 10,
          monthlyViews: 0,
          totalScore: 20,
        });
      });
    }

    if (evaluated.length === 0) {
      throw new Error(
        '"' + destination + '"의 추천 명소 정보를 충분히 찾지 못했습니다. 조금 더 넓은 지역명으로 입력해 보세요.'
      );
    }

    // 1차 점수 기준 상위 12개 후보에 대해 실제 월간 조회수(대중 인기도) 병렬 조회
    evaluated.sort(function (a, b) {
      return b.baseScore - a.baseScore;
    });

    const finalists = evaluated.slice(0, 12);
    const viewsResults = await Promise.allSettled(
      finalists.map(function (spot) {
        return fetchMonthlyPageviews(spot.title);
      })
    );

    finalists.forEach(function (spot, idx) {
      const views = viewsResults[idx].status === 'fulfilled' ? viewsResults[idx].value : 0;
      spot.monthlyViews = views;
      // 월간 조회수 로그 가중치 + 기본 관광 적합도 점수 결합
      spot.totalScore = spot.baseScore + Math.log10(views + 10) * 26;
    });

    finalists.sort(function (a, b) {
      return b.totalScore - a.totalScore;
    });

    // 최종 인기 명소 5곳 확정
    const topSpots = finalists.slice(0, Config.TARGET_SPOT_COUNT);

    return {
      destination: destination,
      enDestination: enDestination,
      geo: geoInfo,
      coord: destCoord,
      mainArticle: mainArticle,
      spots: topSpots,
    };
  }

  GoodPlace.WebSearch = {
    normalizeDestination: normalizeDestination,
    searchDestinationAndTop5: searchDestinationAndTop5,
    fetchJson: fetchJson,
    buildWikiUrl: buildWikiUrl,
  };
})(window);
