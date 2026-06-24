(function () {
  'use strict';

  const LEVY_RATE = {
    '생활': { '매립': 15, '소각': 10 },
    '사업장불연': { '매립': 10, '소각': 10 },
    '사업장가연': { '매립': 25, '소각': 10 },
    '건설': { '매립': 30, '소각': 10 }
  };

  const YEAR_INDEX = {
    2022: 1.059,
    2023: 1.132,
    2024: 1.168,
    2025: 1.192,
    2026: 1.210
  };

  const breadcrumbEl = document.getElementById('breadcrumb');
  const headerTitleEl = document.getElementById('headerTitle');

  let selectedWaste = null;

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
      input.value = item.code + ' - ' + item.name;
      config.onSelect(item);
      closeDropdown();
    }

    function renderDropdown(query) {
      const q = query.trim().toLowerCase();
      if (!q) {
        closeDropdown();
        return;
      }

      if (typeof wasteData === 'undefined') {
        return;
      }

      const results = wasteData
        .filter(function (item) {
          return (
            item.code.toLowerCase().includes(q) ||
            item.name.toLowerCase().includes(q)
          );
        })
        .slice(0, 10);

      if (results.length === 0) {
        closeDropdown();
        return;
      }

      dropdown.innerHTML = '';
      results.forEach(function (item) {
        const li = document.createElement('li');
        li.setAttribute('role', 'option');
        li.textContent = '[' + item.code + '] ' + item.name + ' (' + item.category + ')';
        li.addEventListener('mousedown', function (e) {
          e.preventDefault();
          selectItem(item);
        });
        li.addEventListener('click', function (e) {
          e.preventDefault();
          selectItem(item);
        });
        dropdown.appendChild(li);
      });
      dropdown.hidden = false;
      openDropdown();
    }

    input.addEventListener('input', function () {
      const value = input.value.trim();

      if (!value) {
        config.onSelect(null);
        closeDropdown();
        return;
      }

      config.onSelect(null);
      renderDropdown(input.value);
    });

    input.addEventListener('focus', function () {
      if (input.value.trim()) {
        renderDropdown(input.value);
      }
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
      onSelect: updateWasteSelection
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      resultEl.hidden = true;
      resultEl.innerHTML = '';

      const year = yearSelect.value;
      const method = form.querySelector('input[name="eligibilityMethod"]:checked');

      if (!year || !selectedWaste || !method) {
        showResult(resultEl, 'result-box--warning', '⚠ 모든 항목을 선택해주세요.');
        return;
      }

      if (selectedWaste.status === 'prohibited') {
        return;
      }

      const yearNum = parseInt(year, 10);
      const yearMatch = selectedWaste.years.includes(yearNum);
      const methodMatch = selectedWaste.methods.includes(method.value);

      if (yearMatch && methodMatch) {
        showResult(resultEl, 'result-box--success', '✅ 신고대상입니다.');
      } else {
        showResult(resultEl, 'result-box--fail', '❌ 신고대상이 아닙니다.');
      }
    });
  }

  initEligibility();

  function isMobileView() {
    return window.matchMedia('(max-width: 767px)').matches;
  }

  function positionTooltip(trigger, bubble) {
    bubble.hidden = false;
    bubble.style.visibility = 'hidden';
    bubble.style.display = 'block';

    const triggerRect = trigger.getBoundingClientRect();
    const bubbleRect = bubble.getBoundingClientRect();
    const margin = 8;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;

    let top = triggerRect.bottom + margin;
    let left = triggerRect.left + triggerRect.width / 2 - bubbleRect.width / 2;

    if (left < margin) {
      left = margin;
    }
    if (left + bubbleRect.width > viewportW - margin) {
      left = viewportW - margin - bubbleRect.width;
    }

    if (top + bubbleRect.height > viewportH - margin) {
      top = triggerRect.top - bubbleRect.height - margin;
    }
    if (top < margin) {
      top = margin;
    }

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

    function closeTooltip() {
      isOpen = false;
      bubble.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
    }

    function openTooltip() {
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

    trigger.addEventListener('click', function (e) {
      e.stopPropagation();
      if (isMobileView()) {
        toggleTooltip();
      }
    });

    wrap.addEventListener('mouseenter', function () {
      if (!isMobileView()) {
        openTooltip();
      }
    });

    wrap.addEventListener('mouseleave', function () {
      if (!isMobileView()) {
        closeTooltip();
      }
    });

    document.addEventListener('click', function (e) {
      if (isMobileView() && isOpen && !wrap.contains(e.target)) {
        closeTooltip();
      }
    });

    window.addEventListener('resize', function () {
      if (isOpen) {
        positionTooltip(trigger, bubble);
      }
      if (!isMobileView() && isOpen) {
        closeTooltip();
      }
    });

    window.addEventListener('scroll', function () {
      if (isOpen) {
        positionTooltip(trigger, bubble);
      }
    }, true);
  }

  initObligator();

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
      const disabled = state.reporter === '군부대' || state.reporter === '개인';
      livingBtn.disabled = disabled;
      livingBtn.classList.toggle('is-disabled', disabled);
      if (disabled && state.wasteType === '생활폐기물') {
        state.wasteType = null;
        document.querySelectorAll('.choice-btn[data-step="2"]').forEach(function (b) {
          b.classList.remove('is-selected');
        });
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
        onSelect: function (item) {
          phase2WasteMap.set(rowId, item);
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

    function getPhase2RowRates(row, rowId, year) {
      const results = [];
      const checkboxes = row.querySelectorAll('.reduction2-checkbox:checked');

      checkboxes.forEach(function (cb) {
        const type = cb.getAttribute('data-type');
        let rate = 0;

        if (type === '소각열에너지 회수 감면') {
          const input = row.querySelector('.reduction2-efficiency');
          rate = incinerationRate(year, parseFloat(input.value) || 0);
        } else if (type === '중소기업 감면') {
          const input = row.querySelector('.reduction2-revenue');
          const revenueWon = parseInt(parseRevenueRaw(input.value), 10) || 0;
          rate = smeRate(year, revenueWon);
        } else if (type === '자가매립 후 재활용') {
          const radio = row.querySelector('input[name="reduction2Timing-' + rowId + '"]:checked');
          rate = radio ? selfLandfillRate(radio.value) : 0;
        } else {
          rate = 100;
        }

        results.push({
          type: type,
          displayName: getDisplayName(type, year),
          rate: rate
        });
      });

      return results;
    }

    function validatePhase2Row(row, rowId) {
      const waste = phase2WasteMap.get(parseInt(rowId, 10));
      if (!waste) {
        return '폐기물코드를 선택해주세요.';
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
        if (type === '중소기업 감면') {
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

      let cardsHtml = '';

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
        const rates = getPhase2RowRates(row, rowId, year);

        let listHtml = '';
        rates.forEach(function (item) {
          listHtml += '<li>' + item.displayName + ': ' + item.rate + '%</li>';
        });

        let bestHtml = '';
        if (rates.length > 0) {
          const best = rates.reduce(function (a, b) {
            return a.rate >= b.rate ? a : b;
          });
          bestHtml =
            '<div class="reduction2-final-box">→ 최종 적용 감면유형: ' +
            best.displayName + ' (' + best.rate + '%)</div>';
        }

        cardsHtml +=
          '<div class="reduction2-result-card">' +
          '<p class="reduction2-result-title">' + waste.code + ' ' + waste.name + '</p>' +
          '<ul class="reduction2-rate-list">' + listHtml + '</ul>' +
          '<hr class="reduction2-result-divider">' +
          bestHtml +
          '</div>';
      }

      phase2ResultEl.innerHTML =
        cardsHtml +
        '<p class="reduction2-disclaimer">※ 본 결과는 모의 안내이며 실제 감면 적용은 신고 시 관할기관 확인이 필요합니다.</p>';

      phase2ResultEl.hidden = false;
      phase2ResetBtn.hidden = false;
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

  initReduction();

  function formatWithCommas(num) {
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function parseAmountValue(str) {
    const num = parseInt(String(str).replace(/[^\d]/g, ''), 10);
    return isNaN(num) ? 0 : num;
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
      const yearIndex = YEAR_INDEX[yearNum];
      if (!yearIndex) {
        showResult(alertEl, 'result-box--warning', '⚠ 계산에 필요한 요율 정보가 없습니다.');
        resetBtn.hidden = true;
        return;
      }

      let grandTotal = 0;
      let tableRows = '';

      rows.forEach(function (row) {
        const data = getRowData(row);
        const rate = LEVY_RATE[data.waste.type];
        const levyRate = rate ? rate[data.method.value] : null;

        if (!rate || levyRate === undefined) {
          return;
        }

        const rowTotal = Math.floor(data.amount * levyRate * yearIndex);
        grandTotal += rowTotal;

        tableRows +=
          '<tr>' +
          '<td>' + data.waste.name + '</td>' +
          '<td>' + data.method.value + '</td>' +
          '<td>' + formatWithCommas(data.amount) + ' kg</td>' +
          '<td>' + formatWithCommas(rowTotal) + ' 원</td>' +
          '</tr>';
      });

      resultEl.hidden = false;
      resultEl.innerHTML =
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
        '<p class="calc-total-amount">' + formatWithCommas(grandTotal) + ' 원</p>' +
        '</div>' +
        '<p class="calc-note">※ 해당 모의계산기는 실적신고 및 감면유형에 따라 변동될 수 있습니다.</p>' +
        '</div>';

      resetBtn.hidden = false;
    });

    resetBtn.addEventListener('click', resetCalculatorInternal);

    createRow(true);
  }

  initCalculator();
})();
