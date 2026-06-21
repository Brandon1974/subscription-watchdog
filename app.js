'use strict';

const ACCESS_CODE  = 'watchdog2024';
const STORAGE_KEY  = 'sw_subscriptions_v1';

let subs           = [];
let sortBy         = 'name';
let sortDir        = 1;
let pendingDeleteId = null;

// ── Storage ─────────────────────────────────────────────────
function loadData() {
  try {
    subs = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  } catch {
    subs = [];
  }
}

function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(subs));
}

// ── Auth ─────────────────────────────────────────────────────
function isAuthed() {
  return sessionStorage.getItem('sw_authed') === '1';
}

function setAuthed() {
  sessionStorage.setItem('sw_authed', '1');
}

document.getElementById('gateForm').addEventListener('submit', function (e) {
  e.preventDefault();
  const code = document.getElementById('accessCode').value;
  if (code === ACCESS_CODE) {
    setAuthed();
    showApp();
  } else {
    document.getElementById('gateError').classList.remove('hidden');
    document.getElementById('accessCode').value = '';
    document.getElementById('accessCode').focus();
  }
});

function showApp() {
  document.getElementById('gate').classList.add('hidden');
  document.getElementById('app').classList.remove('hidden');
  render();
}

// ── Helpers ──────────────────────────────────────────────────
function monthlyEquiv(sub) {
  return sub.billing === 'yearly' ? sub.cost / 12 : sub.cost;
}

function yearlyEquiv(sub) {
  return sub.billing === 'monthly' ? sub.cost * 12 : sub.cost;
}

function daysUntil(dateStr) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(dateStr + 'T00:00:00');
  return Math.round((target - today) / 86400000);
}

function isUnused(sub) {
  if (!sub.lastUsed) return true;
  const daysSince = Math.round((Date.now() - new Date(sub.lastUsed).getTime()) / 86400000);
  return daysSince >= 30;
}

function fmtCurrency(n) {
  return '$' + n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function fmtDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function genId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function categoryBadge(cat) {
  const cls = {
    'AI Tool'  : 'badge-ai',
    'SaaS'     : 'badge-saas',
    'Streaming': 'badge-streaming',
    'Other'    : 'badge-other',
  };
  return `<span class="badge ${cls[cat] || 'badge-other'}">${escHtml(cat)}</span>`;
}

function sortedSubs() {
  return [...subs].sort((a, b) => {
    if (sortBy === 'cost')    return (monthlyEquiv(a) - monthlyEquiv(b)) * sortDir;
    if (sortBy === 'renewal') return (new Date(a.renewalDate) - new Date(b.renewalDate)) * sortDir;
    return a.name.localeCompare(b.name) * sortDir;
  });
}

// ── Render ───────────────────────────────────────────────────
function renderStats() {
  const monthly = subs.reduce((s, sub) => s + monthlyEquiv(sub), 0);
  const yearly  = subs.reduce((s, sub) => s + yearlyEquiv(sub), 0);
  document.getElementById('monthlySpend').textContent = fmtCurrency(monthly);
  document.getElementById('yearlySpend').textContent  = fmtCurrency(yearly);
  document.getElementById('subCount').textContent     = subs.length;
}

function renderRenewals() {
  const section  = document.getElementById('renewalsSection');
  const list     = document.getElementById('renewalsList');
  const upcoming = subs
    .filter(s => { const d = daysUntil(s.renewalDate); return d >= 0 && d <= 7; })
    .sort((a, b) => daysUntil(a.renewalDate) - daysUntil(b.renewalDate));

  if (!upcoming.length) { section.classList.add('hidden'); return; }

  section.classList.remove('hidden');
  list.innerHTML = upcoming.map(s => {
    const d    = daysUntil(s.renewalDate);
    const when = d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : `In ${d} days`;
    const cost = s.billing === 'yearly'
      ? fmtCurrency(s.cost) + '/yr'
      : fmtCurrency(s.cost) + '/mo';
    return `
      <div class="renewal-item">
        <div>
          <div class="renewal-name">${escHtml(s.name)}</div>
          <div class="renewal-date">${when} &middot; ${fmtDate(s.renewalDate)}</div>
        </div>
        <span class="renewal-cost">${cost}</span>
      </div>`;
  }).join('');
}

function renderTable() {
  const tbody  = document.getElementById('subTableBody');
  const empty  = document.getElementById('emptyState');
  const table  = document.getElementById('subTable');

  if (!subs.length) {
    empty.classList.remove('hidden');
    table.classList.add('hidden');
    return;
  }

  empty.classList.add('hidden');
  table.classList.remove('hidden');

  tbody.innerHTML = sortedSubs().map(s => {
    const d = daysUntil(s.renewalDate);
    const renewalCell = d >= 0 && d <= 7
      ? `<span class="renewal-soon">${fmtDate(s.renewalDate)} &nbsp;⚠️</span>`
      : `<span>${fmtDate(s.renewalDate)}</span>`;

    const costCell = s.billing === 'yearly'
      ? `${fmtCurrency(s.cost)}<span style="color:var(--text-muted);font-size:11px">/yr</span>`
      : `${fmtCurrency(s.cost)}<span style="color:var(--text-muted);font-size:11px">/mo</span>`;

    const unusedFlag = isUnused(s)
      ? `<span class="unused-flag">⚠ Unused 30d+</span>`
      : '';

    const lastUsedCell = s.lastUsed ? fmtDate(s.lastUsed) : '<span style="color:var(--text-muted)">Never</span>';

    return `
      <tr>
        <td><span class="sub-name">${escHtml(s.name)}</span>${unusedFlag}</td>
        <td>${categoryBadge(s.category)}</td>
        <td>${costCell}</td>
        <td>${renewalCell}</td>
        <td>${lastUsedCell}</td>
        <td>
          <div class="action-btns">
            <button class="btn btn-sm btn-used"
              data-action="used" data-id="${escHtml(s.id)}"
              title="Record that you used this today">✓ Used Today</button>
            <button class="btn-icon"
              data-action="edit" data-id="${escHtml(s.id)}"
              title="Edit">✏️</button>
            <button class="btn-icon danger"
              data-action="delete" data-id="${escHtml(s.id)}"
              title="Delete">🗑</button>
          </div>
        </td>
      </tr>`;
  }).join('');
}

function render() {
  renderStats();
  renderRenewals();
  renderTable();
}

// ── Table event delegation ───────────────────────────────────
document.getElementById('subTableBody').addEventListener('click', function (e) {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const { action, id } = btn.dataset;
  if (action === 'used')   markUsed(id);
  if (action === 'edit')   openEditModal(id);
  if (action === 'delete') openConfirmDelete(id);
});

// ── CRUD ─────────────────────────────────────────────────────
function markUsed(id) {
  const sub = subs.find(s => s.id === id);
  if (!sub) return;
  sub.lastUsed = new Date().toISOString().split('T')[0];
  saveData();
  render();
}

function openConfirmDelete(id) {
  const sub = subs.find(s => s.id === id);
  if (!sub) return;
  pendingDeleteId = id;
  document.getElementById('confirmText').textContent =
    `Are you sure you want to delete "${sub.name}"? This cannot be undone.`;
  document.getElementById('confirmModal').classList.remove('hidden');
}

document.getElementById('confirmCancel').addEventListener('click', closeConfirm);
document.getElementById('confirmOverlay').addEventListener('click', closeConfirm);

document.getElementById('confirmDelete').addEventListener('click', function () {
  if (pendingDeleteId) {
    subs = subs.filter(s => s.id !== pendingDeleteId);
    saveData();
    render();
  }
  closeConfirm();
});

function closeConfirm() {
  document.getElementById('confirmModal').classList.add('hidden');
  pendingDeleteId = null;
}

// ── Modal ────────────────────────────────────────────────────
function openAddModal() {
  document.getElementById('modalTitle').textContent = 'Add Subscription';
  document.getElementById('subForm').reset();
  document.getElementById('subId').value = '';
  document.getElementById('subRenewal').value = new Date().toISOString().split('T')[0];
  document.getElementById('formError').classList.add('hidden');
  document.getElementById('modal').classList.remove('hidden');
  setTimeout(() => document.getElementById('subName').focus(), 50);
}

function openEditModal(id) {
  const sub = subs.find(s => s.id === id);
  if (!sub) return;
  document.getElementById('modalTitle').textContent = 'Edit Subscription';
  document.getElementById('subId').value        = sub.id;
  document.getElementById('subName').value      = sub.name;
  document.getElementById('subCost').value      = sub.cost;
  document.getElementById('subBilling').value   = sub.billing;
  document.getElementById('subRenewal').value   = sub.renewalDate;
  document.getElementById('subCategory').value  = sub.category;
  document.getElementById('formError').classList.add('hidden');
  document.getElementById('modal').classList.remove('hidden');
  setTimeout(() => document.getElementById('subName').focus(), 50);
}

function closeModal() {
  document.getElementById('modal').classList.add('hidden');
}

document.getElementById('addBtn').addEventListener('click', openAddModal);
document.getElementById('modalClose').addEventListener('click', closeModal);
document.getElementById('modalCancel').addEventListener('click', closeModal);
document.getElementById('modalOverlay').addEventListener('click', closeModal);

document.getElementById('subForm').addEventListener('submit', function (e) {
  e.preventDefault();

  const name    = document.getElementById('subName').value.trim();
  const costRaw = document.getElementById('subCost').value;
  const cost    = parseFloat(costRaw);

  if (!name || isNaN(cost) || cost < 0) {
    document.getElementById('formError').classList.remove('hidden');
    return;
  }

  document.getElementById('formError').classList.add('hidden');

  const id   = document.getElementById('subId').value;
  const data = {
    name,
    cost,
    billing    : document.getElementById('subBilling').value,
    renewalDate: document.getElementById('subRenewal').value,
    category   : document.getElementById('subCategory').value,
  };

  if (id) {
    const sub = subs.find(s => s.id === id);
    if (sub) Object.assign(sub, data);
  } else {
    subs.push({
      id        : genId(),
      ...data,
      lastUsed  : null,
      createdAt : new Date().toISOString(),
    });
  }

  saveData();
  render();
  closeModal();
});

// ── Sort buttons ─────────────────────────────────────────────
document.querySelectorAll('.sort-btn').forEach(btn => {
  btn.addEventListener('click', function () {
    const newSort = this.dataset.sort;
    if (sortBy === newSort) {
      sortDir *= -1;
    } else {
      sortBy  = newSort;
      sortDir = 1;
    }
    document.querySelectorAll('.sort-btn').forEach(b => b.classList.remove('active'));
    this.classList.add('active');
    renderTable();
  });
});

// ── Keyboard: Escape closes modals ───────────────────────────
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Escape') return;
  if (!document.getElementById('modal').classList.contains('hidden'))        closeModal();
  if (!document.getElementById('confirmModal').classList.contains('hidden')) closeConfirm();
});

// ── Init ─────────────────────────────────────────────────────
loadData();
if (isAuthed()) {
  showApp();
} else {
  setTimeout(() => document.getElementById('accessCode').focus(), 100);
}
