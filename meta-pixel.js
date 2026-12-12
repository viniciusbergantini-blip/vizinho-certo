(() => {
  'use strict';

  const pixelId = '1051298557990613';
  const consentKey = 'vc_marketing_consent_v1';
  const registrationKey = 'vc_meta_registration_ready_v1';
  const confirmationPath = '/cadastro-concluido';
  const landingPaths = new Set(['/', '/saojoao', '/maringa', '/londrina', '/indaiatuba']);
  const isLanding = landingPaths.has(location.pathname);
  const isConfirmation = location.pathname === confirmationPath;
  const isPreferences = location.pathname === '/privacidade';
  if (!isLanding && !isConfirmation && !isPreferences) return;
  // Recovery and other auth callbacks can contain credentials in the fragment.
  if (location.hash) return;

  let initialized = false;
  let pageViewSent = false;

  function consent() {
    try { return localStorage.getItem(consentKey); } catch { return null; }
  }

  function consumeRegistration() {
    if (!isConfirmation) return false;
    try {
      const expiresAt = Number(sessionStorage.getItem(registrationKey));
      sessionStorage.removeItem(registrationKey);
      return expiresAt > Date.now();
    } catch { return false; }
  }

  // The signal is consumed even if tracking is unavailable or consent was revoked.
  let registrationReady = consumeRegistration();

  function referrerIsSafe() {
    if (!document.referrer) return true;
    try {
      const referrer = new URL(document.referrer);
      if (referrer.search || referrer.hash || referrer.username || referrer.password) return false;
      if (referrer.origin === location.origin) {
        return landingPaths.has(referrer.pathname) || referrer.pathname === confirmationPath;
      }
      return referrer.protocol === 'https:' && referrer.pathname === '/';
    } catch { return false; }
  }

  function start() {
    if (consent() !== 'granted' || isPreferences || !referrerIsSafe()) return;
    if (isConfirmation && !registrationReady) return;

    try {
      // First-party attribution has already read the UTMs. Meta receives the clean page URL.
      if (location.search) history.replaceState(history.state, '', location.pathname);
      if (location.search || location.hash) return;
      if (!initialized) {
        if (window.fbq) return;
        // Queue calls until the official SDK loads.
        const fbq = function () {
          if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments);
          else fbq.queue.push(arguments);
        };
        fbq.push = fbq;
        fbq.loaded = true;
        fbq.version = '2.0';
        fbq.queue = [];
        window.fbq = window._fbq = fbq;
        fbq('set', 'autoConfig', false, pixelId);
        fbq('init', pixelId);
        initialized = true;
        const script = document.createElement('script');
        script.async = true;
        script.referrerPolicy = 'no-referrer';
        script.src = 'https://connect.facebook.net/en_US/fbevents.js';
        document.head.append(script);
      }

      window.fbq('consent', 'grant');
      if (isLanding && !pageViewSent) {
        pageViewSent = true;
        window.fbq('trackSingle', pixelId, 'PageView');
      }
      if (registrationReady) {
        registrationReady = false;
        window.fbq('trackSingle', pixelId, 'CompleteRegistration');
      }
    } catch {
      // Measurement must never interfere with access to the site.
    }
  }

  function revoke() {
    registrationReady = false;
    if (initialized) {
      const fbq = window.fbq;
      // Discard commands queued while the SDK was still downloading.
      if (!fbq.callMethod) {
        fbq.queue = fbq.queue.filter(([command]) => command === 'set' || command === 'init');
      }
      fbq('consent', 'revoke');
    }
    for (const cookie of ['_fbp', '_fbc']) {
      document.cookie = cookie + '=; Max-Age=0; Path=/; SameSite=Lax';
      document.cookie = cookie + '=; Max-Age=0; Path=/; SameSite=Lax; Domain=' + location.hostname;
      if (location.hostname === 'www.vizinhocerto.com.br') {
        document.cookie = cookie + '=; Max-Age=0; Path=/; SameSite=Lax; Domain=vizinhocerto.com.br';
      }
    }
  }

  function initializePreferences() {
    const panel = document.querySelector('[data-marketing-panel]');
    const open = document.querySelector('[data-marketing-open]');
    const status = panel?.querySelector('[data-marketing-status]');
    let openedFromFooter = false;
    const refresh = () => {
      if (status) status.textContent = consent() === 'granted' ? 'Marketing autorizado.' : 'Marketing desativado.';
    };

    open?.addEventListener('click', () => {
      openedFromFooter = true;
      panel.hidden = false;
      panel.querySelector('button').focus();
    });
    panel?.addEventListener('click', (event) => {
      const choice = event.target.closest('[data-marketing-choice]')?.dataset.marketingChoice;
      if (!['granted', 'denied'].includes(choice)) return;
      try {
        localStorage.setItem(consentKey, choice);
      } catch {
        revoke();
        if (status) status.textContent = 'Não foi possível salvar a preferência neste navegador.';
        return;
      }
      if (choice === 'granted') start();
      else revoke();
      refresh();
      if (isLanding) {
        panel.hidden = true;
        if (openedFromFooter) open.focus();
      }
    });
    if (panel && isLanding && consent() === null) panel.hidden = false;
    refresh();
    start();
  }

  window.addEventListener('storage', (event) => {
    if ((event.key === consentKey || event.key === null) && consent() !== 'granted') revoke();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && consent() !== 'granted') revoke();
  });
  document.addEventListener('DOMContentLoaded', initializePreferences);
})();
