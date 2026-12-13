const menuGrid = document.getElementById('menu-grid');
const announcementText = document.getElementById('latest-announcement');
const announcementTime = document.getElementById('announcement-time');
const menuUpdated = document.getElementById('menu-updated');
const notificationButton = document.getElementById('enable-notifications');
const notificationStatus = document.getElementById('notification-status');
const loginForm = document.getElementById('manager-login');
const managerDashboard = document.getElementById('manager-dashboard');
const managerEditor = document.getElementById('manager-editor');
const managerStatus = document.getElementById('manager-status');
const menuEditor = document.getElementById('menu-editor');
const salesEditor = document.getElementById('sales-editor');
const salesDateInput = document.getElementById('sales-date');
const salesTotalRevenue = document.getElementById('sales-total-revenue');
const salesTotalUnits = document.getElementById('sales-total-units');
const saveSalesButton = document.getElementById('save-sales');
const dailyMealsTab = document.getElementById('daily-meals-tab');
const salesTab = document.getElementById('sales-tab');
const dailyMealsPanel = document.getElementById('daily-meals-panel');
const salesPanel = document.getElementById('sales-panel');
const csrfMeta = document.querySelector('meta[name="restaurant-csrf"]');
let csrfToken = csrfMeta ? csrfMeta.content : '';
let isManager = false;
let hasLoadedState = false;
let hasRenderedManagerMenu = false;
let hasLoadedManagerSales = false;
let latestAnnouncementId = 0;
const notificationPreferenceKey = 'leo-bots-tech-restaurant-notifications-v1';

function currentDateValue() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatXaf(amount) {
  return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Number(amount) || 0)} XAF`;
}

salesDateInput.max = currentDateValue();
salesDateInput.value = currentDateValue();
document.getElementById('manager-today').textContent = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long',
  year: 'numeric',
  month: 'long',
  day: 'numeric'
}).format(new Date());

function createTextElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = text;
  return element;
}

async function restaurantRequest(action, options = {}, query = {}) {
  const queryString = new URLSearchParams({ api: action, ...query });
  const response = await fetch(`restaurant.php?${queryString}`, {
    cache: 'no-store',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  });
  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error('The server returned an unreadable response.');
  }
  if (!response.ok) throw new Error(result.error || 'The request could not be completed.');
  return result;
}

function renderMenu(items) {
  menuGrid.replaceChildren();
  if (!items.length) {
    menuGrid.append(createTextElement('p', 'empty-state', 'The eatery has not published any food items yet.'));
    return;
  }

  for (const item of items) {
    const card = document.createElement('article');
    card.className = `food-card${Number(item.available) ? '' : ' unavailable'}`;
    const top = document.createElement('div');
    top.className = 'food-card-top';
    top.append(createTextElement('span', 'food-category', item.category || 'Today’s menu'));
    top.append(createTextElement('span', `availability ${Number(item.available) ? 'available' : 'sold-out'}`, Number(item.available) ? 'Available' : 'Not available'));
    card.append(top);
    card.append(createTextElement('h3', '', item.name));
    if (item.description) card.append(createTextElement('p', 'food-description', item.description));
    if (item.price) card.append(createTextElement('p', 'food-price', item.price));
    menuGrid.append(card);
  }
}

function renderAnnouncement(announcement, shouldNotify) {
  if (!announcement) {
    announcementText.textContent = 'No menu update has been published yet.';
    announcementTime.textContent = '';
    latestAnnouncementId = 0;
    return;
  }
  const id = Number(announcement.id);
  announcementText.textContent = announcement.message;
  announcementTime.textContent = announcement.created_at ? `Published ${announcement.created_at}` : '';
  if (shouldNotify && id > latestAnnouncementId && notificationEnabled()) {
    showBrowserNotification(announcement.message);
  }
  latestAnnouncementId = Math.max(latestAnnouncementId, id);
}

function notificationEnabled() {
  try {
    return localStorage.getItem(notificationPreferenceKey) === 'on';
  } catch (error) {
    console.error('Unable to read restaurant notification preference:', error);
    return false;
  }
}

function showBrowserNotification(message) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const notification = new Notification('RHIBMS-EATRY-PORTAL menu update', {
    body: message,
    icon: 'IMAGES/EATRY LOGO.jpg',
    tag: 'school-restaurant-menu-update'
  });
  notification.onclick = () => {
    window.focus();
    notification.close();
  };
}

function renderMenuEditor(items) {
  if (!menuEditor) return;
  menuEditor.replaceChildren();
  for (const item of items) addMenuEditorRow(item);
}

function addMenuEditorRow(item = {}) {
  if (!menuEditor) return;
  const row = document.createElement('fieldset');
  row.className = 'menu-editor-row';
  const name = document.createElement('label');
  name.append(document.createTextNode('Food name'));
  const nameInput = document.createElement('input');
  nameInput.className = 'editor-name';
  nameInput.maxLength = 100;
  nameInput.required = true;
  nameInput.value = item.name || '';
  name.append(nameInput);

  const description = document.createElement('label');
  description.append(document.createTextNode('Description'));
  const descriptionInput = document.createElement('input');
  descriptionInput.className = 'editor-description';
  descriptionInput.maxLength = 500;
  descriptionInput.value = item.description || '';
  description.append(descriptionInput);

  const category = document.createElement('label');
  category.append(document.createTextNode('Category'));
  const categoryInput = document.createElement('input');
  categoryInput.className = 'editor-category';
  categoryInput.maxLength = 60;
  categoryInput.value = item.category || '';
  category.append(categoryInput);

  const price = document.createElement('label');
  price.append(document.createTextNode('Price (XAF)'));
  const priceInput = document.createElement('input');
  priceInput.className = 'editor-price';
  priceInput.maxLength = 40;
  priceInput.placeholder = 'e.g. 500';
  priceInput.value = item.price || '';
  price.append(priceInput);

  const available = document.createElement('label');
  available.className = 'available-toggle';
  const availableInput = document.createElement('input');
  availableInput.className = 'editor-available';
  availableInput.type = 'checkbox';
  availableInput.checked = item.available === undefined || Number(item.available) === 1;
  available.append(availableInput, document.createTextNode(' Available now'));

  const remove = document.createElement('button');
  remove.className = 'remove-item';
  remove.type = 'button';
  remove.textContent = 'Remove item';
  remove.addEventListener('click', () => row.remove());
  row.append(name, description, category, price, available, remove);
  menuEditor.append(row);
}

function readMenuEditor() {
  return Array.from(menuEditor.querySelectorAll('.menu-editor-row')).map((row) => ({
    name: row.querySelector('.editor-name').value.trim(),
    description: row.querySelector('.editor-description').value.trim(),
    category: row.querySelector('.editor-category').value.trim(),
    price: row.querySelector('.editor-price').value.trim(),
    available: row.querySelector('.editor-available').checked
  }));
}

function setManagerMode(manager) {
  isManager = manager;
  if (loginForm) loginForm.hidden = manager;
  if (managerDashboard) managerDashboard.hidden = !manager;
  if (manager) notificationStatus.textContent = 'Manager signed in. Menu changes are published to portal visitors.';
}

function setManagerTab(tab) {
  const showSales = tab === 'sales';
  dailyMealsPanel.hidden = showSales;
  salesPanel.hidden = !showSales;
  dailyMealsTab.classList.toggle('active', !showSales);
  salesTab.classList.toggle('active', showSales);
  dailyMealsTab.setAttribute('aria-pressed', String(!showSales));
  salesTab.setAttribute('aria-pressed', String(showSales));
  if (showSales && !hasLoadedManagerSales) refreshSalesData();
}

function renderSalesEditor(items) {
  salesEditor.replaceChildren();
  if (!items.length) {
    salesEditor.append(createTextElement('p', 'empty-state', 'Publish today’s meals before recording sales.'));
    saveSalesButton.disabled = true;
    return;
  }

  let hasPricedItems = false;
  for (const item of items) {
    const row = document.createElement('div');
    row.className = 'sales-row';
    row.dataset.itemName = item.name;
    row.dataset.unitPrice = item.unitPrice === null ? '' : String(item.unitPrice);

    const details = document.createElement('div');
    details.append(createTextElement('div', 'sales-item-name', item.name));
    if (item.unitPrice === null) {
      details.append(createTextElement('div', 'sales-item-note sales-error', 'Set a whole-number XAF price in Daily meals before recording sales.'));
    } else {
      details.append(createTextElement('div', 'sales-item-price', `${formatXaf(item.unitPrice)} each`));
      hasPricedItems = true;
    }

    const quantityLabel = document.createElement('label');
    quantityLabel.className = 'sales-quantity-label';
    quantityLabel.append(document.createTextNode('Quantity sold'));
    const quantityInput = document.createElement('input');
    quantityInput.className = 'sales-quantity';
    quantityInput.type = 'number';
    quantityInput.min = '0';
    quantityInput.max = '100000';
    quantityInput.step = '1';
    quantityInput.required = true;
    quantityInput.value = String(Number(item.quantity) || 0);
    quantityInput.disabled = item.unitPrice === null;
    quantityInput.addEventListener('input', updateSalesPreview);
    quantityLabel.append(quantityInput);
    row.append(details, quantityLabel);
    salesEditor.append(row);
  }
  saveSalesButton.disabled = !hasPricedItems;
  updateSalesPreview();
}

function updateSalesPreview() {
  let units = 0;
  let revenue = 0;
  for (const row of salesEditor.querySelectorAll('.sales-row')) {
    const input = row.querySelector('.sales-quantity');
    const quantity = Number(input.value);
    const unitPrice = Number(row.dataset.unitPrice);
    if (!input.disabled && Number.isInteger(quantity) && quantity >= 0 && Number.isInteger(unitPrice)) {
      units += quantity;
      revenue += quantity * unitPrice;
    }
  }
  salesTotalUnits.textContent = new Intl.NumberFormat('en-GB').format(units);
  salesTotalRevenue.textContent = formatXaf(revenue);
}

function renderSalesData(state) {
  salesTotalUnits.textContent = new Intl.NumberFormat('en-GB').format(Number(state.totalQuantity) || 0);
  salesTotalRevenue.textContent = formatXaf(state.totalRevenue);
  renderSalesEditor(state.items);
}

async function refreshSalesData() {
  if (!isManager) return;
  if (!salesDateInput.value) {
    managerStatus.textContent = 'Choose a sales date.';
    return;
  }
  try {
    const state = await restaurantRequest('sales', {}, { date: salesDateInput.value });
    hasLoadedManagerSales = true;
    renderSalesData(state);
  } catch (error) {
    salesEditor.replaceChildren(createTextElement('p', 'error-message', error.message));
    managerStatus.textContent = error.message;
  }
}

async function refreshRestaurantState() {
  try {
    const state = await restaurantRequest('state');
    csrfToken = state.csrf;
    if (state.isManager !== isManager) setManagerMode(state.isManager);
    renderMenu(state.items);
    renderAnnouncement(state.announcement, hasLoadedState);
    if (isManager && !hasRenderedManagerMenu) {
      renderMenuEditor(state.items);
      hasRenderedManagerMenu = true;
    }
    if (isManager && !hasLoadedManagerSales) await refreshSalesData();
    menuUpdated.textContent = 'Updates automatically every 30 seconds';
    hasLoadedState = true;
  } catch (error) {
    menuGrid.replaceChildren(createTextElement('p', 'error-message', error.message));
    console.error('Unable to refresh restaurant menu:', error);
  }
}

notificationButton.addEventListener('click', async () => {
  if (!('Notification' in window)) {
    notificationStatus.textContent = 'This browser does not support browser notifications. Menu updates still appear while this page is open.';
    return;
  }
  try {
    const permission = Notification.permission === 'default'
      ? await Notification.requestPermission()
      : Notification.permission;
    if (permission !== 'granted') {
      notificationStatus.textContent = 'Browser notifications were not enabled. You can still view menu updates here.';
      return;
    }
    localStorage.setItem(notificationPreferenceKey, 'on');
    notificationStatus.textContent = 'Menu notifications are on for this browser while the portal is open.';
    notificationButton.textContent = 'Menu notifications enabled';
    notificationButton.disabled = true;
  } catch (error) {
    notificationStatus.textContent = 'Could not enable notifications in this browser.';
    console.error('Unable to enable restaurant notifications:', error);
  }
});

if (notificationEnabled() && 'Notification' in window && Notification.permission === 'granted') {
  notificationStatus.textContent = 'Menu notifications are on for this browser while the portal is open.';
  notificationButton.textContent = 'Menu notifications enabled';
  notificationButton.disabled = true;
}

if (loginForm) {
  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submitButton = loginForm.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    managerStatus.textContent = 'Signing in…';
    try {
      const result = await restaurantRequest('login', {
        method: 'POST',
        body: JSON.stringify({ csrf: csrfToken, password: document.getElementById('manager-password').value })
      });
      csrfToken = result.csrf;
      setManagerMode(true);
      managerStatus.textContent = 'Signed in. Loading the current menu…';
      await refreshRestaurantState();
      managerStatus.textContent = 'Signed in. Add or edit the menu, then publish your update.';
    } catch (error) {
      managerStatus.textContent = error.message;
    } finally {
      submitButton.disabled = false;
    }
  });
}

if (managerEditor) {
  document.getElementById('add-menu-item').addEventListener('click', () => addMenuEditorRow());
  managerEditor.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submitButton = managerEditor.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    managerStatus.textContent = 'Publishing menu…';
    try {
      await restaurantRequest('publish', {
        method: 'POST',
        body: JSON.stringify({
          csrf: csrfToken,
          items: readMenuEditor(),
          message: document.getElementById('announcement-message').value.trim()
        })
      });
      document.getElementById('announcement-message').value = '';
      managerStatus.textContent = 'Menu published. Visitors will see the update and receive browser alerts if enabled.';
      await refreshRestaurantState();
      await refreshSalesData();
    } catch (error) {
      managerStatus.textContent = error.message;
    } finally {
      submitButton.disabled = false;
    }
  });
  dailyMealsTab.addEventListener('click', () => setManagerTab('meals'));
  salesTab.addEventListener('click', () => setManagerTab('sales'));
  salesDateInput.addEventListener('change', refreshSalesData);
  document.getElementById('sales-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const submitButton = document.getElementById('save-sales');
    const items = Array.from(salesEditor.querySelectorAll('.sales-row')).map((row) => ({
      name: row.dataset.itemName,
      quantity: Number(row.querySelector('.sales-quantity').value)
    })).filter((item) => Number.isInteger(item.quantity));
    if (!items.length) {
      managerStatus.textContent = 'Publish meals with valid XAF prices before recording sales.';
      return;
    }

    submitButton.disabled = true;
    managerStatus.textContent = 'Saving daily sales…';
    try {
      await restaurantRequest('record-sales', {
        method: 'POST',
        body: JSON.stringify({ csrf: csrfToken, date: salesDateInput.value, items })
      });
      managerStatus.textContent = 'Daily sales saved.';
      await refreshSalesData();
    } catch (error) {
      managerStatus.textContent = error.message;
    } finally {
      submitButton.disabled = false;
    }
  });
  document.getElementById('manager-logout').addEventListener('click', async () => {
    try {
      await restaurantRequest('logout', {
        method: 'POST',
        body: JSON.stringify({ csrf: csrfToken })
      });
      window.location.reload();
    } catch (error) {
      managerStatus.textContent = error.message;
    }
  });
}

refreshRestaurantState();
window.setInterval(refreshRestaurantState, 30000);
