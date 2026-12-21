(function (global) {
  const API_BASE = '/api';
  const TOKEN_KEY = 'plantcare_token';
  const USER_KEY = 'plantcare_user';
  const SHOWN_NOTIFS_KEY = 'plantcare_shown_browser_notifs';

  function getToken() {
    return localStorage.getItem(TOKEN_KEY) || '';
  }

  function getStoredUser() {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function setSession(token, user) {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }

  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDateDisplay(dateStr) {
    if (!dateStr) return '—';
    const clean = String(dateStr).slice(0, 10);
    const parts = clean.split('-');
    if (parts.length !== 3) return clean;
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function formatTimeDisplay(timeStr) {
    if (!timeStr) return '';
    const [hh, mm] = String(timeStr).split(':').map(Number);
    if (Number.isNaN(hh) || Number.isNaN(mm)) return timeStr;
    const period = hh >= 12 ? 'PM' : 'AM';
    const h12 = hh % 12 === 0 ? 12 : hh % 12;
    return `${h12}:${String(mm).padStart(2, '0')} ${period}`;
  }

  function showToast(message, type = 'success') {
    let container = document.getElementById('toastContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toastContainer';
      container.className = 'toast-container';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast ${type === 'error' ? 'toast-error' : type === 'warning' ? 'toast-warning' : ''}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.remove();
    }, 3600);
  }

  function showAlert(el, message, type = 'error') {
    if (!el) return;
    el.className = `alert visible ${type === 'success' ? 'alert-success' : type === 'warning' ? 'alert-warning' : 'alert-error'}`;
    el.textContent = message;
  }

  function hideAlert(el) {
    if (!el) return;
    el.className = 'alert';
    el.textContent = '';
  }

  async function request(endpoint, options = {}) {
    const token = getToken();
    const headers = {
      ...(options.headers || {})
    };

    if (options.body && !(options.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    let response;
    try {
      response = await fetch(`${API_BASE}${endpoint}`, {
        method: options.method || 'GET',
        headers,
        body:
          options.body && typeof options.body !== 'string' && !(options.body instanceof FormData)
            ? JSON.stringify(options.body)
            : options.body
      });
    } catch {
      throw new Error(
        'Unable to reach the PlantCare server. Please ensure the backend server is running and try again.'
      );
    }

    let data = {};
    try {
      data = await response.json();
    } catch {
      data = {};
    }

    if (!response.ok) {
      if (response.status === 401 && !options.skipAuthRedirect) {
        clearSession();
        window.location.href = '/login.html';
        throw new Error(data.message || 'Session expired. Redirecting to login...');
      }
      throw new Error(data.message || `Request failed with status ${response.status}`);
    }

    return data;
  }

  // Auth API
  function register(payload) {
    return request('/auth/register', { method: 'POST', body: payload, skipAuthRedirect: true });
  }

  function login(payload) {
    return request('/auth/login', { method: 'POST', body: payload, skipAuthRedirect: true });
  }

  async function logout() {
    try {
      if (getToken()) {
        await request('/auth/logout', { method: 'POST', skipAuthRedirect: true });
      }
    } catch {
      // Clear local session regardless of server response
    } finally {
      clearSession();
      window.location.href = '/login.html';
    }
  }

  function getProfile() {
    return request('/auth/profile');
  }

  function updateProfile(payload) {
    return request('/auth/profile', { method: 'PUT', body: payload });
  }

  // Plants API
  function getPlants(params = {}) {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.category && params.category !== 'all') qs.set('category', params.category);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/plants${suffix}`);
  }

  function getPlant(id) {
    return request(`/plants/${id}`);
  }

  function createPlant(payload) {
    return request('/plants', { method: 'POST', body: payload });
  }

  function updatePlant(id, payload) {
    return request(`/plants/${id}`, { method: 'PUT', body: payload });
  }

  function deletePlant(id) {
    return request(`/plants/${id}`, { method: 'DELETE' });
  }

  function seedSamplePlants() {
    return request('/plants/seed', { method: 'POST' });
  }

  // Reminders API
  function getReminders(params = {}) {
    const qs = new URLSearchParams();
    if (params.filter && params.filter !== 'all') qs.set('filter', params.filter);
    if (params.plant_id) qs.set('plant_id', params.plant_id);
    if (params.month) qs.set('month', params.month);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/reminders${suffix}`);
  }

  function getReminder(id) {
    return request(`/reminders/${id}`);
  }

  function createReminder(payload) {
    return request('/reminders', { method: 'POST', body: payload });
  }

  function updateReminder(id, payload) {
    return request(`/reminders/${id}`, { method: 'PUT', body: payload });
  }

  function completeReminder(id) {
    return request(`/reminders/${id}/complete`, { method: 'PATCH' });
  }

  function deleteReminder(id) {
    return request(`/reminders/${id}`, { method: 'DELETE' });
  }

  // Dashboard API
  function getDashboardStats() {
    return request('/dashboard/stats');
  }

  function getDashboardUpcoming() {
    return request('/dashboard/upcoming');
  }

  function getDashboardOverdue() {
    return request('/dashboard/overdue');
  }

  // Notifications API
  function getNotifications() {
    return request('/notifications');
  }

  function markNotificationRead(id) {
    return request(`/notifications/${id}/read`, { method: 'PATCH' });
  }

  function markAllNotificationsRead() {
    return request('/notifications/read-all', { method: 'PATCH' });
  }

  function subscribePush(payload) {
    return request('/notifications/subscribe', { method: 'POST', body: payload });
  }

  // Service Worker & Browser Notification integration
  async function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return null;
    try {
      const reg = await navigator.serviceWorker.register('/service-worker.js');
      return reg;
    } catch {
      return null;
    }
  }

  async function requestAndSubscribeNotifications() {
    if (!('Notification' in window)) {
      showToast('Browser notifications are not supported in this browser. In-app alerts remain active.', 'warning');
      return { supported: false, permission: 'unsupported' };
    }

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      showToast('Browser notifications denied. Your Dashboard & Notification Center will still show all due alerts.', 'warning');
      return { supported: true, permission };
    }

    const reg = await registerServiceWorker();
    const subscriptionPayload = {
      endpoint: `browser://plantcare/${navigator.userAgent.slice(0, 60)}`,
      permission,
      subscribedAt: new Date().toISOString()
    };

    try {
      await subscribePush(subscriptionPayload);
    } catch {
      // Ignore subscribe persistence error if offline
    }

    showToast('Browser care alerts enabled!', 'success');
    return { supported: true, permission, registration: reg };
  }

  async function dispatchBrowserAlertsForUnread(notifications) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    if (!Array.isArray(notifications) || notifications.length === 0) return;

    let shownIds = [];
    try {
      shownIds = JSON.parse(sessionStorage.getItem(SHOWN_NOTIFS_KEY) || '[]');
    } catch {
      shownIds = [];
    }
    const shownSet = new Set(shownIds);

    const reg = await registerServiceWorker();
    const dueUnread = notifications.filter(
      (n) => !n.is_read && (n.type === 'due' || n.type === 'overdue') && !shownSet.has(n.id)
    );

    for (const item of dueUnread.slice(0, 3)) {
      shownSet.add(item.id);
      if (reg && reg.active) {
        reg.active.postMessage({
          type: 'SHOW_NOTIFICATION',
          title: item.title,
          message: item.message,
          tag: `plantcare-notif-${item.id}`,
          url: '/notifications.html'
        });
      } else {
        new Notification(item.title, {
          body: item.message,
          icon: '/assets/icons/plantcare-icon.svg'
        });
      }
    }

    sessionStorage.setItem(SHOWN_NOTIFS_KEY, JSON.stringify(Array.from(shownSet)));
  }

  function updateSidebarBadge(unreadCount) {
    const badge = document.getElementById('sidebarNotifBadge');
    if (!badge) return;
    if (unreadCount > 0) {
      badge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
      badge.style.display = 'inline-block';
    } else {
      badge.style.display = 'none';
    }
  }

  function bindShellControls() {
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', logout);
    }

    const mobileBtn = document.getElementById('mobileMenuBtn');
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebarBackdrop');

    function closeMenu() {
      if (sidebar) sidebar.classList.remove('open');
      if (backdrop) backdrop.classList.remove('open');
    }

    if (mobileBtn && sidebar && backdrop) {
      mobileBtn.addEventListener('click', () => {
        sidebar.classList.toggle('open');
        backdrop.classList.toggle('open');
      });
      backdrop.addEventListener('click', closeMenu);
    }
  }

  async function requireAuth() {
    const token = getToken();
    if (!token) {
      window.location.href = '/login.html';
      return null;
    }

    bindShellControls();
    registerServiceWorker();

    try {
      const data = await getProfile();
      const user = data.user;
      setSession(token, user);

      const nameEl = document.getElementById('sidebarUserName');
      const emailEl = document.getElementById('sidebarUserEmail');
      const avatarEl = document.getElementById('userAvatar');

      if (nameEl) nameEl.textContent = user.name;
      if (emailEl) emailEl.textContent = user.email;
      if (avatarEl && user.name) avatarEl.textContent = user.name.charAt(0).toUpperCase();

      return user;
    } catch {
      return null;
    }
  }

  global.PlantCareAPI = {
    getToken,
    getStoredUser,
    setSession,
    clearSession,
    escapeHtml,
    formatDateDisplay,
    formatTimeDisplay,
    showToast,
    showAlert,
    hideAlert,
    register,
    login,
    logout,
    getProfile,
    updateProfile,
    getPlants,
    getPlant,
    createPlant,
    updatePlant,
    deletePlant,
    seedSamplePlants,
    getReminders,
    getReminder,
    createReminder,
    updateReminder,
    completeReminder,
    deleteReminder,
    getDashboardStats,
    getDashboardUpcoming,
    getDashboardOverdue,
    getNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    subscribePush,
    registerServiceWorker,
    requestAndSubscribeNotifications,
    dispatchBrowserAlertsForUnread,
    updateSidebarBadge,
    requireAuth
  };
})(window);
