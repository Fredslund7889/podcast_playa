// js/auth.js
let clerkInstance = null;

function getClerkFrontendApi(publishableKey) {
  const encoded = publishableKey.replace(/^pk_(test|live)_/, '');
  return atob(encoded).replace(/\$$/, '');
}

function loadScript(src, attrs = {}) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === 'true') return resolve();
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.crossOrigin = 'anonymous';
    Object.entries(attrs).forEach(([k, v]) => script.setAttribute(k, v));
    script.onload = () => {
      script.dataset.loaded = 'true';
      resolve();
    };
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
}

async function loadClerkV6WithUi(publishableKey) {
  const frontendApi = getClerkFrontendApi(publishableKey);
  const beforeKeys = new Set(Object.keys(window));

  await loadScript(
    `https://${frontendApi}/npm/@clerk/clerk-js@6/dist/clerk.browser.js`,
    { 'data-clerk-publishable-key': publishableKey }
  );

  await loadScript(
    `https://${frontendApi}/npm/@clerk/ui@6/dist/ui.browser.js`
  );

  const addedKeys = Object.keys(window).filter((k) => !beforeKeys.has(k));
  console.log('New globals after loading Clerk scripts:', addedKeys);
  console.log('Clerk UI candidates:', {
    __clerk_ui: window.__clerk_ui,
    ClerkUI: window.ClerkUI,
    __clerkUI: window.__clerkUI
  });

  const clerk = window.Clerk;
  if (!clerk) {
    throw new Error('window.Clerk was not available after loading clerk.browser.js');
  }

  const ui = window.__clerk_ui || window.ClerkUI || window.__clerkUI;
  await clerk.load(ui ? { ui } : undefined);
  return clerk;
}

export async function initAuth({ onSignedIn, onSignedOut }) {
  const configRes = await fetch('/api/config');
  const { publishableKey } = await configRes.json();

  if (!publishableKey) {
    throw new Error('Missing CLERK_PUBLISHABLE_KEY from /api/config');
  }

  const clerk = await loadClerkV6WithUi(publishableKey);
  clerkInstance = clerk;
  console.log('Loaded Clerk version:', clerk.version);

  const authGate = document.getElementById('auth-gate');
  const signInContainer = document.getElementById('clerk-sign-in');

  const handleState = async () => {
    if (clerk.user) {
      authGate?.classList.add('hidden');
      if (signInContainer) clerk.unmountSignIn(signInContainer);
      await onSignedIn(clerk.user);
    } else {
      authGate?.classList.remove('hidden');
      if (signInContainer) {
        clerk.mountSignIn(signInContainer);
      }
      await onSignedOut();
    }
  };

  clerk.addListener(handleState);
  await handleState();
}

export async function signOutUser() {
  if (clerkInstance) {
    await clerkInstance.signOut();
  }
}