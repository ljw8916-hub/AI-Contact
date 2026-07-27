(function () {
  'use strict';

  /**
   * ===== 부담금 산정 기준 (단일 소스) =====
   * 산정식: 폐기물처분부담금(원) = 처분량(kg) x 부과요율(원/kg) x 산정지수
   *
   * 부과요율표는 waste_code_260709 데이터의 D열(wasteCategory) +
   * H열(detailType, 공란은 "가연성") 값을 그대로 키로 사용한다.
   * 별도의 축약 타입("사업장가연" 등)으로 변환하지 않아 매핑 오류 여지를 없앤다.
   */
  const LEVY_RATE_TABLE = {
    '생활폐기물': { '매립': 15, '소각': 10 },
    '건설폐기물': { '매립': 30, '소각': 10 },
    '사업장폐기물': {
      '가연성': { '매립': 25, '소각': 10 },
      '불연성': { '매립': 10, '소각': 10 }
    }
  };

  const YEAR_INDEX = {
    2021: 1.024,
    2022: 1.059,
    2023: 1.132,
    2024: 1.168,
    2025: 1.192,
    2026: 1.210
  };

  function getLevyRate(wasteCategory, detailType, method) {
    const entry = LEVY_RATE_TABLE[wasteCategory];
    if (!entry) return null;

    if (wasteCategory === '사업장폐기물') {
      const detail = detailType === '불연성' ? '불연성' : '가연성';
      const sub = entry[detail];
      return sub && sub[method] !== undefined ? sub[method] : null;
    }

    return entry[method] !== undefined ? entry[method] : null;
  }

  function getYearIndex(year) {
    const y = typeof year === 'string' ? parseInt(year, 10) : year;
    return YEAR_INDEX[y] || null;
  }

  /**
   * 단일 실적/입력 행 부담금 (모의계산기와 동일 산식)
   * @param {{ year: number|string, amountKg: number, method: string, waste: object }} params
   */
  function calculateLevyLine(params) {
    const waste = params.waste;
    if (!waste) {
      return { ok: false, error: 'no_waste' };
    }
    if (waste.status === 'prohibited' || waste.reportBanYn === 'Y') {
      return { ok: false, error: 'prohibited' };
    }
    const yearIndex = getYearIndex(params.year);
    if (!yearIndex) {
      return { ok: false, error: 'invalid_year' };
    }
    const amountKg = params.amountKg;
    if (!amountKg || amountKg <= 0) {
      return { ok: false, error: 'invalid_amount' };
    }
    const method = params.method;
    if (method !== '매립' && method !== '소각') {
      return { ok: false, error: 'invalid_method' };
    }
    const levyRate = getLevyRate(waste.wasteCategory, waste.detailType, method);
    if (levyRate === null) {
      return { ok: false, error: 'no_rate' };
    }
    const levyAmount = Math.floor(amountKg * levyRate * yearIndex);
    const wasteName = waste.name || waste.wasteName || '';
    return {
      ok: true,
      levyAmount: levyAmount,
      levyRate: levyRate,
      yearIndex: yearIndex,
      isDesignated: waste.designatedType === '지정',
      wasteName: wasteName,
      method: method,
      amountKg: amountKg
    };
  }

  function calculateLevyBatch(lines) {
    const rows = [];
    let grandTotal = 0;
    const designatedNames = [];

    lines.forEach(function (line) {
      const result = calculateLevyLine(line);
      if (result.ok) {
        grandTotal += result.levyAmount;
        if (result.isDesignated) {
          designatedNames.push(result.wasteName);
        }
        rows.push(Object.assign({ line: line }, result));
      } else {
        rows.push(Object.assign({ line: line }, result));
      }
    });

    return { rows: rows, grandTotal: grandTotal, designatedNames: designatedNames };
  }

  function buildDesignatedLevyNoticeHtml(designatedNames) {
    if (!designatedNames || designatedNames.length === 0) {
      return '';
    }
    const unique = [];
    designatedNames.forEach(function (name) {
      if (name && unique.indexOf(name) === -1) {
        unique.push(name);
      }
    });
    if (unique.length === 0) {
      return '';
    }
    return (
      '<div class="result-box result-box--success calc-designated-notice">' +
      unique
        .map(function (name) {
          return '해당 지정폐기물(' + name + ')은 100% 감면대상입니다.';
        })
        .join('<br>') +
      '</div>'
    );
  }

  function buildLevyResultHtml(batchResult, options) {
    options = options || {};
    const showCalculatorNote = options.showCalculatorNote !== false;
    let tableRows = '';

    batchResult.rows.forEach(function (row) {
      if (!row.ok) {
        return;
      }
      const waste = row.line.waste;
      const displayName = row.wasteName || (waste && waste.name) || '-';
      tableRows +=
        '<tr>' +
        '<td>' + displayName + '</td>' +
        '<td>' + row.method + '</td>' +
        '<td>' + formatWithCommas(row.amountKg) + ' kg</td>' +
        '<td>' + formatWithCommas(row.levyAmount) + ' 원</td>' +
        '</tr>';
    });

    const designatedNoticeHtml = buildDesignatedLevyNoticeHtml(batchResult.designatedNames);
    let noteHtml = '';
    if (showCalculatorNote) {
      noteHtml =
        '<p class="calc-note">※ 해당 모의계산기는 실적신고 및 감면유형에 따라 변동될 수 있습니다.</p>';
    }

    return (
      '<div class="calc-result">' +
      '<div class="table-scroll">' +
      '<table class="calc-result-table">' +
      '<thead><tr>' +
      '<th>폐기물명</th><th>처리방법</th><th>처분량</th><th>부담금</th>' +
      '</tr></thead>' +
      '<tbody>' + tableRows + '</tbody>' +
      '</table></div>' +
      '<div class="calc-total-wrap">' +
      '<p class="calc-total-label">총 예상 부담금</p>' +
      '<p class="calc-total-amount">' + formatWithCommas(batchResult.grandTotal) + ' 원</p>' +
      '</div>' +
      designatedNoticeHtml +
      noteHtml +
      '</div>'
    );
  }

  window.__levyConfig = {
    LEVY_RATE_TABLE: LEVY_RATE_TABLE,
    YEAR_INDEX: YEAR_INDEX,
    getLevyRate: getLevyRate,
    getYearIndex: getYearIndex,
    calculateLevyLine: calculateLevyLine,
    calculateLevyBatch: calculateLevyBatch,
    buildDesignatedLevyNoticeHtml: buildDesignatedLevyNoticeHtml,
    buildLevyResultHtml: buildLevyResultHtml
  };

  let wasteCodes = [];

  function lookupWasteByCode(targetYear, codeOrLabel) {
    if (!targetYear || !codeOrLabel) {
      return null;
    }
    const raw = String(codeOrLabel).trim();
    const compact = raw.replace(/-/g, '').toLowerCase();
    const item = wasteCodes.find(function (w) {
      if (w.targetYear !== targetYear) {
        return false;
      }
      const code = String(w.code || '').toLowerCase();
      const codeNoHyphen = String(w.codeNoHyphen || '').toLowerCase();
      return (
        code === raw.toLowerCase() ||
        codeNoHyphen === compact ||
        code.replace(/-/g, '') === compact
      );
    });
    return item ? normalizeWasteItem(item) : null;
  }

  function getWasteStatus(item) {
    return item.reportBanYn === 'Y' ? 'prohibited' : 'available';
  }

  function normalizeWasteItem(item) {
    return {
      code: item.code,
      codeNoHyphen: item.codeNoHyphen,
      targetYear: item.targetYear,
      wasteCategory: item.wasteCategory,
      majorCategory: item.majorCategory,
      midCategory: item.midCategory,
      wasteName: item.wasteName,
      detailType: item.detailType === '불연성' ? '불연성' : '가연성',
      designatedType: item.designatedType,
      medicalType: item.medicalType,
      reportBanYn: item.reportBanYn,
      name: item.wasteName,
      category: item.wasteCategory,
      status: getWasteStatus(item),
      methods: ['매립', '소각']
    };
  }

  function loadWasteCodes() {
    return fetch('data/wasteCodes.json')
      .then(function (response) {
        if (!response.ok) {
          throw new Error('Failed to load waste codes');
        }
        return response.json();
      })
      .then(function (data) {
        wasteCodes = data;
      });
  }
  const breadcrumbEl = document.getElementById('breadcrumb');
  const headerTitleEl = document.getElementById('headerTitle');

  let selectedWaste = null;

  const STAGGER_MS = 70;
  const PAGE_ANIM_MS = 500;

  function prefersReducedMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function playPageEnterAnimation(pageEl) {
    if (!pageEl || prefersReducedMotion()) return;

    pageEl.classList.remove('page-enter');
    void pageEl.offsetWidth;
    pageEl.classList.add('page-enter');

    const items = pageEl.querySelectorAll('.animate-item');
    items.forEach(function (item, index) {
      item.style.setProperty('--stagger-index', String(index));
    });

    window.clearTimeout(pageEl._enterAnimTimer);
    pageEl._enterAnimTimer = window.setTimeout(function () {
      pageEl.classList.remove('page-enter');
      items.forEach(function (item) {
        item.style.removeProperty('--stagger-index');
      });
    }, items.length * STAGGER_MS + PAGE_ANIM_MS + 80);
  }

  function animateListItems(container, selector) {
    if (!container || prefersReducedMotion()) return;

    const items = container.querySelectorAll(selector || '.list-animate-item');
    items.forEach(function (item, index) {
      item.style.setProperty('--stagger-index', String(index));
      item.classList.add('list-animate-item');
    });

    container.classList.remove('list-enter');
    void container.offsetWidth;
    container.classList.add('list-enter');

    window.clearTimeout(container._listAnimTimer);
    container._listAnimTimer = window.setTimeout(function () {
      container.classList.remove('list-enter');
      items.forEach(function (item) {
        item.classList.remove('list-animate-item');
        item.style.removeProperty('--stagger-index');
      });
    }, items.length * 80 + 520);
  }

  function closeAllOverlays() {
    document.querySelectorAll('.waste-dropdown').forEach(function (el) {
      el.hidden = true;
      el.innerHTML = '';
    });
    document.querySelectorAll('.waste-search').forEach(function (el) {
      el.classList.remove('is-open', 'is-open-above');
    });
    document.querySelectorAll('.waste-search input[role="combobox"]').forEach(function (el) {
      el.setAttribute('aria-expanded', 'false');
    });

    const modal = document.getElementById('reductionModal');
    if (modal && !modal.hidden) {
      modal.hidden = true;
      document.body.style.overflow = '';
    }

    const tooltipBubble = document.getElementById('lawTooltipBubble');
    const tooltipTrigger = document.getElementById('lawTooltipTrigger');
    if (tooltipBubble) {
      tooltipBubble.hidden = true;
      tooltipBubble.classList.remove('is-open');
      tooltipBubble.style.visibility = '';
      tooltipBubble.style.top = '';
      tooltipBubble.style.left = '';
      tooltipBubble.style.width = '';
      tooltipBubble.style.maxWidth = '';
      tooltipBubble.style.maxHeight = '';
      tooltipBubble.style.pointerEvents = '';
      tooltipBubble.style.overflowY = '';
      tooltipBubble.style.overscrollBehavior = '';
    }
    if (tooltipTrigger) {
      tooltipTrigger.setAttribute('aria-expanded', 'false');
    }
  }

  function showPage(pageName, breadcrumbText) {
    closeAllOverlays();

    document.querySelectorAll('.page').forEach(function (page) {
      page.classList.remove('page-active');
    });

    const targetPage = document.getElementById('page-' + pageName);
    if (targetPage) {
      targetPage.classList.add('page-active');
    }

    if (pageName === 'eligibility') {
      resetEligibility();
    } else if (pageName === 'reduction') {
      resetReduction();
    } else if (pageName === 'calculator') {
      resetCalculator();
    } else if (pageName === 'obligator') {
      resetObligator();
    }

    if (pageName === 'main') {
      breadcrumbEl.textContent = '';
      breadcrumbEl.classList.remove('visible');
    } else if (breadcrumbText) {
      breadcrumbEl.innerHTML = breadcrumbText;
      breadcrumbEl.classList.add('visible');
    }

    window.scrollTo(0, 0);
    playPageEnterAnimation(targetPage);
  }

  window.showPage = showPage;

  headerTitleEl.addEventListener('click', function () {
    showPage('main');
  });

  document.querySelectorAll('.menu-item[data-page]').forEach(function (item) {
    item.addEventListener('click', function () {
      const page = item.getAttribute('data-page');
      const breadcrumb = item.getAttribute('data-breadcrumb');
      showPage(page, breadcrumb);
    });
  });

  document.querySelectorAll('.btn-back[data-back]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      showPage(btn.getAttribute('data-back'));
    });
  });

  function initWasteSearch(config) {
    const input = document.getElementById(config.inputId);
    const dropdown = document.getElementById(config.dropdownId);
    const searchWrap = document.getElementById(config.searchWrapId);

    if (!input || !dropdown || !searchWrap) return;

    function closeDropdown() {
      dropdown.hidden = true;
      dropdown.innerHTML = '';
      searchWrap.classList.remove('is-open', 'is-open-above');
      input.setAttribute('aria-expanded', 'false');
      dropdown.style.top = '';
      dropdown.style.bottom = '';
      dropdown.style.maxHeight = '';
    }

    function positionDropdown() {
      dropdown.style.left = '0';
      dropdown.style.right = '0';
      dropdown.style.top = '100%';
      dropdown.style.bottom = 'auto';
      dropdown.style.maxHeight = '240px';
      searchWrap.classList.remove('is-open-above');

      const wrapRect = searchWrap.getBoundingClientRect();
      const viewportH = window.innerHeight;
      const margin = 8;
      const spaceBelow = viewportH - wrapRect.bottom - margin;
      const spaceAbove = wrapRect.top - margin;

      if (spaceBelow < 160 && spaceAbove > spaceBelow) {
        dropdown.style.top = 'auto';
        dropdown.style.bottom = '100%';
        dropdown.style.maxHeight = Math.min(240, Math.max(spaceAbove, 80)) + 'px';
        searchWrap.classList.add('is-open-above');
      } else {
        dropdown.style.maxHeight = Math.min(240, Math.max(spaceBelow, 80)) + 'px';
      }
    }

    function openDropdown() {
      searchWrap.classList.add('is-open');
      input.setAttribute('aria-expanded', 'true');
      positionDropdown();
    }

    function selectItem(item) {
      input.value = item.code + ' - ' + item.wasteName;
      config.onSelect(item);
      closeDropdown();
    }

    function filterWasteResults(targetYear, query) {
      const q = query.trim().toLowerCase();
      return wasteCodes
        .filter(function (item) {
          if (item.targetYear !== targetYear) {
            return false;
          }
          if (!q) {
            return true;
          }
          const codeNoHyphen = String(item.codeNoHyphen || '').toLowerCase();
          return (
            item.code.toLowerCase().includes(q) ||
            codeNoHyphen.includes(q) ||
            item.wasteName.toLowerCase().includes(q)
          );
        })
        .map(normalizeWasteItem);
    }

    function renderDropdown(query) {
      if (!wasteCodes.length) {
        return;
      }

      const targetYear = config.getTargetYear ? config.getTargetYear() : null;
      if (!targetYear) {
        closeDropdown();
        return;
      }

      const results = filterWasteResults(targetYear, query);

      if (results.length === 0) {
        closeDropdown();
        return;
      }

      dropdown.innerHTML = '';
      const fragment = document.createDocumentFragment();
      results.forEach(function (item) {
        const li = document.createElement('li');
        li.setAttribute('role', 'option');
        li.textContent = '[' + item.code + '] ' + item.wasteName + ' (' + item.wasteCategory + ')';
        li.addEventListener('mousedown', function (e) {
          e.preventDefault();
          selectItem(item);
        });
        li.addEventListener('click', function (e) {
          e.preventDefault();
          selectItem(item);
        });
        fragment.appendChild(li);
      });
      dropdown.appendChild(fragment);
      dropdown.hidden = false;
      openDropdown();
    }

    input.addEventListener('input', function () {
      const value = input.value.trim();

      if (!value) {
        config.onSelect(null);
        renderDropdown('');
        return;
      }

      config.onSelect(null);
      renderDropdown(input.value);
    });

    input.addEventListener('focus', function () {
      renderDropdown(input.value);
    });

    document.addEventListener('click', function (e) {
      if (!searchWrap.contains(e.target)) {
        closeDropdown();
      }
    });

    window.addEventListener('resize', function () {
      if (!dropdown.hidden) {
        positionDropdown();
      }
    });

    window.addEventListener('scroll', function () {
      if (!dropdown.hidden) {
        positionDropdown();
      }
    }, true);
  }

  function showResult(el, className, message) {
    el.hidden = false;
    el.innerHTML = '<div class="result-box ' + className + '">' + message + '</div>';
  }

  function resetEligibility() {
    const form = document.getElementById('eligibilityForm');
    if (!form) return;

    form.reset();
    selectedWaste = null;

    const wasteInput = document.getElementById('eligibilityWasteInput');
    if (wasteInput) wasteInput.value = '';

    const wasteAlertEl = document.getElementById('eligibilityWasteAlert');
    if (wasteAlertEl) {
      wasteAlertEl.hidden = true;
      wasteAlertEl.innerHTML = '';
    }

    const submitBtn = document.getElementById('eligibilitySubmitBtn');
    if (submitBtn) submitBtn.disabled = false;

    const resultEl = document.getElementById('eligibilityResult');
    if (resultEl) {
      resultEl.hidden = true;
      resultEl.innerHTML = '';
    }

    const yearSelect = document.getElementById('eligibilityYear');
    if (yearSelect) yearSelect.selectedIndex = 0;
  }

  function resetObligator() {
    const bubble = document.getElementById('lawTooltipBubble');
    const trigger = document.getElementById('lawTooltipTrigger');
    if (bubble) bubble.hidden = true;
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
  }

  let resetReduction = function () {};
  let resetCalculator = function () {};

  function initEligibility() {
    const form = document.getElementById('eligibilityForm');
    const resultEl = document.getElementById('eligibilityResult');
    const yearSelect = document.getElementById('eligibilityYear');
    const submitBtn = document.getElementById('eligibilitySubmitBtn');
    const wasteAlertEl = document.getElementById('eligibilityWasteAlert');

    function updateWasteSelection(item) {
      selectedWaste = item;

      if (!item) {
        wasteAlertEl.hidden = true;
        wasteAlertEl.innerHTML = '';
        submitBtn.disabled = false;
        return;
      }

      if (item.status === 'prohibited') {
        wasteAlertEl.hidden = false;
        wasteAlertEl.innerHTML =
          '<div class="result-box result-box--prohibited">' +
          '🚫 재활용금지 폐기물은 폐기물처분부담금 신고대상이 아닙니다.' +
          '</div>';
        submitBtn.disabled = true;
      } else {
        wasteAlertEl.hidden = true;
        wasteAlertEl.innerHTML = '';
        submitBtn.disabled = false;
      }
    }

    initWasteSearch({
      inputId: 'eligibilityWasteInput',
      dropdownId: 'eligibilityWasteDropdown',
      searchWrapId: 'eligibilityWasteSearch',
      getTargetYear: function () {
        const yearVal = yearSelect.value;
        return yearVal ? parseInt(yearVal, 10) : null;
      },
      onSelect: updateWasteSelection
    });

    yearSelect.addEventListener('change', function () {
      selectedWaste = null;
      const wasteInput = document.getElementById('eligibilityWasteInput');
      if (wasteInput) wasteInput.value = '';
      updateWasteSelection(null);
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      resultEl.hidden = true;
      resultEl.innerHTML = '';

      const year = yearSelect.value;

      if (!year || !selectedWaste) {
        showResult(resultEl, 'result-box--warning', '⚠ 처분연도와 폐기물코드를 선택해주세요.');
        return;
      }

      if (selectedWaste.status === 'prohibited') {
        return;
      }

      const yearNum = parseInt(year, 10);
      if (selectedWaste.targetYear !== yearNum) {
        showResult(resultEl, 'result-box--warning', '⚠ 선택한 처분연도에 해당하는 폐기물코드를 다시 선택해주세요.');
        return;
      }

      const category = selectedWaste.wasteCategory;
      showResult(
        resultEl,
        'result-box--success',
        '해당 폐기물은 ' + category + '로, 소각 또는 매립 처분 시 폐기물처분부담금 신고대상입니다.<br><br>' +
        '※ 파·분쇄, 재활용, 고형연료 제조 등은 신고 비대상입니다.'
      );
    });
  }

  function isMobileView() {
    return window.matchMedia('(max-width: 767px)').matches;
  }

  function positionTooltip(trigger, bubble) {
    const margin = 8;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const maxW = Math.min(352, viewportW - margin * 2);
    const viewportMaxH = viewportH - margin * 2;

    bubble.hidden = false;
    bubble.classList.add('is-open');
    bubble.style.visibility = 'hidden';
    bubble.style.pointerEvents = 'auto';
    bubble.style.width = '';
    bubble.style.maxWidth = maxW + 'px';
    bubble.style.maxHeight = viewportMaxH + 'px';
    bubble.style.overflowY = 'auto';
    bubble.style.overscrollBehavior = 'contain';

    const triggerRect = trigger.getBoundingClientRect();
    let bubbleRect = bubble.getBoundingClientRect();

    const spaceBelow = viewportH - triggerRect.bottom - margin;
    const spaceAbove = triggerRect.top - margin;
    const naturalH = bubbleRect.height;

    let placeAbove = false;
    let slotHeight = spaceBelow;

    if (naturalH > spaceBelow && spaceAbove >= spaceBelow) {
      placeAbove = true;
      slotHeight = spaceAbove;
    } else if (naturalH > spaceBelow) {
      slotHeight = spaceBelow;
    }

    const clampedMaxH = Math.min(viewportMaxH, Math.max(slotHeight, 96));
    bubble.style.maxHeight = clampedMaxH + 'px';
    bubbleRect = bubble.getBoundingClientRect();

    let top = placeAbove
      ? triggerRect.top - bubbleRect.height - margin
      : triggerRect.bottom + margin;

    if (top < margin) {
      top = margin;
      bubble.style.maxHeight = Math.min(viewportMaxH, viewportH - top - margin) + 'px';
      bubbleRect = bubble.getBoundingClientRect();
    }

    if (top + bubbleRect.height > viewportH - margin) {
      top = Math.max(margin, viewportH - margin - bubbleRect.height);
      bubble.style.maxHeight = Math.min(viewportMaxH, viewportH - top - margin) + 'px';
      bubbleRect = bubble.getBoundingClientRect();
    }

    let left = triggerRect.left + triggerRect.width / 2 - bubbleRect.width / 2;
    left = Math.max(margin, Math.min(left, viewportW - margin - bubbleRect.width));

    bubble.style.top = top + 'px';
    bubble.style.left = left + 'px';
    bubble.style.visibility = 'visible';
  }

  function initObligator() {
    const wrap = document.getElementById('lawTooltipWrap');
    const trigger = document.getElementById('lawTooltipTrigger');
    const bubble = document.getElementById('lawTooltipBubble');

    if (!wrap || !trigger || !bubble) return;

    let isOpen = false;
    let hoverZone = false;

    function clearBubbleStyles() {
      bubble.classList.remove('is-open');
      bubble.style.visibility = '';
      bubble.style.top = '';
      bubble.style.left = '';
      bubble.style.width = '';
      bubble.style.maxWidth = '';
      bubble.style.maxHeight = '';
      bubble.style.pointerEvents = '';
      bubble.style.overflowY = '';
      bubble.style.overscrollBehavior = '';
    }

    function closeTooltip() {
      isOpen = false;
      hoverZone = false;
      bubble.hidden = true;
      clearBubbleStyles();
      trigger.setAttribute('aria-expanded', 'false');
    }

    function openTooltip() {
      if (isOpen) {
        positionTooltip(trigger, bubble);
        return;
      }
      isOpen = true;
      positionTooltip(trigger, bubble);
      trigger.setAttribute('aria-expanded', 'true');
    }

    function toggleTooltip() {
      if (isOpen) {
        closeTooltip();
      } else {
        openTooltip();
      }
    }

    function pointerInHoverZone(event) {
      if (!isOpen) return false;
      const x = event.clientX;
      const y = event.clientY;
      const triggerRect = trigger.getBoundingClientRect();
      const bubbleRect = bubble.getBoundingClientRect();
      const pad = 4;

      const inTrigger =
        x >= triggerRect.left - pad &&
        x <= triggerRect.right + pad &&
        y >= triggerRect.top - pad &&
        y <= triggerRect.bottom + pad;

      const inBubble =
        x >= bubbleRect.left - pad &&
        x <= bubbleRect.right + pad &&
        y >= bubbleRect.top - pad &&
        y <= bubbleRect.bottom + pad;

      return inTrigger || inBubble;
    }

    function handlePointerMove(event) {
      if (!isMobileView() && isOpen) {
        hoverZone = pointerInHoverZone(event);
        if (!hoverZone) {
          closeTooltip();
        }
      }
    }

    trigger.addEventListener('click', function (e) {
      e.stopPropagation();
      if (isMobileView()) {
        toggleTooltip();
      }
    });

    trigger.addEventListener('mouseenter', function () {
      if (!isMobileView()) {
        openTooltip();
      }
    });

    bubble.addEventListener('mouseenter', function () {
      if (!isMobileView()) {
        hoverZone = true;
      }
    });

    bubble.addEventListener('wheel', function (e) {
      if (bubble.scrollHeight <= bubble.clientHeight) {
        return;
      }
      e.stopPropagation();
      e.preventDefault();
      bubble.scrollTop += e.deltaY;
    }, { passive: false });

    document.addEventListener('mousemove', handlePointerMove);

    document.addEventListener('click', function (e) {
      if (isMobileView() && isOpen && !wrap.contains(e.target) && !bubble.contains(e.target)) {
        closeTooltip();
      }
    });

    window.addEventListener('resize', function () {
      if (isOpen) {
        if (isMobileView()) {
          closeTooltip();
        } else {
          positionTooltip(trigger, bubble);
        }
      }
    });

    window.addEventListener('scroll', function () {
      if (isOpen && !isMobileView()) {
        closeTooltip();
      }
    }, true);
  }

  window.reductionSelection = {
    reporter: null,
    wasteType: null,
    method: null,
    year: null,
    applicableTypes: []
  };

  const incinerationRate = function (year, efficiency) {
    let table;
    if (year >= 2024) {
      table = [[75, 75], [70, 70], [65, 65], [60, 60], [50, 50], [30, 30]];
    } else {
      table = [[70, 75], [60, 60], [50, 50]];
    }
    for (let i = 0; i < table.length; i++) {
      if (efficiency >= table[i][0]) {
        return table[i][1];
      }
    }
    return 0;
  };

  const smeRate = function (year, revenueWon) {
    const revenue = revenueWon / 100000000;
    if (year >= 2024) {
      if (revenue < 10) return 100;
      if (revenue < 50) return 90;
      if (revenue < 100) return 80;
      if (revenue < 200) return 70;
      if (revenue < 400) return 60;
      if (revenue < 1000) return 50;
      return 0;
    }
    if (revenue < 10) return 100;
    if (revenue < 120) return 50;
    return 0;
  };

  const selfLandfillRate = function (timing) {
    return timing === 'within_year' ? 100 : 50;
  };

  const reductionMatrix = {
    '지자체_생활폐기물_소각': ['소각열에너지 회수 감면', '섬 지역 폐기물 처분 감면'],
    '지자체_생활폐기물_매립': ['섬 지역 폐기물 처분 감면'],
    '지자체_사업장폐기물_소각': ['소각열에너지 회수 감면', '지정폐기물 처분 감면', '섬 지역 폐기물 처분 감면', '재난폐기물 처분 감면', '매립지 정비 폐기물 처분', '불법폐기물 처분'],
    '지자체_사업장폐기물_매립': ['지정폐기물 처분 감면', '섬 지역 폐기물 처분 감면', '재난폐기물 처분 감면', '매립지 정비 폐기물 처분', '불법폐기물 처분'],
    '군부대_사업장폐기물_소각': ['소각열에너지 회수 감면', '지정폐기물 처분 감면', '섬 지역 폐기물 처분 감면', '재난폐기물 처분 감면'],
    '군부대_사업장폐기물_매립': ['지정폐기물 처분 감면', '섬 지역 폐기물 처분 감면', '재난폐기물 처분 감면'],
    '일반사업자_사업장폐기물_소각': ['소각열에너지 회수 감면', '폐기물부담금 납부 후 감면', '중소기업 감면', '지정폐기물 처분 감면', '섬 지역 폐기물 처분 감면', '재난폐기물 처분 감면'],
    '일반사업자_사업장폐기물_매립': ['자가매립 후 재활용', '폐기물부담금 납부 후 감면', '중소기업 감면', '지정폐기물 처분 감면', '섬 지역 폐기물 처분 감면', '재난폐기물 처분 감면'],
    '개인_사업장폐기물_소각': ['소각열에너지 회수 감면', '지정폐기물 처분 감면', '섬 지역 폐기물 처분 감면', '재난폐기물 처분 감면'],
    '개인_사업장폐기물_매립': ['지정폐기물 처분 감면', '섬 지역 폐기물 처분 감면', '재난폐기물 처분 감면']
  };

  const reductionDetailData = {
    '소각열에너지 회수 감면': {
      type: 'table',
      headers: ['열에너지 회수율', '감면율'],
      getRows: function (year) {
        if (year <= 2023) {
          return [
            ['70% 이상', '75%'],
            ['60% 이상 75% 미만', '60%'],
            ['50% 이상 60% 미만', '50%']
          ];
        }
        return [
          ['75% 이상', '75%'],
          ['70% 이상 75% 미만', '70%'],
          ['65% 이상 70% 미만', '65%'],
          ['60% 이상 65% 미만', '60%'],
          ['50% 이상 60% 미만', '50%'],
          ['30% 이상 50% 미만', '30%']
        ];
      }
    },
    '중소기업 감면': {
      type: 'table',
      headers: ['연간 매출액', '감면율'],
      getRows: function (year) {
        if (year <= 2023) {
          return [
            ['10억원 미만', '100%'],
            ['10억원 이상 120억원 미만', '50%']
          ];
        }
        return [
          ['10억원 미만', '100%'],
          ['10억원 이상 50억원 미만', '90%'],
          ['50억원 이상 100억원 미만', '80%'],
          ['100억원 이상 200억원 미만', '70%'],
          ['200억원 이상 400억원 미만', '60%'],
          ['400억원 이상 1,000억원 미만', '50%']
        ];
      }
    },
    '자가매립 후 재활용': {
      type: 'table',
      headers: ['재활용 시점', '감면율'],
      rows: [
        ['매립한 연도 12월 31일까지 재활용', '100%'],
        ['다음연도 1월 1일부터 2년 이내 재활용', '50%']
      ]
    },
    '폐기물부담금 납부 후 감면': {
      type: 'text',
      content: '제품·재료·용기에 대하여 폐기물부담금을 납부한 자가 해당 제품·재료·용기를 소각 또는 매립처분한 경우 → 100% 감면'
    },
    '지정폐기물 처분 감면': {
      type: 'text',
      content: '「폐기물관리법」 제2조제4호에 따른 지정폐기물을 소각 또는 매립한 경우 → 100% 감면'
    },
    '섬 지역 폐기물 처분 감면': {
      type: 'text',
      content: '섬에서 발생한 폐기물을 해당 섬 내에서 소각 또는 매립한 경우 → 100% 감면'
    },
    '재난폐기물 처분 감면': {
      type: 'text',
      content: '재난으로 발생한 폐기물을 소각 또는 매립한 경우 → 100% 감면'
    },
    '매립지 정비 폐기물 처분': {
      type: 'text',
      content: '종료예정이거나 종료된 매립시설을 정비하는 과정에서 굴착한 폐기물을 소각 또는 매립하는 경우 → 100% 감면'
    },
    '불법폐기물 처분': {
      type: 'text',
      content: '지방자치단체장이 불법 투기·방치된 폐기물을 행정대집행으로 소각 또는 매립처분하는 경우 → 100% 감면'
    }
  };

  function initReduction() {
    const state = {
      currentStep: 1,
      reporter: null,
      wasteType: null,
      method: null,
      year: null,
      phase: 1,
      phase2Unlocked: false,
      phase1ResultShown: false
    };

    const MAX_PHASE2_ROWS = 10;
    const phase2WasteMap = new Map();
    let phase2NextRowId = 0;
    let sharedRevenue = '';

    const phase1Panel = document.getElementById('reductionPhase1');
    const phase2Panel = document.getElementById('reductionPhase2');
    const phase1Tab = document.getElementById('reductionPhase1Tab');
    const phase2Tab = document.getElementById('reductionPhase2Tab');
    const questionArea = document.getElementById('reductionQuestionArea');
    const resultSection = document.getElementById('reductionResultSection');
    const indicator = document.getElementById('reductionIndicator');
    const chipsEl = document.getElementById('reductionChips');
    const resultChipsEl = document.getElementById('reductionResultChips');
    const resultListEl = document.getElementById('reductionResultList');
    const yearSelect = document.getElementById('reductionYear');
    const prevBtn = document.getElementById('reductionPrevBtn');
    const livingBtn = document.getElementById('reductionWasteLivingBtn');
    const modal = document.getElementById('reductionModal');
    const modalTitle = document.getElementById('reductionModalTitle');
    const modalBody = document.getElementById('reductionModalBody');
    const modalClose = document.getElementById('reductionModalClose');
    const phase2YearEl = document.getElementById('reductionPhase2Year');
    const phase2EmptyEl = document.getElementById('reductionPhase2Empty');
    const phase2FormEl = document.getElementById('reductionPhase2Form');
    const phase2RowsEl = document.getElementById('reductionPhase2Rows');
    const phase2AddBtn = document.getElementById('reductionPhase2AddBtn');
    const phase2AlertEl = document.getElementById('reductionPhase2Alert');
    const phase2ResultEl = document.getElementById('reductionPhase2Result');
    const phase2ResetBtn = document.getElementById('reductionPhase2ResetBtn');

    function getDisplayName(baseName, year) {
      if (baseName === '소각열에너지 회수 감면') {
        return year <= 2023
          ? baseName + ' (~2023년 처분 적용)'
          : baseName + ' (2024년 이후 처분 적용)';
      }
      if (baseName === '중소기업 감면') {
        return year <= 2023
          ? baseName + ' (~2023년 처분 적용)'
          : baseName + ' (2024년 이후 처분 적용)';
      }
      return baseName;
    }

    function buildTableHtml(headers, rows) {
      let html = '<table class="modal-table"><thead><tr>';
      headers.forEach(function (h) {
        html += '<th>' + h + '</th>';
      });
      html += '</tr></thead><tbody>';
      rows.forEach(function (row) {
        html += '<tr>';
        row.forEach(function (cell) {
          html += '<td>' + cell + '</td>';
        });
        html += '</tr>';
      });
      html += '</tbody></table>';
      return html;
    }

    function openDetailModal(baseName, year) {
      const data = reductionDetailData[baseName];
      const displayName = getDisplayName(baseName, year);
      modalTitle.textContent = displayName;

      if (!data) {
        modalBody.innerHTML = '<p class="modal-text">상세 정보가 없습니다.</p>';
      } else if (data.type === 'table') {
        const rows = data.rows || data.getRows(year);
        modalBody.innerHTML = buildTableHtml(data.headers, rows);
      } else {
        modalBody.innerHTML = '<p class="modal-text">' + data.content + '</p>';
      }

      modal.hidden = false;
      document.body.style.overflow = 'hidden';
    }

    function closeModal() {
      modal.hidden = true;
      document.body.style.overflow = '';
    }

    function updateLivingBtnState() {
      const disabled =
        state.reporter === '군부대' ||
        state.reporter === '개인' ||
        state.reporter === '일반사업자';
      livingBtn.disabled = disabled;
      livingBtn.classList.toggle('is-disabled', disabled);
      if (disabled && state.wasteType === '생활폐기물') {
        state.wasteType = '사업장폐기물';
      }
    }

    function updateIndicator() {
      indicator.querySelectorAll('.step-dot').forEach(function (dot) {
        const step = parseInt(dot.getAttribute('data-step'), 10);
        dot.classList.remove('is-current', 'is-done');
        if (step < state.currentStep) {
          dot.classList.add('is-done');
        } else if (step === state.currentStep) {
          dot.classList.add('is-current');
        }
      });
    }

    function hideAllSteps() {
      for (let i = 1; i <= 4; i++) {
        const el = document.getElementById('reductionStep' + i);
        if (el) el.hidden = true;
      }
    }

    function renderStepChips() {
      chipsEl.innerHTML = '';
      const items = [];

      if (state.reporter && state.currentStep > 1) {
        items.push({ step: 1, label: state.reporter });
      }
      if (state.wasteType && state.currentStep > 2) {
        items.push({ step: 2, label: state.wasteType });
      }
      if (state.method && state.currentStep > 3) {
        items.push({ step: 3, label: state.method });
      }

      items.forEach(function (item) {
        const el = document.createElement('div');
        el.className = 'step-chip';
        el.innerHTML =
          '<span>' + item.label + '</span>' +
          '<button type="button" class="step-chip-edit" data-edit-step="' + item.step + '">수정</button>';
        chipsEl.appendChild(el);
      });

      chipsEl.querySelectorAll('.step-chip-edit').forEach(function (btn) {
        btn.addEventListener('click', function () {
          goToStep(parseInt(btn.getAttribute('data-edit-step'), 10));
        });
      });
    }

    function restoreSelectedButtons() {
      document.querySelectorAll('.choice-btn.is-selected').forEach(function (btn) {
        btn.classList.remove('is-selected');
      });

      if (state.reporter) {
        document.querySelectorAll('.choice-btn[data-step="1"]').forEach(function (btn) {
          if (btn.getAttribute('data-value') === state.reporter) {
            btn.classList.add('is-selected');
          }
        });
      }
      if (state.wasteType) {
        document.querySelectorAll('.choice-btn[data-step="2"]').forEach(function (btn) {
          if (btn.getAttribute('data-value') === state.wasteType) {
            btn.classList.add('is-selected');
          }
        });
      }
      if (state.method) {
        document.querySelectorAll('.choice-btn[data-step="3"]').forEach(function (btn) {
          if (btn.getAttribute('data-value') === state.method) {
            btn.classList.add('is-selected');
          }
        });
      }
      if (state.year) {
        yearSelect.value = String(state.year);
      }
    }

    function showStep(step) {
      state.currentStep = step;
      hideAllSteps();
      const stepEl = document.getElementById('reductionStep' + step);
      if (stepEl) stepEl.hidden = false;
      prevBtn.hidden = step <= 1;
      updateIndicator();
      renderStepChips();
      updateLivingBtnState();
      restoreSelectedButtons();
    }

    function clearFromStep(step) {
      if (step <= 1) {
        state.reporter = null;
        state.wasteType = null;
        state.method = null;
        state.year = null;
        yearSelect.selectedIndex = 0;
      } else if (step <= 2) {
        state.wasteType = null;
        state.method = null;
        state.year = null;
        yearSelect.selectedIndex = 0;
      } else if (step <= 3) {
        state.method = null;
        state.year = null;
        yearSelect.selectedIndex = 0;
      } else if (step <= 4) {
        state.year = null;
        yearSelect.selectedIndex = 0;
      }

      document.querySelectorAll('.choice-btn.is-selected').forEach(function (btn) {
        btn.classList.remove('is-selected');
      });
    }

    function goToStep(step) {
      clearFromStep(step);
      questionArea.hidden = false;
      resultSection.hidden = true;
      showStep(step);
    }

    function goPrevStep() {
      if (state.currentStep > 1) {
        questionArea.hidden = false;
        resultSection.hidden = true;
        showStep(state.currentStep - 1);
      }
    }

    function saveSelection(applicableTypes) {
      const key = state.reporter + '_' + state.wasteType + '_' + state.method;
      const types = applicableTypes || reductionMatrix[key] || [];
      window.reductionSelection = {
        reporter: state.reporter,
        wasteType: state.wasteType,
        method: state.method,
        year: state.year,
        applicableTypes: types.slice()
      };
    }

    function buildChecklistHtml(rowId, types, year) {
      return types.map(function (baseName) {
        const displayName = getDisplayName(baseName, year);
        let extra = '';

        if (baseName === '소각열에너지 회수 감면') {
          extra =
            '<div class="reduction2-extra" hidden data-extra-for="' + baseName + '">' +
            '<label class="form-label">소각열에너지 회수효율(%)</label>' +
            '<input type="number" class="form-input reduction2-efficiency" min="0" max="100" placeholder="0~100">' +
            '</div>';
        } else if (baseName === '중소기업 감면') {
          extra =
            '<div class="reduction2-extra" hidden data-extra-for="' + baseName + '">' +
            '<label class="form-label">연간 매출액(원)</label>' +
            '<input type="text" class="form-input reduction2-revenue" inputmode="numeric" ' +
            'placeholder="숫자만 입력" autocomplete="off">' +
            '</div>';
        } else if (baseName === '자가매립 후 재활용') {
          extra =
            '<div class="reduction2-extra" hidden data-extra-for="' + baseName + '">' +
            '<div class="radio-group">' +
            '<label class="radio-label">' +
            '<input type="radio" name="reduction2Timing-' + rowId + '" value="within_year">' +
            '<span>매립연도 12/31까지 재활용</span></label>' +
            '<label class="radio-label">' +
            '<input type="radio" name="reduction2Timing-' + rowId + '" value="within_2years">' +
            '<span>다음연도 1/1부터 2년 이내 재활용</span></label>' +
            '</div></div>';
        }

        return (
          '<div class="reduction2-check-item">' +
          '<label class="reduction2-check-label">' +
          '<input type="checkbox" class="reduction2-checkbox" data-type="' + baseName + '">' +
          '<span>' + displayName + '</span></label>' +
          extra +
          '</div>'
        );
      }).join('');
    }

    function parseRevenueRaw(str) {
      return String(str).replace(/[^\d]/g, '');
    }

    function formatRevenueValue(raw) {
      if (!raw) return '';
      return raw.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }

    function syncAllRevenueInputs(raw, sourceInput) {
      sharedRevenue = raw;
      phase2RowsEl.querySelectorAll('.reduction2-revenue').forEach(function (input) {
        if (input !== sourceInput) {
          input.value = formatRevenueValue(raw);
        }
      });
    }

    function bindRevenueInput(input) {
      input.addEventListener('input', function () {
        const raw = parseRevenueRaw(input.value);

        if (!raw) {
          input.value = '';
          syncAllRevenueInputs('', input);
          return;
        }

        input.value = formatRevenueValue(raw);
        syncAllRevenueInputs(raw, input);
      });
    }

    function fillRevenueInput(input) {
      if (sharedRevenue) {
        input.value = formatRevenueValue(sharedRevenue);
      }
    }

    function bindChecklistEvents(row) {
      row.querySelectorAll('.reduction2-checkbox').forEach(function (checkbox) {
        checkbox.addEventListener('change', function () {
          if (checkbox.disabled) {
            return;
          }
          const item = checkbox.closest('.reduction2-check-item');
          const extra = item.querySelector('.reduction2-extra');
          if (extra) {
            extra.hidden = !checkbox.checked;
            if (checkbox.checked && checkbox.getAttribute('data-type') === '중소기업 감면') {
              const revenueInput = extra.querySelector('.reduction2-revenue');
              if (revenueInput) {
                fillRevenueInput(revenueInput);
              }
            }
          }
        });
      });

      const revenueInput = row.querySelector('.reduction2-revenue');
      if (revenueInput) {
        bindRevenueInput(revenueInput);
      }
    }

    const DESIGNATED_REDUCTION_TYPE = '지정폐기물 처분 감면';
    const SME_REDUCTION_TYPE = '중소기업 감면';
    const SME_COMPARE_DISCLAIMER =
      '※ 중소기업 감면은 업체 단위로 적용되는 반면, 다른 감면유형은 폐기물코드별로 적용됩니다. ' +
      '중소기업 감면율이 다른 감면유형의 감면율보다 전반적으로 높은 경우 전체 폐기물코드에 중소기업 감면율이 일괄 적용되며, ' +
      '특정 코드의 개별 감면율이 중소기업 감면율보다 높은 경우에는 해당 코드에 한해 더 높은 개별 감면율이 적용됩니다.';

    const DESIGNATED_REDUCTION_NOTICE =
      '※ 입력하신 폐기물코드는 지정폐기물로, 지정폐기물 처분 감면(100%)이 적용되어 다른 감면유형은 적용되지 않습니다.';
    const PROHIBITED_REDUCTION_NOTICE =
      '해당 폐기물은 재활용금지 대상 폐기물로 폐기물처분부담금 신고대상 폐기물이 아닙니다.';

    function isPhase2ReportBannedWaste(waste) {
      return !!(waste && (waste.reportBanYn === 'Y' || waste.status === 'prohibited'));
    }

    function ensurePhase2RowNotices(row) {
      const checklist = row.querySelector('.reduction2-checklist');
      const parent = checklist && checklist.parentNode;
      if (!parent) {
        return { prohibitedNotice: null, designatedNotice: null };
      }

      let prohibitedNotice = row.querySelector('.reduction2-prohibited-notice');
      if (!prohibitedNotice) {
        prohibitedNotice = document.createElement('p');
        prohibitedNotice.className = 'reduction2-prohibited-notice';
        prohibitedNotice.textContent = PROHIBITED_REDUCTION_NOTICE;
        parent.insertBefore(prohibitedNotice, checklist);
      }

      let designatedNotice = row.querySelector('.reduction2-designated-notice');
      if (!designatedNotice) {
        designatedNotice = document.createElement('p');
        designatedNotice.className = 'reduction2-designated-notice';
        designatedNotice.textContent = DESIGNATED_REDUCTION_NOTICE;
        parent.insertBefore(designatedNotice, checklist);
      }

      return { prohibitedNotice: prohibitedNotice, designatedNotice: designatedNotice };
    }

    function setPhase2CheckItemState(item, options) {
      const checkbox = item.querySelector('.reduction2-checkbox');
      const label = item.querySelector('.reduction2-check-label');
      if (!checkbox) {
        return;
      }

      checkbox.disabled = options.disabled;
      if (options.checked !== undefined) {
        checkbox.checked = options.checked;
      }

      if (options.disabled) {
        item.classList.add('is-disabled');
        if (label) {
          label.classList.add('is-disabled');
        }
      } else {
        item.classList.remove('is-disabled');
        if (label) {
          label.classList.remove('is-disabled');
        }
      }

      if (options.hideExtra) {
        const extra = item.querySelector('.reduction2-extra');
        if (extra) {
          extra.hidden = true;
        }
      }
    }

    function disableAllPhase2ReductionTypes(row) {
      row.querySelectorAll('.reduction2-check-item').forEach(function (item) {
        setPhase2CheckItemState(item, {
          disabled: true,
          checked: false,
          hideExtra: true
        });
      });
    }

    /**
     * 폐기물 선택 시 감면 UI 규칙 (우선순위)
     * 1) 신고금지 대상여부(Y) → 안내만 표시, 전체 감면유형 비활성
     * 2) 지정폐기물 여부 → 지정폐기물 처분 감면만 활성
     * 3) 그 외 → 지정폐기물 처분 감면만 비활성, 나머지 활성
     */
    function applyPhase2WasteSelectionRules(row, waste) {
      const notices = ensurePhase2RowNotices(row);
      const prohibitedNotice = notices.prohibitedNotice;
      const designatedNotice = notices.designatedNotice;

      if (prohibitedNotice) {
        prohibitedNotice.hidden = true;
      }
      if (designatedNotice) {
        designatedNotice.hidden = true;
      }

      // 1) 신고금지 대상 (재활용금지) — 지정폐기물·기타 감면 판정 없음
      if (isPhase2ReportBannedWaste(waste)) {
        if (prohibitedNotice) {
          prohibitedNotice.hidden = false;
        }
        disableAllPhase2ReductionTypes(row);
        return;
      }

      // 2) 지정폐기물 (신고 가능 코드만)
      const isDesignated = !!(waste && waste.designatedType === '지정');
      if (designatedNotice) {
        designatedNotice.hidden = !isDesignated;
      }

      row.querySelectorAll('.reduction2-check-item').forEach(function (item) {
        const checkbox = item.querySelector('.reduction2-checkbox');
        if (!checkbox) {
          return;
        }

        const isDesignatedOption = checkbox.getAttribute('data-type') === DESIGNATED_REDUCTION_TYPE;

        if (isDesignated) {
          if (isDesignatedOption) {
            setPhase2CheckItemState(item, { disabled: false, checked: true });
          } else {
            setPhase2CheckItemState(item, { disabled: true, checked: false, hideExtra: true });
          }
        } else if (isDesignatedOption) {
          setPhase2CheckItemState(item, { disabled: true, checked: false });
        } else {
          setPhase2CheckItemState(item, { disabled: false });
        }
      });
    }

    function updatePhase2RowLabels() {
      phase2RowsEl.querySelectorAll('.reduction2-row').forEach(function (row, index) {
        const label = row.querySelector('.reduction2-row-label');
        if (label) label.textContent = '폐기물 ' + (index + 1);
      });
    }

    function updatePhase2AddBtn() {
      phase2AddBtn.disabled = phase2RowsEl.children.length >= MAX_PHASE2_ROWS;
    }

    function createPhase2Row(isFirst) {
      const rowId = phase2NextRowId++;
      const sel = window.reductionSelection;
      const types = sel.applicableTypes || [];
      const year = sel.year;

      const row = document.createElement('div');
      row.className = 'reduction2-row';
      row.setAttribute('data-row-id', String(rowId));

      row.innerHTML =
        '<div class="reduction2-row-header">' +
        '<span class="reduction2-row-label">폐기물</span>' +
        '<button type="button" class="reduction2-row-delete" aria-label="행 삭제"' +
        (isFirst ? ' hidden' : '') + '>✕</button>' +
        '</div>' +
        '<div class="form-group">' +
        '<label class="form-label" for="reduction2WasteInput-' + rowId + '">폐기물코드</label>' +
        '<div class="waste-search" id="reduction2WasteSearch-' + rowId + '">' +
        '<input type="text" id="reduction2WasteInput-' + rowId + '" class="form-input" ' +
        'placeholder="코드 또는 폐기물명 입력" autocomplete="off" role="combobox" ' +
        'aria-expanded="false" aria-controls="reduction2WasteDropdown-' + rowId + '">' +
        '<ul class="waste-dropdown" id="reduction2WasteDropdown-' + rowId + '" role="listbox" hidden></ul>' +
        '</div></div>' +
        '<div class="form-group">' +
        '<span class="form-label">적용 감면유형 (복수 선택 가능)</span>' +
        '<div class="reduction2-checklist">' + buildChecklistHtml(rowId, types, year) + '</div>' +
        '</div>';

      phase2RowsEl.appendChild(row);
      phase2WasteMap.set(rowId, null);

      initWasteSearch({
        inputId: 'reduction2WasteInput-' + rowId,
        dropdownId: 'reduction2WasteDropdown-' + rowId,
        searchWrapId: 'reduction2WasteSearch-' + rowId,
        getTargetYear: function () {
          return window.reductionSelection.year || null;
        },
        onSelect: function (item) {
          phase2WasteMap.set(rowId, item);
          applyPhase2WasteSelectionRules(row, item);
        }
      });

      bindChecklistEvents(row);

      const deleteBtn = row.querySelector('.reduction2-row-delete');
      if (deleteBtn) {
        deleteBtn.addEventListener('click', function () {
          row.remove();
          phase2WasteMap.delete(rowId);
          updatePhase2RowLabels();
          updatePhase2AddBtn();
        });
      }

      updatePhase2RowLabels();
      updatePhase2AddBtn();
    }

    function clearPhase2Alert() {
      phase2AlertEl.hidden = true;
      phase2AlertEl.innerHTML = '';
    }

    function resetPhase2() {
      phase2RowsEl.innerHTML = '';
      phase2WasteMap.clear();
      phase2NextRowId = 0;
      sharedRevenue = '';
      clearPhase2Alert();
      phase2ResultEl.hidden = true;
      phase2ResultEl.innerHTML = '';
      phase2ResetBtn.hidden = true;
    }

    function initPhase2Rows() {
      resetPhase2();
      const types = window.reductionSelection.applicableTypes || [];
      if (types.length > 0) {
        createPhase2Row(true);
      }
    }

    function updatePhase2YearLabel() {
      const year = window.reductionSelection.year;
      phase2YearEl.textContent = year ? '처분연도: ' + year + '년' : '처분연도: -';
    }

    function refreshPhase2Availability() {
      const types = window.reductionSelection.applicableTypes || [];
      const hasTypes = types.length > 0;
      phase2EmptyEl.hidden = hasTypes;
      phase2FormEl.hidden = !hasTypes;
      if (hasTypes && phase2RowsEl.children.length === 0) {
        createPhase2Row(true);
      }
    }

    function getPhase2RateForType(row, rowId, year, type) {
      if (type === '소각열에너지 회수 감면') {
        const input = row.querySelector('.reduction2-efficiency');
        return incinerationRate(year, parseFloat(input.value) || 0);
      }
      if (type === SME_REDUCTION_TYPE) {
        const input = row.querySelector('.reduction2-revenue');
        const revenueWon = parseInt(parseRevenueRaw(input.value), 10) || 0;
        return smeRate(year, revenueWon);
      }
      if (type === '자가매립 후 재활용') {
        const radio = row.querySelector('input[name="reduction2Timing-' + rowId + '"]:checked');
        return radio ? selfLandfillRate(radio.value) : 0;
      }
      return 100;
    }

    function getPhase2RowRateEntries(row, rowId, year, excludeTypes) {
      const exclude = excludeTypes || [];
      const results = [];
      row.querySelectorAll('.reduction2-checkbox:checked').forEach(function (cb) {
        const type = cb.getAttribute('data-type');
        if (exclude.indexOf(type) >= 0) {
          return;
        }
        results.push({
          type: type,
          displayName: getDisplayName(type, year),
          rate: getPhase2RateForType(row, rowId, year, type)
        });
      });
      return results;
    }

    function getPhase2RowRates(row, rowId, year) {
      return getPhase2RowRateEntries(row, rowId, year, null);
    }

    function pickBestRateEntry(entries) {
      if (!entries || entries.length === 0) {
        return null;
      }
      return entries.reduce(function (a, b) {
        return a.rate >= b.rate ? a : b;
      });
    }

    function rowHasSmeChecked(row) {
      const smeCb = row.querySelector('.reduction2-checkbox[data-type="' + SME_REDUCTION_TYPE + '"]');
      return !!(smeCb && smeCb.checked);
    }

    function resolveCompanySmeRate(rows, year) {
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!rowHasSmeChecked(row)) {
          continue;
        }
        const rowId = row.getAttribute('data-row-id');
        return getPhase2RateForType(row, rowId, year, SME_REDUCTION_TYPE);
      }
      return 0;
    }

    function applyPhase2FinalRates(rowOutcomes, domRows, year) {
      const nonDesignated = rowOutcomes.filter(function (o) {
        return !o.isDesignated;
      });
      const smeCheckedAnywhere = domRows.some(rowHasSmeChecked);
      const companySmeRate = smeCheckedAnywhere ? resolveCompanySmeRate(domRows, year) : 0;
      const useSmeCompare = nonDesignated.length >= 2 && smeCheckedAnywhere;

      rowOutcomes.forEach(function (o) {
        if (o.isDesignated) {
          o.finalRate = 100;
          o.finalType = DESIGNATED_REDUCTION_TYPE;
          o.finalDisplayName = getDisplayName(DESIGNATED_REDUCTION_TYPE, year);
          return;
        }

        if (!useSmeCompare) {
          const best = pickBestRateEntry(
            getPhase2RowRateEntries(o.row, o.rowId, year, [DESIGNATED_REDUCTION_TYPE])
          );
          if (best) {
            o.finalRate = best.rate;
            o.finalType = best.type;
            o.finalDisplayName = best.displayName;
          }
        }
      });

      if (!useSmeCompare) {
        return false;
      }

      nonDesignated.forEach(function (o) {
        const individualEntries = getPhase2RowRateEntries(o.row, o.rowId, year, [
          SME_REDUCTION_TYPE,
          DESIGNATED_REDUCTION_TYPE
        ]);
        o.codeBestIndividual = pickBestRateEntry(individualEntries);
        o.codeBestIndividualRate = o.codeBestIndividual ? o.codeBestIndividual.rate : 0;
      });

      const globalBestIndividual = nonDesignated.reduce(function (max, o) {
        return Math.max(max, o.codeBestIndividualRate);
      }, 0);

      if (companySmeRate >= globalBestIndividual) {
        nonDesignated.forEach(function (o) {
          o.finalRate = companySmeRate;
          o.finalType = SME_REDUCTION_TYPE;
          o.finalDisplayName = getDisplayName(SME_REDUCTION_TYPE, year);
        });
      } else {
        nonDesignated.forEach(function (o) {
          if (companySmeRate >= o.codeBestIndividualRate) {
            o.finalRate = companySmeRate;
            o.finalType = SME_REDUCTION_TYPE;
            o.finalDisplayName = getDisplayName(SME_REDUCTION_TYPE, year);
          } else if (o.codeBestIndividual) {
            o.finalRate = o.codeBestIndividual.rate;
            o.finalType = o.codeBestIndividual.type;
            o.finalDisplayName = o.codeBestIndividual.displayName;
          } else {
            o.finalRate = companySmeRate;
            o.finalType = SME_REDUCTION_TYPE;
            o.finalDisplayName = getDisplayName(SME_REDUCTION_TYPE, year);
          }
        });
      }

      return true;
    }

    function validatePhase2Row(row, rowId) {
      const waste = phase2WasteMap.get(parseInt(rowId, 10));
      if (!waste) {
        return '폐기물코드를 선택해주세요.';
      }

      if (isPhase2ReportBannedWaste(waste)) {
        return PROHIBITED_REDUCTION_NOTICE;
      }

      const checked = row.querySelectorAll('.reduction2-checkbox:checked');
      if (checked.length === 0) {
        return '적용할 감면유형을 1개 이상 선택해주세요.';
      }

      for (let i = 0; i < checked.length; i++) {
        const type = checked[i].getAttribute('data-type');
        if (type === '소각열에너지 회수 감면') {
          const input = row.querySelector('.reduction2-efficiency');
          const val = input.value.trim();
          if (val === '' || parseFloat(val) < 0 || parseFloat(val) > 100) {
            return '소각열에너지 회수효율(%)을 0~100 범위로 입력해주세요.';
          }
        }
        if (type === SME_REDUCTION_TYPE) {
          const input = row.querySelector('.reduction2-revenue');
          const raw = parseRevenueRaw(input.value);
          if (raw === '' || parseInt(raw, 10) <= 0) {
            return '연간 매출액(원)을 입력해주세요.';
          }
        }
        if (type === '자가매립 후 재활용') {
          const radio = row.querySelector('input[name="reduction2Timing-' + rowId + '"]:checked');
          if (!radio) {
            return '자가매립 후 재활용 시점을 선택해주세요.';
          }
        }
      }

      return null;
    }

    function calculatePhase2() {
      clearPhase2Alert();
      phase2ResultEl.hidden = true;
      phase2ResultEl.innerHTML = '';

      const year = window.reductionSelection.year;
      const rows = phase2RowsEl.querySelectorAll('.reduction2-row');

      if (rows.length === 0) {
        showResult(phase2AlertEl, 'result-box--warning', '⚠ 폐기물코드를 추가해주세요.');
        return;
      }

      const rowOutcomes = [];

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const rowId = row.getAttribute('data-row-id');
        const error = validatePhase2Row(row, rowId);

        if (error) {
          showResult(phase2AlertEl, 'result-box--warning', '⚠ ' + error);
          phase2ResetBtn.hidden = true;
          return;
        }

        const waste = phase2WasteMap.get(parseInt(rowId, 10));

        rowOutcomes.push({
          row: row,
          rowId: rowId,
          waste: waste,
          isDesignated: waste.designatedType === '지정'
        });
      }

      const useSmeCompare = applyPhase2FinalRates(rowOutcomes, Array.from(rows), year);

      let cardsHtml = '';

      rowOutcomes.forEach(function (o) {
        const rates = getPhase2RowRates(o.row, o.rowId, year);
        let listHtml = '';
        rates.forEach(function (item) {
          listHtml += '<li>' + item.displayName + ': ' + item.rate + '%</li>';
        });

        let finalHtml = '';
        if (typeof o.finalRate === 'number' && o.finalDisplayName) {
          finalHtml =
            '<div class="reduction2-final-box">→ 최종 적용: ' +
            o.finalDisplayName +
            ' (' +
            o.finalRate +
            '%)</div>';
        }

        cardsHtml +=
          '<div class="reduction2-result-card">' +
          '<p class="reduction2-result-title">' +
          o.waste.code +
          ' ' +
          o.waste.name +
          '</p>' +
          '<ul class="reduction2-rate-list">' +
          listHtml +
          '</ul>' +
          '<hr class="reduction2-result-divider">' +
          finalHtml +
          '</div>';
      });

      let smeNoticeHtml = '';
      if (useSmeCompare) {
        smeNoticeHtml = '<p class="reduction2-sme-box">' + SME_COMPARE_DISCLAIMER + '</p>';
      }

      phase2ResultEl.innerHTML =
        cardsHtml +
        smeNoticeHtml +
        '<p class="reduction2-disclaimer">※ 본 결과는 모의 안내이며 실제 감면 적용은 신고 시 관할기관 확인이 필요합니다.</p>';

      phase2ResultEl.hidden = false;
      phase2ResetBtn.hidden = false;
      animateListItems(phase2ResultEl, '.reduction2-result-card');
      phase2ResultEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function goBackToPhase1Result() {
      setPhase(1);
      questionArea.hidden = true;
      resultSection.hidden = false;
      window.scrollTo(0, 0);
    }

    function renderResultChips() {
      resultChipsEl.innerHTML =
        '<div class="step-chip"><span>' + state.reporter + '</span></div>' +
        '<div class="step-chip"><span>' + state.wasteType + '</span></div>' +
        '<div class="step-chip"><span>' + state.method + '</span></div>' +
        '<div class="step-chip"><span>' + state.year + '년</span></div>';
    }

    function showResults() {
      const key = state.reporter + '_' + state.wasteType + '_' + state.method;
      const types = reductionMatrix[key];
      const year = state.year;

      saveSelection(types || []);
      state.phase1ResultShown = true;
      renderResultChips();
      resultListEl.innerHTML = '';

      if (!types || types.length === 0) {
        resultListEl.innerHTML =
          '<div class="reduction-result-empty">해당 조합에 적용 가능한 감면유형이 없습니다.</div>';
      } else {
        types.forEach(function (baseName) {
          const displayName = getDisplayName(baseName, year);
          const card = document.createElement('button');
          card.type = 'button';
          card.className = 'reduction-result-card';
          card.textContent = displayName;
          card.addEventListener('click', function () {
            openDetailModal(baseName, year);
          });
          resultListEl.appendChild(card);
        });
        animateListItems(resultListEl, '.reduction-result-card');
      }

      questionArea.hidden = true;
      resultSection.hidden = false;
      resultSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function setPhase(phase) {
      state.phase = phase;
      phase1Tab.classList.toggle('is-active', phase === 1);
      phase2Tab.classList.toggle('is-active', phase === 2);
      phase1Tab.setAttribute('aria-selected', phase === 1 ? 'true' : 'false');
      phase2Tab.setAttribute('aria-selected', phase === 2 ? 'true' : 'false');
      phase1Panel.hidden = phase !== 1;
      phase2Panel.hidden = phase !== 2;

      if (phase === 2) {
        updatePhase2YearLabel();
        refreshPhase2Availability();
      }
    }

    function resetReductionInternal() {
      state.currentStep = 1;
      state.reporter = null;
      state.wasteType = null;
      state.method = null;
      state.year = null;
      state.phase = 1;
      state.phase2Unlocked = false;
      state.phase1ResultShown = false;

      window.reductionSelection = {
        reporter: null,
        wasteType: null,
        method: null,
        year: null,
        applicableTypes: []
      };

      yearSelect.selectedIndex = 0;
      questionArea.hidden = false;
      resultSection.hidden = true;
      resultListEl.innerHTML = '';
      chipsEl.innerHTML = '';
      resultChipsEl.innerHTML = '';

      resetPhase2();
      phase2YearEl.textContent = '';

      phase2Tab.disabled = true;
      document.querySelectorAll('.choice-btn.is-selected').forEach(function (btn) {
        btn.classList.remove('is-selected');
      });

      livingBtn.disabled = false;
      livingBtn.classList.remove('is-disabled');

      setPhase(1);
      showStep(1);
    }

    resetReduction = resetReductionInternal;

    document.querySelectorAll('#reductionPhase1 .choice-btn[data-step]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (btn.disabled || btn.classList.contains('is-disabled')) return;

        const step = parseInt(btn.getAttribute('data-step'), 10);
        const value = btn.getAttribute('data-value');

        document.querySelectorAll('.choice-btn[data-step="' + step + '"]').forEach(function (b) {
          b.classList.remove('is-selected');
        });
        btn.classList.add('is-selected');

        if (step === 1) {
          state.reporter = value;
          updateLivingBtnState();
          showStep(2);
        } else if (step === 2) {
          state.wasteType = value;
          showStep(3);
        } else if (step === 3) {
          state.method = value;
          showStep(4);
        }
      });
    });

    prevBtn.addEventListener('click', goPrevStep);

    document.getElementById('reductionConfirmBtn').addEventListener('click', function () {
      const yearVal = yearSelect.value;
      if (!yearVal) return;

      if (!state.reporter || !state.wasteType || !state.method) {
        return;
      }

      state.year = parseInt(yearVal, 10);
      showResults();
    });

    document.getElementById('reductionRestartBtn').addEventListener('click', resetReductionInternal);

    document.getElementById('reductionNextPhaseBtn').addEventListener('click', function () {
      saveSelection();
      state.phase2Unlocked = true;
      phase2Tab.disabled = false;
      initPhase2Rows();
      setPhase(2);
      window.scrollTo(0, 0);
    });

    document.getElementById('reductionPhase2BackBtn').addEventListener('click', goBackToPhase1Result);

    phase2AddBtn.addEventListener('click', function () {
      if (phase2RowsEl.children.length >= MAX_PHASE2_ROWS) return;
      createPhase2Row(false);
    });

    document.getElementById('reductionPhase2CalcBtn').addEventListener('click', calculatePhase2);

    phase2ResetBtn.addEventListener('click', function () {
      initPhase2Rows();
      updatePhase2YearLabel();
    });

    phase1Tab.addEventListener('click', function () {
      setPhase(1);
      if (state.phase1ResultShown) {
        questionArea.hidden = true;
        resultSection.hidden = false;
      } else {
        questionArea.hidden = false;
        resultSection.hidden = true;
      }
    });

    phase2Tab.addEventListener('click', function () {
      if (!phase2Tab.disabled) {
        setPhase(2);
      }
    });

    modalClose.addEventListener('click', closeModal);
    modal.addEventListener('click', function (e) {
      if (e.target === modal) closeModal();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !modal.hidden) closeModal();
    });

    showStep(1);
  }

  function formatWithCommas(num) {
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function parseAmountValue(str) {
    const num = parseInt(String(str).replace(/[^\d]/g, ''), 10);
    return isNaN(num) ? 0 : num;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getWasteTypeNumber(waste) {
    if (!waste) {
      return '';
    }
    if (waste.wasteCategory === '생활폐기물') {
      return 1;
    }
    if (waste.wasteCategory === '건설폐기물') {
      return 4;
    }
    if (waste.wasteCategory === '사업장폐기물') {
      return waste.detailType === '불연성' ? 2 : 3;
    }
    return '';
  }

  function extractPerformanceRecordsFromPdfText(text, calcYear) {
    const candidates = [];
    const codeRe = /(\d{2})-(\d{2})-(\d{2})/g;
    let match;

    while ((match = codeRe.exec(text)) !== null) {
      const code = match[1] + '-' + match[2] + '-' + match[3];
      const start = Math.max(0, match.index - 100);
      const end = Math.min(text.length, match.index + 160);
      const windowText = text.slice(start, end);
      let method = null;

      if (/소각/.test(windowText)) {
        method = '소각';
      } else if (/매립/.test(windowText)) {
        method = '매립';
      }
      if (!method) {
        continue;
      }

      let disposalType = '위탁';
      if (/자가/.test(windowText) && !/위탁/.test(windowText)) {
        disposalType = '자가';
      }

      const numMatches = windowText.match(/\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?/g);
      let amountKg = 0;
      if (numMatches) {
        numMatches.forEach(function (numStr) {
          const val = parseFloat(numStr.replace(/,/g, ''));
          if (!isNaN(val) && val > amountKg && val < 1e10) {
            amountKg = Math.floor(val);
          }
        });
      }
      if (amountKg <= 0) {
        continue;
      }

      const waste = lookupWasteByCode(calcYear, code);
      if (!waste || waste.status === 'prohibited') {
        continue;
      }

      candidates.push({
        code: code,
        method: method,
        amountKg: amountKg,
        disposalType: disposalType
      });
    }

    const seen = {};
    return candidates.filter(function (item) {
      const key = item.code + '|' + item.method + '|' + item.amountKg;
      if (seen[key]) {
        return false;
      }
      seen[key] = true;
      return true;
    });
  }

  function initCalculator() {
    const MAX_ROWS = 10;
    const form = document.getElementById('calculatorForm');
    const resultEl = document.getElementById('calculatorResult');
    const resetBtn = document.getElementById('calculatorResetBtn');
    const yearSelect = document.getElementById('calculatorYear');
    const rowsContainer = document.getElementById('calculatorRows');
    const addRowBtn = document.getElementById('calculatorAddRowBtn');
    const alertEl = document.getElementById('calculatorAlert');

    const rowWasteMap = new Map();
    let nextRowId = 0;

    function bindAmountInput(input) {
      input.addEventListener('input', function () {
        const digits = input.value.replace(/[^\d]/g, '');
        if (!digits) {
          input.value = '';
          return;
        }
        const num = parseInt(digits, 10);
        if (num <= 0) {
          input.value = '';
          return;
        }
        input.value = formatWithCommas(num);
      });
    }

    function updateRowLabels() {
      const rows = rowsContainer.querySelectorAll('.calc-row');
      rows.forEach(function (row, index) {
        const label = row.querySelector('.calc-row-label');
        if (label) label.textContent = '폐기물 ' + (index + 1);
      });
    }

    function updateAddRowButton() {
      addRowBtn.disabled = rowsContainer.children.length >= MAX_ROWS;
    }

    function clearCalculatorAlert() {
      alertEl.hidden = true;
      alertEl.innerHTML = '';
      rowsContainer.querySelectorAll('.calc-row--error').forEach(function (row) {
        row.classList.remove('calc-row--error');
      });
    }

    function createRow(isFirst) {
      const rowId = nextRowId++;
      const row = document.createElement('div');
      row.className = 'calc-row';
      row.setAttribute('data-row-id', String(rowId));

      row.innerHTML =
        '<div class="calc-row-header">' +
        '<span class="calc-row-label">폐기물</span>' +
        '<button type="button" class="calc-row-delete" aria-label="행 삭제"' +
        (isFirst ? ' hidden' : '') + '>✕</button>' +
        '</div>' +
        '<div class="form-group">' +
        '<label class="form-label" for="calculatorWasteInput-' + rowId + '">폐기물코드</label>' +
        '<div class="waste-search" id="calculatorWasteSearch-' + rowId + '">' +
        '<input type="text" id="calculatorWasteInput-' + rowId + '" class="form-input" ' +
        'placeholder="코드 또는 폐기물명 입력" autocomplete="off" role="combobox" ' +
        'aria-expanded="false" aria-controls="calculatorWasteDropdown-' + rowId + '">' +
        '<ul class="waste-dropdown" id="calculatorWasteDropdown-' + rowId + '" role="listbox" hidden></ul>' +
        '</div></div>' +
        '<div class="form-group">' +
        '<span class="form-label">처리방법</span>' +
        '<div class="radio-group">' +
        '<label class="radio-label">' +
        '<input type="radio" name="calculatorMethod-' + rowId + '" value="매립"><span>매립</span>' +
        '</label>' +
        '<label class="radio-label">' +
        '<input type="radio" name="calculatorMethod-' + rowId + '" value="소각"><span>소각</span>' +
        '</label></div></div>' +
        '<div class="form-group calc-row-amount">' +
        '<label class="form-label" for="calculatorAmount-' + rowId + '">처분량 (kg)</label>' +
        '<input type="text" id="calculatorAmount-' + rowId + '" class="form-input calc-amount-input" ' +
        'placeholder="숫자만 입력" inputmode="numeric" autocomplete="off">' +
        '</div>';

      rowsContainer.appendChild(row);
      rowWasteMap.set(rowId, null);

      initWasteSearch({
        inputId: 'calculatorWasteInput-' + rowId,
        dropdownId: 'calculatorWasteDropdown-' + rowId,
        searchWrapId: 'calculatorWasteSearch-' + rowId,
        getTargetYear: function () {
          const yearVal = yearSelect.value;
          return yearVal ? parseInt(yearVal, 10) : null;
        },
        onSelect: function (item) {
          rowWasteMap.set(rowId, item);
          row.classList.remove('calc-row--error');
        }
      });

      bindAmountInput(row.querySelector('.calc-amount-input'));

      const deleteBtn = row.querySelector('.calc-row-delete');
      if (deleteBtn) {
        deleteBtn.addEventListener('click', function () {
          row.remove();
          rowWasteMap.delete(rowId);
          updateRowLabels();
          updateAddRowButton();
          clearCalculatorAlert();
        });
      }

      updateRowLabels();
      updateAddRowButton();
      return row;
    }

    function getRows() {
      return Array.from(rowsContainer.querySelectorAll('.calc-row'));
    }

    function getRowData(row) {
      const rowId = parseInt(row.getAttribute('data-row-id'), 10);
      const waste = rowWasteMap.get(rowId);
      const method = row.querySelector('input[name="calculatorMethod-' + rowId + '"]:checked');
      const amountInput = row.querySelector('.calc-amount-input');
      const amount = amountInput ? parseAmountValue(amountInput.value) : 0;
      return { rowId: rowId, row: row, waste: waste, method: method, amount: amount };
    }

    function resetCalculatorInternal() {
      yearSelect.selectedIndex = 0;
      rowsContainer.innerHTML = '';
      rowWasteMap.clear();
      nextRowId = 0;
      createRow(true);
      clearCalculatorAlert();
      resultEl.hidden = true;
      resultEl.innerHTML = '';
      resetBtn.hidden = true;
    }

    resetCalculator = resetCalculatorInternal;

    yearSelect.addEventListener('change', function () {
      rowWasteMap.forEach(function (_, rowId) {
        rowWasteMap.set(rowId, null);
      });
      rowsContainer.querySelectorAll('.waste-search input[role="combobox"]').forEach(function (input) {
        input.value = '';
      });
      clearCalculatorAlert();
    });

    addRowBtn.addEventListener('click', function () {
      if (rowsContainer.children.length >= MAX_ROWS) return;
      createRow(false);
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      clearCalculatorAlert();
      resultEl.hidden = true;
      resultEl.innerHTML = '';

      const year = yearSelect.value;
      if (!year) {
        showResult(alertEl, 'result-box--warning', '⚠ 처분연도를 선택해주세요.');
        resetBtn.hidden = true;
        return;
      }

      const rows = getRows();
      let hasIncomplete = false;
      let hasProhibited = false;

      rows.forEach(function (row) {
        const data = getRowData(row);
        row.classList.remove('calc-row--error');

        if (!data.waste || !data.method || data.amount <= 0) {
          hasIncomplete = true;
          row.classList.add('calc-row--error');
        }

        if (data.waste && data.waste.status === 'prohibited') {
          hasProhibited = true;
          row.classList.add('calc-row--error');
        }
      });

      if (hasIncomplete) {
        showResult(alertEl, 'result-box--warning', '⚠ 모든 항목을 입력해주세요.');
        resetBtn.hidden = true;
        return;
      }

      if (hasProhibited) {
        showResult(
          alertEl,
          'result-box--prohibited',
          '🚫 재활용금지 폐기물은 폐기물처분부담금 신고대상이 아닙니다.'
        );
        resetBtn.hidden = true;
        return;
      }

      const yearNum = parseInt(year, 10);
      if (!getYearIndex(yearNum)) {
        showResult(alertEl, 'result-box--warning', '⚠ 계산에 필요한 요율 정보가 없습니다.');
        resetBtn.hidden = true;
        return;
      }

      const levyLines = rows.map(function (row) {
        const data = getRowData(row);
        return {
          year: yearNum,
          amountKg: data.amount,
          method: data.method.value,
          waste: data.waste
        };
      });

      const batchResult = calculateLevyBatch(levyLines);

      resultEl.hidden = false;
      resultEl.innerHTML = buildLevyResultHtml(batchResult, { showCalculatorNote: true });
      resetBtn.hidden = false;
    });

    resetBtn.addEventListener('click', resetCalculatorInternal);

    createRow(true);
  }

  function initReportPreview() {
    const page = document.getElementById('page-report-preview');
    if (!page) {
      return;
    }

    const filterYearEl = document.getElementById('reportPreviewFilterYear');
    const formOutputEl = document.getElementById('reportPreviewFormOutput');
    const runBtn = document.getElementById('reportPreviewRunBtn');
    const dataFileEl = document.getElementById('reportPreviewDataFile');
    const dataFileNameEl = document.getElementById('reportPreviewDataFileName');
    const extractStatusEl = document.getElementById('reportPreviewExtractStatus');
    const corpRegDirectEl = document.getElementById('reportPreviewCorpRegDirect');

    let nextRecordId = 1;
    let applicantDraft = {};
    let manualReduction = {};
    const records = [];

    const REDUCTION_ITEMS = [
      { key: 'designated', label: '지정폐기물 처분', auto: true },
      { key: 'selfLandfillRecycle', label: '자가 매립 후 재활용', auto: false },
      { key: 'incinerationEnergy', label: '소각열에너지 회수', auto: false },
      { key: 'sme', label: '중소기업 감면', auto: false },
      { key: 'afterPayment', label: '폐기물부담금 납부 후 감면', auto: false }
    ];

    function getCalcYear() {
      return parseInt(filterYearEl.value, 10);
    }

    function resolveRecordWaste(record, calcYear) {
      return lookupWasteByCode(calcYear, record.code);
    }

    function getEligibleRecords(calcYear) {
      return records.filter(function (record) {
        if (record.method !== '매립' && record.method !== '소각') {
          return false;
        }
        const waste = resolveRecordWaste(record, calcYear);
        return waste && waste.status !== 'prohibited';
      });
    }

    async function tryExtractFromFile(file, calcYear) {
      const result = { applicant: {}, records: [] };
      if (!file) {
        return result;
      }
      try {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
        const biz = text.match(/\d{3}-\d{2}-\d{5}/);
        const corp = text.match(/\d{6}-\d{7}/);
        const phone = text.match(/0\d{1,2}[-.]?\d{3,4}[-.]?\d{4}/);
        if (biz) {
          result.applicant.bizNo = biz[0];
        }
        if (corp) {
          result.applicant.corpRegNo = corp[0];
        }
        if (phone) {
          result.applicant.phone = phone[0];
        }
        result.records = extractPerformanceRecordsFromPdfText(text, calcYear);
      } catch (err) {
        /* extraction best-effort */
      }
      return result;
    }

    function setExtractStatus(message, isError) {
      if (!extractStatusEl) {
        return;
      }
      if (!message) {
        extractStatusEl.hidden = true;
        extractStatusEl.textContent = '';
        extractStatusEl.classList.remove('report-preview-extract-status--error');
        return;
      }
      extractStatusEl.hidden = false;
      extractStatusEl.textContent = message;
      extractStatusEl.classList.toggle('report-preview-extract-status--error', !!isError);
    }

    function clearRecords() {
      records.length = 0;
    }

    function applyExtractedRecords(extractedRecords) {
      clearRecords();
      extractedRecords.forEach(function (item) {
        records.push({
          id: nextRecordId++,
          source: 'pdf',
          code: item.code,
          method: item.method,
          amountKg: item.amountKg,
          disposalType: item.disposalType || '위탁'
        });
      });
    }

    async function processUploadedFile(file) {
      const calcYear = getCalcYear();
      if (!file) {
        clearRecords();
        setExtractStatus('');
        return;
      }
      if (!calcYear) {
        setExtractStatus('배출연도를 먼저 선택해주세요.', true);
        return;
      }
      const isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
      if (!isPdf) {
        setExtractStatus('PDF 파일만 첨부할 수 있습니다.', true);
        clearRecords();
        return;
      }

      setExtractStatus('PDF에서 실적 정보를 추출하는 중…');
      const extracted = await tryExtractFromFile(file, calcYear);
      applicantDraft = extracted.applicant || {};
      if (extracted.applicant.corpRegNo && corpRegDirectEl && !corpRegDirectEl.value.trim()) {
        corpRegDirectEl.value = extracted.applicant.corpRegNo;
      }
      applyExtractedRecords(extracted.records || []);
      const eligibleCount = getEligibleRecords(calcYear).length;
      if (eligibleCount === 0) {
        setExtractStatus(
          '추출된 부담금 대상 실적(소각·매립)이 없습니다. PDF 형식 또는 배출연도를 확인해주세요.',
          true
        );
      } else {
        setExtractStatus(
          '부담금 대상 실적 ' + eligibleCount + '건을 추출했습니다. 「실적서 미리보기」를 눌러 확인하세요.'
        );
      }
    }

    function captureApplicantFromForm(container) {
      if (!container) {
        return {};
      }
      const get = function (name) {
        const el = container.querySelector('[name="' + name + '"]');
        return el ? el.value.trim() : '';
      };
      return {
        tradeName: get('tradeName'),
        bizNo: get('bizNo'),
        ceoName: get('ceoName'),
        regNo: get('regNo'),
        address: get('address'),
        phone: get('phone'),
        managerName: get('managerName'),
        managerTitle: get('managerTitle'),
        managerPhone: get('managerPhone'),
        annualSales: get('annualSales')
      };
    }

    function mergeApplicantInfo(existing) {
      const merged = Object.assign({}, applicantDraft, existing || {});
      if (corpRegDirectEl && corpRegDirectEl.value.trim()) {
        merged.regNo = corpRegDirectEl.value.trim();
      }
      return merged;
    }

    function buildDetailTableBody(eligible, method, calcYear) {
      let subtotal = 0;
      let rowsHtml = '';
      const yearIndex = getYearIndex(calcYear);

      eligible
        .filter(function (r) {
          return r.method === method;
        })
        .forEach(function (record) {
          const waste = resolveRecordWaste(record, calcYear);
          const levy = calculateLevyLine({
            year: calcYear,
            amountKg: record.amountKg,
            method: record.method,
            waste: waste
          });
          const levyRate = levy.ok ? levy.levyRate : '-';
          const levyAmount = levy.ok ? levy.levyAmount : 0;
          if (levy.ok) {
            subtotal += levyAmount;
          }
          const disposalType = record.disposalType || '위탁';
          rowsHtml +=
            '<tr data-record-id="' + record.id + '">' +
            '<td>' + escapeHtml(waste ? waste.name : '-') + '</td>' +
            '<td class="gov-form-td-center">' + escapeHtml(record.code) + '</td>' +
            '<td class="gov-form-td-center">' + escapeHtml(getWasteTypeNumber(waste)) + '</td>' +
            '<td class="gov-form-td-center">' +
            '<select class="gov-form-inline-select" data-disposal-select="' + record.id + '">' +
            '<option value="위탁"' + (disposalType === '위탁' ? ' selected' : '') + '>위탁</option>' +
            '<option value="자가"' + (disposalType === '자가' ? ' selected' : '') + '>자가</option>' +
            '</select></td>' +
            '<td class="gov-form-td-num">' + formatWithCommas(record.amountKg) + '</td>' +
            '<td class="gov-form-td-num">' + (levy.ok ? formatWithCommas(levyRate) : '-') + '</td>' +
            '<td class="gov-form-td-num">' + (yearIndex ? yearIndex : '-') + '</td>' +
            '<td class="gov-form-td-num gov-form-levy-cell" data-levy="' + record.id + '">' +
            (levy.ok ? formatWithCommas(levyAmount) : '-') +
            '</td></tr>';
        });

      if (!rowsHtml) {
        rowsHtml =
          '<tr><td colspan="8" class="gov-form-empty-row">해당 처분방법 실적 없음</td></tr>';
      }

      return { rowsHtml: rowsHtml, subtotal: subtotal };
    }

    function renderGovernmentForm(priorApplicant) {
      const calcYear = getCalcYear();
      if (!calcYear) {
        window.alert('배출연도를 선택해주세요.');
        return;
      }

      const eligible = getEligibleRecords(calcYear);
      if (eligible.length === 0) {
        window.alert('추출된 부담금 대상 실적(소각·매립)이 없습니다. PDF를 첨부했는지 확인해주세요.');
        return;
      }

      const applicant = mergeApplicantInfo(priorApplicant);

      let hasLiving = false;
      let hasBusinessOrConstruction = false;
      let hasDesignated = false;
      eligible.forEach(function (record) {
        const waste = resolveRecordWaste(record, calcYear);
        if (!waste) {
          return;
        }
        if (waste.wasteCategory === '생활폐기물') {
          hasLiving = true;
        }
        if (waste.wasteCategory === '사업장폐기물' || waste.wasteCategory === '건설폐기물') {
          hasBusinessOrConstruction = true;
        }
        if (waste.designatedType === '지정') {
          hasDesignated = true;
        }
      });

      const totalDisposal = eligible.reduce(function (sum, r) {
        return sum + r.amountKg;
      }, 0);

      const landfill = buildDetailTableBody(eligible, '매립', calcYear);
      const incineration = buildDetailTableBody(eligible, '소각', calcYear);

      let reductionHtml = '';
      REDUCTION_ITEMS.forEach(function (item) {
        let checked = false;
        let extraAttrs = '';
        if (item.key === 'designated') {
          checked = hasDesignated;
          if (hasDesignated) {
            extraAttrs = 'disabled ';
          }
        } else if (manualReduction[item.key]) {
          checked = true;
        }
        reductionHtml +=
          '<label class="gov-form-check">' +
          '<input type="checkbox" class="gov-form-checkbox" data-reduction="' + item.key + '" ' +
          extraAttrs +
          (checked ? 'checked ' : '') +
          '>' +
          '<span class="gov-form-check-box" aria-hidden="true"></span>' +
          '<span>' + escapeHtml(item.label) + '</span></label>';
      });

      let obligatorHtml =
        '<label class="gov-form-check">' +
        '<input type="checkbox" class="gov-form-checkbox" data-obligator="living" ' +
        (hasLiving ? 'checked ' : '') + 'disabled>' +
        '<span class="gov-form-check-box" aria-hidden="true"></span>' +
        '<span>특별자치시장, 특별자치도지사, 시장·군수·구청장</span></label>' +
        '<label class="gov-form-check">' +
        '<input type="checkbox" class="gov-form-checkbox" data-obligator="business" ' +
        (hasBusinessOrConstruction ? 'checked ' : '') + 'disabled>' +
        '<span class="gov-form-check-box" aria-hidden="true"></span>' +
        '<span>사업장폐기물배출자</span></label>';

      const designatedNotice =
        hasDesignated ? buildDesignatedLevyNoticeHtml(
          eligible
            .map(function (r) {
              const w = resolveRecordWaste(r, calcYear);
              return w && w.designatedType === '지정' ? w.name : null;
            })
            .filter(Boolean)
        ) : '';

      formOutputEl.innerHTML =
        '<div class="gov-form" id="govReportForm">' +
        '<div class="gov-form-doc-header">' +
        '<p class="gov-form-doc-sub">순환경제사회 전환 촉진법 시행규칙 별지 제26호서식</p>' +
        '<h2 class="gov-form-doc-title">폐기물처분부담금 신고서</h2>' +
        '<p class="gov-form-doc-meta">배출연도 ' + calcYear + '년 · 참고용 미리보기</p>' +
        '</div>' +

        '<table class="gov-form-table gov-form-applicant-table">' +
        '<caption class="gov-form-caption">1. 신고인</caption>' +
        '<tbody>' +
        '<tr><th scope="row">상호(명칭)</th><td colspan="3">' +
        '<input type="text" class="gov-form-field" name="tradeName" value="' + escapeHtml(applicant.tradeName) + '"></td></tr>' +
        '<tr><th scope="row">사업자등록번호</th><td>' +
        '<input type="text" class="gov-form-field" name="bizNo" value="' + escapeHtml(applicant.bizNo) + '"></td>' +
        '<th scope="row">성명(대표자)</th><td>' +
        '<input type="text" class="gov-form-field" name="ceoName" value="' + escapeHtml(applicant.ceoName) + '"></td></tr>' +
        '<tr><th scope="row">법인(주민·외국인)등록번호</th><td colspan="3">' +
        '<input type="text" class="gov-form-field" name="regNo" value="' + escapeHtml(applicant.regNo) + '" placeholder="법인등록번호 직접 입력"></td></tr>' +
        '<tr><th scope="row">주소(사업장)</th><td colspan="3">' +
        '<input type="text" class="gov-form-field" name="address" value="' + escapeHtml(applicant.address) + '"></td></tr>' +
        '<tr><th scope="row">전화번호</th><td colspan="3">' +
        '<input type="text" class="gov-form-field" name="phone" value="' + escapeHtml(applicant.phone) + '"></td></tr>' +
        '<tr><th scope="row">담당자</th><td colspan="3">' +
        '<div class="gov-form-inline-fields">' +
        '<input type="text" class="gov-form-field" name="managerName" placeholder="성명" value="' + escapeHtml(applicant.managerName) + '">' +
        '<input type="text" class="gov-form-field" name="managerTitle" placeholder="직위" value="' + escapeHtml(applicant.managerTitle) + '">' +
        '<input type="text" class="gov-form-field" name="managerPhone" placeholder="전화번호" value="' + escapeHtml(applicant.managerPhone) + '">' +
        '</div></td></tr>' +
        '</tbody></table>' +

        '<div class="gov-form-section">' +
        '<h3 class="gov-form-section-title">2. 납부의무자 구분</h3>' +
        '<div class="gov-form-check-group">' + obligatorHtml + '</div></div>' +

        '<div class="gov-form-section">' +
        '<h3 class="gov-form-section-title">3. 감면 대상 여부</h3>' +
        '<div class="gov-form-check-group gov-form-check-group--reduction">' + reductionHtml + '</div>' +
        designatedNotice +
        '</div>' +

        '<table class="gov-form-table">' +
        '<caption class="gov-form-caption">4. 연간 매출액 · 폐기물 총처분량</caption>' +
        '<tbody>' +
        '<tr><th scope="row">연간 매출액</th><td>' +
        '<input type="text" class="gov-form-field" name="annualSales" value="' + escapeHtml(applicant.annualSales) + '" placeholder="직접 입력">' +
        '<span class="gov-form-hint">※ 직접 입력</span></td></tr>' +
        '<tr><th scope="row">폐기물 총처분량(kg)</th><td class="gov-form-td-num">' +
        formatWithCommas(totalDisposal) + '</td></tr>' +
        '</tbody></table>' +

        '<div class="gov-form-section">' +
        '<h3 class="gov-form-section-title">5. 신고내용 — 매립</h3>' +
        '<div class="table-scroll gov-form-table-scroll">' +
        '<table class="gov-form-table gov-form-detail-table">' +
        '<thead><tr>' +
        '<th>폐기물 종류</th><th>폐기물 분류번호</th><th>폐기물 유형</th><th>처분방법<br>(자가/위탁)</th>' +
        '<th>폐기물 처분량(kg)</th><th>요율(원/kg)</th><th>산정지수</th><th>납부금액(원)</th>' +
        '</tr></thead><tbody>' + landfill.rowsHtml + '</tbody>' +
        '<tfoot><tr><th colspan="7" scope="row">총신고금액(원)</th>' +
        '<td class="gov-form-td-num gov-form-subtotal" data-subtotal="landfill">' + formatWithCommas(landfill.subtotal) + '</td></tr></tfoot>' +
        '</table></div></div>' +

        '<div class="gov-form-section">' +
        '<h3 class="gov-form-section-title">5. 신고내용 — 소각</h3>' +
        '<div class="table-scroll gov-form-table-scroll">' +
        '<table class="gov-form-table gov-form-detail-table">' +
        '<thead><tr>' +
        '<th>폐기물 종류</th><th>폐기물 분류번호</th><th>폐기물 유형</th><th>처분방법<br>(자가/위탁)</th>' +
        '<th>폐기물 처분량(kg)</th><th>요율(원/kg)</th><th>산정지수</th><th>납부금액(원)</th>' +
        '</tr></thead><tbody>' + incineration.rowsHtml + '</tbody>' +
        '<tfoot><tr><th colspan="7" scope="row">총신고금액(원)</th>' +
        '<td class="gov-form-td-num gov-form-subtotal" data-subtotal="incineration">' + formatWithCommas(incineration.subtotal) + '</td></tr></tfoot>' +
        '</table></div></div>' +

        '<div class="gov-form-section">' +
        '<h3 class="gov-form-section-title">6. 자가 매립 후 3년 이후 재활용 하지 못한 양</h3>' +
        '<p class="gov-form-alert">이 항목은 자동 계산이 어려워 직접 입력이 필요합니다.</p>' +
        '<div class="table-scroll gov-form-table-scroll">' +
        '<table class="gov-form-table gov-form-detail-table">' +
        '<thead><tr>' +
        '<th>해당 연도</th><th>폐기물 종류</th><th>분류번호</th><th>미이행량(kg)</th><th>요율(원/kg)</th><th>산정지수</th><th>납부금액(원)</th>' +
        '</tr></thead><tbody>' +
        '<tr><td><input type="text" class="gov-form-field gov-form-field-sm" data-three-year="y1"></td>' +
        '<td><input type="text" class="gov-form-field gov-form-field-sm" data-three-year="w1"></td>' +
        '<td><input type="text" class="gov-form-field gov-form-field-sm" data-three-year="c1"></td>' +
        '<td><input type="text" class="gov-form-field gov-form-field-sm gov-form-three-amount" data-three-year="a1"></td>' +
        '<td><input type="text" class="gov-form-field gov-form-field-sm gov-form-three-rate" data-three-year="r1"></td>' +
        '<td><input type="text" class="gov-form-field gov-form-field-sm gov-form-three-index" data-three-year="i1"></td>' +
        '<td><input type="text" class="gov-form-field gov-form-field-sm gov-form-three-levy" data-three-year="l1" readonly></td></tr>' +
        '<tr><td><input type="text" class="gov-form-field gov-form-field-sm" data-three-year="y2"></td>' +
        '<td><input type="text" class="gov-form-field gov-form-field-sm" data-three-year="w2"></td>' +
        '<td><input type="text" class="gov-form-field gov-form-field-sm" data-three-year="c2"></td>' +
        '<td><input type="text" class="gov-form-field gov-form-field-sm gov-form-three-amount" data-three-year="a2"></td>' +
        '<td><input type="text" class="gov-form-field gov-form-field-sm gov-form-three-rate" data-three-year="r2"></td>' +
        '<td><input type="text" class="gov-form-field gov-form-field-sm gov-form-three-index" data-three-year="i2"></td>' +
        '<td><input type="text" class="gov-form-field gov-form-field-sm gov-form-three-levy" data-three-year="l2" readonly></td></tr>' +
        '</tbody>' +
        '<tfoot><tr><th colspan="6" scope="row">납부금액 합계(원)</th>' +
        '<td class="gov-form-td-num" id="govFormThreeYearSubtotal">0</td></tr></tfoot>' +
        '</table></div></div>' +

        '<div class="gov-form-grand-total">' +
        '<p class="gov-form-grand-label">폐기물처분부담금 총신고금액</p>' +
        '<p class="gov-form-grand-amount" id="govFormGrandTotal">' +
        formatWithCommas(landfill.subtotal + incineration.subtotal) + ' 원</p>' +
        '</div>' +

        '<p class="report-preview-disclaimer gov-form-disclaimer">' +
        '※ 이 도구는 전산신고 전 자료를 미리 확인하기 위한 참고용 기능입니다.<br>' +
        '실적신고는 반드시 폐기물처분부담금제도 전산시스템을 통해 진행해주세요.<br>' +
        '여기서 정리된 정보는 전산시스템 입력 시 참고용으로만 활용하시기 바랍니다.' +
        '</p></div>';

      formOutputEl.hidden = false;
      bindFormInteractions();
      updateGrandTotal();
    }

    function parseNumInput(val) {
      return parseAmountValue(val);
    }

    function updateThreeYearRow(rowIndex) {
      const form = document.getElementById('govReportForm');
      if (!form) {
        return 0;
      }
      const amount = parseNumInput(form.querySelector('[data-three-year="a' + rowIndex + '"]').value);
      const rate = parseFloat(String(form.querySelector('[data-three-year="r' + rowIndex + '"]').value).replace(/[^\d.]/g, '')) || 0;
      const index = parseFloat(String(form.querySelector('[data-three-year="i' + rowIndex + '"]').value).replace(/[^\d.]/g, '')) || 0;
      const levy = amount > 0 && rate > 0 && index > 0 ? Math.floor(amount * rate * index) : 0;
      form.querySelector('[data-three-year="l' + rowIndex + '"]').value = levy > 0 ? formatWithCommas(levy) : '';
      return levy;
    }

    function updateGrandTotal() {
      const form = document.getElementById('govReportForm');
      if (!form) {
        return;
      }
      const landfill = parseNumInput(form.querySelector('[data-subtotal="landfill"]').textContent);
      const incineration = parseNumInput(form.querySelector('[data-subtotal="incineration"]').textContent);
      const three1 = updateThreeYearRow(1);
      const three2 = updateThreeYearRow(2);
      const threeSum = three1 + three2;
      const threeEl = document.getElementById('govFormThreeYearSubtotal');
      if (threeEl) {
        threeEl.textContent = formatWithCommas(threeSum);
      }
      const grand = landfill + incineration + threeSum;
      const grandEl = document.getElementById('govFormGrandTotal');
      if (grandEl) {
        grandEl.textContent = formatWithCommas(grand) + ' 원';
      }
    }

    function bindFormInteractions() {
      const form = document.getElementById('govReportForm');
      if (!form) {
        return;
      }

      form.querySelectorAll('[data-disposal-select]').forEach(function (sel) {
        sel.addEventListener('change', function () {
          const id = parseInt(sel.getAttribute('data-disposal-select'), 10);
          const record = records.find(function (r) {
            return r.id === id;
          });
          if (record) {
            record.disposalType = sel.value;
          }
        });
      });

      form.querySelectorAll('[data-reduction]').forEach(function (cb) {
        if (cb.getAttribute('data-reduction') === 'designated') {
          return;
        }
        cb.addEventListener('change', function () {
          manualReduction[cb.getAttribute('data-reduction')] = cb.checked;
        });
      });

      form.querySelectorAll('.gov-form-three-amount, .gov-form-three-rate, .gov-form-three-index').forEach(function (input) {
        input.addEventListener('input', updateGrandTotal);
      });
    }

    if (dataFileEl && dataFileNameEl) {
      dataFileEl.addEventListener('change', function () {
        const file = dataFileEl.files && dataFileEl.files[0];
        dataFileNameEl.textContent = file ? file.name : '선택된 파일 없음';
        if (!file) {
          clearRecords();
          setExtractStatus('');
          return;
        }
        processUploadedFile(file);
      });
    }

    if (filterYearEl) {
      filterYearEl.addEventListener('change', function () {
        const file = dataFileEl && dataFileEl.files && dataFileEl.files[0];
        if (file) {
          processUploadedFile(file);
        }
      });
    }

    if (runBtn) {
      runBtn.addEventListener('click', function () {
        const file = dataFileEl && dataFileEl.files && dataFileEl.files[0];
        if (!file) {
          window.alert('올바로 실적보고서(또는 신고증명서) PDF 파일을 첨부해주세요.');
          return;
        }

        const calcYear = getCalcYear();
        if (!calcYear) {
          window.alert('배출연도를 선택해주세요.');
          return;
        }

        const existingForm = document.getElementById('govReportForm');
        if (existingForm) {
          existingForm.querySelectorAll('[data-reduction]').forEach(function (cb) {
            const key = cb.getAttribute('data-reduction');
            if (key !== 'designated') {
              manualReduction[key] = cb.checked;
            }
          });
        }
        const prior = captureApplicantFromForm(existingForm);

        processUploadedFile(file).then(function () {
          renderGovernmentForm(prior);
          if (!formOutputEl.hidden) {
            formOutputEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        });
      });
    }
  }

  function initFaq() {
    const page = document.getElementById('page-faq');
    if (!page) {
      return;
    }

    const tabsEl = document.getElementById('faqTabs');
    const contentEl = document.getElementById('faqContent');
    const accordionEl = document.getElementById('faqAccordion');
    const categoryTitleEl = document.getElementById('faqCategoryTitle');
    const loadErrorEl = document.getElementById('faqLoadError');
    const loadingEl = document.getElementById('faqLoading');

    let faqItems = [];
    let categories = [];
    let activeCategory = null;

    function renderFaqAnswerHtml(answerText) {
      const re = /!\[([^\]]*)\]\(([^)]+)\)/g;
      let html = '';
      let lastIndex = 0;
      let match;

      while ((match = re.exec(answerText)) !== null) {
        if (match.index > lastIndex) {
          html += escapeHtml(answerText.slice(lastIndex, match.index)).replace(/\n/g, '<br>');
        }
        html +=
          '<img class="faq-answer-img" src="' +
          escapeHtml(match[2]) +
          '" alt="' +
          escapeHtml(match[1]) +
          '" loading="lazy">';
        lastIndex = match.index + match[0].length;
      }

      if (lastIndex < answerText.length) {
        html += escapeHtml(answerText.slice(lastIndex)).replace(/\n/g, '<br>');
      }

      return html;
    }

    function buildCategories(items) {
      const list = [];
      items.forEach(function (item) {
        if (list.indexOf(item.category) === -1) {
          list.push(item.category);
        }
      });
      return list;
    }

    function showFaqReady() {
      if (loadingEl) {
        loadingEl.hidden = true;
      }
      if (loadErrorEl) {
        loadErrorEl.hidden = true;
      }
      if (tabsEl) {
        tabsEl.hidden = false;
      }
      if (contentEl) {
        contentEl.hidden = false;
      }
    }

    function showFaqError() {
      if (loadingEl) {
        loadingEl.hidden = true;
      }
      if (tabsEl) {
        tabsEl.hidden = true;
      }
      if (contentEl) {
        contentEl.hidden = true;
      }
      if (loadErrorEl) {
        loadErrorEl.hidden = false;
      }
    }

    function renderTabs() {
      tabsEl.innerHTML = '';
      categories.forEach(function (cat) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'faq-tab' + (cat === activeCategory ? ' is-active' : '');
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', cat === activeCategory ? 'true' : 'false');
        btn.textContent = cat;
        btn.addEventListener('click', function () {
          if (activeCategory === cat) {
            return;
          }
          activeCategory = cat;
          renderTabs();
          renderAccordion();
        });
        tabsEl.appendChild(btn);
      });
    }

    function renderAccordion() {
      categoryTitleEl.textContent = activeCategory || '';
      accordionEl.innerHTML = '';

      const filtered = faqItems.filter(function (item) {
        return item.category === activeCategory;
      });

      filtered.forEach(function (item) {
        const row = document.createElement('div');
        row.className = 'faq-item';

        const trigger = document.createElement('button');
        trigger.type = 'button';
        trigger.className = 'faq-question';
        trigger.setAttribute('aria-expanded', 'false');
        trigger.innerHTML =
          '<span class="faq-q-badge" aria-hidden="true">Q</span>' +
          '<span class="faq-question-text">' +
          escapeHtml(item.question) +
          '</span>' +
          '<span class="faq-chevron menu-arrow" aria-hidden="true">›</span>';

        const panel = document.createElement('div');
        panel.className = 'faq-answer-panel';

        const answerInner = document.createElement('div');
        answerInner.className = 'faq-answer-body';
        answerInner.innerHTML = renderFaqAnswerHtml(item.answer);

        panel.appendChild(answerInner);
        row.appendChild(trigger);
        row.appendChild(panel);
        accordionEl.appendChild(row);

        trigger.addEventListener('click', function () {
          const isOpen = row.classList.contains('is-open');
          accordionEl.querySelectorAll('.faq-item').forEach(function (el) {
            el.classList.remove('is-open');
            const btn = el.querySelector('.faq-question');
            if (btn) {
              btn.setAttribute('aria-expanded', 'false');
            }
          });
          if (!isOpen) {
            row.classList.add('is-open');
            trigger.setAttribute('aria-expanded', 'true');
          }
        });
      });
    }

    fetch('data/faq.json')
      .then(function (res) {
        if (!res.ok) {
          throw new Error('load failed');
        }
        return res.json();
      })
      .then(function (data) {
        if (!Array.isArray(data) || data.length === 0) {
          throw new Error('empty faq');
        }
        faqItems = data;
        categories = buildCategories(data);
        activeCategory = categories[0] || null;
        showFaqReady();
        renderTabs();
        renderAccordion();
      })
      .catch(function () {
        showFaqError();
      });
  }

  function initApp() {
    initEligibility();
    initObligator();
    initReduction();
    initCalculator();
    initReportPreview();
    initFaq();
    playPageEnterAnimation(document.getElementById('page-main'));
  }

  loadWasteCodes()
    .then(initApp)
    .catch(function () {
      console.error('폐기물코드 데이터를 불러오지 못했습니다.');
      wasteCodes = [];
      initApp();
    });
})();
