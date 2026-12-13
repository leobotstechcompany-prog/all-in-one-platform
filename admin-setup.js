const setupForm = document.getElementById('admin-setup-form');
const setupStatus = document.getElementById('admin-setup-status');
const setupLoginLink = document.getElementById('admin-setup-login-link');
let accountCsrfToken = '';

async function loadAccountCsrf() {
  const response = await fetch('account-api.php?action=state', {
    cache: 'no-store',
    credentials: 'same-origin'
  });
  let state;
  try {
    state = await response.json();
  } catch (error) {
    throw new Error('The server returned an unreadable response.');
  }
  if (!response.ok || typeof state.csrf !== 'string' || state.csrf === '') {
    throw new Error(state.error || 'CEO account setup is unavailable.');
  }
  accountCsrfToken = state.csrf;
}

setupForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const submitButton = setupForm.querySelector('button[type="submit"]');
  const formData = new FormData(setupForm);
  submitButton.disabled = true;
  setupStatus.textContent = 'Creating the CEO account…';
  setupStatus.className = 'notice';
  try {
    if (!accountCsrfToken) {
      await loadAccountCsrf();
    }
    const response = await fetch('account-api.php?action=bootstrap-admin', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'bootstrap-admin',
        csrf: accountCsrfToken,
        fullName: String(formData.get('fullName') || '').trim(),
        email: String(formData.get('email') || '').trim(),
        password: String(formData.get('password') || '')
      })
    });
    let result;
    try {
      result = await response.json();
    } catch (error) {
      throw new Error('The server returned an unreadable response.');
    }
    if (!response.ok) {
      throw new Error(result.error || 'CEO account setup could not be completed.');
    }
    setupStatus.textContent = result.message;
    setupStatus.className = 'notice success';
    setupForm.reset();
    setupForm.hidden = true;
    setupLoginLink.hidden = false;
  } catch (error) {
    setupStatus.textContent = error.message;
    setupStatus.className = 'notice error';
  } finally {
    submitButton.disabled = false;
  }
});

loadAccountCsrf().catch((error) => {
  setupStatus.textContent = error.message;
  setupStatus.className = 'notice error';
});
