(() => {
  'use strict';

  const API_BASE = '/api';

  const CATEGORIES = [
    'Electrical',
    'Plumbing',
    'Network',
    'Classroom',
    'Maintenance',
    'Other'
  ];

  const VIEW_META = {
    overview: {
      title: 'Overview',
      subtitle: 'Live summary of campus maintenance and student reports.',
      showStats: true
    },
    report: {
      title: 'Report Issue',
      subtitle: 'Submit a new campus problem for the administration team.',
      showStats: false
    },
    track: {
      title: 'Track Issues',
      subtitle: 'Browse, filter, and follow reported issues in real time.',
      showStats: false
    }
  };

  const state = {
    activeView: 'overview',
    issues: [],
    stats: {
      total: 0,
      pending: 0,
      inProgress: 0,
      resolved: 0,
      byCategory: Object.fromEntries(
        CATEGORIES.map(c => [c, 0])
      )
    },
    loading: false,
    trackFilters: {
      search: '',
      category: 'All',
      status: 'All'
    },
    highlightedIssueId: null,
    openDetailId: null
  };

  // DOM References

  const el = {
    sidebar: document.getElementById('sidebar'),
    sidebarBackdrop: document.getElementById('sidebarBackdrop'),
    menuToggleBtn: document.getElementById('menuToggleBtn'),
    sidebarCloseBtn: document.getElementById('sidebarCloseBtn'),
    navItems: document.querySelectorAll('.nav-item[data-view]'),
    navTotalBadge: document.getElementById('navTotalBadge'),

    pageTitle: document.getElementById('pageTitle'),
    pageSubtitle: document.getElementById('pageSubtitle'),
    refreshBtn: document.getElementById('refreshBtn'),
    quickReportBtn: document.getElementById('quickReportBtn'),

    liveStatusPill: document.getElementById('liveStatusPill'),
    liveStatusText: document.getElementById('liveStatusText'),
    sidebarConnDot: document.getElementById('sidebarConnDot'),
    sidebarConnText: document.getElementById('sidebarConnText'),

    globalErrorBanner: document.getElementById('globalErrorBanner'),
    globalErrorMessage: document.getElementById('globalErrorMessage'),
    retryLoadBtn: document.getElementById('retryLoadBtn'),

    statsSection: document.getElementById('statsSection'),
    statTotal: document.getElementById('statTotal'),
    statPending: document.getElementById('statPending'),
    statInProgress: document.getElementById('statInProgress'),
    statResolved: document.getElementById('statResolved'),
    statCards: document.querySelectorAll('.stat-card'),

    recentIssuesContainer: document.getElementById('recentIssuesContainer'),
    categoryBreakdown: document.getElementById('categoryBreakdown'),

    issueForm: document.getElementById('issueForm'),
    studentNameInput: document.getElementById('studentName'),
    categorySelect: document.getElementById('category'),
    titleInput: document.getElementById('title'),
    descriptionInput: document.getElementById('description'),
    descCharCount: document.getElementById('descCharCount'),
    formAlert: document.getElementById('formAlert'),
    resetFormBtn: document.getElementById('resetFormBtn'),
    submitIssueBtn: document.getElementById('submitIssueBtn'),

    trackCountLabel: document.getElementById('trackCountLabel'),
    trackSearchInput: document.getElementById('trackSearchInput'),
    trackCategoryFilter: document.getElementById('trackCategoryFilter'),
    trackStatusFilter: document.getElementById('trackStatusFilter'),
    trackClearFiltersBtn: document.getElementById('trackClearFiltersBtn'),
    trackIssuesContainer: document.getElementById('trackIssuesContainer'),

    detailModal: document.getElementById('detailModal'),
    detailModalBadges: document.getElementById('detailModalBadges'),
    detailModalTitle: document.getElementById('detailModalTitle'),
    detailModalDescription: document.getElementById('detailModalDescription'),
    detailModalStudent: document.getElementById('detailModalStudent'),
    detailModalCreated: document.getElementById('detailModalCreated'),
    detailModalUpdated: document.getElementById('detailModalUpdated'),
    detailModalId: document.getElementById('detailModalId'),
    closeDetailModalBtn: document.getElementById('closeDetailModalBtn'),
    detailCloseBtn: document.getElementById('detailCloseBtn'),

    toastContainer: document.getElementById('toastContainer')
  };

  // Helpers

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function statusBadgeClass(status) {
    const slug = String(status)
      .toLowerCase()
      .replace(/\s+/g, '-');

    return `badge badge-status-${slug}`;
  }

  function categoryBadgeClass(category) {
    const slug = String(category)
      .toLowerCase()
      .replace(/\s+/g, '-');

    return `badge badge-cat-${slug}`;
  }

  function formatDate(dateString) {
    if (!dateString) return '-';

    const date = new Date(dateString);

    if (Number.isNaN(date.getTime())) return '-';

    return date.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  // Toast Notifications

  function showToast(message, type = 'info') {
    const toast = document.createElement('div');

    toast.className = `toast toast-${type}`;

    toast.innerHTML = `
      <span>${escapeHtml(message)}</span>
      <button class="toast-close"
              type="button"
              aria-label="Dismiss notification">
        &times;
      </button>
    `;

    const closeBtn = toast.querySelector('.toast-close');

    const removeToast = () => {
      if (toast.parentNode) {
        toast.parentNode.removeChild(toast);
      }
    };

    closeBtn.addEventListener('click', removeToast);

    el.toastContainer.appendChild(toast);

    setTimeout(removeToast, 4500);
  }

  function showGlobalError(message) {
    el.globalErrorMessage.textContent = message;

    el.globalErrorBanner.classList.remove('hidden');
  }

  function hideGlobalError() {
    el.globalErrorBanner.classList.add('hidden');
  }

  function setButtonLoading(button, isLoading) {
    button.disabled = isLoading;

    const spinner = button.querySelector('.btn-spinner');

    if (spinner) {
      spinner.classList.toggle('hidden', !isLoading);
    }
  }

  // Connection Status

  function setConnectionStatus(mode) {
    const map = {
      live: {
        pillClass: 'status-pill status-live',
        pillText: 'Live',
        dotClass: 'conn-dot conn-live',
        sideText: 'Connected'
      },

      connecting: {
        pillClass: 'status-pill status-connecting',
        pillText: 'Connecting',
        dotClass: 'conn-dot conn-connecting',
        sideText: 'Connecting...'
      },

      offline: {
        pillClass: 'status-pill status-offline',
        pillText: 'Offline',
        dotClass: 'conn-dot conn-offline',
        sideText: 'Disconnected'
      }
    };

    const cfg = map[mode] || map.offline;

    el.liveStatusPill.className = cfg.pillClass;
    el.liveStatusText.textContent = cfg.pillText;
    el.sidebarConnDot.className = cfg.dotClass;
    el.sidebarConnText.textContent = cfg.sideText;
  }

  // API Requests

  async function apiRequest(path, options = {}) {
    const response = await fetch(`${API_BASE}${path}`, {
      ...options,

      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    });

    let data = null;

    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok) {
      const error = new Error(
        (data && (
          data.error ||
          (Array.isArray(data.details) && data.details[0])
        )) ||
        `Request failed with status ${response.status}`
      );

      error.status = response.status;

      error.details =
        data && Array.isArray(data.details)
          ? data.details
          : [];

      throw error;
    }

    return data;
  }

  // Navigation

  function openSidebar() {
    el.sidebar.classList.add('open');
    el.sidebarBackdrop.classList.add('open');
  }

  function closeSidebar() {
    el.sidebar.classList.remove('open');
    el.sidebarBackdrop.classList.remove('open');
  }

  function switchView(viewName) {
    if (!Object.prototype.hasOwnProperty.call(
      VIEW_META, viewName
    )) return;

    state.activeView = viewName;

    el.navItems.forEach(btn => {
      btn.classList.toggle(
        'active',
        btn.dataset.view === viewName
      );
    });

    Object.keys(VIEW_META).forEach(key => {
      const section = document.getElementById(`view-${key}`);

      if (section) {
        section.classList.toggle(
          'hidden',
          key !== viewName
        );
      }
    });

    const meta = VIEW_META[viewName];

    el.pageTitle.textContent = meta.title;
    el.pageSubtitle.textContent = meta.subtitle;

    el.statsSection.classList.toggle(
      'hidden',
      !meta.showStats
    );

    closeSidebar();
    renderAll();
  }

  // Filter Complaints

  function filterIssues(issues, filters) {
    const search = filters.search.trim().toLowerCase();

    return issues.filter(issue => {

      if (
        filters.category !== 'All' &&
        issue.category !== filters.category
      ) {
        return false;
      }

      if (
        filters.status !== 'All' &&
        issue.status !== filters.status
      ) {
        return false;
      }

      if (search) {
        const haystack =
          `${issue.title} ${issue.description} ${issue.studentName}`
            .toLowerCase();

        if (!haystack.includes(search)) {
          return false;
        }
      }

      return true;
    });
  }

  // Calculate Statistics

  function recomputeLocalStatsFromIssues() {
    const stats = {
      total: state.issues.length,
      pending: 0,
      inProgress: 0,
      resolved: 0,

      byCategory: Object.fromEntries(
        CATEGORIES.map(c => [c, 0])
      )
    };

    for (const issue of state.issues) {

      if (issue.status === 'Pending') {
        stats.pending += 1;
      }

      else if (issue.status === 'In Progress') {
        stats.inProgress += 1;
      }

      else if (issue.status === 'Resolved') {
        stats.resolved += 1;
      }

      if (
        Object.prototype.hasOwnProperty.call(
          stats.byCategory,
          issue.category
        )
      ) {
        stats.byCategory[issue.category] += 1;
      }
    }

    state.stats = stats;
  }

  // Render Dashboard Statistics

  function renderStats() {
    el.statTotal.textContent =
      String(state.stats.total ?? 0);

    el.statPending.textContent =
      String(state.stats.pending ?? 0);

    el.statInProgress.textContent =
      String(state.stats.inProgress ?? 0);

    el.statResolved.textContent =
      String(state.stats.resolved ?? 0);

    el.navTotalBadge.textContent =
      String(state.stats.total ?? 0);
  }

  // Category Breakdown

  function renderCategoryBreakdown() {
    const byCategory = state.stats.byCategory || {};
    const total = state.stats.total || 0;

    if (total === 0) {
      el.categoryBreakdown.innerHTML = `
        <div class="empty-state" style="padding:28px 16px;">
          <p>No category data yet. Submitted issues will appear here.</p>
        </div>
      `;

      return;
    }

    el.categoryBreakdown.innerHTML = CATEGORIES.map(cat => {
      const count = byCategory[cat] || 0;

      const pct = total > 0
        ? Math.round((count / total) * 100)
        : 0;

      return `
        <div class="cat-bar-row">

          <div class="cat-bar-head">

            <span class="cat-bar-name">
              ${escapeHtml(cat)}
            </span>

            <span class="cat-bar-count">
              ${count} (${pct}%)
            </span>

          </div>

          <div class="cat-bar-track">
            <div class="cat-bar-fill"
                 style="width:${pct}%">
            </div>
          </div>

        </div>
      `;
    }).join('');
  }

  // Recent Complaints

  function renderRecentIssues() {

    if (state.loading) {
      el.recentIssuesContainer.innerHTML = `
        <div class="loading-state">
          <span class="spinner"></span>
          <span>Loading recent issues...</span>
        </div>
      `;

      return;
    }

    const recent = state.issues.slice(0, 6);

    if (recent.length === 0) {

      el.recentIssuesContainer.innerHTML = `
        <div class="empty-state">

          <h3>No issues reported yet</h3>

          <p>
            Be the first to report a campus issue.
          </p>

          <button class="btn btn-primary btn-sm"
                  type="button"
                  data-action="goto-report">
            Report Issue
          </button>

        </div>
      `;

      return;
    }

    el.recentIssuesContainer.innerHTML = recent.map(issue => {

      const flash =
        state.highlightedIssueId === issue._id
          ? 'row-flash'
          : '';

      return `
        <div class="recent-item ${flash}">

          <div class="recent-main">

            <button class="recent-title"
                    type="button"
                    data-action="view"
                    data-id="${escapeHtml(issue._id)}">

              ${escapeHtml(issue.title)}

            </button>

            <div class="recent-meta">

              <span class="${categoryBadgeClass(issue.category)}">
                ${escapeHtml(issue.category)}
              </span>

              <span>
                by ${escapeHtml(issue.studentName)}
              </span>

              <span>&middot;</span>

              <span>
                ${escapeHtml(formatDate(issue.createdAt))}
              </span>

            </div>

          </div>

          <span class="${statusBadgeClass(issue.status)}">
            ${escapeHtml(issue.status)}
          </span>

        </div>
      `;
    }).join('');
  }

  // Empty Table

  function renderEmptyTableState(hasFilters) {

    if (hasFilters) {

      return `
        <div class="empty-state">

          <h3>No matching issues found</h3>

          <p>Try adjusting your search or filters.</p>

          <button class="btn btn-secondary btn-sm"
                  type="button"
                  data-action="clear-track-filters">

            Clear Filters

          </button>

        </div>
      `;
    }

    return `
      <div class="empty-state">

        <h3>No issues reported yet</h3>

        <p>
          Submitted issues will appear here automatically.
        </p>

        <button class="btn btn-primary btn-sm"
                type="button"
                data-action="goto-report">

          Report First Issue

        </button>

      </div>
    `;
  }

  // Student Complaint Tracking Table

  function renderTrackTable() {

    const filtered = filterIssues(
      state.issues,
      state.trackFilters
    );

    el.trackCountLabel.textContent =
      `${filtered.length} ${filtered.length === 1 ? 'issue' : 'issues'}`;

    if (state.loading) {

      el.trackIssuesContainer.innerHTML = `
        <div class="loading-state">
          <span class="spinner"></span>
          <span>Loading issues...</span>
        </div>
      `;

      return;
    }

    const hasFilters =
      Boolean(state.trackFilters.search.trim()) ||
      state.trackFilters.category !== 'All' ||
      state.trackFilters.status !== 'All';

    if (filtered.length === 0) {

      el.trackIssuesContainer.innerHTML =
        renderEmptyTableState(hasFilters);

      return;
    }

    const rows = filtered.map(issue => {

      const flash =
        state.highlightedIssueId === issue._id
          ? 'row-flash'
          : '';

      return `
        <tr class="${flash}"
            data-row-id="${escapeHtml(issue._id)}">

          <td>

            <button class="issue-title-btn"
                    type="button"
                    data-action="view"
                    data-id="${escapeHtml(issue._id)}">

              ${escapeHtml(issue.title)}

            </button>

            <p class="issue-desc-snippet">
              ${escapeHtml(issue.description)}
            </p>

          </td>

          <td>
            ${escapeHtml(issue.studentName)}
          </td>

          <td>

            <span class="${categoryBadgeClass(issue.category)}">
              ${escapeHtml(issue.category)}
            </span>

          </td>

          <td>

            <span class="${statusBadgeClass(issue.status)}">
              ${escapeHtml(issue.status)}
            </span>

          </td>

          <td class="date-text">
            ${escapeHtml(formatDate(issue.createdAt))}
          </td>

          <td>

            <button class="btn btn-secondary btn-sm"
                    type="button"
                    data-action="view"
                    data-id="${escapeHtml(issue._id)}">

              Details

            </button>

          </td>

        </tr>
      `;
    }).join('');

    el.trackIssuesContainer.innerHTML = `
      <table class="issues-table">

        <thead>

          <tr>
            <th>Issue</th>
            <th>Student</th>
            <th>Category</th>
            <th>Status</th>
            <th>Reported</th>
            <th>View</th>
          </tr>

        </thead>

        <tbody>
          ${rows}
        </tbody>

      </table>
    `;
  }

  // Render All Student Components

  function renderAll() {
    renderStats();
    renderRecentIssues();
    renderCategoryBreakdown();
    renderTrackTable();
  }
    // Highlight Updated Issue

  function flashIssue(issueId) {
    state.highlightedIssueId = issueId;

    renderAll();

    setTimeout(() => {
      if (state.highlightedIssueId === issueId) {
        state.highlightedIssueId = null;
        renderAll();
      }
    }, 1700);
  }

  // Load Dashboard Data

  async function loadDashboardData({ silent = false } = {}) {

    if (!silent) {
      state.loading = true;
      renderAll();
    }

    try {

      const [issuesRes, statsRes] = await Promise.all([
        apiRequest('/issues'),
        apiRequest('/stats')
      ]);

      state.issues = Array.isArray(issuesRes.issues)
        ? issuesRes.issues
        : [];

      state.stats = statsRes || state.stats;

      hideGlobalError();

    } catch (err) {

      showGlobalError(
        `Unable to load campus issues: ${err.message}`
      );

    } finally {

      state.loading = false;

      renderAll();
    }
  }

  // Clear Form Errors

  function clearFormErrors() {

    ['studentName', 'category', 'title', 'description']
      .forEach(field => {

        const errorEl =
          document.getElementById(`error-${field}`);

        const inputEl =
          document.getElementById(field);

        if (errorEl) {
          errorEl.textContent = '';
        }

        if (inputEl) {
          inputEl.classList.remove('invalid');
        }

      });

    el.formAlert.classList.add('hidden');
  }

  function setFormAlert(message, type) {

    el.formAlert.textContent = message;

    el.formAlert.className =
      `inline-alert inline-alert-${type}`;
  }

  // Validate Student Complaint

  function validateIssueForm() {

    clearFormErrors();

    let isValid = true;

    const studentName =
      el.studentNameInput.value.trim();

    const category =
      el.categorySelect.value.trim();

    const title =
      el.titleInput.value.trim();

    const description =
      el.descriptionInput.value.trim();

    if (studentName.length < 2 || studentName.length > 100) {

      document.getElementById('error-studentName')
        .textContent = 'Enter a name between 2 and 100 characters.';

      el.studentNameInput.classList.add('invalid');

      isValid = false;
    }

    if (!CATEGORIES.includes(category)) {

      document.getElementById('error-category')
        .textContent = 'Please select a valid category.';

      el.categorySelect.classList.add('invalid');

      isValid = false;
    }

    if (title.length < 3 || title.length > 150) {

      document.getElementById('error-title')
        .textContent = 'Enter a title between 3 and 150 characters.';

      el.titleInput.classList.add('invalid');

      isValid = false;
    }

    if (description.length < 5 || description.length > 2000) {

      document.getElementById('error-description')
        .textContent = 'Enter a description between 5 and 2000 characters.';

      el.descriptionInput.classList.add('invalid');

      isValid = false;
    }

    return isValid
      ? {
          studentName,
          category,
          title,
          description
        }
      : null;
  }

  // Submit Student Complaint

  async function handleIssueSubmit(event) {

    event.preventDefault();

    const payload = validateIssueForm();

    if (!payload) return;

    setButtonLoading(el.submitIssueBtn, true);

    try {

      const response = await apiRequest('/issues', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      const created = response.issue || response;

      if (created._id) {

        if (!state.issues.some(
          item => item._id === created._id
        )) {

          state.issues.unshift(created);

          recomputeLocalStatsFromIssues();
        }

        flashIssue(created._id);

      } else {

        await loadDashboardData({ silent: true });
      }

      el.issueForm.reset();

      el.descCharCount.textContent = '0 / 2000';

      setFormAlert(
        `Issue "${created.title || payload.title}" submitted successfully with status Pending.`,
        'success'
      );

      showToast(
        'Campus issue submitted successfully.',
        'success'
      );

    } catch (err) {

      const msg =
        err.details && err.details.length > 0
          ? err.details.join(' ')
          : err.message;

      setFormAlert(msg, 'error');

      showToast(msg, 'error');

    } finally {

      setButtonLoading(el.submitIssueBtn, false);
    }
  }

  // Issue Details Modal

  function openDetailModal(issueId) {

    const issue = state.issues.find(
      item => item._id === issueId
    );

    if (!issue) return;

    state.openDetailId = issue._id;

    el.detailModalBadges.innerHTML = `

      <span class="${categoryBadgeClass(issue.category)}">
        ${escapeHtml(issue.category)}
      </span>

      <span class="${statusBadgeClass(issue.status)}">
        ${escapeHtml(issue.status)}
      </span>

    `;

    el.detailModalTitle.textContent =
      issue.title;

    el.detailModalDescription.textContent =
      issue.description;

    el.detailModalStudent.textContent =
      issue.studentName;

    el.detailModalCreated.textContent =
      formatDate(issue.createdAt);

    el.detailModalUpdated.textContent =
      formatDate(issue.updatedAt || issue.createdAt);

    el.detailModalId.textContent =
      issue._id;

    el.detailModal.classList.remove('hidden');
  }

  function closeDetailModal() {

    state.openDetailId = null;

    el.detailModal.classList.add('hidden');
  }

  // Real-time Socket.IO Connection

  function initSocket() {

    if (typeof window.io !== 'function') {

      setConnectionStatus('offline');

      console.warn(
        '[Socket.IO] Client script failed to load.'
      );

      return;
    }

    const socket = window.io({

      transports: ['websocket', 'polling'],

      reconnection: true,

      reconnectionAttempts: Infinity,

      reconnectionDelay: 1000,

      reconnectionDelayMax: 5000

    });

    let hasConnectedOnce = false;

    // Connected

    socket.on('connect', () => {

      setConnectionStatus('live');

      if (hasConnectedOnce) {

        loadDashboardData({ silent: true });
      }

      hasConnectedOnce = true;
    });

    // Disconnected

    socket.on('disconnect', () => {

      setConnectionStatus('offline');
    });

    socket.on('connect_error', () => {

      setConnectionStatus('offline');
    });

    socket.io.on('reconnect_attempt', () => {

      setConnectionStatus('connecting');
    });

    // New Complaint Created

    socket.on('issue:created', issue => {

      if (!issue || !issue._id) return;

      if (!state.issues.some(
        item => item._id === issue._id
      )) {

        state.issues.unshift(issue);

        recomputeLocalStatsFromIssues();

        flashIssue(issue._id);

        showToast(
          `New issue reported: "${issue.title}"`,
          'info'
        );
      }
    });

    // Admin Updates Complaint Status

    socket.on('issue:updated', updatedIssue => {

      if (!updatedIssue || !updatedIssue._id) return;

      const idx = state.issues.findIndex(
        item => item._id === updatedIssue._id
      );

      if (idx !== -1) {

        const previousStatus =
          state.issues[idx].status;

        state.issues[idx] = updatedIssue;

        recomputeLocalStatsFromIssues();

        if (state.openDetailId === updatedIssue._id) {

          openDetailModal(updatedIssue._id);
        }

        flashIssue(updatedIssue._id);

        if (previousStatus !== updatedIssue.status) {

          showToast(
            `"${updatedIssue.title}" updated to ${updatedIssue.status}.`,
            'info'
          );
        }

      } else {

        state.issues.unshift(updatedIssue);

        recomputeLocalStatsFromIssues();

        flashIssue(updatedIssue._id);
      }
    });

    // Admin Deletes Complaint

    socket.on('issue:deleted', payload => {

      const deletedId = payload && payload.id;

      if (!deletedId) return;

      state.issues = state.issues.filter(
        item => item._id !== deletedId
      );

      recomputeLocalStatsFromIssues();

      if (state.openDetailId === deletedId) {

        closeDetailModal();
      }

      renderAll();
    });

    // Dashboard Statistics Updated

    socket.on('stats:updated', stats => {

      if (stats && typeof stats.total === 'number') {

        state.stats = stats;

        renderStats();

        renderCategoryBreakdown();
      }
    });
  }

  // Clear Student Filters

  function clearTrackFilters() {

    state.trackFilters = {
      search: '',
      category: 'All',
      status: 'All'
    };

    el.trackSearchInput.value = '';

    el.trackCategoryFilter.value = 'All';

    el.trackStatusFilter.value = 'All';

    renderTrackTable();
  }

  // Event Binding

  function bindEvents() {

    // Sidebar

    el.menuToggleBtn.addEventListener(
      'click',
      openSidebar
    );

    el.sidebarCloseBtn.addEventListener(
      'click',
      closeSidebar
    );

    el.sidebarBackdrop.addEventListener(
      'click',
      closeSidebar
    );

    // Student Navigation

    el.navItems.forEach(btn => {

      btn.addEventListener('click', () => {

        switchView(btn.dataset.view);
      });
    });

    el.quickReportBtn.addEventListener(
      'click',
      () => switchView('report')
    );

    el.refreshBtn.addEventListener(
      'click',
      () => loadDashboardData()
    );

    el.retryLoadBtn.addEventListener(
      'click',
      () => loadDashboardData()
    );

    // Dynamic Buttons

    document.body.addEventListener('click', event => {

      const gotoBtn =
        event.target.closest('[data-goto-view]');

      if (gotoBtn) {

        switchView(gotoBtn.dataset.gotoView);

        return;
      }

      const actionBtn =
        event.target.closest('[data-action]');

      if (!actionBtn) return;

      const action = actionBtn.dataset.action;

      const id = actionBtn.dataset.id;

      if (action === 'view' && id) {

        openDetailModal(id);

      } else if (action === 'goto-report') {

        switchView('report');

      } else if (action === 'clear-track-filters') {

        clearTrackFilters();
      }
    });

    // Dashboard Statistics Cards

    el.statCards.forEach(card => {

      card.addEventListener('click', () => {

        const statusFilter =
          card.dataset.statFilter || 'All';

        state.trackFilters.status = statusFilter;

        el.trackStatusFilter.value = statusFilter;

        switchView('track');
      });
    });

    // Complaint Form Events

    el.issueForm.addEventListener(
      'submit',
      handleIssueSubmit
    );

    el.resetFormBtn.addEventListener('click', () => {

      el.issueForm.reset();

      el.descCharCount.textContent = '0 / 2000';

      clearFormErrors();
    });

    el.descriptionInput.addEventListener('input', () => {

      el.descCharCount.textContent =
        `${el.descriptionInput.value.length} / 2000`;
    });

    // Search Complaints

    el.trackSearchInput.addEventListener('input', e => {

      state.trackFilters.search = e.target.value;

      renderTrackTable();
    });

    // Category Filter

    el.trackCategoryFilter.addEventListener('change', e => {

      state.trackFilters.category = e.target.value;

      renderTrackTable();
    });

    // Status Filter

    el.trackStatusFilter.addEventListener('change', e => {

      state.trackFilters.status = e.target.value;

      renderTrackTable();
    });

    el.trackClearFiltersBtn.addEventListener(
      'click',
      clearTrackFilters
    );

    // Details Modal Events

    el.closeDetailModalBtn.addEventListener(
      'click',
      closeDetailModal
    );

    el.detailCloseBtn.addEventListener(
      'click',
      closeDetailModal
    );

    el.detailModal.addEventListener('click', e => {

      if (e.target === el.detailModal) {

        closeDetailModal();
      }
    });

    // Escape Key

    document.addEventListener('keydown', e => {

      if (e.key === 'Escape') {

        if (!el.detailModal.classList.contains('hidden')) {

          closeDetailModal();

        } else {

          closeSidebar();
        }
      }
    });
  }

  // Initialize Student Portal

  function init() {

    bindEvents();

    initSocket();

    loadDashboardData();
  }

  init();

})();