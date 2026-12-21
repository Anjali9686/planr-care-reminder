(function () {
  const API = window.PlantCareAPI;
  let currentTab = 'all';
  let persistedNotifications = [];
  let upcomingReminders = [];

  function updatePermissionLabel() {
    const statusEl = document.getElementById('pushPermissionStatus');
    const btn = document.getElementById('subscribePushBtn');
    if (!statusEl) return;

    if (!('Notification' in window)) {
      statusEl.textContent = 'Browser Notifications unavailable (In-app notifications active)';
      if (btn) btn.disabled = true;
      return;
    }

    const perm = Notification.permission;
    if (perm === 'granted') {
      statusEl.textContent = 'Granted — browser & service worker alerts are enabled.';
      statusEl.style.color = 'var(--success)';
      if (btn) btn.textContent = '🔔 Browser Alerts Active';
    } else if (perm === 'denied') {
      statusEl.textContent = 'Blocked by browser — in-app Notification Center remains fully active.';
      statusEl.style.color = 'var(--warning)';
    } else {
      statusEl.textContent = 'Not enabled yet — click "Enable Browser Alerts" to receive desktop/mobile alerts.';
      statusEl.style.color = 'var(--text-muted)';
    }
  }

  function renderNotifications() {
    const listEl = document.getElementById('notificationsList');
    const summaryEl = document.getElementById('unreadSummaryLabel');

    const unreadCount = persistedNotifications.filter((n) => !n.is_read).length;
    summaryEl.textContent = `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}`;
    API.updateSidebarBadge(unreadCount);

    if (currentTab === 'upcoming') {
      if (upcomingReminders.length === 0) {
        listEl.innerHTML = `
          <div class="empty-state">
            <h4>No upcoming care alerts</h4>
            <p>All upcoming scheduled tasks will appear here before they become due.</p>
          </div>
        `;
        return;
      }

      listEl.innerHTML = upcomingReminders
        .map(
          (r) => `
            <div class="notification-item">
              <div class="task-main">
                <div class="task-title-row">
                  <span class="task-title">Upcoming: ${API.escapeHtml(r.activity)} — ${API.escapeHtml(r.plant_name)}</span>
                  <span class="badge badge-upcoming">Upcoming</span>
                </div>
                <div class="task-meta">
                  Scheduled for ${API.formatDateDisplay(r.due_date)} at ${API.formatTimeDisplay(r.due_time)}
                  ${r.notes ? ' • ' + API.escapeHtml(r.notes) : ''}
                </div>
              </div>
              <div class="task-actions">
                <a href="/reminders.html?filter=upcoming" class="btn btn-outline btn-sm">View</a>
              </div>
            </div>
          `
        )
        .join('');
      return;
    }

    let items = persistedNotifications;
    if (currentTab !== 'all') {
      items = persistedNotifications.filter((n) => n.type === currentTab);
    }

    if (items.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <h4>No notifications in this category</h4>
          <p>Notifications appear automatically when reminders become due, overdue, or completed.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = items
      .map((n) => {
        const badgeClass =
          n.type === 'overdue'
            ? 'badge-overdue'
            : n.type === 'due'
              ? 'badge-due'
              : n.type === 'completed'
                ? 'badge-completed'
                : 'badge-upcoming';
        const badgeText =
          n.type === 'overdue'
            ? 'Overdue'
            : n.type === 'due'
              ? 'Due'
              : n.type === 'completed'
                ? 'Completed'
                : 'Alert';

        return `
          <div class="notification-item ${n.is_read ? '' : 'unread'}">
            <div class="task-main">
              <div class="task-title-row">
                <span class="task-title">${API.escapeHtml(n.title)}</span>
                <span class="badge ${badgeClass}">${badgeText}</span>
                ${!n.is_read ? '<span class="badge badge-due">Unread</span>' : ''}
              </div>
              <div class="task-meta" style="margin-bottom: 4px;">${API.escapeHtml(n.message)}</div>
              <div class="task-meta">Recorded ${API.formatDateDisplay(n.created_at)}</div>
            </div>
            <div class="task-actions">
              ${
                !n.is_read
                  ? `<button type="button" class="btn btn-secondary btn-sm" data-read-id="${n.id}">Mark Read</button>`
                  : '<span style="font-size: 0.8rem; color: var(--text-muted);">Read</span>'
              }
            </div>
          </div>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-read-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-read-id');
        btn.disabled = true;
        try {
          await API.markNotificationRead(id);
          await loadNotifications();
        } catch (err) {
          API.showToast(err.message, 'error');
          btn.disabled = false;
        }
      });
    });
  }

  async function loadNotifications() {
    const alertBox = document.getElementById('notificationsAlert');
    API.hideAlert(alertBox);

    try {
      const res = await API.getNotifications();
      persistedNotifications = res.notifications || [];
      upcomingReminders = res.upcoming || [];
      await API.dispatchBrowserAlertsForUnread(persistedNotifications);
      renderNotifications();
    } catch (err) {
      API.showAlert(alertBox, err.message, 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const user = await API.requireAuth();
    if (!user) return;

    updatePermissionLabel();

    document.getElementById('subscribePushBtn').addEventListener('click', async () => {
      await API.requestAndSubscribeNotifications();
      updatePermissionLabel();
    });

    document.getElementById('markAllReadBtn').addEventListener('click', async () => {
      try {
        const res = await API.markAllNotificationsRead();
        API.showToast(res.message);
        await loadNotifications();
      } catch (err) {
        API.showToast(err.message, 'error');
      }
    });

    document.querySelectorAll('#notificationTabs .filter-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        currentTab = tab.getAttribute('data-tab');
        document.querySelectorAll('#notificationTabs .filter-tab').forEach((t) => {
          t.classList.toggle('active', t === tab);
        });
        renderNotifications();
      });
    });

    await loadNotifications();
  });
})();
