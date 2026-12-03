/**
 * 1인칭 여행 블로그 아티클 작성기
 * 웹 검색으로 수집한 여행지 정보와 5대 명소 팩트를 바탕으로
 * 마치 직접 다녀온 듯한 감성적인 매거진 여행 블로그 데이터를 생성합니다.
 */
(function (global) {
  'use strict';

  const GoodPlace = (global.GoodPlace = global.GoodPlace || {});
  const Config = GoodPlace.Config;

  /**
   * 한글 받침 여부에 따라 자연스러운 조사를 붙이는 유틸리티
   * @param {string} word 대상 단어
   * @param {'은/는'|'이/가'|'을/를'|'과/와'|'으로/로'} pair 조사 쌍
   */
  function withJosa(word, pair) {
    const str = String(word || '').trim();
    if (!str) {
      return '';
    }
    const lastChar = str.charCodeAt(str.length - 1);
    let hasBatchim = false;
    let isRieul = false;

    if (lastChar >= 0xac00 && lastChar <= 0xd7a3) {
      const jong = (lastChar - 0xac00) % 28;
      hasBatchim = jong !== 0;
      isRieul = jong === 8;
    }

    const parts = pair.split('/');
    if (parts.length < 2) {
      return str + parts[0];
    }
    if (pair === '으로/로') {
      return str + (hasBatchim && !isRieul ? parts[0] : parts[1]);
    }
    return str + (hasBatchim ? parts[0] : parts[1]);
  }

  /**
   * 위키백과 요약문에서 복잡한 발음기호/한자 병기/각주 기호를 읽기 좋게 정제
   */
  function cleanWikiExtract(text) {
    if (!text) {
      return '';
    }
    return String(text)
      .replace(/\[[0-9]+\]/g, '')
      .replace(/\s*\([^)]{18,}\)/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * 텍스트를 문장 단위로 분리
   */
  function splitSentences(text) {
    const cleaned = cleanWikiExtract(text);
    if (!cleaned) {
      return [];
    }
    return cleaned
      .split(/(?<=[.!?다])\s+/)
      .map(function (s) {
        return s.trim();
      })
      .filter(function (s) {
        return s.length > 10;
      });
  }

  /**
   * 명소 유형 자동 분류 (자연 / 역사 / 문화 / 도심 / 랜드마크)
   */
  function detectSpotTheme(spot) {
    const combined = (spot.title + ' ' + spot.extract + ' ' + (spot.categories || []).join(' ')).toLowerCase();

    if (/(해수욕장|해변|바다|섬|해안|폭포|산|봉|오름|호수|계곡|동굴|숲|국립공원|수목원|정원|공원)/.test(combined)) {
      return 'nature';
    }
    if (/(사찰|절|성당|신사|궁|궁전|왕릉|유적|고분|성곽|산성|세계유산|사적|국보|한옥|전통)/.test(combined)) {
      return 'heritage';
    }
    if (/(박물관|미술관|기념관|전시관|예술|공연|아쿠아리움|수족관|도서관)/.test(combined)) {
      return 'culture';
    }
    if (/(시장|거리|광장|마을|골목|카페|쇼핑|야시장|항구|포구|다리|대교)/.test(combined)) {
      return 'street';
    }
    return 'landmark';
  }

  /**
   * 유형별 1인칭 여행기 문단 및 현장 감상 생성
   */
  function buildSpotStory(spot, slotIndex, destination) {
    const theme = detectSpotTheme(spot);
    const sentences = splitSentences(spot.extract);
    const factLead = sentences.slice(0, 2).join(' ') || spot.extract.slice(0, 220);
    const factMore = sentences.slice(2, 4).join(' ');

    const openingsByTheme = {
      nature: [
        '발걸음이 닿자마자 도시의 소음이 씻겨 내려가는 기분이 들었습니다. ' +
          withJosa(destination, '을/를') +
          ' 찾은 여행자들이 왜 하나같이 ' +
          withJosa(spot.title, '을/를') +
          ' 첫손에 꼽는지, 탁 트인 풍경을 마주하자마자 단번에 이해가 되었습니다.',
        '바람의 결부터 다르게 느껴졌던 곳이 바로 ' +
          spot.title +
          '입니다. 사진으로만 보던 장면을 실제로 두 눈에 담으니, 자연이 빚어낸 스케일 앞에서 한참 동안 말을 잊고 서 있게 되더군요.',
      ],
      heritage: [
        '시간이 천천히 흐르는 문턱을 넘어서는 듯한 설렘이 있었습니다. ' +
          withJosa(destination, '의') +
          ' 깊은 결을 가장 가까이서 만날 수 있는 ' +
          withJosa(spot.title, '은/는') +
          ' 걸음을 옮길 때마다 오래된 이야기가 조용히 말을 걸어오는 공간이었습니다.',
        '오랜 세월을 버텨낸 공간 특유의 고즈넉한 공기가 반겨주었습니다. ' +
          withJosa(spot.title, '을/를') +
          ' 천천히 거닐다 보니, 이곳이 왜 수많은 여행자들의 마음속에 오래 남는 명소인지 자연스레 고개가 끄덕여졌습니다.',
      ],
      culture: [
        '잠시 걸음을 늦추고 감각을 채우고 싶을 때, ' +
          withJosa(spot.title, '은/는') +
          ' 이번 ' +
          destination +
          ' 여행에서 가장 밀도 높은 영감을 안겨준 곳입니다. 입구를 지나 안으로 들어서는 순간부터 공간이 품은 이야기에 금세 빠져들었습니다.',
        '단순히 눈으로 훑고 지나가는 곳이 아니라 머물며 음미하게 만드는 매력이 있었습니다. ' +
          withJosa(spot.title, '을/를') +
          ' 둘러보는 내내 이 도시가 품은 문화적 깊이를 온몸으로 체감할 수 있었어요.',
      ],
      street: [
        '사람들의 웃음소리와 활기찬 발걸음이 뒤섞인 ' +
          withJosa(spot.title, '은/는') +
          ' ' +
          destination +
          '의 진짜 일상을 가장 가까이에서 느낄 수 있는 무대였습니다. 골목 모퉁이를 돌 때마다 새로운 풍경과 향기가 발길을 붙잡더군요.',
        '지도 앱을 잠시 접어두고 그저 발길 닿는 대로 걷기 좋았던 곳입니다. ' +
          withJosa(spot.title, '을/를') +
          ' 걸으며 마주친 소소한 장면들이 결국 이번 여행을 가장 생생하게 기억하게 만들어 주었습니다.',
      ],
      landmark: [
        '멀리서 실루엣이 눈에 들어오는 순간부터 가슴이 두근거렸습니다. ' +
          withJosa(destination, '을/를') +
          ' 대표하는 상징 같은 ' +
          withJosa(spot.title, '은/는') +
          ' 직접 마주했을 때 비로소 여행이 실감 나는 압도적인 존재감을 보여주었습니다.',
        '여행 계획을 세울 때부터 가장 기대했던 일정이 바로 ' +
          spot.title +
          ' 방문이었습니다. 현장에 도착해 사방으로 펼쳐진 분위기를 온전히 느껴보니, 많은 이들이 사랑하는 데는 분명한 이유가 있더군요.',
      ],
    };

    const closingsBySlot = [
      '이른 시간대 덕분에 한결 여유롭게 구석구석을 눈에 담으며 ' + destination + ' 여행의 기분 좋은 시작을 열 수 있었습니다.',
      '햇살이 가장 선명하게 내려앉는 순간에 머물러서인지, 카메라 셔터를 누르는 족족 엽서 같은 장면이 담겼습니다.',
      '잠시 벤치에 앉아 숨을 고르며 주변 풍경을 바라보는 것만으로도 충분히 행복했던 한낮의 시간이었습니다.',
      '시간이 흐를수록 빛의 온도가 달라지며 공간의 표정이 더욱 깊어지는 모습이 오래도록 기억에 남습니다.',
      '하루의 피로가 스르르 녹아내릴 만큼 근사한 여운을 남기며, ' + destination + '에서의 하루를 완벽하게 마무리해 주었습니다.',
    ];

    const themeLabels = {
      nature: '자연 · 힐링 명소',
      heritage: '역사 · 유산 스팟',
      culture: '문화 · 예술 공간',
      street: '로컬 · 산책 거리',
      landmark: '대표 랜드마크',
    };

    const pullquotes = {
      nature: '“사진 프레임 밖으로 넘쳐흐르는 바람과 빛의 온도까지, 직접 와야만 완성되는 풍경.”',
      heritage: '“수백 년의 시간을 건너온 공간 위를 천천히 걸으며, 여행은 결국 기억을 쌓는 일임을 느꼈다.”',
      culture: '“잠시 멈춰 서서 바라보는 시선 하나가 여행지 전체를 이해하는 열쇠가 되어준 순간.”',
      street: '“가장 현지만의 리듬과 온기가 살아 숨 쉬는 길 위에서, 여행자는 잠시 이웃이 된다.”',
      landmark: '“이름만 들어도 이 도시가 떠오르는 이유, 그 압도적인 존재감을 두 눈으로 확인하다.”',
    };

    const introPara = openingsByTheme[theme][slotIndex % openingsByTheme[theme].length];
    const middlePara =
      '현장에서 살펴본 ' +
      withJosa(spot.title, '은/는') +
      ' 배경 이야기를 알고 나면 훨씬 입체적으로 다가옵니다. ' +
      factLead +
      (factMore ? ' ' + factMore : '');
    const closingPara = closingsBySlot[slotIndex % closingsBySlot.length];

    const tagline = sentences[0]
      ? sentences[0].length > 96
        ? sentences[0].slice(0, 95) + '…'
        : sentences[0]
      : destination + '에서 꼭 들러봐야 할 대표 인기 명소';

    return {
      theme: theme,
      themeLabel: themeLabels[theme],
      tagline: tagline,
      paragraphs: [introPara, middlePara, closingPara],
      pullquote: pullquotes[theme],
      factSummary: factLead,
    };
  }

  /**
   * 월간 조회수를 대중 친화적인 인기도 배지 문자열로 변환
   */
  function formatPopularityBadge(spot, rankIndex) {
    if (spot.monthlyViews && spot.monthlyViews >= 1000) {
      return '월간 관심도 ' + spot.monthlyViews.toLocaleString('ko-KR') + '+';
    }
    return '대중 추천 TOP ' + (rankIndex + 1);
  }

  /**
   * 오늘 날짜를 한국어 매거진 표기 형식으로 포맷
   */
  function formatKoreanDate(date) {
    const d = date || new Date();
    return (
      d.getFullYear() +
      '년 ' +
      (d.getMonth() + 1) +
      '월 ' +
      d.getDate() +
      '일'
    );
  }

  /**
   * 검색 결과 + 사진 데이터를 완성된 여행 블로그 뷰 모델로 조립
   */
  function composeBlogPost(enrichedData) {
    const dest = enrichedData.destination;
    const spots = enrichedData.spots || [];
    const geo = enrichedData.geo;
    const mainArt = enrichedData.mainArticle;

    const regionLabel =
      geo && geo.country
        ? geo.country + (geo.state && geo.state !== dest ? ' · ' + geo.state : '')
        : '실시간 웹 검색 큐레이션';

    const spotNamesSummary = spots
      .map(function (s) {
        return s.title;
      })
      .join(', ');

    const mainBrief = mainArt && mainArt.extract ? cleanWikiExtract(mainArt.extract) : '';

    // 5대 명소 챕터 조립
    const chapters = spots.map(function (spot, idx) {
      const slot = Config.ITINERARY_SLOTS[idx] || Config.ITINERARY_SLOTS[0];
      const story = buildSpotStory(spot, idx, dest);
      const mapQuery = encodeURIComponent(spot.title + ' ' + dest);
      const googleMapUrl = spot.coord
        ? 'https://www.google.com/maps/search/?api=1&query=' +
          spot.coord.lat +
          ',' +
          spot.coord.lon
        : 'https://www.google.com/maps/search/?api=1&query=' + mapQuery;

      const osmUrl = spot.coord
        ? 'https://www.openstreetmap.org/?mlat=' +
          spot.coord.lat +
          '&mlon=' +
          spot.coord.lon +
          '#map=15/' +
          spot.coord.lat +
          '/' +
          spot.coord.lon
        : 'https://www.openstreetmap.org/search?query=' + mapQuery;

      return {
        id: 'spot-' + (idx + 1),
        rank: idx + 1,
        num: slot.num,
        time: slot.time,
        timeLabel: slot.label,
        duration: slot.duration,
        photoTip: slot.photoTip,
        title: spot.title,
        enTitle: spot.enTitle || '',
        themeLabel: story.themeLabel,
        popularityBadge: formatPopularityBadge(spot, idx),
        tagline: story.tagline,
        paragraphs: story.paragraphs,
        pullquote: story.pullquote,
        factSummary: story.factSummary,
        mainPhoto: spot.mainPhoto,
        subPhotos: spot.subPhotos || [],
        pageUrl: spot.pageUrl,
        googleMapUrl: googleMapUrl,
        osmUrl: osmUrl,
        coord: spot.coord,
      };
    });

    const blogTitle =
      dest + ', 발길 닿는 곳마다 감탄이 머문 5곳의 기록';
    const blogSubtitle =
      spotNamesSummary +
      ' — 대중이 가장 사랑하는 ' +
      dest +
      ' 대표 명소 다섯 곳을 아침부터 노을까지 직접 걸으며 담아낸 하루 여행기.';

    const prologueParagraphs = [
      '가벼운 가방 하나와 설레는 마음만 챙겨 떠난 ' +
        withJosa(dest, '으로/로') +
        '의 여행. 이번 여정은 수많은 여행자들의 발길이 끊이지 않는 대중적인 인기 명소 다섯 곳을 하루 동선으로 엮어 걸어보는 기록입니다.',
      '첫 발을 내디딘 순간부터 해 질 녘 마지막 장면까지, ' +
        spotNamesSummary +
        ' 순으로 이어지는 다섯 개의 챕터를 따라가다 보면 어느새 ' +
        withJosa(dest, '의') +
        ' 다채로운 매력이 한 편의 영화처럼 펼쳐집니다.',
    ];

    const epilogueText =
      '하루 동안 ' +
      withJosa(dest, '의') +
      ' 대표 명소 다섯 곳(' +
      spotNamesSummary +
      ')을 차근차근 걸으며 담아낸 시간은 사진 한 장보다 훨씬 깊은 여운을 남겼습니다. ' +
      '다음에 다시 ' +
      withJosa(dest, '을/를') +
      ' 찾게 된다면, 오늘 스쳐 지나간 골목과 계절이 바뀐 풍경까지 조금 더 느린 걸음으로 만나보고 싶습니다.';

    const checklist = [
      '편안한 워킹화와 보조배터리 챙기기',
      '첫 코스는 오전 이른 시간대 방문 추천',
      '각 명소별 운영 시간 및 휴무일 사전 확인',
      '골든아워(일몰 1시간 전) 포토 타임 확보',
    ];

    return {
      destination: dest,
      regionLabel: regionLabel,
      publishedDate: formatKoreanDate(new Date()),
      createdAt: Date.now(),
      readTimeMinutes: 5,
      blogTitle: blogTitle,
      blogSubtitle: blogSubtitle,
      heroPhoto: enrichedData.heroPhoto,
      mainBrief: mainBrief,
      mainArticleUrl: mainArt ? mainArt.pageUrl : '',
      prologueParagraphs: prologueParagraphs,
      chapters: chapters,
      gallery: enrichedData.gallery || [],
      fallbackPool: enrichedData.fallbackPool || [],
      epilogueText: epilogueText,
      checklist: checklist,
    };
  }

  GoodPlace.BlogComposer = {
    withJosa: withJosa,
    composeBlogPost: composeBlogPost,
  };
})(window);
