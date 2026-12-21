(function () {
  const API = window.PlantCareAPI;
  let allPlants = [];

  function todayDateStr() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  function openPlantModal(plant = null) {
    const modal = document.getElementById('plantModal');
    const title = document.getElementById('plantModalTitle');
    const formAlert = document.getElementById('plantFormAlert');
    API.hideAlert(formAlert);

    document.getElementById('plantId').value = plant ? plant.id : '';
    document.getElementById('plantName').value = plant ? plant.plant_name : '';
    document.getElementById('plantSpecies').value = plant ? plant.plant_type || '' : '';
    document.getElementById('plantCategory').value = plant ? plant.category : 'Indoor';
    document.getElementById('plantDateAdded').value = plant
      ? String(plant.created_at || '').slice(0, 10) || todayDateStr()
      : todayDateStr();
    document.getElementById('plantImage').value = plant ? plant.image || '' : '';
    document.getElementById('plantImagePreset').value = '';
    document.getElementById('plantNotes').value = plant ? plant.notes || '' : '';

    title.textContent = plant ? `Edit ${plant.plant_name}` : 'Add New Plant';
    document.getElementById('savePlantBtn').textContent = plant ? 'Update Plant' : 'Save Plant';

    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    document.getElementById('plantName').focus();
  }

  function closePlantModal() {
    const modal = document.getElementById('plantModal');
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
  }

  function openDetailModal(plant) {
    const modal = document.getElementById('plantDetailModal');
    const title = document.getElementById('plantDetailTitle');
    const body = document.getElementById('plantDetailBody');

    title.textContent = plant.plant_name;
    const imgSrc = plant.image || '/assets/images/default-plant.svg';

    body.innerHTML = `
      <div style="border-radius: 14px; overflow: hidden; height: 210px; background: var(--primary-soft); margin-bottom: 16px;">
        <img src="${API.escapeHtml(imgSrc)}" alt="${API.escapeHtml(plant.plant_name)}" style="width: 100%; height: 100%; object-fit: cover;" onerror="this.src='/assets/images/default-plant.svg'" />
      </div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px;">
        <span class="badge badge-category">${API.escapeHtml(plant.category)}</span>
        <span class="badge badge-upcoming">${plant.pending_reminders_count || 0} Pending Reminder(s)</span>
      </div>
      <p style="margin: 0 0 8px;"><strong>Species:</strong> ${API.escapeHtml(plant.plant_type || 'Not specified')}</p>
      <p style="margin: 0 0 8px;"><strong>Date Added:</strong> ${API.formatDateDisplay(plant.created_at)}</p>
      <p style="margin: 0 0 18px;"><strong>Care Notes:</strong><br />${API.escapeHtml(plant.notes || 'No care notes added yet.')}</p>
      <div style="display: flex; gap: 10px; justify-content: flex-end;">
        <a href="/reminders.html?action=add&plant_id=${plant.id}" class="btn btn-primary btn-sm">+ Schedule Reminder</a>
      </div>
    `;

    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
  }

  function closeDetailModal() {
    const modal = document.getElementById('plantDetailModal');
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
  }

  function renderPlants(plants) {
    const grid = document.getElementById('plantsGrid');
    const countLabel = document.getElementById('plantsCountLabel');
    countLabel.textContent = `${plants.length} plant${plants.length === 1 ? '' : 's'}`;

    if (plants.length === 0) {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <h4>No plants match your view</h4>
          <p>Add a plant manually or seed 7 starter plants (Money Plant, Tulsi, Aloe Vera, Snake Plant, Peace Lily, Rose, Spider Plant).</p>
          <div style="display: flex; gap: 10px; justify-content: center; flex-wrap: wrap;">
            <button type="button" class="btn btn-secondary btn-sm" id="emptySeedBtn">🌱 Seed Sample Plants</button>
            <button type="button" class="btn btn-primary btn-sm" id="emptyAddBtn">+ Add Plant</button>
          </div>
        </div>
      `;
      const emptySeedBtn = document.getElementById('emptySeedBtn');
      const emptyAddBtn = document.getElementById('emptyAddBtn');
      if (emptySeedBtn) emptySeedBtn.addEventListener('click', handleSeedSamplePlants);
      if (emptyAddBtn) emptyAddBtn.addEventListener('click', () => openPlantModal());
      return;
    }

    grid.innerHTML = plants
      .map((plant) => {
        const imgSrc = plant.image || '/assets/images/default-plant.svg';
        return `
          <article class="plant-card" data-plant-id="${plant.id}">
            <div class="plant-thumb">
              <img src="${API.escapeHtml(imgSrc)}" alt="${API.escapeHtml(plant.plant_name)}" onerror="this.src='/assets/images/default-plant.svg'" />
              <span class="badge badge-category plant-category-tag">${API.escapeHtml(plant.category)}</span>
            </div>
            <div class="plant-body">
              <h3 class="plant-name">${API.escapeHtml(plant.plant_name)}</h3>
              <div class="plant-species">${API.escapeHtml(plant.plant_type || 'Botanical specimen')}</div>
              <p class="plant-notes">${API.escapeHtml(plant.notes || 'No care notes recorded.')}</p>
              <div class="plant-meta-row">
                <span>Added ${API.formatDateDisplay(plant.created_at)}</span>
                <span>${plant.pending_reminders_count || 0} active task(s)</span>
              </div>
              <div class="plant-actions">
                <button type="button" class="btn btn-outline btn-sm" data-view-id="${plant.id}">View</button>
                <button type="button" class="btn btn-secondary btn-sm" data-edit-id="${plant.id}">Edit</button>
                <a href="/reminders.html?action=add&plant_id=${plant.id}" class="btn btn-outline btn-sm">+ Task</a>
                <button type="button" class="btn btn-danger btn-sm" data-delete-id="${plant.id}">Delete</button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-view-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-view-id'));
        const plant = allPlants.find((p) => p.id === id);
        if (plant) openDetailModal(plant);
      });
    });

    grid.querySelectorAll('[data-edit-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-edit-id'));
        const plant = allPlants.find((p) => p.id === id);
        if (plant) openPlantModal(plant);
      });
    });

    grid.querySelectorAll('[data-delete-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.getAttribute('data-delete-id'));
        const plant = allPlants.find((p) => p.id === id);
        const label = plant ? plant.plant_name : 'this plant';
        if (!window.confirm(`Delete "${label}"? This will also delete its associated reminders and notifications.`)) {
          return;
        }
        try {
          await API.deletePlant(id);
          API.showToast(`Deleted ${label}.`);
          await loadPlants();
        } catch (err) {
          API.showToast(err.message, 'error');
        }
      });
    });
  }

  async function loadPlants() {
    const alertBox = document.getElementById('plantsAlert');
    const searchInput = document.getElementById('plantSearchInput');
    const categorySelect = document.getElementById('plantCategoryFilter');
    API.hideAlert(alertBox);

    try {
      const [plantsRes, notifRes] = await Promise.all([
        API.getPlants({
          search: searchInput ? searchInput.value.trim() : '',
          category: categorySelect ? categorySelect.value : 'all'
        }),
        API.getNotifications()
      ]);

      allPlants = plantsRes.plants || [];
      API.updateSidebarBadge(notifRes.unread_count || 0);
      renderPlants(allPlants);
    } catch (err) {
      API.showAlert(alertBox, err.message, 'error');
    }
  }

  async function handleSeedSamplePlants() {
    const btn = document.getElementById('seedSamplePlantsBtn');
    if (btn) btn.disabled = true;
    try {
      const res = await API.seedSamplePlants();
      API.showToast(res.message);
      await loadPlants();
    } catch (err) {
      API.showToast(err.message, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const user = await API.requireAuth();
    if (!user) return;

    document.getElementById('openAddPlantBtn').addEventListener('click', () => openPlantModal());
    document.getElementById('closePlantModalBtn').addEventListener('click', closePlantModal);
    document.getElementById('cancelPlantBtn').addEventListener('click', closePlantModal);
    document.getElementById('closePlantDetailBtn').addEventListener('click', closeDetailModal);
    document.getElementById('seedSamplePlantsBtn').addEventListener('click', handleSeedSamplePlants);

    document.getElementById('plantImagePreset').addEventListener('change', (e) => {
      if (e.target.value) {
        document.getElementById('plantImage').value = e.target.value;
      }
    });

    document.getElementById('plantImageFile').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      if (file.size > 1500000) {
        API.showToast('Please select an image smaller than 1.5 MB.', 'warning');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          document.getElementById('plantImage').value = reader.result;
          API.showToast('Image ready to save.');
        }
      };
      reader.readAsDataURL(file);
    });

    document.getElementById('plantForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const formAlert = document.getElementById('plantFormAlert');
      API.hideAlert(formAlert);

      const id = document.getElementById('plantId').value;
      const payload = {
        plant_name: document.getElementById('plantName').value.trim(),
        plant_type: document.getElementById('plantSpecies').value.trim(),
        category: document.getElementById('plantCategory').value,
        created_at: document.getElementById('plantDateAdded').value,
        image: document.getElementById('plantImage').value.trim(),
        notes: document.getElementById('plantNotes').value.trim()
      };

      if (!payload.plant_name) {
        API.showAlert(formAlert, 'Plant name is required.', 'error');
        return;
      }

      const saveBtn = document.getElementById('savePlantBtn');
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';

      try {
        if (id) {
          await API.updatePlant(id, payload);
          API.showToast('Plant updated!');
        } else {
          await API.createPlant(payload);
          API.showToast('Plant added!');
        }
        closePlantModal();
        await loadPlants();
      } catch (err) {
        API.showAlert(formAlert, err.message, 'error');
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = id ? 'Update Plant' : 'Save Plant';
      }
    });

    let searchTimeout = null;
    document.getElementById('plantSearchInput').addEventListener('input', () => {
      clearTimeout(searchTimeout);
      searchTimeout = setTimeout(loadPlants, 250);
    });
    document.getElementById('plantCategoryFilter').addEventListener('change', loadPlants);

    await loadPlants();

    const params = new URLSearchParams(window.location.search);
    if (params.get('action') === 'add') {
      openPlantModal();
    }
  });
})();
