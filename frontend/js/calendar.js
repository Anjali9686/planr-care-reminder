(function () {
  const API = window.PlantCareAPI;
  const now = new Date();
  let viewYear = now.getFullYear();
  let viewMonth = now.getMonth(); // 0-indexed
  let selectedDate = formatYMD(now.getFullYear(), now.getMonth(), now.getDate());
  let monthReminders = [];

  function formatYMD(year, month0, day) {
    return `${year}-${String(month0 + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  function renderSelectedDatePanel() {
    const heading = document.getElementById('selectedDateHeading');
    const container = document.getElementById('selectedDateReminders');
    const addLink = document.getElementById('addOnDateLink');

    heading.textContent = API.formatDateDisplay(selectedDate);
    addLink.href = `/reminders.html?action=add&date=${encodeURIComponent(selectedDate)}`;

    const dayTasks = monthReminders.filter((r) => r.due_date === selectedDate);
    if (dayTasks.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <h4>No tasks scheduled</h4>
          <p>Nothing scheduled for ${API.formatDateDisplay(selectedDate)}.</p>
          <a href="/reminders.html?action=add&date=${encodeURIComponent(selectedDate)}" class="btn btn-primary btn-sm">+ Schedule Task</a>
        </div>
      `;
      return;
    }

    container.innerHTML = dayTasks
      .map((r) => {
        const badgeClass =
          r.status === 'completed'
            ? 'badge-completed'
            : r.status === 'overdue'
              ? 'badge-overdue'
              : r.status === 'due'
                ? 'badge-due'
                : 'badge-upcoming';

        return `
          <div class="task-item ${API.escapeHtml(r.status)}">
            <div class="task-main">
              <div class="task-title-row">
                <span class="task-title">${API.escapeHtml(r.activity)} — ${API.escapeHtml(r.plant_name)}</span>
                <span class="badge ${badgeClass}">${API.escapeHtml(r.status)}</span>
              </div>
              <div class="task-meta">${API.formatTimeDisplay(r.due_time)}${r.notes ? ' • ' + API.escapeHtml(r.notes) : ''}</div>
            </div>
            ${
              !r.completed
                ? `<div class="task-actions"><button type="button" class="btn btn-secondary btn-sm" data-cal-complete="${r.id}">✓</button></div>`
                : ''
            }
          </div>
        `;
      })
      .join('');

    container.querySelectorAll('[data-cal-complete]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-cal-complete');
        btn.disabled = true;
        try {
          const res = await API.completeReminder(id);
          API.showToast(res.message);
          await loadCalendarMonth();
        } catch (err) {
          API.showToast(err.message, 'error');
          btn.disabled = false;
        }
      });
    });
  }

  function renderCalendarGrid() {
    const labelEl = document.getElementById('calendarMonthLabel');
    const gridEl = document.getElementById('calendarGrid');

    const firstDay = new Date(viewYear, viewMonth, 1);
    labelEl.textContent = firstDay.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();
    const todayStr = formatYMD(now.getFullYear(), now.getMonth(), now.getDate());

    const byDate = {};
    for (const r of monthReminders) {
      if (!byDate[r.due_date]) byDate[r.due_date] = [];
      byDate[r.due_date].push(r);
    }

    const totalCells = Math.ceil((startWeekday + daysInMonth) / 7) * 7;
    const cells = [];

    for (let i = 0; i < totalCells; i++) {
      let cellDate;
      let dayNum;
      let isOtherMonth = false;

      if (i < startWeekday) {
        dayNum = daysInPrevMonth - startWeekday + i + 1;
        const prevDate = new Date(viewYear, viewMonth - 1, dayNum);
        cellDate = formatYMD(prevDate.getFullYear(), prevDate.getMonth(), dayNum);
        isOtherMonth = true;
      } else if (i >= startWeekday + daysInMonth) {
        dayNum = i - (startWeekday + daysInMonth) + 1;
        const nextDate = new Date(viewYear, viewMonth + 1, dayNum);
        cellDate = formatYMD(nextDate.getFullYear(), nextDate.getMonth(), dayNum);
        isOtherMonth = true;
      } else {
        dayNum = i - startWeekday + 1;
        cellDate = formatYMD(viewYear, viewMonth, dayNum);
      }

      const items = byDate[cellDate] || [];
      const pillsHtml = items
        .slice(0, 3)
        .map(
          (item) =>
            `<div class="calendar-pill ${API.escapeHtml(item.status)}" title="${API.escapeHtml(item.activity)} - ${API.escapeHtml(item.plant_name)}">${API.escapeHtml(item.plant_name)}: ${API.escapeHtml(item.activity)}</div>`
        )
        .join('');
      const extraHtml =
        items.length > 3
          ? `<div style="font-size: 0.7rem; color: var(--text-muted); font-weight: 700;">+${items.length - 3} more</div>`
          : '';

      const classes = [
        'calendar-cell',
        isOtherMonth ? 'other-month' : '',
        cellDate === todayStr ? 'today' : '',
        cellDate === selectedDate ? 'selected' : ''
      ]
        .filter(Boolean)
        .join(' ');

      cells.push(`
        <button type="button" class="${classes}" data-date="${cellDate}">
          <span class="calendar-day-num">${dayNum}</span>
          ${pillsHtml}
          ${extraHtml}
        </button>
      `);
    }

    gridEl.innerHTML = cells.join('');

    gridEl.querySelectorAll('[data-date]').forEach((cell) => {
      cell.addEventListener('click', () => {
        selectedDate = cell.getAttribute('data-date');
        gridEl.querySelectorAll('.calendar-cell').forEach((c) => c.classList.remove('selected'));
        cell.classList.add('selected');
        renderSelectedDatePanel();
      });
    });

    renderSelectedDatePanel();
  }

  async function loadCalendarMonth() {
    const alertBox = document.getElementById('calendarAlert');
    API.hideAlert(alertBox);

    const monthParam = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
    try {
      const [remRes, notifRes] = await Promise.all([
        API.getReminders({ month: monthParam }),
        API.getNotifications()
      ]);
      monthReminders = remRes.reminders || [];
      API.updateSidebarBadge(notifRes.unread_count || 0);
      renderCalendarGrid();
    } catch (err) {
      API.showAlert(alertBox, err.message, 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const user = await API.requireAuth();
    if (!user) return;

    document.getElementById('prevMonthBtn').addEventListener('click', () => {
      viewMonth -= 1;
      if (viewMonth < 0) {
        viewMonth = 11;
        viewYear -= 1;
      }
      selectedDate = formatYMD(viewYear, viewMonth, 1);
      loadCalendarMonth();
    });

    document.getElementById('nextMonthBtn').addEventListener('click', () => {
      viewMonth += 1;
      if (viewMonth > 11) {
        viewMonth = 0;
        viewYear += 1;
      }
      selectedDate = formatYMD(viewYear, viewMonth, 1);
      loadCalendarMonth();
    });

    document.getElementById('todayMonthBtn').addEventListener('click', () => {
      const t = new Date();
      viewYear = t.getFullYear();
      viewMonth = t.getMonth();
      selectedDate = formatYMD(viewYear, viewMonth, t.getDate());
      loadCalendarMonth();
    });

    await loadCalendarMonth();
  });
})();
