(() => {
  'use strict';

  const DEFAULT_SYNC_URL = 'https://script.google.com/macros/s/AKfycbxlaLpag8TQQYFFHq5-AANVvHz-ULo6Kj37GIy0q0ViGQxeH37hzfdUl7PCrGztrlewtQ/exec';

  const STORAGE_KEYS = {
    state: 'bbq_kaoshifu_state_v1',
    staffName: 'bbq_kaoshifu_staff_name_v1',
    payMethod: 'bbq_kaoshifu_pay_method_v1',
    lastOrder: 'bbq_kaoshifu_last_order_v1',
    callChecks: 'bbq_kaoshifu_call_checks_v1',
    syncUrl: 'bbq_kaoshifu_sync_url_v2'
  };

  // 建立品項索引（ID 與菜名）
  const ITEM_BY_ID = new Map();
  const ITEM_BY_NAME = new Map();
  const CATEGORY_ORDER = new Map();

  window.MENU_CATEGORIES.forEach((cat, catIdx) => {
    CATEGORY_ORDER.set(cat.id, catIdx);
    cat.items.forEach((item, itemIdx) => {
      const enriched = {
        ...item,
        categoryId: cat.id,
        categoryName: cat.name,
        hasSizes: cat.hasSizes,
        sortKey: catIdx * 1000 + itemIdx
      };
      ITEM_BY_ID.set(item.id, enriched);
      ITEM_BY_NAME.set(normalizeName(item.name), enriched);
    });
  });

  function normalizeName(str) {
    return String(str || '').replace(/\s+/g, '').trim();
  }

  function defaultRoundName() {
    const now = new Date();
    const m = now.getMonth() + 1;
    const d = now.getDate();
    const meal = now.getHours() < 14 ? '午餐外送' : '晚餐外送';
    return `${m}/${d} ${meal}`;
  }

  function makeRoundId(name) {
    const now = new Date();
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    return `${ymd}-${String(name || 'default').slice(0, 12)}`;
  }

  // 應用程式狀態
  const state = {
    activeView: 'order',
    activeCategory: 'all',
    searchQuery: '',
    adminTab: 'call',
    filterUnpaidOnly: false,
    mobileCartOpen: false,

    // 個人點餐暫存
    staffName: '',
    payMethod: '現金',
    note: '',
    cart: {}, // key: `${itemId}|${size}` -> qty

    // 團次與總表資料
    roundId: '',
    roundName: defaultRoundName(),
    roundNotice: '',
    locked: false,
    orders: [], // [{ id, staffName, items: [{itemId, name, lidCode, size, unitPrice, qty}], note, payMethod, total, paid, updatedAt }]
    callChecks: {},

    // 雲端同步
    syncUrl: '',
    syncing: false,
    lastSyncedAt: ''
  };

  let toastTimer = null;
  let pollTimer = null;

  // DOM 參照
  const el = {
    brandHome: document.getElementById('brandHome'),
    tabOrder: document.getElementById('tabOrder'),
    tabAdmin: document.getElementById('tabAdmin'),
    navOrderCount: document.getElementById('navOrderCount'),
    viewOrder: document.getElementById('viewOrder'),
    viewAdmin: document.getElementById('viewAdmin'),

    orderRoundTitle: document.getElementById('orderRoundTitle'),
    roundAnnouncement: document.getElementById('roundAnnouncement'),
    syncStatusText: document.getElementById('syncStatusText'),
    lockedNotice: document.getElementById('lockedNotice'),
    btnRepeatLastOrder: document.getElementById('btnRepeatLastOrder'),
    btnOpenSyncFromOrder: document.getElementById('btnOpenSyncFromOrder'),

    staffNameInput: document.getElementById('staffNameInput'),
    menuSearchInput: document.getElementById('menuSearchInput'),
    categoryTabs: document.getElementById('categoryTabs'),
    menuContainer: document.getElementById('menuContainer'),

    cartColumn: document.getElementById('cartColumn'),
    mobileCartNameInput: document.getElementById('mobileCartNameInput'),
    cartStaffPreview: document.getElementById('cartStaffPreview'),
    btnClearCart: document.getElementById('btnClearCart'),
    cartItems: document.getElementById('cartItems'),
    orderNoteInput: document.getElementById('orderNoteInput'),
    quickNoteRow: document.getElementById('quickNoteRow'),
    cartCount: document.getElementById('cartCount'),
    cartTotal: document.getElementById('cartTotal'),
    btnSubmitOrder: document.getElementById('btnSubmitOrder'),
    btnCopyMyLine: document.getElementById('btnCopyMyLine'),
    mySubmittedBox: document.getElementById('mySubmittedBox'),
    mySubmittedLabel: document.getElementById('mySubmittedLabel'),
    mySubmittedSummary: document.getElementById('mySubmittedSummary'),
    btnLoadMyOrder: document.getElementById('btnLoadMyOrder'),

    mobileCartBar: document.getElementById('mobileCartBar'),
    btnMobileCartToggle: document.getElementById('btnMobileCartToggle'),
    btnCloseMobileCart: document.getElementById('btnCloseMobileCart'),
    mobileCartCount: document.getElementById('mobileCartCount'),
    mobileCartTotal: document.getElementById('mobileCartTotal'),
    mobileCartCta: document.getElementById('mobileCartCta'),

    roundNameInput: document.getElementById('roundNameInput'),
    roundNoticeInput: document.getElementById('roundNoticeInput'),
    roundLockCheckbox: document.getElementById('roundLockCheckbox'),
    btnNewRound: document.getElementById('btnNewRound'),
    btnCopyShareLink: document.getElementById('btnCopyShareLink'),
    btnOpenImport: document.getElementById('btnOpenImport'),
    btnOpenSync: document.getElementById('btnOpenSync'),
    btnPrintSheet: document.getElementById('btnPrintSheet'),

    kpiPeople: document.getElementById('kpiPeople'),
    kpiItems: document.getElementById('kpiItems'),
    kpiTotal: document.getElementById('kpiTotal'),
    kpiPaid: document.getElementById('kpiPaid'),
    kpiPaidBreakdown: document.getElementById('kpiPaidBreakdown'),

    btnCopyMasterOrder: document.getElementById('btnCopyMasterOrder'),
    btnClearAllOrders: document.getElementById('btnClearAllOrders'),
    adminCallView: document.getElementById('adminCallView'),
    adminPeopleView: document.getElementById('adminPeopleView'),
    callSummaryContainer: document.getElementById('callSummaryContainer'),
    peopleTableContainer: document.getElementById('peopleTableContainer'),
    btnResetCallChecks: document.getElementById('btnResetCallChecks'),
    filterUnpaidOnly: document.getElementById('filterUnpaidOnly'),
    btnCopyPaymentSummary: document.getElementById('btnCopyPaymentSummary'),

    importDialog: document.getElementById('importDialog'),
    importTextarea: document.getElementById('importTextarea'),
    btnConfirmImport: document.getElementById('btnConfirmImport'),

    syncDialog: document.getElementById('syncDialog'),
    syncApiUrlInput: document.getElementById('syncApiUrlInput'),
    btnRefreshCloud: document.getElementById('btnRefreshCloud'),
    btnSaveSync: document.getElementById('btnSaveSync'),

    toast: document.getElementById('toast')
  };

  // =========================================================================
  // 初始化與儲存
  // =========================================================================

  function init() {
    loadLocalState();
    applyUrlParams();
    renderQuickNotes();
    syncInputsFromState();
    bindEvents();
    renderAll();

    if (state.syncUrl) {
      fetchCloudState(true);
      startCloudPolling();
    }
  }

  function loadLocalState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.state) || 'null');
      if (saved) {
        state.roundId = saved.roundId || makeRoundId(saved.roundName);
        state.roundName = saved.roundName || defaultRoundName();
        state.roundNotice = saved.roundNotice || '';
        state.locked = Boolean(saved.locked);
        state.orders = Array.isArray(saved.orders) ? saved.orders : [];
      } else {
        state.roundId = makeRoundId(state.roundName);
      }

      state.staffName = localStorage.getItem(STORAGE_KEYS.staffName) || '';
      state.payMethod = localStorage.getItem(STORAGE_KEYS.payMethod) || '現金';
      const savedSync = localStorage.getItem(STORAGE_KEYS.syncUrl);
      state.syncUrl = savedSync === null ? DEFAULT_SYNC_URL : (savedSync || DEFAULT_SYNC_URL);
      state.callChecks = JSON.parse(localStorage.getItem(STORAGE_KEYS.callChecks) || '{}');
    } catch {
      state.roundId = makeRoundId(state.roundName);
    }
  }

  function applyUrlParams() {
    const params = new URLSearchParams(window.location.search);
    const api = params.get('api');
    const round = params.get('round');
    const notice = params.get('notice');
    const view = params.get('view');

    if (api && api.startsWith('https://')) {
      state.syncUrl = api.trim();
      localStorage.setItem(STORAGE_KEYS.syncUrl, state.syncUrl);
    }
    if (round && round.trim()) {
      state.roundName = round.trim();
      state.roundId = makeRoundId(state.roundName);
    }
    if (notice !== null) {
      state.roundNotice = notice.trim();
    }
    if (view === 'admin') {
      state.activeView = 'admin';
    }
    saveLocalState();
  }

  function saveLocalState() {
    localStorage.setItem(STORAGE_KEYS.state, JSON.stringify({
      roundId: state.roundId,
      roundName: state.roundName,
      roundNotice: state.roundNotice,
      locked: state.locked,
      orders: state.orders
    }));
    localStorage.setItem(STORAGE_KEYS.callChecks, JSON.stringify(state.callChecks));
  }

  function syncInputsFromState() {
    el.staffNameInput.value = state.staffName;
    if (el.mobileCartNameInput) el.mobileCartNameInput.value = state.staffName;
    el.roundNameInput.value = state.roundName;
    el.roundNoticeInput.value = state.roundNotice;
    el.roundLockCheckbox.checked = state.locked;
    el.syncApiUrlInput.value = state.syncUrl;
    updatePayMethodButtons();
  }

  // =========================================================================
  // 雲端同步（Google Apps Script Web App）
  // =========================================================================

  function startCloudPolling() {
    if (pollTimer) clearInterval(pollTimer);
    if (!state.syncUrl) return;
    pollTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchCloudState(true);
      }
    }, 20000);
  }

  async function fetchCloudState(silent = false) {
    if (!state.syncUrl) return;
    state.syncing = true;
    renderSyncStatus();
    try {
      const url = `${state.syncUrl}${state.syncUrl.includes('?') ? '&' : '?'}action=getState&t=${Date.now()}`;
      const res = await fetch(url, { method: 'GET' });
      const data = await res.json();
      if (data && data.ok) {
        if (data.roundName) state.roundName = data.roundName;
        if (typeof data.roundNotice === 'string') state.roundNotice = data.roundNotice;
        if (typeof data.locked === 'boolean') state.locked = data.locked;
        if (Array.isArray(data.orders)) state.orders = data.orders;
        state.lastSyncedAt = formatClock(new Date());
        saveLocalState();
        syncInputsFromState();
        renderAll();
        if (!silent) showToast('已從雲端更新最新點餐總表');
      }
    } catch {
      if (!silent) showToast('雲端同步失敗，請確認 Apps Script 網址與權限');
    } finally {
      state.syncing = false;
      renderSyncStatus();
    }
  }

  async function pushCloudAction(payload) {
    if (!state.syncUrl) return true;
    state.syncing = true;
    renderSyncStatus();
    try {
      const res = await fetch(state.syncUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data && data.ok) {
        if (Array.isArray(data.orders)) state.orders = data.orders;
        if (data.roundName) state.roundName = data.roundName;
        if (typeof data.roundNotice === 'string') state.roundNotice = data.roundNotice;
        if (typeof data.locked === 'boolean') state.locked = data.locked;
        state.lastSyncedAt = formatClock(new Date());
        saveLocalState();
        syncInputsFromState();
        renderAll();
        return true;
      }
      showToast(data?.error || '雲端寫入失敗');
      return false;
    } catch {
      showToast('無法連線至雲端試算表，已先儲存在本機');
      return false;
    } finally {
      state.syncing = false;
      renderSyncStatus();
    }
  }

  // =========================================================================
  // 工具函式
  // =========================================================================

  function getUnitPrice(item, size) {
    if (item.hasSizes && size === '大') {
      return item.price + window.SHOP_INFO.largeSurcharge;
    }
    return item.price;
  }

  function cartKey(itemId, size) {
    return `${itemId}|${size}`;
  }

  function getCartQty(itemId, size) {
    return state.cart[cartKey(itemId, size)] || 0;
  }

  function setCartQty(itemId, size, nextQty) {
    if (state.locked) {
      showToast('本團已截單鎖定，請直接聯繫訂餐人員');
      return;
    }
    const key = cartKey(itemId, size);
    if (nextQty <= 0) {
      delete state.cart[key];
    } else {
      state.cart[key] = Math.min(nextQty, 99);
    }
    renderMenu();
    renderCart();
  }

  function getCartEntries() {
    const entries = [];
    for (const [key, qty] of Object.entries(state.cart)) {
      if (qty <= 0) continue;
      const [itemId, size] = key.split('|');
      const item = ITEM_BY_ID.get(itemId);
      if (!item) continue;
      const unitPrice = getUnitPrice(item, size);
      entries.push({
        key,
        itemId: item.id,
        name: item.name,
        lidCode: item.lidCode || '',
        size,
        unitPrice,
        qty,
        subtotal: unitPrice * qty,
        sortKey: item.sortKey
      });
    }
    entries.sort((a, b) => a.sortKey - b.sortKey || (a.size === '中' ? -1 : 1));
    return entries;
  }

  function formatItemLabel(entry, includeLid = false) {
    const sizeText = entry.size && entry.size !== '標準' ? `(${entry.size})` : '';
    const lidText = includeLid && entry.lidCode ? ` [${entry.lidCode}]` : '';
    return `${entry.name}${sizeText}${lidText}`;
  }

  function formatClock(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
    if (Number.isNaN(d.getTime())) return '';
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('is-visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.classList.remove('is-visible');
    }, 2600);
  }

  async function copyText(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      showToast(successMsg);
    }
  }

  // =========================================================================
  // 畫面渲染
  // =========================================================================

  function renderAll() {
    renderViewVisibility();
    renderHeaderAndMeta();
    renderMenu();
    renderCart();
    renderAdmin();
  }

  function renderViewVisibility() {
    const isOrder = state.activeView === 'order';
    el.viewOrder.hidden = !isOrder;
    el.viewAdmin.hidden = isOrder;
    el.tabOrder.classList.toggle('is-active', isOrder);
    el.tabOrder.setAttribute('aria-selected', String(isOrder));
    el.tabAdmin.classList.toggle('is-active', !isOrder);
    el.tabAdmin.setAttribute('aria-selected', String(!isOrder));
    el.mobileCartBar.style.display = isOrder ? '' : 'none';
  }

  function renderHeaderAndMeta() {
    el.navOrderCount.textContent = String(state.orders.length);
    el.orderRoundTitle.textContent = state.roundName || defaultRoundName();

    if (state.roundNotice) {
      el.roundAnnouncement.textContent = state.roundNotice;
      el.roundAnnouncement.hidden = false;
    } else {
      el.roundAnnouncement.hidden = true;
    }

    el.lockedNotice.hidden = !state.locked;

    // 檢查是否有上次點餐紀錄可一鍵帶入
    const hasLast = Boolean(localStorage.getItem(STORAGE_KEYS.lastOrder));
    el.btnRepeatLastOrder.hidden = !hasLast || state.locked;

    renderSyncStatus();
  }

  function renderSyncStatus() {
    if (!state.syncUrl) {
      el.syncStatusText.textContent = '本機模式 · 送出後會進入總表，也可複製到 LINE 群組接龍';
    } else if (state.syncing) {
      el.syncStatusText.textContent = '雲端同步中...';
    } else {
      el.syncStatusText.textContent = `多人雲端同步已啟用${state.lastSyncedAt ? ` · 上次更新 ${state.lastSyncedAt}` : ''}`;
    }
  }

  function renderQuickNotes() {
    el.quickNoteRow.innerHTML = window.SHOP_INFO.quickNotes
      .map(note => `<button type="button" class="note-opt-btn" data-quick-note="${escapeHtml(note)}">${escapeHtml(note)}</button>`)
      .join('');
    updateQuickNoteActiveState();
  }

  function updateQuickNoteActiveState() {
    const currentTokens = state.note.split(/[、,，\s]+/).filter(Boolean);
    el.quickNoteRow.querySelectorAll('.note-opt-btn').forEach(btn => {
      const token = btn.dataset.quickNote;
      btn.classList.toggle('is-active', currentTokens.includes(token));
    });
  }

  function updatePayMethodButtons() {
    document.querySelectorAll('[data-pay-method]').forEach(btn => {
      const active = btn.dataset.payMethod === state.payMethod;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-checked', String(active));
    });
  }

  function renderMenu() {
    const query = normalizeName(state.searchQuery).toLowerCase();
    const sectionsHtml = [];

    window.MENU_CATEGORIES.forEach(cat => {
      if (state.activeCategory !== 'all' && state.activeCategory !== cat.id) return;

      const filteredItems = cat.items.filter(item => {
        if (!query) return true;
        const nameHit = normalizeName(item.name).toLowerCase().includes(query);
        const lidHit = (item.lidCode || '').toLowerCase().includes(query);
        return nameHit || lidHit;
      });

      if (filteredItems.length === 0) return;

      const rowsHtml = filteredItems.map(item => {
        if (cat.hasSizes) {
          const qM = getCartQty(item.id, '中');
          const qL = getCartQty(item.id, '大');
          const pM = item.price;
          const pL = item.price + window.SHOP_INFO.largeSurcharge;
          const selected = qM > 0 || qL > 0;
          const lidHtml = item.lidCode
            ? `<span class="item-lid">盒蓋 ${escapeHtml(item.lidCode)}</span>`
            : '';

          return `
            <li class="menu-row menu-row-donburi${selected ? ' is-selected' : ''}">
              <div class="item-info">
                <div class="item-title-line">
                  <span class="item-name">${escapeHtml(item.name)}</span>
                  ${lidHtml}
                </div>
                <div class="item-price-meta">中 $${pM} ／ 大 $${pL}</div>
              </div>
              <div class="size-controls">
                ${renderSizeControl(item.id, '中', pM, qM)}
                ${renderSizeControl(item.id, '大', pL, qL)}
              </div>
            </li>
          `;
        } else {
          const qty = getCartQty(item.id, '標準');
          return `
            <li class="menu-row menu-row-single${qty > 0 ? ' is-selected' : ''}">
              <div class="item-info">
                <div class="item-title-line">
                  <span class="item-name">${escapeHtml(item.name)}</span>
                </div>
                <div class="item-price-mobile">$${item.price}</div>
              </div>
              <div class="single-stepper">
                <span class="item-price-main">$${item.price}</span>
                ${qty > 0
                  ? `<div class="stepper-box has-qty">
                      <button type="button" class="qty-step-btn minus-btn" data-step="${item.id}|標準|-1" aria-label="減少 ${escapeHtml(item.name)}">−</button>
                      <span class="qty-display">${qty}</span>
                      <button type="button" class="qty-step-btn plus-btn" data-step="${item.id}|標準|1" aria-label="增加 ${escapeHtml(item.name)}">+</button>
                    </div>`
                  : `<button type="button" class="add-only-btn" data-step="${item.id}|標準|1">加入</button>`
                }
              </div>
            </li>
          `;
        }
      }).join('');

      sectionsHtml.push(`
        <section class="menu-section">
          <div class="menu-section-head">
            <h2>${escapeHtml(cat.name)}</h2>
            <span class="menu-section-sub">${escapeHtml(cat.subtitle)}</span>
          </div>
          <ul class="menu-list">${rowsHtml}</ul>
        </section>
      `);
    });

    if (sectionsHtml.length === 0) {
      el.menuContainer.innerHTML = `<div class="empty-state-box">找不到符合「${escapeHtml(state.searchQuery)}」的品項。</div>`;
    } else {
      el.menuContainer.innerHTML = sectionsHtml.join('');
    }
  }

  function renderSizeControl(itemId, size, price, qty) {
    if (qty > 0) {
      return `
        <div class="size-unit has-qty">
          <button type="button" class="qty-step-btn minus-btn" data-step="${itemId}|${size}|-1" aria-label="減少${size}碗">−</button>
          <button type="button" class="size-add-btn" data-step="${itemId}|${size}|1">
            <span>${size}</span>
            <span class="size-price-label">×${qty}</span>
          </button>
          <button type="button" class="qty-step-btn plus-btn" data-step="${itemId}|${size}|1" aria-label="增加${size}碗">+</button>
        </div>
      `;
    }
    return `
      <div class="size-unit">
        <button type="button" class="size-add-btn" data-step="${itemId}|${size}|1">
          <span>${size}</span>
          <span class="size-price-label">$${price}</span>
        </button>
      </div>
    `;
  }

  function renderCart() {
    const entries = getCartEntries();
    const totalCount = entries.reduce((sum, e) => sum + e.qty, 0);
    const totalPrice = entries.reduce((sum, e) => sum + e.subtotal, 0);

    el.cartStaffPreview.textContent = state.staffName.trim()
      ? `訂餐人：${state.staffName.trim()}（${state.payMethod}）`
      : '請先填寫姓名，方便主揪收錢發餐';

    el.btnClearCart.hidden = entries.length === 0;

    if (entries.length === 0) {
      el.cartItems.innerHTML = `<p class="empty-hint">請從左側菜單點選想吃的餐點。</p>`;
    } else {
      el.cartItems.innerHTML = entries.map(e => `
        <div class="cart-item-row">
          <div>
            <div class="cart-item-name">${escapeHtml(formatItemLabel(e))}</div>
            <div class="cart-item-sub">$${e.unitPrice} × ${e.qty} = $${e.subtotal}</div>
          </div>
          <div class="cart-item-right">
            <div class="cart-mini-step">
              <button type="button" class="cart-mini-btn" data-step="${e.itemId}|${e.size}|-1" aria-label="減少">−</button>
              <span class="cart-mini-qty">${e.qty}</span>
              <button type="button" class="cart-mini-btn" data-step="${e.itemId}|${e.size}|1" aria-label="增加">+</button>
            </div>
          </div>
        </div>
      `).join('');
    }

    el.cartCount.textContent = `${totalCount} 份`;
    el.cartTotal.textContent = `$${totalPrice}`;
    el.mobileCartCount.textContent = `${totalCount} 份`;
    el.mobileCartTotal.textContent = `$${totalPrice}`;

    const canSubmit = entries.length > 0 && !state.locked;
    el.btnSubmitOrder.disabled = !canSubmit;
    el.btnCopyMyLine.disabled = entries.length === 0;

    // 檢查目前這位同事是否已送出過訂單
    const myName = state.staffName.trim();
    const existing = myName ? state.orders.find(o => o.staffName === myName) : null;
    if (existing) {
      const desc = existing.items.map(i => `${formatItemLabel(i)}×${i.qty}`).join('、');
      el.mySubmittedBox.hidden = false;
      el.mySubmittedLabel.textContent = `「${existing.staffName}」本團已登記 ($${existing.total})`;
      el.mySubmittedSummary.textContent = `${desc}${existing.note ? ` · 備註：${existing.note}` : ''}`;
      el.btnSubmitOrder.textContent = '更新我的點餐';
    } else {
      el.mySubmittedBox.hidden = true;
      el.btnSubmitOrder.textContent = '送出我的點餐';
    }

    // 更新手機底部固定結帳列狀態
    el.btnMobileCartToggle.classList.toggle('is-empty', totalCount === 0 && !existing);
    el.btnMobileCartToggle.classList.toggle('has-submitted', totalCount === 0 && Boolean(existing));
    if (totalCount > 0) {
      el.mobileCartCta.textContent = existing ? '查看並更新點餐' : '查看點餐單並送出';
    } else if (existing) {
      el.mobileCartCount.textContent = '已送出';
      el.mobileCartTotal.textContent = `$${existing.total}`;
      el.mobileCartCta.textContent = '查看或修改我的點餐';
    } else {
      el.mobileCartCta.textContent = '點選餐點開始訂餐';
    }
  }

  // =========================================================================
  // 訂餐總表渲染（電話唸單彙總 + 人員收款發餐）
  // =========================================================================

  function renderAdmin() {
    const peopleCount = state.orders.length;
    let totalItems = 0;
    let totalMoney = 0;
    let paidMoney = 0;
    let paidCash = 0;
    let paidTransfer = 0;

    state.orders.forEach(order => {
      totalMoney += order.total;
      if (order.paid) {
        paidMoney += order.total;
        if (order.payMethod === '轉帳/LINE Pay') {
          paidTransfer += order.total;
        } else {
          paidCash += order.total;
        }
      }
      order.items.forEach(it => {
        totalItems += it.qty;
      });
    });

    const unpaidMoney = totalMoney - paidMoney;

    el.kpiPeople.textContent = `${peopleCount} 人`;
    el.kpiItems.textContent = `${totalItems} 份`;
    el.kpiTotal.textContent = `$${totalMoney}`;
    el.kpiPaid.textContent = `$${paidMoney} / 待收 $${unpaidMoney}`;
    el.kpiPaidBreakdown.textContent = `已收現金 $${paidCash} · 轉帳 $${paidTransfer}`;

    el.adminCallView.hidden = state.adminTab !== 'call';
    el.adminPeopleView.hidden = state.adminTab !== 'people';
    document.querySelectorAll('[data-admin-tab]').forEach(btn => {
      const active = btn.dataset.adminTab === state.adminTab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    renderCallSummary();
    renderPeopleTable();
  }

  function buildAggregatedGroups() {
    const map = new Map(); // key: `${itemId}|${size}` -> agg object

    state.orders.forEach(order => {
      order.items.forEach(it => {
        const meta = ITEM_BY_ID.get(it.itemId);
        const catId = meta ? meta.categoryId : 'other';
        const catName = meta ? meta.categoryName : '其他';
        const sortKey = meta ? meta.sortKey : 99999;
        const key = `${it.itemId}|${it.size}`;

        if (!map.has(key)) {
          map.set(key, {
            key,
            itemId: it.itemId,
            categoryId: catId,
            categoryName: catName,
            sortKey,
            name: it.name,
            lidCode: it.lidCode || (meta ? meta.lidCode : '') || '',
            size: it.size,
            unitPrice: it.unitPrice,
            qty: 0,
            subtotal: 0,
            buyers: [],
            notes: []
          });
        }
        const agg = map.get(key);
        agg.qty += it.qty;
        agg.subtotal += it.unitPrice * it.qty;
        agg.buyers.push(`${order.staffName}${it.qty > 1 ? `×${it.qty}` : ''}`);
        if (order.note) {
          agg.notes.push(`${order.staffName}：${order.note}`);
        }
      });
    });

    const grouped = new Map();
    window.MENU_CATEGORIES.forEach(cat => grouped.set(cat.id, { id: cat.id, name: cat.name, rows: [] }));

    Array.from(map.values())
      .sort((a, b) => a.sortKey - b.sortKey || (a.size === '中' ? -1 : 1))
      .forEach(agg => {
        if (!grouped.has(agg.categoryId)) {
          grouped.set(agg.categoryId, { id: agg.categoryId, name: agg.categoryName, rows: [] });
        }
        grouped.get(agg.categoryId).rows.push(agg);
      });

    return Array.from(grouped.values()).filter(g => g.rows.length > 0);
  }

  function renderCallSummary() {
    const groups = buildAggregatedGroups();
    if (groups.length === 0) {
      el.callSummaryContainer.innerHTML = `<div class="empty-state-box">目前還沒有人點餐。同仁送出點餐或匯入 LINE 訊息後，這裡會自動依照菜單順序彙總。</div>`;
      return;
    }

    el.callSummaryContainer.innerHTML = groups.map(group => {
      const groupQty = group.rows.reduce((s, r) => s + r.qty, 0);
      const groupSubtotal = group.rows.reduce((s, r) => s + r.subtotal, 0);

      const rowsHtml = group.rows.map(r => {
        const checked = Boolean(state.callChecks[r.key]);
        const title = formatItemLabel(r, true);
        const notesHtml = r.notes.length
          ? `<div class="call-item-notes">備註：${escapeHtml(r.notes.join(' ／ '))}</div>`
          : '';
        return `
          <li class="call-row${checked ? ' is-checked' : ''}">
            <label class="call-row-label">
              <input type="checkbox" class="call-checkbox" data-call-check="${escapeHtml(r.key)}" ${checked ? 'checked' : ''} aria-label="已唸 ${escapeHtml(title)}">
              <span class="call-row-info">
                <span class="call-item-title">${escapeHtml(title)}</span>
                ${notesHtml}
                <span class="call-item-buyers">點餐人：${escapeHtml(r.buyers.join('、'))}</span>
              </span>
              <span class="call-row-nums">
                <span class="call-qty">×${r.qty}</span>
                <span class="call-subtotal">$${r.subtotal}</span>
              </span>
            </label>
          </li>
        `;
      }).join('');

      return `
        <div class="call-group">
          <div class="call-group-head">
            <span>${escapeHtml(group.name)}</span>
            <span class="num">${groupQty} 份 · $${groupSubtotal}</span>
          </div>
          <ul class="call-list">${rowsHtml}</ul>
        </div>
      `;
    }).join('');
  }

  function renderPeopleTable() {
    if (state.orders.length === 0) {
      el.peopleTableContainer.innerHTML = `<div class="empty-state-box">尚無人員點餐明細。</div>`;
      return;
    }

    const list = state.filterUnpaidOnly
      ? state.orders.filter(o => !o.paid)
      : state.orders;

    if (list.length === 0) {
      el.peopleTableContainer.innerHTML = `<div class="empty-state-box">太棒了，全員皆已收款完成！</div>`;
      return;
    }

    const rowsHtml = list.map(order => {
      const itemsHtml = order.items.map(it => {
        const sizeLabel = it.size && it.size !== '標準' ? `(${it.size})` : '';
        const lidHtml = it.lidCode ? `<span class="lid-inline">[盒蓋:${escapeHtml(it.lidCode)}]</span>` : '';
        return `<li>${escapeHtml(it.name)}${sizeLabel} ×${it.qty}${lidHtml}</li>`;
      }).join('');

      const noteHtml = order.note ? `<div class="person-note">備註：${escapeHtml(order.note)}</div>` : '';
      const method = order.payMethod || '現金';

      return `
        <tr class="${order.paid ? 'is-paid' : ''}">
          <td class="cell-person">
            <div class="person-name">${escapeHtml(order.staffName)}</div>
            <div class="person-time">${escapeHtml(formatClock(order.updatedAt))}</div>
          </td>
          <td class="cell-items">
            <ul class="person-items-list">${itemsHtml}</ul>
            ${noteHtml}
          </td>
          <td class="cell-total num"><strong>$${order.total}</strong></td>
          <td class="cell-method">
            <select class="method-select" data-change-method="${escapeHtml(order.id)}" aria-label="${escapeHtml(order.staffName)} 付款方式">
              <option value="現金" ${method === '現金' ? 'selected' : ''}>現金</option>
              <option value="轉帳/LINE Pay" ${method === '轉帳/LINE Pay' ? 'selected' : ''}>轉帳/LINE Pay</option>
            </select>
          </td>
          <td class="cell-paid">
            <button type="button" class="pay-toggle-btn${order.paid ? ' is-paid' : ''}" data-toggle-paid="${escapeHtml(order.id)}">
              ${order.paid ? '已收款' : '未收款'}
            </button>
          </td>
          <td class="cell-ops">
            <div class="row-ops">
              <button type="button" class="text-action" data-edit-order="${escapeHtml(order.id)}">編輯</button>
              <button type="button" class="text-action danger-text" data-delete-order="${escapeHtml(order.id)}">刪除</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    el.peopleTableContainer.innerHTML = `
      <div class="people-table-wrap">
        <table class="people-table">
          <thead>
            <tr>
              <th>姓名／櫃位</th>
              <th>餐點與盒蓋記號</th>
              <th>金額</th>
              <th>付款方式</th>
              <th>收款狀態</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
  }

  // =========================================================================
  // 業務操作：送單、複製、匯入、開新團
  // =========================================================================

  async function submitMyOrder() {
    if (state.locked) {
      showToast('本團已截單鎖定');
      return;
    }
    const name = state.staffName.trim();
    if (!name) {
      showToast('請先輸入你的姓名（可加上櫃位或樓層）');
      if (state.mobileCartOpen && el.mobileCartNameInput) {
        el.mobileCartNameInput.focus();
      } else {
        el.staffNameInput.focus();
      }
      return;
    }
    const entries = getCartEntries();
    if (entries.length === 0) {
      showToast('請至少選擇一樣餐點');
      return;
    }

    const total = entries.reduce((s, e) => s + e.subtotal, 0);
    const existing = state.orders.find(o => o.staffName === name);
    const orderObj = {
      id: existing ? existing.id : `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      staffName: name,
      items: entries.map(e => ({
        itemId: e.itemId,
        name: e.name,
        lidCode: e.lidCode,
        size: e.size,
        unitPrice: e.unitPrice,
        qty: e.qty
      })),
      note: state.note.trim(),
      payMethod: state.payMethod,
      total,
      paid: existing ? existing.paid : false,
      updatedAt: new Date().toISOString()
    };

    // 儲存到上次點餐記憶（方便常訂外送一鍵再點）
    localStorage.setItem(STORAGE_KEYS.lastOrder, JSON.stringify({
      cart: { ...state.cart },
      note: state.note.trim(),
      payMethod: state.payMethod
    }));

    if (existing) {
      const idx = state.orders.findIndex(o => o.id === existing.id);
      state.orders[idx] = orderObj;
    } else {
      state.orders.push(orderObj);
    }

    state.cart = {};
    state.note = '';
    el.orderNoteInput.value = '';
    updateQuickNoteActiveState();
    saveLocalState();
    closeMobileCart();
    renderAll();

    if (state.syncUrl) {
      await pushCloudAction({ action: 'submitOrder', order: orderObj });
    }
    showToast(`已送出「${name}」的點餐（$${total}）`);
  }

  function formatMyLineText() {
    const name = state.staffName.trim() || '未填姓名';
    const entries = getCartEntries();
    const total = entries.reduce((s, e) => s + e.subtotal, 0);
    const itemsPart = entries.map(e => `${formatItemLabel(e)}×${e.qty}`).join('、');
    const notePart = state.note.trim() ? `｜備註：${state.note.trim()}` : '';
    return `【BBQ烤師傅】${name}｜${itemsPart}｜付款：${state.payMethod}${notePart}｜$${total}`;
  }

  function formatMasterCallText() {
    const groups = buildAggregatedGroups();
    if (groups.length === 0) return '';
    const lines = [
      `【BBQ 烤師傅 永吉店 叫餐總表】`,
      `團次：${state.roundName}`,
      `電話：${window.SHOP_INFO.phones.join(' / ')}`,
      ''
    ];
    let grandQty = 0;
    let grandTotal = 0;

    groups.forEach(g => {
      lines.push(`▸ ${g.name}`);
      g.rows.forEach(r => {
        grandQty += r.qty;
        grandTotal += r.subtotal;
        const noteText = r.notes.length ? `（${r.notes.join('；')}）` : '';
        lines.push(`  • ${formatItemLabel(r)} ×${r.qty}  $${r.subtotal}${noteText}`);
      });
      lines.push('');
    });

    lines.push(`共 ${state.orders.length} 人 ／ ${grandQty} 份餐點 ／ 總計 $${grandTotal}`);
    return lines.join('\n');
  }

  function formatPaymentSummaryText() {
    if (state.orders.length === 0) return '';
    const lines = [
      `【${state.roundName}｜BBQ 烤師傅 收款對帳單】`
    ];
    if (state.roundNotice) lines.push(state.roundNotice);
    lines.push('');

    let total = 0;
    let paidTotal = 0;
    state.orders.forEach(o => {
      total += o.total;
      if (o.paid) paidTotal += o.total;
      const mark = o.paid ? '✅' : '⬜';
      const itemsText = o.items.map(i => `${formatItemLabel(i, true)}×${i.qty}`).join('、');
      const statusText = o.paid ? `已收-${o.payMethod || '現金'}` : `未收-${o.payMethod || '現金'}`;
      lines.push(`${mark} ${o.staffName} $${o.total}（${statusText}）：${itemsText}`);
    });
    lines.push('');
    lines.push(`總金額 $${total}｜已收 $${paidTotal}｜待收 $${total - paidTotal}`);
    return lines.join('\n');
  }

  async function importLineMessages(rawText) {
    const lines = String(rawText || '').split(/\r?\n/);
    let importedCount = 0;

    for (const rawLine of lines) {
      const idx = rawLine.indexOf('【BBQ烤師傅】');
      if (idx === -1) continue;
      const content = rawLine.slice(idx + '【BBQ烤師傅】'.length).trim();
      const parts = content.split('｜').map(s => s.trim()).filter(Boolean);
      if (parts.length < 2) continue;

      const staffName = parts[0];
      const itemsSegment = parts[1];
      let payMethod = '現金';
      let note = '';

      for (let i = 2; i < parts.length; i++) {
        if (parts[i].startsWith('付款：')) {
          payMethod = parts[i].slice(3).trim() || '現金';
        } else if (parts[i].startsWith('備註：')) {
          note = parts[i].slice(3).trim();
        }
      }

      const parsedItems = [];
      itemsSegment.split(/[、,，]/).forEach(token => {
        const cleaned = token.trim();
        if (!cleaned) return;
        const m = cleaned.match(/^(.+?)(?:\((中|大)\))?\s*[×xX*]\s*(\d+)$/);
        if (!m) return;
        const itemName = normalizeName(m[1]);
        const size = m[2] || '標準';
        const qty = parseInt(m[3], 10);
        const itemMeta = ITEM_BY_NAME.get(itemName);
        if (!itemMeta || qty <= 0) return;
        const resolvedSize = itemMeta.hasSizes ? (size === '大' ? '大' : '中') : '標準';
        parsedItems.push({
          itemId: itemMeta.id,
          name: itemMeta.name,
          lidCode: itemMeta.lidCode || '',
          size: resolvedSize,
          unitPrice: getUnitPrice(itemMeta, resolvedSize),
          qty
        });
      });

      if (parsedItems.length === 0) continue;

      const total = parsedItems.reduce((s, i) => s + i.unitPrice * i.qty, 0);
      const existing = state.orders.find(o => o.staffName === staffName);
      const orderObj = {
        id: existing ? existing.id : `imp_${Date.now()}_${importedCount}`,
        staffName,
        items: parsedItems,
        note,
        payMethod,
        total,
        paid: existing ? existing.paid : false,
        updatedAt: new Date().toISOString()
      };

      if (existing) {
        const pos = state.orders.findIndex(o => o.id === existing.id);
        state.orders[pos] = orderObj;
      } else {
        state.orders.push(orderObj);
      }

      if (state.syncUrl) {
        await pushCloudAction({ action: 'submitOrder', order: orderObj });
      }
      importedCount++;
    }

    if (importedCount > 0) {
      saveLocalState();
      renderAll();
      el.importDialog.close();
      el.importTextarea.value = '';
      showToast(`已成功匯入 ${importedCount} 筆點餐`);
    } else {
      showToast('找不到符合格式的【BBQ烤師傅】點餐訊息');
    }
  }

  function loadOrderIntoCart(order) {
    state.staffName = order.staffName;
    state.note = order.note || '';
    state.payMethod = order.payMethod || '現金';
    state.cart = {};
    order.items.forEach(it => {
      state.cart[cartKey(it.itemId, it.size)] = it.qty;
    });
    localStorage.setItem(STORAGE_KEYS.staffName, state.staffName);
    localStorage.setItem(STORAGE_KEYS.payMethod, state.payMethod);
    el.staffNameInput.value = state.staffName;
    if (el.mobileCartNameInput) el.mobileCartNameInput.value = state.staffName;
    el.orderNoteInput.value = state.note;
    updateQuickNoteActiveState();
    updatePayMethodButtons();
    state.activeView = 'order';
    renderAll();
    showToast(`已載入「${order.staffName}」的餐點，修改後再送出即可`);
  }

  function openMobileCart() {
    state.mobileCartOpen = true;
    el.cartColumn.classList.add('is-open');
    document.body.classList.add('sheet-open');
  }

  function closeMobileCart() {
    state.mobileCartOpen = false;
    el.cartColumn.classList.remove('is-open');
    document.body.classList.remove('sheet-open');
  }

  // =========================================================================
  // 事件繫結
  // =========================================================================

  function bindEvents() {
    // 頂部模式切換
    el.brandHome.addEventListener('click', e => {
      e.preventDefault();
      state.activeView = 'order';
      closeMobileCart();
      renderAll();
    });

    document.querySelectorAll('[data-view]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeView = btn.dataset.view;
        closeMobileCart();
        renderAll();
        if (state.activeView === 'admin' && state.syncUrl) {
          fetchCloudState(true);
        }
      });
    });

    // 姓名與搜尋
    const handleNameInput = e => {
      state.staffName = e.target.value;
      localStorage.setItem(STORAGE_KEYS.staffName, state.staffName);
      if (e.target !== el.staffNameInput) el.staffNameInput.value = state.staffName;
      if (el.mobileCartNameInput && e.target !== el.mobileCartNameInput) {
        el.mobileCartNameInput.value = state.staffName;
      }
      renderCart();
    };
    el.staffNameInput.addEventListener('input', handleNameInput);
    if (el.mobileCartNameInput) {
      el.mobileCartNameInput.addEventListener('input', handleNameInput);
    }

    el.menuSearchInput.addEventListener('input', e => {
      state.searchQuery = e.target.value;
      renderMenu();
    });

    // 分類切換
    el.categoryTabs.addEventListener('click', e => {
      const btn = e.target.closest('.cat-tab');
      if (!btn) return;
      state.activeCategory = btn.dataset.cat;
      el.categoryTabs.querySelectorAll('.cat-tab').forEach(b => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      renderMenu();
    });

    // 菜單與購物車加減數量（事件委派）
    const handleStepClick = e => {
      const btn = e.target.closest('[data-step]');
      if (!btn) return;
      const [itemId, size, deltaStr] = btn.dataset.step.split('|');
      const delta = parseInt(deltaStr, 10);
      setCartQty(itemId, size, getCartQty(itemId, size) + delta);
    };
    el.menuContainer.addEventListener('click', handleStepClick);
    el.cartItems.addEventListener('click', handleStepClick);

    // 清空購物車
    el.btnClearCart.addEventListener('click', () => {
      state.cart = {};
      renderMenu();
      renderCart();
    });

    // 備註與快速備註
    el.orderNoteInput.addEventListener('input', e => {
      state.note = e.target.value;
      updateQuickNoteActiveState();
    });

    el.quickNoteRow.addEventListener('click', e => {
      const btn = e.target.closest('[data-quick-note]');
      if (!btn) return;
      const token = btn.dataset.quickNote;
      const tokens = state.note.split(/[、,，\s]+/).filter(Boolean);
      const idx = tokens.indexOf(token);
      if (idx >= 0) {
        tokens.splice(idx, 1);
      } else {
        tokens.push(token);
      }
      state.note = tokens.join('、');
      el.orderNoteInput.value = state.note;
      updateQuickNoteActiveState();
    });

    // 付款方式切換
    document.querySelectorAll('[data-pay-method]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.payMethod = btn.dataset.payMethod;
        localStorage.setItem(STORAGE_KEYS.payMethod, state.payMethod);
        updatePayMethodButtons();
        renderCart();
      });
    });

    // 送出與複製 LINE
    el.btnSubmitOrder.addEventListener('click', submitMyOrder);
    el.btnCopyMyLine.addEventListener('click', () => {
      copyText(formatMyLineText(), '已複製 LINE 點餐格式，可直接貼到群組');
    });

    // 載入自己已送出的訂單修改
    el.btnLoadMyOrder.addEventListener('click', () => {
      const myName = state.staffName.trim();
      const existing = state.orders.find(o => o.staffName === myName);
      if (existing) loadOrderIntoCart(existing);
    });

    // 一鍵帶入上次常點餐點
    el.btnRepeatLastOrder.addEventListener('click', () => {
      if (state.locked) return;
      try {
        const last = JSON.parse(localStorage.getItem(STORAGE_KEYS.lastOrder) || 'null');
        if (!last || !last.cart) return;
        state.cart = { ...last.cart };
        state.note = last.note || '';
        state.payMethod = last.payMethod || state.payMethod;
        el.orderNoteInput.value = state.note;
        updateQuickNoteActiveState();
        updatePayMethodButtons();
        renderMenu();
        renderCart();
        showToast('已帶入上次常點餐點，確認後按送出即可');
      } catch {
        showToast('無法讀取上次點餐紀錄');
      }
    });

    // 手機版抽屜開關
    el.btnMobileCartToggle.addEventListener('click', openMobileCart);
    el.btnCloseMobileCart.addEventListener('click', closeMobileCart);
    el.cartColumn.addEventListener('click', e => {
      if (e.target === el.cartColumn) closeMobileCart();
    });

    // 訂餐總表子頁籤
    document.querySelectorAll('[data-admin-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.adminTab = btn.dataset.adminTab;
        renderAdmin();
      });
    });

    // 團次名稱、公告與截單鎖定
    let metaDebounce = null;
    const syncMeta = () => {
      saveLocalState();
      renderHeaderAndMeta();
      if (state.syncUrl) {
        clearTimeout(metaDebounce);
        metaDebounce = setTimeout(() => {
          pushCloudAction({
            action: 'updateMeta',
            roundName: state.roundName,
            roundNotice: state.roundNotice,
            locked: state.locked
          });
        }, 500);
      }
    };

    el.roundNameInput.addEventListener('input', e => {
      state.roundName = e.target.value.trim() || defaultRoundName();
      state.roundId = makeRoundId(state.roundName);
      syncMeta();
    });

    el.roundNoticeInput.addEventListener('input', e => {
      state.roundNotice = e.target.value;
      syncMeta();
    });

    el.roundLockCheckbox.addEventListener('change', e => {
      state.locked = e.target.checked;
      syncMeta();
      showToast(state.locked ? '已鎖定本團，停止新增點餐' : '已重新開放點餐');
    });

    // 開新的一團
    el.btnNewRound.addEventListener('click', async () => {
      if (state.orders.length > 0 && !confirm('開新的一團會清空目前的點餐紀錄並解除截單鎖定，確定要開新團嗎？')) {
        return;
      }
      state.roundName = defaultRoundName();
      state.roundId = makeRoundId(state.roundName);
      state.locked = false;
      state.orders = [];
      state.callChecks = {};
      saveLocalState();
      syncInputsFromState();
      renderAll();
      if (state.syncUrl) {
        await pushCloudAction({
          action: 'newRound',
          roundName: state.roundName,
          roundNotice: state.roundNotice
        });
      }
      showToast(`已開啟新團：${state.roundName}`);
    });

    // 複製分享點餐連結
    el.btnCopyShareLink.addEventListener('click', () => {
      const url = new URL(window.location.href);
      url.search = '';
      if (state.syncUrl && state.syncUrl !== DEFAULT_SYNC_URL) {
        url.searchParams.set('api', state.syncUrl);
      }
      copyText(url.toString(), '已複製門市點餐連結，直接貼到群組讓大家點餐！');
    });

    // 複製電話叫餐清單與收款對帳單
    el.btnCopyMasterOrder.addEventListener('click', () => {
      const text = formatMasterCallText();
      if (!text) return showToast('目前沒有訂單可複製');
      copyText(text, '已複製電話叫餐清單');
    });

    el.btnCopyPaymentSummary.addEventListener('click', () => {
      const text = formatPaymentSummaryText();
      if (!text) return showToast('目前沒有訂單可複製');
      copyText(text, '已複製收款對帳單，可直接貼到群組對帳');
    });

    // 電話唸單勾選
    el.callSummaryContainer.addEventListener('change', e => {
      const cb = e.target.closest('[data-call-check]');
      if (!cb) return;
      state.callChecks[cb.dataset.callCheck] = cb.checked;
      saveLocalState();
      renderCallSummary();
    });

    el.btnResetCallChecks.addEventListener('click', () => {
      state.callChecks = {};
      saveLocalState();
      renderCallSummary();
      showToast('已重設唸單勾選');
    });

    // 只看未收款篩選
    el.filterUnpaidOnly.addEventListener('change', e => {
      state.filterUnpaidOnly = e.target.checked;
      renderPeopleTable();
    });

    // 人員明細表格操作（收款狀態、付款方式、編輯、刪除）
    el.peopleTableContainer.addEventListener('click', async e => {
      const payBtn = e.target.closest('[data-toggle-paid]');
      if (payBtn) {
        const order = state.orders.find(o => o.id === payBtn.dataset.togglePaid);
        if (!order) return;
        order.paid = !order.paid;
        saveLocalState();
        renderAdmin();
        if (state.syncUrl) {
          await pushCloudAction({ action: 'updatePayment', id: order.id, paid: order.paid, payMethod: order.payMethod });
        }
        return;
      }

      const editBtn = e.target.closest('[data-edit-order]');
      if (editBtn) {
        const order = state.orders.find(o => o.id === editBtn.dataset.editOrder);
        if (order) loadOrderIntoCart(order);
        return;
      }

      const delBtn = e.target.closest('[data-delete-order]');
      if (delBtn) {
        const order = state.orders.find(o => o.id === delBtn.dataset.deleteOrder);
        if (!order) return;
        if (!confirm(`確定刪除「${order.staffName}」的點餐嗎？`)) return;
        state.orders = state.orders.filter(o => o.id !== order.id);
        saveLocalState();
        renderAll();
        if (state.syncUrl) {
          await pushCloudAction({ action: 'deleteOrder', id: order.id });
        }
        showToast(`已刪除「${order.staffName}」的點餐`);
      }
    });

    el.peopleTableContainer.addEventListener('change', async e => {
      const sel = e.target.closest('[data-change-method]');
      if (!sel) return;
      const order = state.orders.find(o => o.id === sel.dataset.changeMethod);
      if (!order) return;
      order.payMethod = sel.value;
      saveLocalState();
      renderAdmin();
      if (state.syncUrl) {
        await pushCloudAction({ action: 'updatePayment', id: order.id, paid: order.paid, payMethod: order.payMethod });
      }
    });

    // 清空本團
    el.btnClearAllOrders.addEventListener('click', async () => {
      if (state.orders.length === 0) return;
      if (!confirm('確定要清空本團所有點餐紀錄嗎？此動作無法復原。')) return;
      state.orders = [];
      state.callChecks = {};
      saveLocalState();
      renderAll();
      if (state.syncUrl) {
        await pushCloudAction({ action: 'clearOrders' });
      }
      showToast('已清空本團所有點餐');
    });

    // 列印
    el.btnPrintSheet.addEventListener('click', () => window.print());

    // 對話框開關
    el.btnOpenImport.addEventListener('click', () => el.importDialog.showModal());
    el.btnConfirmImport.addEventListener('click', () => importLineMessages(el.importTextarea.value));

    const openSync = () => {
      el.syncApiUrlInput.value = state.syncUrl;
      el.syncDialog.showModal();
    };
    el.btnOpenSync.addEventListener('click', openSync);
    el.btnOpenSyncFromOrder.addEventListener('click', openSync);

    el.btnSaveSync.addEventListener('click', async () => {
      const val = el.syncApiUrlInput.value.trim();
      if (val && !val.startsWith('https://')) {
        showToast('請輸入完整的 https:// Google Apps Script 網址');
        return;
      }
      state.syncUrl = val;
      localStorage.setItem(STORAGE_KEYS.syncUrl, val);
      el.syncDialog.close();
      if (val) {
        startCloudPolling();
        await fetchCloudState(false);
      } else {
        if (pollTimer) clearInterval(pollTimer);
        renderSyncStatus();
        showToast('已切換回本機模式');
      }
    });

    el.btnRefreshCloud.addEventListener('click', () => {
      const val = el.syncApiUrlInput.value.trim();
      if (val && val.startsWith('https://')) {
        state.syncUrl = val;
        localStorage.setItem(STORAGE_KEYS.syncUrl, val);
      }
      fetchCloudState(false);
    });

    document.querySelectorAll('[data-close-dialog]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.getElementById(btn.dataset.closeDialog)?.close();
      });
    });
  }

  init();
})();
