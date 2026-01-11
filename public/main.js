const API_BASE = '/api';

const DISH_TYPE_LABELS = {
  salad: 'Салат',
  soup: 'Первое',
  main: 'Второе',
  drink: 'Напиток',
  dessert: 'Десерт',
};

// --- Helpers ---
function showNotification(message) {
  const el = document.getElementById('notification');
  el.textContent = message;
  el.classList.remove('hidden');
  setTimeout(() => {
    el.classList.add('hidden');
  }, 4000);
}

async function jsonFetch(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    let payload = {};
    try {
      payload = await res.json();
    } catch {
      // ignore
    }
    const err = new Error(payload.message || 'Ошибка запроса');
    err.payload = payload;
    err.status = res.status;
    throw err;
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

// --- State ---
let menuVariants = [];
let dishes = [];

// --- Rendering ---
function renderDishes() {
  const list = document.getElementById('dish-list');
  list.innerHTML = '';
  dishes.forEach(d => {
    const li = document.createElement('li');
    li.className = 'dish-list-item';
    li.innerHTML = `
      <div>
        <div>${d.name}</div>
        <div style="font-size:11px;color:#9ca3af;">ID: ${d.id}</div>
      </div>
      <span class="badge ${d.type}">${DISH_TYPE_LABELS[d.type] || d.type}</span>
    `;
    list.appendChild(li);
  });
}

function renderMenus() {
  const list = document.getElementById('menu-list');
  list.innerHTML = '';

  const dayCounts = {};
  menuVariants.forEach(menu => {
    dayCounts[menu.day_label] = (dayCounts[menu.day_label] || 0) + 1;
  });

  menuVariants.forEach(menu => {
    const li = document.createElement('li');
    li.className = 'menu-list-item';

    const header = document.createElement('div');
    header.className = 'menu-header';
    const titleWrap = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'menu-title';
    const showVariant = dayCounts[menu.day_label] > 1;
    if (showVariant && menu.variant_number) {
      title.textContent = `${menu.day_label} — Вариант ${menu.variant_number}`;
    } else {
      title.textContent = menu.day_label;
    }
    const id = document.createElement('div');
    id.className = 'menu-id';
    id.textContent = `ID: ${menu.id}`;
    titleWrap.appendChild(title);
    titleWrap.appendChild(id);

    const actions = document.createElement('div');
    actions.className = 'menu-actions';
    const editBtn = document.createElement('button');
    editBtn.textContent = 'Редактировать';
    editBtn.onclick = () => editMenu(menu);
    const removeBtn = document.createElement('button');
    removeBtn.textContent = 'Удалить';
    removeBtn.className = 'danger';
    removeBtn.onclick = () => deleteMenu(menu.id);
    actions.appendChild(editBtn);
    actions.appendChild(removeBtn);

    header.appendChild(titleWrap);
    header.appendChild(actions);

    const dishContainer = document.createElement('div');
    dishContainer.className = 'menu-dishes';

    const dishRow = document.createElement('div');
    if (menu.dishes && menu.dishes.length) {
      menu.dishes.forEach(d => {
        const pill = document.createElement('span');
        pill.className = 'dish-pill';
        
        const typeSpan = document.createElement('span');
        typeSpan.className = 'type';
        typeSpan.textContent = DISH_TYPE_LABELS[d.type] || d.type;
        
        const nameSpan = document.createElement('span');
        nameSpan.textContent = d.name;
        
        const removeBtn = document.createElement('button');
        removeBtn.textContent = 'Удалить';
        removeBtn.onclick = () => removeDishFromMenu(d.menu_dish_id);
        
        const moveBtn = document.createElement('button');
        moveBtn.textContent = 'Переместить';
        moveBtn.style.marginLeft = '4px';
        moveBtn.onclick = () => showMoveDishDialog(d.menu_dish_id, menu.id);
        
        pill.appendChild(typeSpan);
        pill.appendChild(nameSpan);
        pill.appendChild(removeBtn);
        pill.appendChild(moveBtn);
        dishRow.appendChild(pill);
      });
    } else {
      dishRow.style.fontSize = '12px';
      dishRow.style.color = '#9ca3af';
      dishRow.textContent = 'Блюда не добавлены';
    }

    const addRow = document.createElement('div');
    addRow.style.marginTop = '6px';

    const select = document.createElement('select');
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Добавить блюдо...';
    select.appendChild(placeholder);
    dishes.forEach(d => {
      const opt = document.createElement('option');
      opt.value = d.id;
      opt.textContent = `${d.name} (${DISH_TYPE_LABELS[d.type] || d.type})`;
      select.appendChild(opt);
    });

    const addBtn = document.createElement('button');
    addBtn.textContent = 'Добавить';
    addBtn.style.marginLeft = '8px';
    addBtn.onclick = async () => {
      if (!select.value) return;
      try {
        await addDishToMenu(menu.id, select.value);
        select.value = '';
      } catch (e) {
        if (e.payload && e.payload.error === 'TYPE_ALREADY_EXISTS') {
          showNotification(
            e.payload.message ||
              'В меню уже есть блюдо этого типа. Операция невозможна.'
          );
        } else {
          showNotification('Не удалось добавить блюдо в меню.');
        }
      }
    };

    addRow.appendChild(select);
    addRow.appendChild(addBtn);

    dishContainer.appendChild(dishRow);
    dishContainer.appendChild(addRow);

    li.appendChild(header);
    li.appendChild(dishContainer);
    list.appendChild(li);
  });
}

// --- API actions ---
async function loadInitialData() {
  const [menus, allDishes] = await Promise.all([
    jsonFetch(`${API_BASE}/menu-variants`),
    jsonFetch(`${API_BASE}/dishes`),
  ]);
  menuVariants = menus || [];
  dishes = allDishes || [];
  renderDishes();
  renderMenus();
}

async function createMenu(day_label) {
  await jsonFetch(`${API_BASE}/menu-variants`, {
    method: 'POST',
    body: JSON.stringify({ day_label }),
  });
  const menus = await jsonFetch(`${API_BASE}/menu-variants`);
  menuVariants = menus || [];
  renderMenus();
}

async function deleteMenu(id) {
  if (!confirm('Удалить вариант меню?')) return;
  await jsonFetch(`${API_BASE}/menu-variants/${id}`, {
    method: 'DELETE',
  });
  const menus = await jsonFetch(`${API_BASE}/menu-variants`);
  menuVariants = menus || [];
  renderMenus();
}

async function addDishNomenclature(name, type) {
  const created = await jsonFetch(`${API_BASE}/dishes`, {
    method: 'POST',
    body: JSON.stringify({ name, type }),
  });
  dishes.push(created);
  renderDishes();
  renderMenus(); // обновить выпадающие списки
}

async function addDishToMenu(menuId, dishId) {
  await jsonFetch(`${API_BASE}/menu-variants/${menuId}/dishes`, {
    method: 'POST',
    body: JSON.stringify({ dishId }),
  });
  const menus = await jsonFetch(`${API_BASE}/menu-variants`);
  menuVariants = menus || [];
  renderMenus();
}

async function removeDishFromMenu(menuDishId) {
  await jsonFetch(`${API_BASE}/menu-dishes/${menuDishId}`, {
    method: 'DELETE',
  });
  const menus = await jsonFetch(`${API_BASE}/menu-variants`);
  menuVariants = menus || [];
  renderMenus();
}

function showMoveDishDialog(menuDishId, currentMenuId) {
  const availableMenus = menuVariants.filter(m => m.id !== currentMenuId);
  if (availableMenus.length === 0) {
    showNotification('Нет других меню для переноса.');
    return;
  }
  
  const dialog = document.createElement('div');
  dialog.style.cssText = 'position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 1000;';
  
  const content = document.createElement('div');
  content.style.cssText = 'background: white; padding: 24px; border-radius: 12px; min-width: 320px; max-width: 500px; position: relative;';
  
  const closeBtn = document.createElement('button');
  closeBtn.textContent = 'Отмена';
  closeBtn.style.cssText = 'position: absolute; top: 8px; right: 8px; padding: 4px 12px; border-radius: 8px; border: 1px solid #d1d5db; background: white; cursor: pointer; font-size: 12px; color: #4b5563;';
  closeBtn.onclick = () => document.body.removeChild(dialog);
  
  const title = document.createElement('h3');
  title.textContent = 'Выберите целевое меню';
  title.style.cssText = 'margin: 0 0 16px 0; font-size: 18px; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;';
  
  const select = document.createElement('select');
  select.style.cssText = 'width: 100%; padding: 8px 12px; margin-bottom: 16px; border-radius: 10px; border: 2px solid #e0e7ff; font-size: 13px; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #fafafa; transition: border-color 0.2s ease, box-shadow 0.2s ease;';
  
  const dayCounts = {};
  menuVariants.forEach(m => {
    dayCounts[m.day_label] = (dayCounts[m.day_label] || 0) + 1;
  });
  
  availableMenus.forEach(m => {
    const opt = document.createElement('option');
    opt.value = m.id;
    const showVariant = dayCounts[m.day_label] > 1 && m.variant_number;
    opt.textContent = showVariant ? `${m.day_label} — Вариант ${m.variant_number}` : m.day_label;
    select.appendChild(opt);
  });
  
  const buttons = document.createElement('div');
  buttons.style.cssText = 'display: flex; gap: 8px; justify-content: flex-end;';
  
  const confirmBtn = document.createElement('button');
  confirmBtn.textContent = 'Переместить';
  confirmBtn.style.cssText = 'padding: 8px 16px; border-radius: 8px; border: none; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; cursor: pointer; font-weight: 600;';
  confirmBtn.onclick = async () => {
    const targetMenuId = select.value;
    document.body.removeChild(dialog);
    try {
      await jsonFetch(`${API_BASE}/menu-dishes/${menuDishId}/move`, {
        method: 'PUT',
        body: JSON.stringify({ targetMenuId }),
      });
      const menus = await jsonFetch(`${API_BASE}/menu-variants`);
      menuVariants = menus || [];
      renderMenus();
    } catch (e) {
      if (e.payload && e.payload.error === 'TYPE_ALREADY_EXISTS') {
        showNotification(
          e.payload.message ||
            'В целевом меню уже есть блюдо этого типа. Операция невозможна.'
        );
      } else {
        showNotification('Не удалось перенести блюдо.');
      }
    }
  };
  
  buttons.appendChild(confirmBtn);
  
  content.appendChild(closeBtn);
  content.appendChild(title);
  content.appendChild(select);
  content.appendChild(buttons);
  dialog.appendChild(content);
  document.body.appendChild(dialog);
}

async function updateMenu(id, day_label, variant_label) {
  await jsonFetch(`${API_BASE}/menu-variants/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ day_label, variant_label }),
  });
  const menus = await jsonFetch(`${API_BASE}/menu-variants`);
  menuVariants = menus || [];
  renderMenus();
}

// --- UI handlers ---
function editMenu(menu) {
  const dialog = document.createElement('div');
  dialog.style.cssText = 'position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 1000;';
  
  const content = document.createElement('div');
  content.style.cssText = 'background: white; padding: 24px; border-radius: 12px; min-width: 320px; max-width: 500px; position: relative;';
  
  const closeBtn = document.createElement('button');
  closeBtn.textContent = 'Отмена';
  closeBtn.style.cssText = 'position: absolute; top: 8px; right: 8px; padding: 4px 12px; border-radius: 8px; border: 1px solid #d1d5db; background: white; cursor: pointer; font-size: 12px; color: #4b5563;';
  closeBtn.onclick = () => document.body.removeChild(dialog);
  
  const title = document.createElement('h3');
  title.textContent = 'Редактировать вариант меню';
  title.style.cssText = 'margin: 0 0 16px 0; font-size: 18px; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;';
  
  const dayLabel = document.createElement('label');
  dayLabel.textContent = 'День недели';
  dayLabel.style.cssText = 'display: block; margin-bottom: 4px; font-size: 14px; color: #4b5563; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;';
  
  const daySelect = document.createElement('select');
  daySelect.style.cssText = 'width: 100%; padding: 8px 12px; margin-bottom: 16px; border-radius: 10px; border: 2px solid #e0e7ff; font-size: 13px; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #fafafa; transition: border-color 0.2s ease, box-shadow 0.2s ease;';
  const days = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница'];
  days.forEach(day => {
    const opt = document.createElement('option');
    opt.value = day;
    opt.textContent = day;
    if (day === menu.day_label) opt.selected = true;
    daySelect.appendChild(opt);
  });
  
  const variantLabel = document.createElement('label');
  variantLabel.textContent = 'Номер варианта';
  variantLabel.style.cssText = 'display: block; margin-bottom: 4px; font-size: 14px; color: #4b5563; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;';
  
  const variantInput = document.createElement('input');
  variantInput.type = 'number';
  variantInput.min = '1';
  variantInput.value = menu.variant_number || 1;
  variantInput.style.cssText = 'width: 100%; padding: 8px 12px; margin-bottom: 16px; border-radius: 10px; border: 2px solid #e0e7ff; font-size: 13px; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #fafafa; transition: border-color 0.2s ease, box-shadow 0.2s ease;';
  
  const buttons = document.createElement('div');
  buttons.style.cssText = 'display: flex; gap: 8px; justify-content: flex-end;';
  
  const confirmBtn = document.createElement('button');
  confirmBtn.textContent = 'Сохранить';
  confirmBtn.style.cssText = 'padding: 8px 16px; border-radius: 8px; border: none; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; cursor: pointer; font-weight: 600;';
  confirmBtn.onclick = async () => {
    const newDay = daySelect.value;
    const variantNumber = parseInt(variantInput.value);
    if (!newDay || !variantNumber || variantNumber < 1) {
      showNotification('Неверные данные.');
      return;
    }
    const variantLabel = `Вариант ${variantNumber}`;
    try {
      await updateMenu(menu.id, newDay, variantLabel);
      document.body.removeChild(dialog);
    } catch (e) {
      if (e.payload && e.payload.error === 'DUPLICATE_COMBINATION') {
        showNotification('Меню с такой комбинацией дня и номера варианта уже существует.');
      } else {
        showNotification('Не удалось обновить меню.');
      }
    }
  };
  
  buttons.appendChild(confirmBtn);
  
  content.appendChild(closeBtn);
  content.appendChild(title);
  content.appendChild(dayLabel);
  content.appendChild(daySelect);
  content.appendChild(variantLabel);
  content.appendChild(variantInput);
  content.appendChild(buttons);
  dialog.appendChild(content);
  document.body.appendChild(dialog);
}

function setupForms() {
  const menuForm = document.getElementById('menu-form');
  menuForm.addEventListener('submit', e => {
    e.preventDefault();
    const dayInput = document.getElementById('day-label');
    const day_label = dayInput.value.trim();
    if (!day_label) return;
    createMenu(day_label)
      .then(() => {
      })
      .catch(() => showNotification('Не удалось создать вариант меню.'));
  });

  const dishForm = document.getElementById('dish-form');
  dishForm.addEventListener('submit', e => {
    e.preventDefault();
    const nameInput = document.getElementById('dish-name');
    const typeSelect = document.getElementById('dish-type');
    const name = nameInput.value.trim();
    const type = typeSelect.value;
    if (!name) return;
    addDishNomenclature(name, type)
      .then(() => {
        nameInput.value = '';
      })
      .catch(() => showNotification('Не удалось добавить блюдо.'));
  });
}

// --- Init ---
document.addEventListener('DOMContentLoaded', () => {
  setupForms();
  loadInitialData().catch(() =>
    showNotification('Не удалось загрузить данные с сервера.')
  );
});

