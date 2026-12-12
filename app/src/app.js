const FAVORITES_KEY = "major-catalog-favorites-v1";
const RECENT_KEY = "major-catalog-recent-v1";
const PAGE_SIZE = 24;

const state = {
  meta: null,
  majors: [],
  filtered: [],
  query: "",
  discipline: "all",
  category: "all",
  attr: "all",
  sort: "catalog",
  favoritesOnly: false,
  favorites: new Set(),
  recent: [],
  selectedCode: null,
  page: 1,
};

const els = {};
const DISCIPLINE_MARKS = {
  "01": "哲", "02": "经", "03": "法", "04": "教", "05": "文", "06": "史",
  "07": "理", "08": "工", "09": "农", "10": "医", "12": "管", "13": "艺", "14": "交",
};

const normalize = (value) => String(value || "").toLowerCase().replace(/\s+/g, "");
const byCode = (a, b) => a.code.localeCompare(b.code, "zh-CN", { numeric: true });

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char]));
}

function readStored(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

function writeStored(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (_) {
    // The catalog stays usable when storage is disabled.
  }
}

function cacheElements() {
  [
    "loading", "appShell", "searchInput", "clearSearch", "favoritesToggle",
    "resetFilters", "disciplineNav", "categorySelect", "attrSelect", "sortSelect",
    "resultSummary", "activeFilters", "majorList", "majorListBody", "emptyState",
    "emptyTitle", "emptyCopy", "emptyReset", "pagination", "pagePrev", "pageNext",
    "pageInfo", "downloadButton", "detailPanel", "detailBody", "panelBackdrop",
    "detailClose", "favoriteButton", "copyButton", "toast", "statMajors",
    "statDisciplines", "statCategories", "footerSource", "footerNote", "recentEmpty",
  ].forEach((id) => { els[id] = document.getElementById(id); });
}

function getMajor(code) {
  return state.majors.find((major) => major.code === code);
}

function attrClass(attr) {
  if (attr === "基本专业") return "attr-base";
  if (attr === "特设专业") return "attr-special";
  if (attr === "国家控制布点") return "attr-control";
  return "attr-both";
}

function attrShort(attr) {
  return {
    "基本专业": "基本",
    "特设专业": "特设",
    "国家控制布点": "国控",
    "特设·国家控制": "特设 · 国控",
  }[attr] || attr || "未标注";
}

function uniqueDisciplines() {
  const map = new Map();
  state.majors.forEach((major) => {
    if (!map.has(major.disciplineCode)) {
      map.set(major.disciplineCode, {
        code: major.disciplineCode,
        name: major.discipline,
        count: 0,
        categories: new Set(),
      });
    }
    const item = map.get(major.disciplineCode);
    item.count += 1;
    item.categories.add(major.categoryCode);
  });
  return [...map.values()]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((item) => ({ ...item, categoryCount: item.categories.size }));
}

function categoriesForDiscipline() {
  const map = new Map();
  state.majors.forEach((major) => {
    if (state.discipline !== "all" && major.disciplineCode !== state.discipline) return;
    if (!map.has(major.categoryCode)) {
      map.set(major.categoryCode, {
        code: major.categoryCode,
        name: major.category || "未分类",
        discipline: major.discipline,
        count: 0,
      });
    }
    map.get(major.categoryCode).count += 1;
  });
  return [...map.values()].sort(byCode);
}

function buildHaystack(major) {
  return normalize([
    major.code, major.name, major.discipline, major.disciplineCode,
    major.category, major.categoryCode, major.attr, major.degree, major.oldCode,
  ].join(" "));
}

function matchesQuery(major) {
  const terms = state.query.trim().split(/\s+/).map(normalize).filter(Boolean);
  if (!terms.length) return true;
  return terms.every((term) => major._search.includes(term));
}

function compareMajors(a, b) {
  if (state.sort === "name") return a.name.localeCompare(b.name, "zh-CN") || byCode(a, b);
  if (state.sort === "code-desc") return byCode(b, a);
  if (state.sort === "discipline") {
    return a.disciplineCode.localeCompare(b.disciplineCode) || byCode(a, b);
  }
  return a._index - b._index;
}

function ensureValidCategory() {
  if (state.category === "all") return;
  const exists = state.majors.some((major) => major.categoryCode === state.category && (state.discipline === "all" || major.disciplineCode === state.discipline));
  if (!exists) state.category = "all";
}

function applyFilters({ resetPage = true } = {}) {
  ensureValidCategory();
  state.filtered = state.majors.filter((major) => {
    if (state.discipline !== "all" && major.disciplineCode !== state.discipline) return false;
    if (state.category !== "all" && major.categoryCode !== state.category) return false;
    if (state.attr !== "all" && major.attr !== state.attr) return false;
    if (state.favoritesOnly && !state.favorites.has(major.code)) return false;
    return matchesQuery(major);
  }).sort(compareMajors);

  if (resetPage) state.page = 1;
  renderDisciplineNav();
  renderCategoryOptions();
  renderResults();
  renderActiveFilters();
  updateFavoritesButton();
  syncUrl();
}

function renderDisciplineNav() {
  const disciplines = uniqueDisciplines();
  const all = state.discipline === "all";
  const items = [
    `<button class="discipline-item ${all ? "is-active" : ""}" data-discipline="all" type="button">
      <span class="discipline-mark mark-all" aria-hidden="true">全</span>
      <span class="discipline-name">全部专业</span>
      <span class="discipline-count">${state.majors.length}</span>
    </button>`,
  ];
  disciplines.forEach((item) => {
    const active = state.discipline === item.code;
    items.push(`<button class="discipline-item ${active ? "is-active" : ""}" data-discipline="${escapeHtml(item.code)}" type="button">
      <span class="discipline-mark mark-${escapeHtml(item.code)}" aria-hidden="true">${DISCIPLINE_MARKS[item.code] || escapeHtml(item.name.slice(0, 1))}</span>
      <span class="discipline-name">${escapeHtml(item.name)}</span>
      <span class="discipline-count">${item.count}</span>
    </button>`);
  });
  els.disciplineNav.innerHTML = items.join("");
}

function renderCategoryOptions() {
  const categories = categoriesForDiscipline();
  if (state.category !== "all" && !categories.some((item) => item.code === state.category)) {
    state.category = "all";
  }
  const total = categories.reduce((sum, item) => sum + item.count, 0);
  els.categorySelect.innerHTML = [
    `<option value="all">全部专业类 · ${total}</option>`,
    ...categories.map((item) => `<option value="${escapeHtml(item.code)}">${escapeHtml(item.name)} · ${item.count}</option>`),
  ].join("");
  els.categorySelect.value = state.category;
}

function renderActiveFilters() {
  const chips = [];
  if (state.query.trim()) chips.push({ type: "query", label: `关键词：${state.query.trim()}` });
  if (state.discipline !== "all") {
    const item = uniqueDisciplines().find((entry) => entry.code === state.discipline);
    chips.push({ type: "discipline", label: item ? item.name : state.discipline });
  }
  if (state.category !== "all") {
    const item = categoriesForDiscipline().find((entry) => entry.code === state.category);
    chips.push({ type: "category", label: item ? item.name : state.category });
  }
  if (state.attr !== "all") chips.push({ type: "attr", label: attrShort(state.attr) });
  if (state.favoritesOnly) chips.push({ type: "favorites", label: "仅看收藏" });

  const clear = chips.length
    ? '<button class="chip-clear" id="clearAllChips" type="button">清除全部</button>'
    : '<span class="filter-hint">支持专业代码、名称、门类与专业类组合检索</span>';
  els.activeFilters.innerHTML = chips.map((chip) => `
    <button class="filter-chip" type="button" data-chip="${chip.type}" title="移除此筛选">
      <span>${escapeHtml(chip.label)}</span><span class="chip-x" aria-hidden="true">×</span>
    </button>`).join("") + clear;
}

function updateFavoritesButton() {
  els.favoritesToggle.classList.toggle("is-active", state.favoritesOnly);
  els.favoritesToggle.setAttribute("aria-pressed", String(state.favoritesOnly));
  const count = els.favoritesToggle.querySelector(".favorite-count");
  if (count) count.textContent = String(state.favorites.size);
  els.favoritesToggle.title = state.favoritesOnly ? "显示全部专业" : "只看我的收藏";
}

function highlightName(name) {
  const query = state.query.trim();
  if (!query || /\s/.test(query)) return escapeHtml(name);
  const index = name.toLowerCase().indexOf(query.toLowerCase());
  if (index < 0) return escapeHtml(name);
  return `${escapeHtml(name.slice(0, index))}<mark>${escapeHtml(name.slice(index, index + query.length))}</mark>${escapeHtml(name.slice(index + query.length))}`;
}

function renderRow(major, index) {
  const favorite = state.favorites.has(major.code);
  const marker = DISCIPLINE_MARKS[major.disciplineCode] || major.discipline.slice(0, 1);
  return `<tr class="major-row ${index % 2 ? "row-alt" : ""}" data-code="${escapeHtml(major.code)}" tabindex="0" aria-label="查看${escapeHtml(major.name)}">
    <td class="code-cell">
      <span class="code-text">${escapeHtml(major.code)}</span>
      ${major.oldCode ? `<span class="old-code" title="原专业代码">原 ${escapeHtml(major.oldCode)}</span>` : ""}
    </td>
    <td class="name-cell">
      <div class="name-line">
        <span class="row-marker mark-${escapeHtml(major.disciplineCode)}" aria-hidden="true">${marker}</span>
        <span class="major-name">${highlightName(major.name)}</span>
        <button class="row-star ${favorite ? "is-favorite" : ""}" type="button" data-fav-code="${escapeHtml(major.code)}" aria-label="${favorite ? "取消收藏" : "收藏"}${escapeHtml(major.name)}" title="${favorite ? "取消收藏" : "收藏"}">${favorite ? "★" : "☆"}</button>
      </div>
      ${major.oldCode ? '<span class="name-sub">2026 目录代码已更新</span>' : ""}
    </td>
    <td class="category-cell"><span class="category-link">${escapeHtml(major.category || "未分类")}</span></td>
    <td class="attr-cell"><span class="attr-pill ${attrClass(major.attr)}">${escapeHtml(attrShort(major.attr))}</span></td>
    <td class="degree-cell">${escapeHtml(major.degree)}</td>
    <td class="row-action"><span class="row-arrow" aria-hidden="true">→</span></td>
  </tr>`;
}

function renderResults() {
  const total = state.filtered.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (state.page > pages) state.page = pages;
  const start = (state.page - 1) * PAGE_SIZE;
  const rows = state.filtered.slice(start, start + PAGE_SIZE);

  const disciplineName = state.discipline === "all"
    ? "全部门类"
    : (uniqueDisciplines().find((item) => item.code === state.discipline)?.name || "全部门类");
  const categoryName = state.category === "all"
    ? "全部专业类"
    : (categoriesForDiscipline().find((item) => item.code === state.category)?.name || "全部专业类");
  const scope = state.query.trim() ? `检索 “${state.query.trim()}”` : `${disciplineName} · ${categoryName}`;
  els.resultSummary.innerHTML = `<strong>${total}</strong> 个匹配专业 <span class="summary-divider">/</span> <span class="summary-scope">${escapeHtml(scope)}</span>`;

  els.majorListBody.innerHTML = rows.map(renderRow).join("");
  els.majorList.hidden = rows.length === 0;
  els.pagination.hidden = total <= PAGE_SIZE;
  els.pageInfo.textContent = `${state.page} / ${pages}`;
  els.pagePrev.disabled = state.page <= 1;
  els.pageNext.disabled = state.page >= pages;

  els.emptyState.hidden = total !== 0;
  if (total === 0) {
    if (state.favoritesOnly && state.favorites.size === 0) {
      els.emptyTitle.textContent = "还没有收藏专业";
      els.emptyCopy.textContent = "在专业列表或详情中点击星标，即可把关注的专业留在这里。";
    } else {
      els.emptyTitle.textContent = "没有找到匹配专业";
      els.emptyCopy.textContent = "试试更短的关键词、专业代码，或清除当前门类与专业类筛选。";
    }
  }
  renderRecent();
}

function renderRecent() {
  const recent = state.recent.map(getMajor).filter(Boolean).slice(0, 4);
  els.recentEmpty.innerHTML = recent.length
    ? `<div class="recent-label">最近查看</div><div class="recent-list">${recent.map((major) => `
        <button class="recent-item" type="button" data-code="${escapeHtml(major.code)}">
          <span class="recent-code">${escapeHtml(major.code)}</span>
          <span class="recent-name">${escapeHtml(major.name)}</span>
          <span aria-hidden="true">→</span>
        </button>`).join("")}</div>`
    : '<span class="recent-placeholder">最近查看的专业会显示在这里</span>';
}

function setSearch(value) {
  state.query = value;
  els.searchInput.value = value;
  els.clearSearch.hidden = !value;
  applyFilters();
}

function clearFilters() {
  state.query = "";
  state.discipline = "all";
  state.category = "all";
  state.attr = "all";
  state.favoritesOnly = false;
  state.sort = "catalog";
  els.searchInput.value = "";
  els.clearSearch.hidden = true;
  els.attrSelect.value = "all";
  els.sortSelect.value = "catalog";
  applyFilters();
  els.searchInput.focus();
}

function selectDiscipline(code) {
  state.discipline = code;
  state.category = "all";
  applyFilters();
}

function openDetail(code, { push = true } = {}) {
  const major = getMajor(code);
  if (!major) return;
  state.selectedCode = code;
  if (state.recent[0] !== code) {
    state.recent = [code, ...state.recent.filter((item) => item !== code)].slice(0, 12);
    writeStored(RECENT_KEY, state.recent);
  }
  renderDetail(major);
  els.detailPanel.classList.add("is-open");
  els.detailPanel.setAttribute("aria-hidden", "false");
  els.panelBackdrop.hidden = false;
  document.body.classList.add("panel-open");
  if (push) {
    safeHistoryUpdate(urlWithState(`major=${encodeURIComponent(code)}`, true));
  }
  setTimeout(() => els.detailClose.focus(), 50);
  renderRecent();
}

function closeDetail({ push = true } = {}) {
  state.selectedCode = null;
  els.detailPanel.classList.remove("is-open");
  els.detailPanel.setAttribute("aria-hidden", "true");
  els.panelBackdrop.hidden = true;
  document.body.classList.remove("panel-open");
  if (push) safeHistoryUpdate(urlWithState());
}

function relatedMajors(major) {
  return state.majors
    .filter((item) => item.categoryCode === major.categoryCode && item.code !== major.code)
    .slice(0, 6);
}

function renderDetail(major) {
  const favorite = state.favorites.has(major.code);
  const related = relatedMajors(major);
  const attrDescription = {
    "基本专业": "目录中的基本专业，是学科基础相对成熟、社会需求相对稳定的专业。",
    "特设专业": "为满足经济社会发展特殊需求而设置的专业，通常与新兴行业或交叉领域相关。",
    "国家控制布点": "国家控制布点专业，设置与招生规模受到行业需求和办学条件等因素约束。",
    "特设·国家控制": "兼具特设专业与国家控制布点属性，设置与招生通常有更明确的行业要求。",
  }[major.attr] || "专业属性以教育部目录标注为准。";

  els.detailBody.innerHTML = `
    <div class="detail-head">
      <div class="detail-breadcrumb">${escapeHtml(major.discipline)} <span>/</span> ${escapeHtml(major.category || "未分类")}</div>
      <div class="detail-title-row">
        <h2 id="detailTitle">${escapeHtml(major.name)}</h2>
        <span class="detail-code">${escapeHtml(major.code)}</span>
      </div>
      <div class="detail-badges">
        <span class="attr-pill ${attrClass(major.attr)}">${escapeHtml(attrShort(major.attr))}</span>
        <span class="detail-badge">${escapeHtml(major.discipline)}门类</span>
        ${major.oldCode ? `<span class="detail-badge changed">原 ${escapeHtml(major.oldCode)}</span>` : ""}
      </div>
    </div>
    <div class="detail-meta-grid">
      <div class="meta-box"><span class="meta-label">专业代码</span><span class="meta-value mono">${escapeHtml(major.code)}</span></div>
      <div class="meta-box"><span class="meta-label">专业类</span><span class="meta-value">${escapeHtml(major.category || "未分类")}</span></div>
      <div class="meta-box"><span class="meta-label">学科门类</span><span class="meta-value">${escapeHtml(major.discipline)}</span></div>
      <div class="meta-box"><span class="meta-label">目录属性</span><span class="meta-value">${escapeHtml(major.attr || "未标注")}</span></div>
    </div>
    <section class="detail-section">
      <h3>学位授予</h3>
      <p class="degree-copy">${escapeHtml(major.degree)}</p>
    </section>
    <section class="detail-section">
      <h3>目录说明</h3>
      <p>${escapeHtml(attrDescription)}</p>
      <p class="detail-note">专业代码末位的 T 表示特设专业，K 表示国家控制布点专业；TK 表示同时具有两种属性。</p>
    </section>
    <section class="detail-section code-explain">
      <h3>代码拆解</h3>
      <div class="code-parts">
        <div><span class="code-part">${escapeHtml(major.code.slice(0, 2))}</span><span>门类</span></div>
        <div><span class="code-part">${escapeHtml(major.code.slice(2, 4))}</span><span>专业类</span></div>
        <div><span class="code-part">${escapeHtml(major.code.slice(4, 6))}</span><span>专业序号</span></div>
        <div><span class="code-part">${escapeHtml(major.code.slice(6) || "—")}</span><span>属性后缀</span></div>
      </div>
    </section>
    ${related.length ? `<section class="detail-section related-section">
      <h3>同专业类</h3>
      <div class="related-list">${related.map((item) => `
        <button class="related-item" type="button" data-code="${escapeHtml(item.code)}">
          <span>${escapeHtml(item.name)}</span><span class="related-code">${escapeHtml(item.code)}</span>
        </button>`).join("")}</div>
    </section>` : ""}
    <section class="detail-section source-section">
      <h3>目录口径</h3>
      <p>数据来源：${escapeHtml(state.meta.source)}。具体招生专业、培养方向与授予学位，以高校当年公布为准。</p>
      ${major.oldCode ? `<p class="detail-note">该专业代码在 2026 目录中调整，原代码为 ${escapeHtml(major.oldCode)}。</p>` : ""}
    </section>`;
  els.favoriteButton.classList.toggle("is-active", favorite);
  els.favoriteButton.innerHTML = `${favorite ? "★" : "☆"} <span>${favorite ? "已收藏" : "收藏专业"}</span>`;
}

function toggleFavorite(code) {
  if (state.favorites.has(code)) state.favorites.delete(code);
  else state.favorites.add(code);
  writeStored(FAVORITES_KEY, [...state.favorites]);
  updateFavoritesButton();
  if (state.selectedCode) {
    const selected = getMajor(state.selectedCode);
    if (selected) renderDetail(selected);
  }
  applyFilters({ resetPage: false });
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add("is-visible");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => els.toast.classList.remove("is-visible"), 2200);
}

async function copyMajorCode() {
  if (!state.selectedCode) return;
  const code = state.selectedCode;
  try {
    await navigator.clipboard.writeText(code);
  } catch (_) {
    const textarea = document.createElement("textarea");
    textarea.value = code;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
  }
  showToast(`已复制专业代码 ${code}`);
}

function downloadCSV() {
  const rows = state.filtered;
  if (!rows.length) {
    showToast("当前没有可导出的结果");
    return;
  }
  const csvEscape = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const content = [
    ["专业代码", "专业名称", "学科门类", "专业类", "目录属性", "学位授予", "原专业代码"],
    ...rows.map((major) => [
      major.code, major.name, major.discipline, major.category,
      major.attr, major.degree, major.oldCode,
    ]),
  ].map((row) => row.map(csvEscape).join(",")).join("\r\n");
  const blob = new Blob([`\uFEFF${content}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `本科专业目录-${state.meta.edition}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showToast(`已导出 ${rows.length} 条专业记录`);
}

function urlWithState(hashValue = "", detailed = false) {
  const params = new URLSearchParams();
  if (state.query.trim()) params.set("q", state.query.trim());
  if (state.discipline !== "all") params.set("d", state.discipline);
  if (state.category !== "all") params.set("c", state.category);
  if (state.attr !== "all") params.set("a", state.attr);
  if (state.favoritesOnly) params.set("fav", "1");
  const hash = detailed ? `#${hashValue}` : (state.selectedCode ? `#major=${encodeURIComponent(state.selectedCode)}` : "");
  return `${window.location.pathname}${params.toString() ? `?${params}` : ""}${hash}`;
}

function safeHistoryUpdate(url) {
  try {
    history.replaceState(null, "", url);
  } catch (_) {
    // Some browsers restrict file:// history updates; filtering still works.
  }
}

function syncUrl() {
  if (document.readyState !== "complete") return;
  safeHistoryUpdate(urlWithState());
}

function readUrl() {
  const params = new URLSearchParams(window.location.search);
  const discipline = params.get("d") || "all";
  const attr = params.get("a") || "all";
  state.query = params.get("q") || "";
  state.discipline = uniqueDisciplines().some((item) => item.code === discipline) ? discipline : "all";
  state.category = params.get("c") || "all";
  state.attr = ["基本专业", "特设专业", "国家控制布点", "特设·国家控制"].includes(attr) ? attr : "all";
  state.favoritesOnly = params.get("fav") === "1";
  els.searchInput.value = state.query;
  els.clearSearch.hidden = !state.query;
  els.attrSelect.value = state.attr;
  els.sortSelect.value = state.sort;
}

function renderStats() {
  els.statMajors.textContent = state.majors.length;
  els.statDisciplines.textContent = uniqueDisciplines().length;
  els.statCategories.textContent = new Set(state.majors.map((major) => major.categoryCode)).size;
  document.getElementById("editionBadge").textContent = `${state.meta.edition} 年版`;
  els.footerSource.textContent = `${state.meta.source} · ${state.meta.publishedAt}`;
  els.footerNote.textContent = state.meta.note;
}

function debounce(fn, wait = 90) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

function bindEvents() {
  const search = debounce(() => applyFilters());
  els.searchInput.addEventListener("input", (event) => {
    state.query = event.target.value;
    els.clearSearch.hidden = !state.query;
    search();
  });
  els.searchInput.addEventListener("keydown", (event) => {
    if (event.key === "Escape") setSearch("");
  });
  els.emptyReset.addEventListener("click", clearFilters);
  els.clearSearch.addEventListener("click", () => {
    setSearch("");
    els.searchInput.focus();
  });
  els.resetFilters.addEventListener("click", clearFilters);
  els.categorySelect.addEventListener("change", (event) => {
    state.category = event.target.value;
    applyFilters();
  });
  els.attrSelect.addEventListener("change", (event) => {
    state.attr = event.target.value;
    applyFilters();
  });
  els.sortSelect.addEventListener("change", (event) => {
    state.sort = event.target.value;
    applyFilters();
  });
  els.favoritesToggle.addEventListener("click", () => {
    state.favoritesOnly = !state.favoritesOnly;
    applyFilters();
  });
  els.disciplineNav.addEventListener("click", (event) => {
    const button = event.target.closest("[data-discipline]");
    if (button) selectDiscipline(button.dataset.discipline);
  });
  els.activeFilters.addEventListener("click", (event) => {
    const clear = event.target.closest("#clearAllChips");
    if (clear) {
      clearFilters();
      return;
    }
    const chip = event.target.closest("[data-chip]");
    if (!chip) return;
    const type = chip.dataset.chip;
    if (type === "query") setSearch("");
    if (type === "discipline") {
      state.discipline = "all";
      state.category = "all";
      applyFilters();
    }
    if (type === "category") {
      state.category = "all";
      applyFilters();
    }
    if (type === "attr") {
      state.attr = "all";
      els.attrSelect.value = "all";
      applyFilters();
    }
    if (type === "favorites") {
      state.favoritesOnly = false;
      applyFilters();
    }
  });
  els.majorListBody.addEventListener("click", (event) => {
    const star = event.target.closest("[data-fav-code]");
    if (star) {
      event.stopPropagation();
      toggleFavorite(star.dataset.favCode);
      return;
    }
    const row = event.target.closest("[data-code]");
    if (row) openDetail(row.dataset.code);
  });
  els.majorListBody.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const row = event.target.closest("[data-code]");
    if (row) {
      event.preventDefault();
      openDetail(row.dataset.code);
    }
  });
  els.pagination.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    if (button.id === "pagePrev") state.page = Math.max(1, state.page - 1);
    if (button.id === "pageNext") state.page += 1;
    renderResults();
    els.majorList.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  els.detailClose.addEventListener("click", () => closeDetail());
  els.panelBackdrop.addEventListener("click", () => closeDetail());
  els.favoriteButton.addEventListener("click", () => {
    if (state.selectedCode) toggleFavorite(state.selectedCode);
  });
  els.copyButton.addEventListener("click", copyMajorCode);
  els.downloadButton.addEventListener("click", downloadCSV);
  els.detailBody.addEventListener("click", (event) => {
    const related = event.target.closest(".related-item[data-code]");
    if (related) openDetail(related.dataset.code);
  });
  els.recentEmpty.addEventListener("click", (event) => {
    const item = event.target.closest(".recent-item[data-code]");
    if (item) openDetail(item.dataset.code);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.selectedCode) closeDetail();
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      els.searchInput.focus();
      els.searchInput.select();
    }
    if (event.key === "/" && document.activeElement !== els.searchInput) {
      event.preventDefault();
      els.searchInput.focus();
    }
  });
  window.addEventListener("popstate", () => {
    const hash = window.location.hash;
    if (hash.startsWith("#major=")) openDetail(decodeURIComponent(hash.slice(7)), { push: false });
    else closeDetail({ push: false });
  });
}

async function loadCatalog() {
  if (window.MAJOR_CATALOG_DATA && Array.isArray(window.MAJOR_CATALOG_DATA.majors)) {
    return window.MAJOR_CATALOG_DATA;
  }
  const response = await fetch("../data/majors-2026.json");
  if (!response.ok) throw new Error(`目录数据加载失败（${response.status}）`);
  return response.json();
}

async function init() {
  cacheElements();
  state.favorites = new Set(readStored(FAVORITES_KEY, []));
  state.recent = readStored(RECENT_KEY, []);
  try {
    const payload = await loadCatalog();
    state.meta = payload.meta;
    state.majors = payload.majors.map((major, index) => ({
      ...major,
      _index: index,
      _search: buildHaystack(major),
    }));
    renderStats();
    readUrl();
    applyFilters();
    bindEvents();
    updateFavoritesButton();
    const hash = window.location.hash;
    if (hash.startsWith("#major=")) openDetail(decodeURIComponent(hash.slice(7)), { push: false });
    els.loading.hidden = true;
    els.appShell.hidden = false;
  } catch (error) {
    els.loading.innerHTML = `<div class="load-error"><strong>目录暂时无法加载</strong><span>${escapeHtml(error.message)}</span><span>请确认目录文件完整，或从本地静态服务器打开此页面。</span></div>`;
    console.error(error);
  }
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
