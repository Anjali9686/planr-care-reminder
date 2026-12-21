(function () {
  const API = window.PlantCareAPI;
  let refreshTimer = null;

  function renderTaskRow(task) {
    const badgeClass =
      task.status === 'overdue'
        ? 'badge-overdue'
        : task.status === 'due'
          ? 'badge-due'
          : 'badge-upcoming';
    const badgeLabel =
      task.status === 'overdue' ? 'Overdue' : task.status === 'due' ? 'Due Now' : 'Upcoming';
    const repeatText =
      task.repeat_frequency && task.repeat_frequency !== 'none'
        ? ` • Repeats ${API.escapeHtml(task.repeat_frequency)}`
        : '';

    return `
      <div class="task-item ${API.escapeHtml(task.status)}">
        <div class="task-main">
          <div class="task-title-row">
            <span class="task-title">${API.escapeHtml(task.activity)} — ${API.escapeHtml(task.plant_name)}</span>
            <span class="badge ${badgeClass}">${badgeLabel}</span>
          </div>
          <div class="task-meta">
            ${API.formatDateDisplay(task.due_date)} at ${API.formatTimeDisplay(task.due_time)}${repeatText}
          </div>
        </div>
        <div class="task-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-complete-id="${task.id}">✓ Done</button>
        </div>
      </div>
    `;
  }

  function renderRecentPlant(plant) {
    const imgSrc = plant.image || '/assets/images/default-plant.svg';
    return `
      <a href="/plants.html" class="recent-plant-tile">
        <img src="${API.escapeHtml(imgSrc)}" alt="${API.escapeHtml(plant.plant_name)}" onerror="this.src='/assets/images/default-plant.svg'" />
        <div style="min-width: 0;">
          <div style="font-weight: 700; font-size: 0.94rem; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
            ${API.escapeHtml(plant.plant_name)}
          </div>
          <div style="font-size: 0.78rem; color: var(--text-muted);">
            ${API.escapeHtml(plant.category)}${plant.plant_type ? ' • ' + API.escapeHtml(plant.plant_type) : ''}
          </div>
        </div>
      </a>
    `;
  }

  async function loadDashboard(user) {
    const alertBox = document.getElementById('dashboardAlert');
    API.hideAlert(alertBox);

    try {
      const [statsRes, upcomingRes, overdueRes, notifRes] = await Promise.all([
        API.getDashboardStats(),
        API.getDashboardUpcoming(),
        API.getDashboardOverdue(),
        API.getNotifications()
      ]);

      const stats = statsRes.stats;
      document.getElementById('welcomeTitle').textContent = `Welcome back, ${user.name}!`;
      document.getElementById('welcomeSubtitle').textContent =
        `Timezone: ${stats.timezone} • ${stats.due_today} task(s) scheduled today and ${stats.overdue_count} overdue.`;

      document.getElementById('statTotalPlants').textContent = stats.total_plants;
      document.getElementById('statTotalReminders').textContent = stats.total_reminders;
      document.getElementById('statDueToday').textContent = stats.due_today;
      document.getElementById('statCompletedTasks').textContent = stats.completed_tasks;

      API.updateSidebarBadge(stats.unread_notifications);
      await API.dispatchBrowserAlertsForUnread(notifRes.notifications);

      // Upcoming list
      const upcomingListEl = document.getElementById('upcomingList');
      const upcoming = upcomingRes.reminders || [];
      if (upcoming.length === 0) {
        upcomingListEl.innerHTML = `
          <div class="empty-state">
            <h4>No upcoming reminders</h4>
            <p>Schedule a watering or fertilizing task to stay on track.</p>
            <a href="/reminders.html?action=add" class="btn btn-primary btn-sm">+ Add Reminder</a>
          </div>
        `;
      } else {
        upcomingListEl.innerHTML = upcoming.slice(0, 6).map(renderTaskRow).join('');
      }

      // Overdue list
      const overdueListEl = document.getElementById('overdueList');
      const overdue = overdueRes.reminders || [];
      if (overdue.length === 0) {
        overdueListEl.innerHTML = `
          <div class="empty-state">
            <h4>All caught up!</h4>
            <p>You have zero overdue plant care tasks right now.</p>
          </div>
        `;
      } else {
        overdueListEl.innerHTML = overdue.slice(0, 6).map(renderTaskRow).join('');
      }

      // Recent plants
      const recentGrid = document.getElementById('recentPlantsGrid');
      const recentPlants = statsRes.recent_plants || [];
      if (recentPlants.length === 0) {
        recentGrid.innerHTML = `
          <div class="empty-state" style="grid-column: 1 / -1;">
            <h4>Your garden is empty</h4>
            <p>Add your first plant or seed 7 starter plants (Money Plant, Tulsi, Aloe Vera &amp; more).</p>
            <button type="button" class="btn btn-primary btn-sm" id="inlineSeedPlantsBtn">🌱 Seed Sample Plants</button>
          </div>
        `;
        const inlineSeed = document.getElementById('inlineSeedPlantsBtn');
        if (inlineSeed) {
          inlineSeed.addEventListener('click', () => handleSeedPlants(user));
        }
      } else {
        recentGrid.innerHTML = recentPlants.map(renderRecentPlant).join('');
      }

      // Bind complete buttons
      document.querySelectorAll('[data-complete-id]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-complete-id');
          btn.disabled = true;
          btn.textContent = 'Saving...';
          try {
            const res = await API.completeReminder(id);
            API.showToast(res.message || 'Reminder completed!');
            await loadDashboard(user);
          } catch (err) {
            API.showToast(err.message, 'error');
            btn.disabled = false;
            btn.textContent = '✓ Done';
          }
        });
      });
    } catch (err) {
      API.showAlert(alertBox, err.message, 'error');
    }
  }

  async function handleSeedPlants(user) {
    try {
      const res = await API.seedSamplePlants();
      API.showToast(res.message);
      await loadDashboard(user);
    } catch (err) {
      API.showToast(err.message, 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const user = await API.requireAuth();
    if (!user) return;

    const enableNotifBtn = document.getElementById('enableNotifBtn');
    if (enableNotifBtn) {
      if ('Notification' in window && Notification.permission === 'granted') {
        enableNotifBtn.textContent = '🔔 Alerts Enabled';
      }
      enableNotifBtn.addEventListener('click', async () => {
        const res = await API.requestAndSubscribeNotifications();
        if (res.permission === 'granted') {
          enableNotifBtn.textContent = '🔔 Alerts Enabled';
        }
      });
    }

    const seedQuickBtn = document.getElementById('seedPlantsQuickBtn');
    if (seedQuickBtn) {
      seedQuickBtn.addEventListener('click', () => handleSeedPlants(user));
    }

    await loadDashboard(user);

    // Poll every 30s to reflect backend scheduler notifications live
    refreshTimer = setInterval(() => loadDashboard(user), 30000);
    window.addEventListener('beforeunload', () => {
      if (refreshTimer) clearInterval(refreshTimer);
    });
  });
})();
