const statusMessage = document.getElementById('page-status');
const setupPanel = document.getElementById('setup-panel');
const loginForm = document.getElementById('login-form');
const reviewPanel = document.getElementById('review-panel');
const ordersBody = document.getElementById('payment-orders');
const emptyOrders = document.getElementById('empty-orders');
const analyticsStatus = document.getElementById('analytics-status');
const activityTrend = document.getElementById('activity-trend');
const activityTypes = document.getElementById('activity-types');
const accountCreateForm = document.getElementById('account-create-form');
const adminInvitePanel = document.getElementById('admin-invite-management');
const adminInviteSlots = document.getElementById('admin-invite-slots');
const createAdminInviteButton = document.getElementById('create-admin-invite');
const adminInviteResult = document.getElementById('admin-invite-result');
const adminInviteCode = document.getElementById('admin-invite-code');
const adminInviteStatus = document.getElementById('admin-invite-status');
let csrfToken = '';
const activityLabels = {
  admin_logged_in: 'Administrator sign-in',
  admin_logged_out: 'Administrator sign-out',
  admin_account_created: 'Administrator account created',
  admin_invite_created: 'Administrator invitation created',
  account_registered: 'Account created',
  account_admin_created: 'Regular account created by admin',
  account_logged_in: 'Account sign-in',
  account_logged_out: 'Account sign-out',
  report_draft_created: 'Report draft created',
  report_draft_updated: 'Report draft updated',
  study_plan_updated: 'Study plan updated',
  payment_requested: 'Payment requested',
  payment_approved: 'Payment approved',
  payment_denied: 'Payment denied',
  payment_downloaded: 'Word export completed',
  feedback_submitted: 'Feedback submitted',
  feedback_status_updated: 'Feedback reviewed',
  restaurant_manager_logged_in: 'Restaurant manager sign-in',
  restaurant_manager_logged_out: 'Restaurant manager sign-out',
  restaurant_sales_recorded: 'Restaurant sales recorded',
  restaurant_menu_published: 'Restaurant menu published'
};

async function adminRequest(action, payload) {
  const options = payload
    ? {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, action, csrf: csrfToken })
      }
    : { cache: 'no-store' };
  const response = await fetch(`admin-api.php${payload ? '' : `?action=${encodeURIComponent(action)}`}`, options);
  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error('The server returned an unreadable response.');
  }
  if (!response.ok) throw new Error(result.error || 'The request could not be completed.');
  return result;
}

function showStatus(message, kind = '') {
  statusMessage.textContent = message;
  statusMessage.className = `notice${kind ? ` ${kind}` : ''}`;
}

function addCell(row, text, className = '') {
  const cell = document.createElement('td');
  if (className) cell.className = className;
  cell.textContent = text;
  row.append(cell);
  return cell;
}

function renderOrders(orders) {
  ordersBody.replaceChildren();
  emptyOrders.hidden = orders.length !== 0;
  for (const order of orders) {
    const row = document.createElement('tr');
    addCell(row, order.transaction_reference);
    addCell(row, order.created_at);
    addCell(row, order.status, 'status');
    const actionCell = addCell(row, '');
    if (order.status === 'pending') {
      const actions = document.createElement('div');
      actions.className = 'actions';
      for (const action of ['approve', 'deny']) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = action === 'approve' ? 'Approve' : 'Deny';
        if (action === 'deny') button.className = 'deny';
        button.addEventListener('click', () => reviewOrder(order.id, action, button));
        actions.append(button);
      }
      actionCell.append(actions);
    } else {
      actionCell.textContent = order.reviewed_at || '';
    }
    ordersBody.append(row);
  }
}

function renderActivityTrend(dailyActivity) {
  const namespace = 'http://www.w3.org/2000/svg';
  const width = 720;
  const height = 260;
  const left = 42;
  const right = 12;
  const top = 18;
  const bottom = 48;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const values = dailyActivity.map((item) => Number(item.count) || 0);
  const maxValue = Math.max(1, ...values);
  const svg = document.createElementNS(namespace, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Recorded platform actions by day over the last 30 days');

  for (let step = 0; step <= 4; step++) {
    const value = Math.ceil(maxValue * (4 - step) / 4);
    const y = top + plotHeight * step / 4;
    const line = document.createElementNS(namespace, 'line');
    line.setAttribute('x1', String(left));
    line.setAttribute('x2', String(width - right));
    line.setAttribute('y1', String(y));
    line.setAttribute('y2', String(y));
    line.setAttribute('class', 'activity-chart-grid');
    svg.append(line);

    const label = document.createElementNS(namespace, 'text');
    label.setAttribute('x', String(left - 8));
    label.setAttribute('y', String(y + 4));
    label.setAttribute('text-anchor', 'end');
    label.textContent = String(value);
    svg.append(label);
  }

  const points = values.map((value, index) => {
    const x = left + (values.length > 1 ? plotWidth * index / (values.length - 1) : plotWidth / 2);
    const y = top + plotHeight - plotHeight * value / maxValue;
    return `${x},${y}`;
  });
  const line = document.createElementNS(namespace, 'polyline');
  line.setAttribute('points', points.join(' '));
  line.setAttribute('class', 'activity-chart-line');
  svg.append(line);

  for (const index of [0, Math.floor((dailyActivity.length - 1) / 2), dailyActivity.length - 1]) {
    if (!dailyActivity[index]) continue;
    const label = document.createElementNS(namespace, 'text');
    const x = left + (dailyActivity.length > 1 ? plotWidth * index / (dailyActivity.length - 1) : plotWidth / 2);
    label.setAttribute('x', String(x));
    label.setAttribute('y', String(height - 13));
    label.setAttribute('text-anchor', index === 0 ? 'start' : index === dailyActivity.length - 1 ? 'end' : 'middle');
    label.textContent = new Date(`${dailyActivity[index].date}T00:00:00`).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric'
    });
    svg.append(label);
  }

  activityTrend.replaceChildren(svg);
}

function renderActivityTypes(items) {
  activityTypes.replaceChildren();
  if (!items.length) {
    const empty = document.createElement('li');
    empty.className = 'activity-types-empty';
    empty.textContent = 'No recorded actions yet.';
    activityTypes.append(empty);
    return;
  }

  const largestCount = Math.max(1, ...items.map((item) => Number(item.count) || 0));
  for (const item of items) {
    const count = Number(item.count) || 0;
    const row = document.createElement('li');
    row.className = 'activity-type-row';
    const heading = document.createElement('div');
    heading.className = 'activity-type-heading';
    const label = document.createElement('span');
    label.textContent = activityLabels[item.event] || item.event.replace(/_/g, ' ');
    const value = document.createElement('strong');
    value.textContent = String(count);
    heading.append(label, value);

    const bar = document.createElement('div');
    bar.className = 'activity-type-bar';
    const fill = document.createElement('span');
    fill.style.width = `${Math.max(0, Math.min(100, count / largestCount * 100))}%`;
    bar.append(fill);
    row.append(heading, bar);
    activityTypes.append(row);
  }
}

async function loadActivityAnalytics() {
  analyticsStatus.classList.remove('error');
  analyticsStatus.textContent = 'Loading platform activity…';
  try {
    const analytics = await adminRequest('analytics');
    document.getElementById('activity-total').textContent = String(analytics.eventsLast30Days);
    document.getElementById('active-account-total').textContent = String(analytics.activeAccountsLast30Days);
    renderActivityTrend(analytics.dailyActivity);
    renderActivityTypes(analytics.activityTypes);
    analyticsStatus.textContent = '';
  } catch (error) {
    analyticsStatus.textContent = error.message;
    analyticsStatus.classList.add('error');
  }
}

async function loadAdminState() {
  try {
    const state = await adminRequest('state');
    csrfToken = state.csrf;
    setupPanel.hidden = state.isAdmin || !state.bootstrapAvailable;
    loginForm.hidden = state.isAdmin;
    reviewPanel.hidden = !state.isAdmin;
    if (state.isAdmin) {
      adminInvitePanel.hidden = !state.canManageAdminInvites;
      if (state.canManageAdminInvites) {
        adminInviteSlots.textContent = `${state.adminInviteSlots} of 2 additional admin invitations available. The limit is three admin accounts, including the CEO.`;
        createAdminInviteButton.disabled = state.adminInviteSlots < 1;
      }
      renderOrders(state.orders);
      await loadActivityAnalytics();
      showStatus('');
    } else {
      adminInvitePanel.hidden = true;
      showStatus('');
    }
  } catch (error) {
    showStatus(error.message, 'error');
  }
}

document.getElementById('refresh-analytics').addEventListener('click', loadActivityAnalytics);

accountCreateForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = accountCreateForm.querySelector('button[type="submit"]');
  const formData = new FormData(accountCreateForm);
  button.disabled = true;
  try {
    const result = await adminRequest('create-account', {
      fullName: String(formData.get('fullName') || '').trim(),
      email: String(formData.get('email') || '').trim(),
      password: String(formData.get('password') || '')
    });
    accountCreateForm.reset();
    showStatus(result.message, 'success');
    await loadActivityAnalytics();
  } catch (error) {
    showStatus(error.message, 'error');
  } finally {
    button.disabled = false;
  }
});

createAdminInviteButton.addEventListener('click', async () => {
  createAdminInviteButton.disabled = true;
  adminInviteStatus.textContent = 'Creating a one-time invitation…';
  adminInviteStatus.className = 'notice';
  try {
    const result = await adminRequest('create-admin-invite', {});
    adminInviteCode.value = result.inviteCode;
    adminInviteResult.hidden = false;
    adminInviteSlots.textContent = `${result.remainingSlots} of 2 additional admin invitations available. The limit is three admin accounts, including the CEO.`;
    adminInviteStatus.textContent = `Invitation created. It can be used once and expires in ${result.expiresInDays} days. Copy and share it directly with the intended person, then reload this page to create another invitation.`;
    adminInviteStatus.className = 'notice success';
    createAdminInviteButton.disabled = true;
    await loadActivityAnalytics();
  } catch (error) {
    adminInviteStatus.textContent = error.message;
    adminInviteStatus.className = 'notice error';
    createAdminInviteButton.disabled = false;
  }
});

document.getElementById('copy-admin-invite').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(adminInviteCode.value);
    adminInviteStatus.textContent = 'Invitation code copied. Share it only with its intended recipient.';
    adminInviteStatus.className = 'notice success';
  } catch (error) {
    adminInviteStatus.textContent = 'Copy was unavailable. Select the invitation code and copy it manually.';
    adminInviteStatus.className = 'notice error';
  }
});

async function reviewOrder(orderId, action, button) {
  button.disabled = true;
  try {
    const result = await adminRequest(action, { orderId });
    showStatus(result.message, 'success');
    await loadAdminState();
  } catch (error) {
    showStatus(error.message, 'error');
  } finally {
    button.disabled = false;
  }
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = loginForm.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    await adminRequest('login', {
      email: document.getElementById('admin-email').value.trim(),
      password: document.getElementById('admin-password').value
    });
    await loadAdminState();
  } catch (error) {
    showStatus(error.message, 'error');
  } finally {
    button.disabled = false;
  }
});

document.getElementById('logout-button').addEventListener('click', async () => {
  try {
    await adminRequest('logout', {});
    await loadAdminState();
  } catch (error) {
    showStatus(error.message, 'error');
  }
});

loadAdminState();
