(function () {
  const API = window.PlantCareAPI;
  let currentFilter = 'all';
  let plantsList = [];
  let remindersList = [];

  const PRESET_ACTIVITIES = ['Watering', 'Fertilizing', 'Pruning', 'Leaf Cleaning', 'Repotting'];

  function defaultDateStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function defaultTimeStr() {
    const d = new Date(Date.now() + 30 * 60000);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function resetForm(prefillDate, prefillPlantId) {
    document.getElementById('reminderId').value = '';
    document.getElementById('reminderFormTitle').textContent = 'Add Care Reminder';
    document.getElementById('saveReminderBtn').textContent = 'Create Reminder';
    document.getElementById('resetReminderFormBtn').style.display = 'none';

    const plantSelect = document.getElementById('reminderPlant');
    if (prefillPlantId && plantSelect.querySelector(`option[value="${prefillPlantId}"]`)) {
      plantSelect.value = String(prefillPlantId);
    } else if (plantsList.length > 0) {
      plantSelect.value = String(plantsList[0].id);
    }

    document.getElementById('reminderActivity').value = 'Watering';
    document.getElementById('customActivityGroup').style.display = 'none';
    document.getElementById('customActivityInput').value = '';
    document.getElementById('reminderDate').value = prefillDate || defaultDateStr();
    document.getElementById('reminderTime').value = defaultTimeStr();
    document.getElementById('reminderRepeat').value = 'none';
    document.getElementById('reminderNotes').value = '';
    API.hideAlert(document.getElementById('reminderFormAlert'));
  }

  function populateFormForEdit(reminder) {
    document.getElementById('reminderId').value = reminder.id;
    document.getElementById('reminderFormTitle').textContent = 'Edit Reminder';
    document.getElementById('saveReminderBtn').textContent = 'Update Reminder';
    document.getElementById('resetReminderFormBtn').style.display = 'inline-flex';
    document.getElementById('reminderPlant').value = String(reminder.plant_id);

    if (PRESET_ACTIVITIES.includes(reminder.activity)) {
      document.getElementById('reminderActivity').value = reminder.activity;
      document.getElementById('customActivityGroup').style.display = 'none';
      document.getElementById('customActivityInput').value = '';
    } else {
      document.getElementById('reminderActivity').value = 'Custom';
      document.getElementById('customActivityGroup').style.display = 'block';
      document.getElementById('customActivityInput').value = reminder.activity;
    }

    document.getElementById('reminderDate').value = reminder.due_date;
    document.getElementById('reminderTime').value = reminder.due_time;
    document.getElementById('reminderRepeat').value = reminder.repeat_frequency || 'none';
    document.getElementById('reminderNotes').value = reminder.notes || '';
    API.hideAlert(document.getElementById('reminderFormAlert'));

    document.getElementById('addReminderPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderReminders(reminders) {
    const listEl = document.getElementById('remindersList');
    const countEl = document.getElementById('remindersCountLabel');
    countEl.textContent = `${reminders.length} reminder${reminders.length === 1 ? '' : 's'}`;

    if (reminders.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <h4>No reminders in this view</h4>
          <p>Create a care reminder using the form, or switch filter tabs above.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = reminders
      .map((r) => {
        const badgeClass =
          r.status === 'completed'
            ? 'badge-completed'
            : r.status === 'overdue'
              ? 'badge-overdue'
              : r.status === 'due'
                ? 'badge-due'
                : 'badge-upcoming';
        const badgeLabel =
          r.status === 'completed'
            ? 'Completed'
            : r.status === 'overdue'
              ? 'Overdue'
              : r.status === 'due'
                ? 'Due Now'
                : 'Upcoming';

        const repeatBadge =
          r.repeat_frequency && r.repeat_frequency !== 'none'
            ? `<span class="badge badge-category">↻ ${API.escapeHtml(r.repeat_frequency)}</span>`
            : '';

        return `
          <div class="task-item ${API.escapeHtml(r.status)}" data-reminder-id="${r.id}">
            <div class="task-main">
              <div class="task-title-row">
                <span class="task-title">${API.escapeHtml(r.activity)} — ${API.escapeHtml(r.plant_name)}</span>
                <span class="badge ${badgeClass}">${badgeLabel}</span>
                ${repeatBadge}
              </div>
              <div class="task-meta">
                ${API.formatDateDisplay(r.due_date)} at ${API.formatTimeDisplay(r.due_time)}
                ${r.notes ? ' • ' + API.escapeHtml(r.notes) : ''}
              </div>
            </div>
            <div class="task-actions">
              ${
                !r.completed
                  ? `<button type="button" class="btn btn-secondary btn-sm" data-complete-id="${r.id}">✓ Complete</button>`
                  : ''
              }
              <button type="button" class="btn btn-outline btn-sm" data-edit-id="${r.id}">Edit</button>
              <button type="button" class="btn btn-danger btn-sm" data-delete-id="${r.id}">Delete</button>
            </div>
          </div>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-complete-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-complete-id');
        btn.disabled = true;
        try {
          const res = await API.completeReminder(id);
          API.showToast(res.message);
          await loadReminders();
        } catch (err) {
          API.showToast(err.message, 'error');
          btn.disabled = false;
        }
      });
    });

    listEl.querySelectorAll('[data-edit-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-edit-id'));
        const item = remindersList.find((r) => r.id === id);
        if (item) populateFormForEdit(item);
      });
    });

    listEl.querySelectorAll('[data-delete-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-delete-id');
        if (!window.confirm('Delete this reminder?')) return;
        try {
          await API.deleteReminder(id);
          API.showToast('Reminder deleted.');
          await loadReminders();
        } catch (err) {
          API.showToast(err.message, 'error');
        }
      });
    });
  }

  async function loadPlantsDropdown(prefillPlantId) {
    const plantSelect = document.getElementById('reminderPlant');
    const plantsRes = await API.getPlants();
    plantsList = plantsRes.plants || [];

    if (plantsList.length === 0) {
      plantSelect.innerHTML = '<option value="">No plants yet — add a plant first</option>';
      document.getElementById('saveReminderBtn').disabled = true;
      return;
    }

    document.getElementById('saveReminderBtn').disabled = false;
    plantSelect.innerHTML = plantsList
      .map((p) => `<option value="${p.id}">${API.escapeHtml(p.plant_name)} (${API.escapeHtml(p.category)})</option>`)
      .join('');

    if (prefillPlantId && plantSelect.querySelector(`option[value="${prefillPlantId}"]`)) {
      plantSelect.value = String(prefillPlantId);
    }
  }

  async function loadReminders() {
    const alertBox = document.getElementById('remindersAlert');
    API.hideAlert(alertBox);

    try {
      const [remRes, notifRes] = await Promise.all([
        API.getReminders({ filter: currentFilter }),
        API.getNotifications()
      ]);

      remindersList = remRes.reminders || [];
      API.updateSidebarBadge(notifRes.unread_count || 0);
      renderReminders(remindersList);
    } catch (err) {
      API.showAlert(alertBox, err.message, 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const user = await API.requireAuth();
    if (!user) return;

    const params = new URLSearchParams(window.location.search);
    const initialFilter = params.get('filter') || 'all';
    const prefillDate = params.get('date');
    const prefillPlantId = params.get('plant_id');

    currentFilter = initialFilter;
    document.querySelectorAll('#reminderFilterTabs .filter-tab').forEach((tab) => {
      tab.classList.toggle('active', tab.getAttribute('data-filter') === currentFilter);
      tab.addEventListener('click', async () => {
        currentFilter = tab.getAttribute('data-filter');
        document.querySelectorAll('#reminderFilterTabs .filter-tab').forEach((t) => {
          t.classList.toggle('active', t === tab);
        });
        await loadReminders();
      });
    });

    document.getElementById('reminderActivity').addEventListener('change', (e) => {
      const isCustom = e.target.value === 'Custom';
      document.getElementById('customActivityGroup').style.display = isCustom ? 'block' : 'none';
    });

    document.getElementById('resetReminderFormBtn').addEventListener('click', () => {
      resetForm();
    });

    document.getElementById('reminderForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const formAlert = document.getElementById('reminderFormAlert');
      API.hideAlert(formAlert);

      const id = document.getElementById('reminderId').value;
      const plantId = Number(document.getElementById('reminderPlant').value);
      const selectedActivity = document.getElementById('reminderActivity').value;
      const activity =
        selectedActivity === 'Custom'
          ? document.getElementById('customActivityInput').value.trim()
          : selectedActivity;

      const payload = {
        plant_id: plantId,
        activity,
        due_date: document.getElementById('reminderDate').value,
        due_time: document.getElementById('reminderTime').value,
        repeat_frequency: document.getElementById('reminderRepeat').value,
        notes: document.getElementById('reminderNotes').value.trim()
      };

      if (!payload.plant_id) {
        API.showAlert(formAlert, 'Please add and select a plant first.', 'error');
        return;
      }
      if (!payload.activity || payload.activity.length < 2) {
        API.showAlert(formAlert, 'Please enter a valid care activity.', 'error');
        return;
      }

      const saveBtn = document.getElementById('saveReminderBtn');
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';

      try {
        if (id) {
          await API.updateReminder(id, payload);
          API.showToast('Reminder updated!');
        } else {
          await API.createReminder(payload);
          API.showToast('Reminder created!');
        }
        resetForm();
        await loadReminders();
      } catch (err) {
        API.showAlert(formAlert, err.message, 'error');
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = document.getElementById('reminderId').value
          ? 'Update Reminder'
          : 'Create Reminder';
      }
    });

    try {
      await loadPlantsDropdown(prefillPlantId);
      resetForm(prefillDate, prefillPlantId);
      await loadReminders();
    } catch (err) {
      API.showAlert(document.getElementById('remindersAlert'), err.message, 'error');
    }
  });
})();
