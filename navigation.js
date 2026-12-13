const navigationScript = document.currentScript;
const appBase = navigationScript
  ? new URL('./', navigationScript.src)
  : new URL('./', window.location.href);

const platformNavigationLinks = [
  ['index.html', 'Home'],
  ['systems.html#systems', 'All Systems'],
  ['about.html', 'About'],
  ['platform-guide.html', 'Platform Guide'],
  ['feedback.html', 'Feedback'],
  ['developer.html', 'Developer Dashboard']
];

function addPasswordVisibilityControl(input) {
  if (input.closest('.password-input-control')) return;

  const control = document.createElement('span');
  control.className = 'password-input-control';
  input.parentNode.insertBefore(control, input);
  control.append(input);

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'password-visibility-toggle';
  toggle.textContent = 'Show';
  toggle.setAttribute('aria-label', 'Show password');
  toggle.setAttribute('aria-pressed', 'false');
  toggle.addEventListener('click', () => {
    const isVisible = input.type === 'password';
    input.type = isVisible ? 'text' : 'password';
    toggle.textContent = isVisible ? 'Hide' : 'Show';
    toggle.setAttribute('aria-label', `${isVisible ? 'Hide' : 'Show'} password`);
    toggle.setAttribute('aria-pressed', String(isVisible));
  });
  control.append(toggle);
}

function addPasswordVisibilityControls(root) {
  const inputs = root instanceof HTMLInputElement
    ? [root]
    : Array.from(root.querySelectorAll('input[type="password"]'));
  inputs.forEach(addPasswordVisibilityControl);
}

addPasswordVisibilityControls(document);
const passwordInputsObserver = new MutationObserver((mutations) => {
  mutations.forEach((mutation) => {
    mutation.addedNodes.forEach((node) => {
      if (node instanceof Element) addPasswordVisibilityControls(node);
    });
  });
});
passwordInputsObserver.observe(document.body, { childList: true, subtree: true });

document.querySelectorAll('header .system-nav-buttons').forEach((nav) => {
  const themeToggle = nav.querySelector('.theme-toggle');
  const otherControls = Array.from(nav.children).filter((child) =>
    child !== themeToggle && !child.matches('button[data-navigation-target]')
  );
  const navigationButtons = platformNavigationLinks.map(([target, label]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.navigationTarget = target;
    button.textContent = label;
    return button;
  });
  nav.replaceChildren(...navigationButtons, ...otherControls, ...(themeToggle ? [themeToggle] : []));
});

function resolveNavigationTarget(target) {
  const [rawPath, hash] = String(target).split('#');
  const cleanPath = rawPath.replace(/^\.\.\//, '').replace(/^\.?\//, '');

  if (!cleanPath) cleanPath = 'index.html';
  const resolved = new URL(cleanPath, appBase);
  if (hash) resolved.hash = hash;
  return resolved.href;
}

document.querySelectorAll('button[data-navigation-target]').forEach((button) => {
  button.addEventListener('click', () => {
    window.location.assign(resolveNavigationTarget(button.dataset.navigationTarget));
  });
});

document.querySelectorAll('header > .system-nav-buttons').forEach((nav, index) => {
  const header = nav.parentElement;
  if (!header || header.classList.contains('site-nav')) return;

  nav.id = nav.id || `platform-navigation-${index + 1}`;
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'mobile-nav-toggle';
  toggle.setAttribute('aria-controls', nav.id);
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-label', 'Open navigation menu');
  toggle.innerHTML = '<span class="mobile-nav-icon" aria-hidden="true"><span></span><span></span><span></span></span><span class="mobile-nav-label">Menu</span>';

  function setNavigationOpen(isOpen) {
    nav.classList.toggle('mobile-nav-open', isOpen);
    toggle.setAttribute('aria-expanded', String(isOpen));
    toggle.setAttribute('aria-label', `${isOpen ? 'Close' : 'Open'} navigation menu`);
    toggle.querySelector('.mobile-nav-label').textContent = isOpen ? 'Close' : 'Menu';
  }

  toggle.addEventListener('click', () => {
    setNavigationOpen(toggle.getAttribute('aria-expanded') !== 'true');
  });
  nav.addEventListener('click', (event) => {
    if (event.target.closest('button, a')) setNavigationOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      setNavigationOpen(false);
      toggle.focus();
    }
  });
  window.addEventListener('resize', () => {
    if (window.innerWidth > 760) setNavigationOpen(false);
  });

  nav.insertAdjacentElement('beforebegin', toggle);
});

const PLATFORM_THEME_STORAGE_KEY = 'leo-bots-tech-hnd-theme-v1';
const platformThemeToggles = Array.from(document.querySelectorAll('.theme-toggle'));

function applyPlatformTheme(theme) {
  const isDark = theme === 'dark';
  document.body.dataset.theme = isDark ? 'dark' : 'light';
  platformThemeToggles.forEach((toggle) => {
    toggle.setAttribute('aria-pressed', String(isDark));
    toggle.setAttribute('aria-label', `Switch to ${isDark ? 'light' : 'dark'} mode`);
    const icon = toggle.querySelector('.theme-icon');
    const label = toggle.querySelector('.theme-label');
    if (icon) icon.textContent = isDark ? '☀' : '☾';
    if (label) label.textContent = `${isDark ? 'Light' : 'Dark'} mode`;
  });
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.content = isDark ? '#11171d' : '#153a32';
}

if (document.body.dataset.themeManaged !== 'true') {
  let savedTheme = 'light';
  try {
    savedTheme = localStorage.getItem(PLATFORM_THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch (error) {
    console.error('Unable to restore display theme:', error);
  }
  applyPlatformTheme(savedTheme);
  platformThemeToggles.forEach((toggle) => {
    toggle.addEventListener('click', () => {
      const theme = document.body.dataset.theme === 'dark' ? 'light' : 'dark';
      applyPlatformTheme(theme);
      try {
        localStorage.setItem(PLATFORM_THEME_STORAGE_KEY, theme);
      } catch (error) {
        console.error('Unable to save display theme:', error);
      }
    });
  });
}

window.addEventListener('storage', (event) => {
  if (event.key === PLATFORM_THEME_STORAGE_KEY) {
    applyPlatformTheme(event.newValue === 'dark' ? 'dark' : 'light');
  }
});

const accountButton = document.createElement('button');
accountButton.type = 'button';
accountButton.className = 'platform-account-button';
accountButton.textContent = 'Sign in';
document.body.append(accountButton);

const accountDialog = document.createElement('dialog');
accountDialog.className = 'platform-account-dialog';
accountDialog.innerHTML = `
  <form class="platform-account-form" data-account-form="login">
    <div class="platform-account-heading">
      <div><span class="eyebrow">PERSONAL ACCOUNT</span><h2>Sign in to Leo-Bots-Tech</h2></div>
      <button type="button" class="platform-account-close" aria-label="Close">×</button>
    </div>
    <div class="platform-account-tabs" role="tablist">
      <button type="button" data-account-mode="login" class="active" role="tab" aria-selected="true">Sign in</button>
      <button type="button" data-account-mode="register" role="tab" aria-selected="false">Create account</button>
    </div>
    <label class="platform-account-field" data-register-only hidden><span>Full name</span><input name="fullName" autocomplete="name" maxlength="120"></label>
    <label class="platform-account-field"><span>Email address</span><input type="email" name="email" autocomplete="email" required maxlength="254"></label>
    <label class="platform-account-field"><span>Password</span><input type="password" name="password" autocomplete="current-password" required minlength="8" maxlength="128"></label>
    <p class="platform-account-status" role="status" aria-live="polite"></p>
    <button type="submit" class="platform-account-submit">Sign in</button>
  </form>
`;
document.body.append(accountDialog);

let accountState = null;
let accountCsrf = '';

function setAccountMode(mode) {
  const form = accountDialog.querySelector('.platform-account-form');
  form.dataset.accountForm = mode;
  form.querySelector('[data-register-only]').hidden = mode !== 'register';
  form.querySelector('[name="password"]').autocomplete = mode === 'register' ? 'new-password' : 'current-password';
  form.querySelector('.platform-account-submit').textContent = mode === 'register' ? 'Create account' : 'Sign in';
  accountDialog.querySelectorAll('[data-account-mode]').forEach((tab) => {
    const active = tab.dataset.accountMode === mode;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  });
}

async function loadAccountState() {
  try {
    const response = await fetch('account-api.php?action=state', { cache: 'no-store', credentials: 'same-origin' });
    if (!response.ok) return;
    const state = await response.json();
    accountState = state.user || null;
    accountCsrf = state.csrf || '';
    window.LEOBOTS_ACCOUNT = { user: accountState, csrf: accountCsrf };
    accountButton.textContent = accountState ? accountState.full_name : 'Sign in';
    window.dispatchEvent(new CustomEvent('leobots-account-state', { detail: { user: accountState, csrf: accountCsrf } }));
  } catch (error) {
    accountButton.textContent = 'Sign in';
  }
}

accountButton.addEventListener('click', () => {
  if (accountState) {
    accountDialog.querySelector('.platform-account-form').dataset.accountForm = 'account';
    accountDialog.querySelector('[data-register-only]').hidden = true;
    accountDialog.querySelector('.platform-account-status').textContent = `Signed in as ${accountState.full_name} (${accountState.email}).`;
    accountDialog.querySelector('.platform-account-submit').textContent = 'Sign out';
  } else {
    setAccountMode('login');
    accountDialog.querySelector('.platform-account-status').textContent = '';
  }
  accountDialog.showModal();
});

accountDialog.querySelector('.platform-account-close').addEventListener('click', () => accountDialog.close());
accountDialog.querySelectorAll('[data-account-mode]').forEach((tab) => {
  tab.addEventListener('click', () => setAccountMode(tab.dataset.accountMode));
});

accountDialog.querySelector('.platform-account-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const mode = form.dataset.accountForm;
  const status = form.querySelector('.platform-account-status');
  status.textContent = 'Please wait…';
  if (mode === 'account') {
    try {
      const response = await fetch('account-api.php?action=logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout', csrf: accountCsrf })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not sign out.');
      accountState = null;
      accountCsrf = '';
      window.LEOBOTS_ACCOUNT = { user: null, csrf: '' };
      accountButton.textContent = 'Sign in';
      setAccountMode('login');
      status.textContent = 'Signed out.';
      window.setTimeout(() => accountDialog.close(), 400);
    } catch (error) {
      status.textContent = error.message;
    }
    return;
  }

  const formData = new FormData(form);
  const payload = {
    action: mode,
    csrf: accountCsrf,
    email: String(formData.get('email') || '').trim(),
    password: String(formData.get('password') || ''),
    fullName: String(formData.get('fullName') || '').trim()
  };
  try {
    const response = await fetch(`account-api.php?action=${mode}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Account request failed.');
    accountState = data.user;
    accountCsrf = data.csrf || accountCsrf;
    window.LEOBOTS_ACCOUNT = { user: accountState, csrf: accountCsrf };
    accountButton.textContent = accountState.full_name;
    window.dispatchEvent(new CustomEvent('leobots-account-state', {
      detail: { user: accountState, csrf: accountCsrf }
    }));
    status.textContent = mode === 'register' ? 'Account created.' : 'Signed in.';
    window.setTimeout(() => accountDialog.close(), 400);
  } catch (error) {
    status.textContent = error.message;
  }
});

loadAccountState();
