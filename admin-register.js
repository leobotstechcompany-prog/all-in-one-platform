const registrationForm = document.getElementById('admin-register-form');
const registrationStatus = document.getElementById('admin-register-status');
const adminLoginLink = document.getElementById('admin-login-link');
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
    throw new Error(state.error || 'Admin registration is unavailable.');
  }
  accountCsrfToken = state.csrf;
}

registrationForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const submitButton = registrationForm.querySelector('button[type="submit"]');
  const formData = new FormData(registrationForm);
  submitButton.disabled = true;
  registrationStatus.textContent = 'Creating your account…';
  registrationStatus.className = 'notice';
  try {
    if (!accountCsrfToken) {
      await loadAccountCsrf();
    }
    const response = await fetch('account-api.php?action=register-admin', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'register-admin',
        csrf: accountCsrfToken,
        inviteCode: String(formData.get('inviteCode') || '').trim(),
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
      throw new Error(result.error || 'Admin registration could not be completed.');
    }
    registrationStatus.textContent = result.message;
    registrationStatus.className = 'notice success';
    registrationForm.reset();
    registrationForm.hidden = true;
    adminLoginLink.hidden = false;
  } catch (error) {
    registrationStatus.textContent = error.message;
    registrationStatus.className = 'notice error';
  } finally {
    submitButton.disabled = false;
  }
});

loadAccountCsrf().catch((error) => {
  registrationStatus.textContent = error.message;
  registrationStatus.className = 'notice error';
});
