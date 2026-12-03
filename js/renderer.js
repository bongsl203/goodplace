/**
 * DOM 렌더러 & 포토 라이트박스 제어 모듈
 * 모든 외부 검색 텍스트는 철저히 HTML 이스케이프하여 XSS를 방지합니다.
 */
(function (global) {
  'use strict';

  const GoodPlace = (global.GoodPlace = global.GoodPlace || {});
  const PhotoSearch = GoodPlace.PhotoSearch;

  let lightboxItems = [];
  let lightboxIndex = 0;

  /**
   * 안전한 HTML 문자열 이스케이프
   */
  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * 이미지 URL 안전 검증 (http/https/data:image/svg+xml만 허용)
   */
  function safeImgUrl(url) {
    if (!url || typeof url !== 'string') {
      return '';
    }
    if (
      url.indexOf('https://') === 0 ||
      url.indexOf('http://') === 0 ||
      url.indexOf('data:image/svg+xml') === 0
    ) {
      return url;
    }
    return '';
  }

  /**
   * 이미지 로드 실패 시 자동 폴백 연결 (여행지 사진 풀 → SVG 일러스트)
   */
  function attachImageFallbacks(containerEl, fallbackPool) {
    const pool = Array.isArray(fallbackPool) ? fallbackPool : [];
    const imgs = containerEl.querySelectorAll('img[data-fallback-label]');

    imgs.forEach(function (img) {
      let attempt = 0;
      img.addEventListener('error', function () {
        if (attempt < pool.length) {
          const nextUrl = pool[attempt];
          attempt += 1;
          if (nextUrl && img.src !== nextUrl) {
            img.src = nextUrl;
            return;
          }
        }
        const label = img.getAttribute('data-fallback-label') || 'GoodPlace';
        img.src = PhotoSearch.createFallbackSvg(label);
      });
    });
  }

  /**
   * 랜딩 페이지 인기 여행지 퀵 칩 렌더링
   */
  function renderQuickPicks(containerEl, picks, onSelect) {
    containerEl.innerHTML = picks
      .map(function (place) {
        return (
          '<button type="button" class="quick-chip" role="listitem" data-place="' +
          escapeHtml(place) +
          '"># ' +
          escapeHtml(place) +
          '</button>'
        );
      })
      .join('');

    containerEl.querySelectorAll('.quick-chip').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const place = btn.getAttribute('data-place');
        if (place && typeof onSelect === 'function') {
          onSelect(place);
        }
      });
    });
  }

  /**
   * 최근 생성한 여행 블로그 카드 목록 렌더링
   */
  function renderRecentBlogs(sectionEl, gridEl, recentList, onOpenBlog) {
    if (!Array.isArray(recentList) || recentList.length === 0) {
      sectionEl.classList.add('hidden');
      gridEl.innerHTML = '';
      return;
    }

    sectionEl.classList.remove('hidden');
    gridEl.innerHTML = recentList
      .map(function (blog, idx) {
        const thumb = safeImgUrl(blog.heroPhoto && blog.heroPhoto.url) || PhotoSearch.createFallbackSvg(blog.destination);
        const spotNames = (blog.chapters || [])
          .map(function (c) {
            return c.title;
          })
          .join(' · ');

        return (
          '<button type="button" class="recent-card" data-recent-idx="' +
          idx +
          '">' +
          '<img class="recent-thumb" src="' +
          escapeHtml(thumb) +
          '" alt="' +
          escapeHtml(blog.destination + ' 여행 대표 사진') +
          '" loading="lazy" data-fallback-label="' +
          escapeHtml(blog.destination) +
          '" />' +
          '<div class="recent-body">' +
          '<p class="recent-meta">' +
          escapeHtml(blog.publishedDate) +
          ' · 5대 명소</p>' +
          '<h3>' +
          escapeHtml(blog.destination) +
          ' 여행기</h3>' +
          '<p class="recent-spots">' +
          escapeHtml(spotNames) +
          '</p>' +
          '</div>' +
          '</button>'
        );
      })
      .join('');

    attachImageFallbacks(gridEl, []);

    gridEl.querySelectorAll('.recent-card').forEach(function (card) {
      card.addEventListener('click', function () {
        const idx = parseInt(card.getAttribute('data-recent-idx'), 10);
        if (!Number.isNaN(idx) && recentList[idx] && typeof onOpenBlog === 'function') {
          onOpenBlog(recentList[idx]);
        }
      });
    });
  }

  /**
   * 로딩 타임라인 진행 상태 업데이트
   */
  function updateLoadingStep(destination, stepNum, statusText) {
    const destEl = document.getElementById('loadingDestinationName');
    const statusEl = document.getElementById('loadingStatusText');
    if (destEl) {
      destEl.textContent = destination;
    }
    if (statusEl && statusText) {
      statusEl.textContent = statusText;
    }

    document.querySelectorAll('#progressSteps .progress-step').forEach(function (li) {
      const s = parseInt(li.getAttribute('data-step'), 10);
      li.classList.remove('is-active', 'is-done');
      const dot = li.querySelector('.step-dot');
      if (s < stepNum) {
        li.classList.add('is-done');
        if (dot) dot.textContent = '✓';
      } else if (s === stepNum) {
        li.classList.add('is-active');
        if (dot) dot.textContent = String(s);
      } else {
        if (dot) dot.textContent = String(s);
      }
    });
  }

  /**
   * 사진 출처 캡션 문자열 조합
   */
  function formatPhotoCredit(photo) {
    if (!photo) {
      return '';
    }
    const parts = [];
    if (photo.artist && photo.artist !== 'GoodPlace') {
      parts.push('Photo by ' + photo.artist);
    }
    if (photo.license) {
      parts.push(photo.license);
    }
    return parts.join(' · ');
  }

  /**
   * 생성된 여행 블로그 전체 화면 렌더링
   */
  function renderBlogView(containerEl, blog, callbacks) {
    const cb = callbacks || {};
    lightboxItems = [];

    const registerLightboxItem = function (url, title, credit) {
      const idx = lightboxItems.length;
      lightboxItems.push({ url: url, title: title, credit: credit });
      return idx;
    };

    const heroUrl =
      safeImgUrl(blog.heroPhoto && blog.heroPhoto.url) ||
      PhotoSearch.createFallbackSvg(blog.destination);
    const heroCredit = formatPhotoCredit(blog.heroPhoto);

    // 1. 코스 요약 스트립 HTML
    const itineraryHtml = blog.chapters
      .map(function (ch) {
        const thumbUrl =
          safeImgUrl(ch.mainPhoto && ch.mainPhoto.url) ||
          PhotoSearch.createFallbackSvg(ch.title);
        return (
          '<a class="itinerary-chip" href="#' +
          escapeHtml(ch.id) +
          '">' +
          '<img class="itinerary-chip-img" src="' +
          escapeHtml(thumbUrl) +
          '" alt="' +
          escapeHtml(ch.title) +
          '" loading="lazy" data-fallback-label="' +
          escapeHtml(ch.title) +
          '" />' +
          '<div class="itinerary-chip-body">' +
          '<span class="itinerary-chip-num">' +
          escapeHtml(ch.num + ' · ' + ch.time) +
          '</span>' +
          '<strong class="itinerary-chip-name">' +
          escapeHtml(ch.title) +
          '</strong>' +
          '</div>' +
          '</a>'
        );
      })
      .join('');

    // 2. 5대 명소 챕터 HTML
    const chaptersHtml = blog.chapters
      .map(function (ch, idx) {
        const mainUrl =
          safeImgUrl(ch.mainPhoto && ch.mainPhoto.url) ||
          PhotoSearch.createFallbackSvg(ch.title);
        const mainCredit = formatPhotoCredit(ch.mainPhoto);
        const mainLbIdx = registerLightboxItem(mainUrl, ch.title, mainCredit);

        const subPhotosHtml =
          ch.subPhotos && ch.subPhotos.length > 0
            ? '<div class="spot-sub-photos">' +
              ch.subPhotos
                .map(function (sp, sIdx) {
                  const spUrl = safeImgUrl(sp.url);
                  if (!spUrl) return '';
                  const spCredit = formatPhotoCredit(sp);
                  const spLbIdx = registerLightboxItem(
                    spUrl,
                    ch.title + ' 현장 스냅 ' + (sIdx + 2),
                    spCredit
                  );
                  return (
                    '<figure class="spot-sub-figure" data-lightbox-idx="' +
                    spLbIdx +
                    '">' +
                    '<img src="' +
                    escapeHtml(spUrl) +
                    '" alt="' +
                    escapeHtml(ch.title + ' 추가 사진') +
                    '" loading="lazy" data-fallback-label="' +
                    escapeHtml(ch.title) +
                    '" />' +
                    '</figure>'
                  );
                })
                .join('') +
              '</div>'
            : '';

        const paragraphsHtml = ch.paragraphs
          .map(function (p) {
            return '<p>' + escapeHtml(p) + '</p>';
          })
          .join('');

        return (
          '<section class="spot-chapter" id="' +
          escapeHtml(ch.id) +
          '">' +
          '<header class="spot-header">' +
          '<div class="spot-time-row">' +
          '<span class="spot-number">' +
          escapeHtml(ch.num) +
          '</span>' +
          '<span class="spot-time-pill">' +
          escapeHtml(ch.time + ' · ' + ch.timeLabel) +
          '</span>' +
          '<span class="spot-popularity-pill">' +
          escapeHtml(ch.themeLabel + ' · ' + ch.popularityBadge) +
          '</span>' +
          '</div>' +
          '<h2 class="spot-title">' +
          escapeHtml(ch.title) +
          '</h2>' +
          '<p class="spot-tagline">' +
          escapeHtml(ch.tagline) +
          '</p>' +
          '</header>' +
          '<div class="spot-media">' +
          '<figure class="spot-main-figure" data-lightbox-idx="' +
          mainLbIdx +
          '">' +
          '<img class="spot-main-img" src="' +
          escapeHtml(mainUrl) +
          '" alt="' +
          escapeHtml(ch.title + ' 현장 사진') +
          '" loading="lazy" data-fallback-label="' +
          escapeHtml(ch.title) +
          '" />' +
          '<figcaption class="spot-caption">' +
          '<span>' +
          escapeHtml(ch.title + ' · ' + blog.destination) +
          '</span>' +
          '<span>' +
          escapeHtml(mainCredit || '클릭하여 크게 보기') +
          '</span>' +
          '</figcaption>' +
          '</figure>' +
          subPhotosHtml +
          '</div>' +
          '<div class="spot-narrative">' +
          paragraphsHtml +
          '<blockquote class="spot-pullquote">' +
          escapeHtml(ch.pullquote) +
          '</blockquote>' +
          '</div>' +
          '<div class="spot-info-grid">' +
          '<div class="info-box">' +
          '<h4>현장에서 알게 된 이야기</h4>' +
          '<p>' +
          escapeHtml(ch.factSummary) +
          '</p>' +
          '</div>' +
          '<div class="info-box">' +
          '<h4>에디터 여행 팁</h4>' +
          '<ul class="tip-list">' +
          '<li><span class="tip-label">추천 시간</span><span>' +
          escapeHtml(ch.time) +
          '</span></li>' +
          '<li><span class="tip-label">예상 체류</span><span>' +
          escapeHtml(ch.duration) +
          '</span></li>' +
          '<li><span class="tip-label">포토 팁</span><span>' +
          escapeHtml(ch.photoTip) +
          '</span></li>' +
          '</ul>' +
          '</div>' +
          '</div>' +
          '<div class="spot-links">' +
          '<a class="spot-link-pill" href="' +
          escapeHtml(ch.googleMapUrl) +
          '" target="_blank" rel="noopener noreferrer">📍 Google 지도에서 위치 보기</a>' +
          '<a class="spot-link-pill" href="' +
          escapeHtml(ch.osmUrl) +
          '" target="_blank" rel="noopener noreferrer">🗺 OpenStreetMap 보기</a>' +
          '<a class="spot-link-pill" href="' +
          escapeHtml(ch.pageUrl) +
          '" target="_blank" rel="noopener noreferrer">📖 위키백과 상세 보기</a>' +
          '</div>' +
          (idx < blog.chapters.length - 1 ? '<div class="chapter-divider" aria-hidden="true"></div>' : '') +
          '</section>'
        );
      })
      .join('');

    // 3. 여행 포토 갤러리 HTML
    const galleryHtml =
      blog.gallery && blog.gallery.length > 0
        ? '<section class="blog-gallery-section" aria-label="여행 사진 갤러리">' +
          '<div class="gallery-header">' +
          '<span class="section-kicker">PHOTO GALLERY</span>' +
          '<h2>' +
          escapeHtml(blog.destination) +
          '의 순간들 한눈에 보기</h2>' +
          '</div>' +
          '<div class="gallery-grid">' +
          blog.gallery
            .map(function (photo) {
              const pUrl = safeImgUrl(photo.url);
              if (!pUrl) return '';
              const pCredit = formatPhotoCredit(photo);
              const lbIdx = registerLightboxItem(pUrl, photo.title, pCredit);
              return (
                '<figure class="gallery-tile" data-lightbox-idx="' +
                lbIdx +
                '">' +
                '<img src="' +
                escapeHtml(pUrl) +
                '" alt="' +
                escapeHtml(photo.title) +
                '" loading="lazy" data-fallback-label="' +
                escapeHtml(photo.spotName) +
                '" />' +
                '<figcaption class="gallery-tile-label">' +
                escapeHtml(photo.spotName) +
                '</figcaption>' +
                '</figure>'
              );
            })
            .join('') +
          '</div>' +
          '</section>'
        : '';

    // 4. 프롤로그 & 에필로그 조립
    const prologueHtml = blog.prologueParagraphs
      .map(function (p) {
        return '<p>' + escapeHtml(p) + '</p>';
      })
      .join('');

    const checklistHtml = blog.checklist
      .map(function (item) {
        return '<li><span aria-hidden="true">✓</span><span>' + escapeHtml(item) + '</span></li>';
      })
      .join('');

    containerEl.innerHTML =
      '<header class="blog-hero">' +
      '<img class="blog-hero-bg" src="' +
      escapeHtml(heroUrl) +
      '" alt="' +
      escapeHtml(blog.destination + ' 여행 커버 사진') +
      '" data-fallback-label="' +
      escapeHtml(blog.destination) +
      '" />' +
      '<div class="blog-hero-overlay" aria-hidden="true"></div>' +
      '<div class="blog-hero-content">' +
      '<div class="blog-kicker-row">' +
      '<span class="blog-badge blog-badge-accent">TOP 5 TRAVELOGUE</span>' +
      '<span class="blog-badge">' +
      escapeHtml(blog.regionLabel) +
      '</span>' +
      '</div>' +
      '<h1 class="blog-title">' +
      escapeHtml(blog.blogTitle) +
      '</h1>' +
      '<p class="blog-subtitle">' +
      escapeHtml(blog.blogSubtitle) +
      '</p>' +
      '<div class="blog-meta-bar">' +
      '<div class="blog-author">' +
      '<span class="author-avatar" aria-hidden="true">GP</span>' +
      '<div>' +
      '<strong>GoodPlace 에디터</strong><br />' +
      '<span>' +
      escapeHtml(blog.publishedDate + ' · 읽는 시간 약 ' + blog.readTimeMinutes + '분') +
      '</span>' +
      '</div>' +
      '</div>' +
      '<span class="blog-hero-credit">' +
      escapeHtml(heroCredit || '실시간 웹 검색 현장 사진') +
      '</span>' +
      '</div>' +
      '</div>' +
      '</header>' +
      '<section class="itinerary-strip-wrap" aria-label="오늘의 5대 명소 코스">' +
      '<div class="container">' +
      '<div class="itinerary-strip-header">' +
      '<h2>오늘 걸어볼 ' +
      escapeHtml(blog.destination) +
      ' 인기 명소 5코스</h2>' +
      '<span>카드를 누르면 해당 여행기 챕터로 바로 이동합니다</span>' +
      '</div>' +
      '<div class="itinerary-strip">' +
      itineraryHtml +
      '</div>' +
      '</div>' +
      '</section>' +
      '<div class="blog-body-shell">' +
      '<section class="blog-prologue">' +
      '<p class="prologue-label">PROLOGUE · 여행을 시작하며</p>' +
      prologueHtml +
      (blog.mainBrief
        ? '<p class="destination-brief"><strong>여행지 한눈에 보기:</strong> ' +
          escapeHtml(blog.mainBrief) +
          '</p>'
        : '') +
      '</section>' +
      chaptersHtml +
      galleryHtml +
      '<section class="blog-epilogue">' +
      '<span class="section-kicker">EPILOGUE · 여행을 마치며</span>' +
      '<h2>' +
      escapeHtml(blog.destination) +
      '에서의 하루를 덮으며</h2>' +
      '<p>' +
      escapeHtml(blog.epilogueText) +
      '</p>' +
      '<ul class="checklist-grid">' +
      checklistHtml +
      '</ul>' +
      '</section>' +
      '<section class="blog-bottom-cta">' +
      '<h3>다음엔 어느 도시로 떠나볼까요?</h3>' +
      '<p>다른 여행지를 입력하면 실시간 웹 검색으로 새로운 5곳의 여행 블로그를 바로 만들어 드립니다.</p>' +
      '<div class="cta-button-group">' +
      '<button type="button" class="btn btn-primary" id="blogNewSearchBtn">다른 여행지 검색하기</button>' +
      '<button type="button" class="btn btn-outline" id="blogShareBtn">여행기 링크 복사</button>' +
      '<button type="button" class="btn btn-outline" id="blogPrintBtn">블로그 인쇄 / PDF 저장</button>' +
      '</div>' +
      '</section>' +
      '</div>';

    // 이미지 폴백 바인딩
    attachImageFallbacks(containerEl, blog.fallbackPool);

    // 라이트박스 트리거 바인딩
    containerEl.querySelectorAll('[data-lightbox-idx]').forEach(function (fig) {
      fig.addEventListener('click', function () {
        const idx = parseInt(fig.getAttribute('data-lightbox-idx'), 10);
        if (!Number.isNaN(idx)) {
          openLightbox(idx);
        }
      });
    });

    // 하단 CTA 버튼 바인딩
    const newSearchBtn = containerEl.querySelector('#blogNewSearchBtn');
    const shareBtn = containerEl.querySelector('#blogShareBtn');
    const printBtn = containerEl.querySelector('#blogPrintBtn');

    if (newSearchBtn && typeof cb.onNewSearch === 'function') {
      newSearchBtn.addEventListener('click', cb.onNewSearch);
    }
    if (shareBtn && typeof cb.onShare === 'function') {
      shareBtn.addEventListener('click', cb.onShare);
    }
    if (printBtn && typeof cb.onPrint === 'function') {
      printBtn.addEventListener('click', cb.onPrint);
    }
  }

  /* =========================================================
     라이트박스 제어
     ========================================================= */
  function updateLightboxView() {
    const item = lightboxItems[lightboxIndex];
    if (!item) return;

    const imgEl = document.getElementById('lightboxImg');
    const titleEl = document.getElementById('lightboxTitle');
    const creditEl = document.getElementById('lightboxCredit');

    if (imgEl) {
      imgEl.src = item.url;
      imgEl.alt = item.title || '여행지 사진';
    }
    if (titleEl) {
      titleEl.textContent = item.title || '';
    }
    if (creditEl) {
      creditEl.textContent =
        (item.credit ? item.credit + ' · ' : '') +
        (lightboxIndex + 1) +
        ' / ' +
        lightboxItems.length;
    }
  }

  function openLightbox(index) {
    if (!lightboxItems.length) return;
    lightboxIndex = (index + lightboxItems.length) % lightboxItems.length;
    const modal = document.getElementById('photoLightbox');
    if (modal) {
      modal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      updateLightboxView();
    }
  }

  function closeLightbox() {
    const modal = document.getElementById('photoLightbox');
    if (modal) {
      modal.classList.add('hidden');
      document.body.style.overflow = '';
    }
  }

  function stepLightbox(delta) {
    if (!lightboxItems.length) return;
    lightboxIndex = (lightboxIndex + delta + lightboxItems.length) % lightboxItems.length;
    updateLightboxView();
  }

  function initLightboxEvents() {
    const modal = document.getElementById('photoLightbox');
    const closeBtn = document.getElementById('lightboxCloseBtn');
    const prevBtn = document.getElementById('lightboxPrevBtn');
    const nextBtn = document.getElementById('lightboxNextBtn');

    if (closeBtn) closeBtn.addEventListener('click', closeLightbox);
    if (prevBtn) prevBtn.addEventListener('click', function () { stepLightbox(-1); });
    if (nextBtn) nextBtn.addEventListener('click', function () { stepLightbox(1); });

    if (modal) {
      modal.addEventListener('click', function (e) {
        if (e.target && e.target.getAttribute('data-close-lightbox') === 'true') {
          closeLightbox();
        }
      });
    }

    document.addEventListener('keydown', function (e) {
      if (!modal || modal.classList.contains('hidden')) return;
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') stepLightbox(-1);
      if (e.key === 'ArrowRight') stepLightbox(1);
    });
  }

  GoodPlace.Renderer = {
    escapeHtml: escapeHtml,
    renderQuickPicks: renderQuickPicks,
    renderRecentBlogs: renderRecentBlogs,
    updateLoadingStep: updateLoadingStep,
    renderBlogView: renderBlogView,
    initLightboxEvents: initLightboxEvents,
  };
})(window);
