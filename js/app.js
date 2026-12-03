/**
 * GoodPlace 메인 애플리케이션 컨트롤러
 * 랜딩 검색 폼, 실시간 웹 검색 파이프라인, 뷰 전환, 최근 여행기 캐시(localStorage)를 관리합니다.
 */
(function (global) {
  'use strict';

  const GoodPlace = (global.GoodPlace = global.GoodPlace || {});
  const Config = GoodPlace.Config;
  const WebSearch = GoodPlace.WebSearch;
  const PhotoSearch = GoodPlace.PhotoSearch;
  const BlogComposer = GoodPlace.BlogComposer;
  const Renderer = GoodPlace.Renderer;

  const state = {
    isSearching: false,
    currentBlog: null,
    recentBlogs: [],
  };

  let toastTimer = null;

  /**
   * DOM 요소 참조 모음
   */
  function getDom() {
    return {
      landingView: document.getElementById('landingView'),
      loadingView: document.getElementById('loadingView'),
      blogView: document.getElementById('blogView'),
      headerBackBtn: document.getElementById('headerBackBtn'),
      headerPrintBtn: document.getElementById('headerPrintBtn'),
      brandHomeBtn: document.getElementById('brandHomeBtn'),
      destinationForm: document.getElementById('destinationForm'),
      destinationInput: document.getElementById('destinationInput'),
      clearInputBtn: document.getElementById('clearInputBtn'),
      landingError: document.getElementById('landingError'),
      quickPicksList: document.getElementById('quickPicksList'),
      recentSection: document.getElementById('recentSection'),
      recentGrid: document.getElementById('recentGrid'),
      clearHistoryBtn: document.getElementById('clearHistoryBtn'),
      toastNotice: document.getElementById('toastNotice'),
    };
  }

  /**
   * 토스트 알림 표시
   */
  function showToast(message) {
    const el = document.getElementById('toastNotice');
    if (!el) return;
    el.textContent = message;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.add('hidden');
    }, 2800);
  }

  /**
   * 랜딩 에러 메시지 표시 / 숨김
   */
  function setLandingError(message) {
    const el = document.getElementById('landingError');
    if (!el) return;
    if (!message) {
      el.textContent = '';
      el.classList.add('hidden');
      return;
    }
    el.textContent = message;
    el.classList.remove('hidden');
  }

  /**
   * 화면 뷰 전환 ('landing' | 'loading' | 'blog')
   */
  function switchView(viewName) {
    const dom = getDom();
    dom.landingView.classList.toggle('hidden', viewName !== 'landing');
    dom.loadingView.classList.toggle('hidden', viewName !== 'loading');
    dom.blogView.classList.toggle('hidden', viewName !== 'blog');

    const isBlog = viewName === 'blog';
    dom.headerBackBtn.classList.toggle('hidden', !isBlog);
    dom.headerPrintBtn.classList.toggle('hidden', !isBlog);

    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  /**
   * localStorage 최근 여행 블로그 목록 로드 / 저장
   */
  function loadRecentBlogs() {
    try {
      const raw = global.localStorage.getItem(Config.STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      state.recentBlogs = Array.isArray(parsed) ? parsed : [];
    } catch (_err) {
      state.recentBlogs = [];
    }
  }

  function saveRecentBlog(blog) {
    try {
      const filtered = state.recentBlogs.filter(function (item) {
        return item.destination !== blog.destination;
      });
      filtered.unshift(blog);
      state.recentBlogs = filtered.slice(0, Config.MAX_RECENT_BLOGS);
      global.localStorage.setItem(Config.STORAGE_KEY, JSON.stringify(state.recentBlogs));
    } catch (_err) {
      // 스토리지 용량 초과 등 예외 무시
    }
  }

  function clearRecentBlogs() {
    state.recentBlogs = [];
    try {
      global.localStorage.removeItem(Config.STORAGE_KEY);
    } catch (_err) {
      // 무시
    }
    refreshRecentSection();
    showToast('최근 여행기 기록을 모두 지웠습니다.');
  }

  function refreshRecentSection() {
    const dom = getDom();
    Renderer.renderRecentBlogs(dom.recentSection, dom.recentGrid, state.recentBlogs, function (blog) {
      openBlogPost(blog, true);
    });
  }

  /**
   * 생성된 블로그 포스트 화면 출력 및 URL 해시 갱신
   */
  function openBlogPost(blog, updateHash) {
    const dom = getDom();
    state.currentBlog = blog;
    document.title = blog.destination + ' 여행기 — GoodPlace';

    Renderer.renderBlogView(dom.blogView, blog, {
      onNewSearch: function () {
        goHome();
      },
      onShare: function () {
        copyShareLink(blog.destination);
      },
      onPrint: function () {
        window.print();
      },
    });

    if (updateHash) {
      const nextHash = '#q=' + encodeURIComponent(blog.destination);
      if (window.location.hash !== nextHash) {
        try {
          window.history.pushState(null, '', nextHash);
        } catch (_err) {
          window.location.hash = nextHash;
        }
      }
    }

    switchView('blog');
  }

  /**
   * 랜딩 페이지로 복귀
   */
  function goHome() {
    const dom = getDom();
    document.title = 'GoodPlace — 실시간 여행지 추천 웹 블로그';
    setLandingError('');
    switchView('landing');
    refreshRecentSection();

    if (window.location.hash) {
      try {
        window.history.pushState(null, '', window.location.pathname + window.location.search);
      } catch (_err) {
        window.location.hash = '';
      }
    }

    setTimeout(function () {
      if (dom.destinationInput) {
        dom.destinationInput.focus();
        dom.destinationInput.select();
      }
    }, 60);
  }

  /**
   * 여행 블로그 링크 복사
   */
  async function copyShareLink(destination) {
    const url = window.location.href;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
        showToast('"' + destination + '" 여행 블로그 링크를 복사했습니다.');
        return;
      }
    } catch (_err) {
      // fallback
    }
    showToast('주소창의 URL을 복사해 공유해 보세요.');
  }

  /**
   * 핵심 검색 실행 파이프라인:
   * 1) 여행지 웹 검색 + 5대 명소 선정 → 2) 현장 사진 웹 검색 → 3) 1인칭 블로그 작성 → 4) 화면 출력
   */
  async function runDestinationSearch(rawInput) {
    if (state.isSearching) {
      return;
    }

    const cleaned = WebSearch.normalizeDestination(rawInput);
    if (!cleaned) {
      setLandingError('여행 장소를 입력해 주세요. (예: 제주도, 경주, 부산, 교토, 파리)');
      return;
    }

    state.isSearching = true;
    setLandingError('');

    const dom = getDom();
    if (dom.destinationInput) {
      dom.destinationInput.value = cleaned;
      dom.clearInputBtn.classList.remove('hidden');
    }

    switchView('loading');
    Renderer.updateLoadingStep(cleaned, 1, '"' + cleaned + '" 여행지 정보를 웹에서 찾고 있습니다...');

    try {
      // 1~2단계: 여행지 및 대중 인기 명소 5곳 실시간 웹 검색
      const searchResult = await WebSearch.searchDestinationAndTop5(cleaned, function (step, msg) {
        Renderer.updateLoadingStep(cleaned, step, msg);
      });

      // 3단계: 히어로 커버 및 5대 명소별 현장 사진 웹 검색
      const enriched = await PhotoSearch.enrichWithPhotos(searchResult, function (step, msg) {
        Renderer.updateLoadingStep(cleaned, step, msg);
      });

      // 4단계: 1인칭 여행 블로그 아티클 생성
      Renderer.updateLoadingStep(
        cleaned,
        4,
        '수집한 5곳의 이야기와 사진으로 생생한 여행 블로그를 집필하고 있습니다...'
      );

      const blogPost = BlogComposer.composeBlogPost(enriched);

      // 단계 완료 시각 피드백을 잠시 보여준 뒤 블로그 렌더링
      await new Promise(function (resolve) {
        setTimeout(resolve, 260);
      });

      saveRecentBlog(blogPost);
      openBlogPost(blogPost, true);
    } catch (error) {
      switchView('landing');
      setLandingError(
        (error && error.message) ||
          '웹 검색 중 일시적인 오류가 발생했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.'
      );
    } finally {
      state.isSearching = false;
    }
  }

  /**
   * URL 해시(#q=제주도) 파싱 및 자동 검색 처리
   */
  function handleHashRoute() {
    const hash = window.location.hash || '';
    const match = hash.match(/^#q=(.+)$/);
    if (!match) {
      if (state.currentBlog && !state.isSearching) {
        switchView('landing');
      }
      return;
    }

    const query = decodeURIComponent(match[1]).trim();
    if (!query) return;

    // 이미 같은 블로그가 열려 있으면 재검색 생략
    if (state.currentBlog && state.currentBlog.destination === query) {
      switchView('blog');
      return;
    }

    // 최근 캐시에 동일한 여행지가 있으면 즉시 표시
    const cached = state.recentBlogs.find(function (b) {
      return b.destination === query;
    });
    if (cached) {
      openBlogPost(cached, false);
      return;
    }

    runDestinationSearch(query);
  }

  /**
   * 앱 초기화
   */
  function init() {
    const dom = getDom();

    loadRecentBlogs();
    Renderer.initLightboxEvents();

    // 인기 추천 여행지 칩 렌더링
    Renderer.renderQuickPicks(dom.quickPicksList, Config.QUICK_PICKS, function (place) {
      runDestinationSearch(place);
    });

    // 최근 여행기 렌더링
    refreshRecentSection();

    // 검색 폼 제출 이벤트
    dom.destinationForm.addEventListener('submit', function (e) {
      e.preventDefault();
      runDestinationSearch(dom.destinationInput.value);
    });

    // 입력창 클리어 버튼 제어
    dom.destinationInput.addEventListener('input', function () {
      const hasVal = dom.destinationInput.value.trim().length > 0;
      dom.clearInputBtn.classList.toggle('hidden', !hasVal);
      if (hasVal) {
        setLandingError('');
      }
    });

    dom.clearInputBtn.addEventListener('click', function () {
      dom.destinationInput.value = '';
      dom.clearInputBtn.classList.add('hidden');
      dom.destinationInput.focus();
    });

    // 헤더 및 히스토리 버튼 이벤트
    dom.headerBackBtn.addEventListener('click', goHome);
    dom.brandHomeBtn.addEventListener('click', function (e) {
      e.preventDefault();
      goHome();
    });
    dom.headerPrintBtn.addEventListener('click', function () {
      window.print();
    });
    dom.clearHistoryBtn.addEventListener('click', clearRecentBlogs);

    // 브라우저 뒤로가기 / 해시 변경 지원
    window.addEventListener('hashchange', handleHashRoute);

    // 초기 진입 시 해시 쿼리가 있으면 즉시 실행
    if (window.location.hash && window.location.hash.indexOf('#q=') === 0) {
      handleHashRoute();
    }
  }

  document.addEventListener('DOMContentLoaded', init);

  GoodPlace.App = {
    runDestinationSearch: runDestinationSearch,
    goHome: goHome,
  };
})(window);
