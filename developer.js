const statusMessage = document.getElementById('page-status');
const setupPanel = document.getElementById('setup-panel');
const loginForm = document.getElementById('login-form');
const feedbackPanel = document.getElementById('feedback-panel');
const feedbackBody = document.getElementById('feedback-list');
const emptyFeedback = document.getElementById('empty-feedback');
let csrfToken = '';

async function developerRequest(action, payload) {
  const options = payload
    ? {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, action, csrf: csrfToken })
      }
    : { cache: 'no-store' };
  const response = await fetch(`admin-api.php${payload ? '' : '?action=state'}`, options);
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

function renderFeedback(feedback) {
  feedbackBody.replaceChildren();
  emptyFeedback.hidden = feedback.length !== 0;
  document.getElementById('feedback-total').textContent = String(feedback.length);
  document.getElementById('feedback-new').textContent = String(feedback.filter((item) => item.status === 'new').length);
  document.getElementById('feedback-in-review').textContent = String(feedback.filter((item) => item.status === 'in_review').length);
  document.getElementById('feedback-resolved').textContent = String(feedback.filter((item) => item.status === 'resolved').length);

  for (const item of feedback) {
    const row = document.createElement('tr');
    addCell(row, item.created_at);
    addCell(row, item.category.replace('_', ' '));
    addCell(row, `${item.rating}/5`);
    addCell(row, item.message, 'message-cell');
    addCell(row, item.contact_email || 'Not provided', 'contact-cell');

    const statusCell = addCell(row, '');
    const select = document.createElement('select');
    select.setAttribute('aria-label', `Status for feedback ${item.id}`);
    for (const [value, label] of [['new', 'New'], ['in_review', 'In review'], ['resolved', 'Resolved']]) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      select.append(option);
    }
    select.value = item.status;
    statusCell.append(select);

    const actionCell = addCell(row, '');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Save status';
    button.addEventListener('click', () => updateFeedback(item.id, select.value, button));
    actionCell.append(button);
    feedbackBody.append(row);
  }
}

async function loadDeveloperState() {
  try {
    const state = await developerRequest('state');
    csrfToken = state.csrf;
    setupPanel.hidden = state.isAdmin || !state.bootstrapAvailable;
    loginForm.hidden = state.isAdmin;
    feedbackPanel.hidden = !state.isAdmin;
    if (state.isAdmin) {
      renderFeedback(state.feedback || []);
      showStatus('');
    } else {
      showStatus('');
    }
  } catch (error) {
    showStatus(error.message, 'error');
  }
}

async function updateFeedback(feedbackId, status, button) {
  button.disabled = true;
  try {
    const result = await developerRequest('feedback-status', { feedbackId, status });
    showStatus(result.message, 'success');
    await loadDeveloperState();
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
    await developerRequest('login', {
      email: document.getElementById('admin-email').value.trim(),
      password: document.getElementById('admin-password').value
    });
    await loadDeveloperState();
  } catch (error) {
    showStatus(error.message, 'error');
  } finally {
    button.disabled = false;
  }
});

document.getElementById('logout-button').addEventListener('click', async () => {
  try {
    await developerRequest('logout', {});
    await loadDeveloperState();
  } catch (error) {
    showStatus(error.message, 'error');
  }
});

loadDeveloperState();
