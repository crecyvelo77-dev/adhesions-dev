(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const settings = byId('settings');
  const endpoint = byId('endpoint');
  const originInput = byId('origin');
  const pathInput = byId('path');
  const verify = document.querySelector('input[value="verification"]');
  const cancel = byId('cancel');
  const year = '2027';
  const timeoutMs = 20000;
  const maxDepth = 8;
  const maxChildren = 128;
  let active = null;

  function status(state, verdict, detail) {
    byId('status').dataset.state = state;
    byId('verdict').textContent = verdict;
    byId('detail').textContent = detail;
  }

  function showMethod() {
    byId('expectations').hidden = !verify.checked;
    byId('discoveryHelp').hidden = verify.checked;
    byId('error').hidden = true;
  }

  function invalid(input, reason) {
    byId('error').textContent = reason;
    byId('error').hidden = false;
    input.focus();
    return null;
  }

  function httpsOrigin(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && url.origin === value;
    } catch {
      return false;
    }
  }

  function canonicalPath(value) {
    if (!/^\[\s*(?:\d{1,3}(?:\s*,\s*\d{1,3})*)?\s*\]$/.test(value)) return null;
    try {
      const indices = JSON.parse(value);
      if (indices.length > maxDepth || indices.some(i => i >= maxChildren)) return null;
      return JSON.stringify(indices);
    } catch {
      return null;
    }
  }

  function readSettings() {
    const url = endpoint.value;
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url)) {
      return invalid(endpoint, 'Utilisez l’URL HTTPS exacte du déploiement DEV sur script.google.com, terminée par /exec, sans paramètre ni fragment.');
    }
    if (!verify.checked) return { url, expected: null };

    const origin = originInput.value;
    // Ce filtre de saisie ne remplace jamais l’égalité stricte à la réception.
    const google = /^https:\/\/(?:script\.google\.com|[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.googleusercontent\.com)$/;
    if (!httpsOrigin(origin) || !google.test(origin)) {
      return invalid(originInput, 'Indiquez l’origine HTTPS Google exacte contrôlée séparément, sans barre finale, port ou chemin.');
    }
    const path = canonicalPath(pathInput.value);
    if (!path) return invalid(pathInput, 'Saisissez [] ou une liste de 1 à 8 indices de 0 à 127, par exemple [0,1].');
    return { url, expected: { origin, path } };
  }

  // Les références de fenêtres et leurs indices sont accessibles entre origines.
  // Ne jamais lire le document ou l’URL d’une autre fenêtre.
  function sourcePath(root, source) {
    if (!root || !source) return null;
    const indices = [];
    try {
      while (source !== root) {
        if (indices.length === maxDepth) return null;
        const parent = source.parent;
        if (!parent || parent === source) return null;
        const limit = Math.min(parent.frames.length, maxChildren);
        let i = 0;
        while (i < limit && parent.frames[i] !== source) i++;
        if (i === limit) return null;
        indices.unshift(i);
        source = parent;
      }
      return JSON.stringify(indices);
    } catch {
      return null;
    }
  }

  function anomaly(test, reason) {
    test.issues.add(reason);
    byId('issues').textContent = Array.from(test.issues).join(' · ');
  }

  function finish(test, state, verdict, detail) {
    if (active !== test) return;
    active = null;
    clearTimeout(test.timer);
    window.removeEventListener('message', test.receive);
    test.frame.remove();
    byId('duration').textContent = Math.round(performance.now() - test.start) + ' ms';
    settings.disabled = false;
    cancel.hidden = true;
    status(state, verdict, detail);
  }

  function expire(test) {
    finish(test, 'failed', 'Délai dépassé', 'Aucune réponse conforme aux contrôles de cet essai dans les 20 secondes.');
  }

  function receive(test, event) {
    if (active !== test || !event.isTrusted) return;
    if (performance.now() - test.start >= timeoutMs) return expire(test);
    const path = sourcePath(test.frame.contentWindow, event.source);
    if (!path) return anomaly(test, 'Fenêtre étrangère ou inaccessible');
    const data = event.data;
    const fields = ['type', 'year', 'requestId', 'mode'];
    if (!data || Object.getPrototypeOf(data) !== Object.prototype ||
        Object.keys(data).length !== fields.length ||
        !fields.every(key => Object.prototype.hasOwnProperty.call(data, key)) ||
        data.type !== 'CV77_IFRAME_DIAGNOSTIC') {
      return anomaly(test, 'Format ou type incorrect');
    }
    if (data.requestId !== test.requestId) {
      if (byId('match').textContent === 'En attente') byId('match').textContent = 'Discordance';
      return anomaly(test, 'UUID discordant');
    }
    if (data.year !== year || data.mode !== test.mode) return anomaly(test, 'Année ou mode incorrect');
    byId('match').textContent = 'UUID identique';
    byId('observedPath').textContent = path;
    byId('observedOrigin').textContent = 'Origine refusée';
    if (!httpsOrigin(event.origin)) return anomaly(test, 'Origine opaque ou non HTTPS');
    byId('observedOrigin').textContent = event.origin;
    if (!test.expected) {
      return finish(test, 'observed', 'Observation non authentifiée',
        'La réponse est corrélée. Contrôlez séparément l’origine et le chemin avant un nouvel essai en vérification.');
    }
    const sameOrigin = event.origin === test.expected.origin;
    const samePath = path === test.expected.path;
    if (!sameOrigin) anomaly(test, 'Origine inattendue');
    if (!samePath) anomaly(test, 'Chemin inattendu');
    if (sameOrigin && samePath) {
      finish(test, 'verified', 'Réponse vérifiée', 'Origine, fenêtre, année, UUID et mode conformes pour cet essai uniquement.');
    }
  }

  function post(url, test) {
    const form = document.createElement('form');
    form.method = 'POST';
    form.enctype = 'application/x-www-form-urlencoded';
    form.action = url;
    form.target = test.frame.name;
    const payload = document.createElement('input');
    payload.type = 'hidden';
    payload.name = 'payload';
    payload.value = JSON.stringify({
      action: 'diagnosticIframe', year, requestId: test.requestId, mode: test.mode
    });
    form.append(payload);
    document.body.append(form);
    try {
      form.submit();
    } finally {
      form.remove();
    }
  }

  function start(mode) {
    if (active || settings.disabled) return;
    const config = readSettings();
    if (!config) return;
    byId('error').hidden = true;
    const requestId = crypto.randomUUID();
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.name = 'cv77-' + requestId;
    frame.referrerPolicy = 'no-referrer';
    const test = {
      frame, mode, requestId, expected: config.expected, start: performance.now(),
      issues: new Set(), receive: event => receive(test, event)
    };
    active = test;
    settings.disabled = true;
    cancel.hidden = false;
    byId('trial').textContent = (test.expected ? 'Vérification' : 'Découverte') + ' · ' + mode;
    byId('uuid').textContent = requestId;
    byId('match').textContent = 'En attente';
    byId('observedOrigin').textContent = '—';
    byId('observedPath').textContent = '—';
    byId('duration').textContent = 'En cours';
    byId('issues').textContent = 'Aucune';
    status('running', 'En attente du message', 'Le chargement de l’iframe ne suffit pas pour conclure.');
    try {
      document.body.append(frame);
      window.addEventListener('message', test.receive);
      test.timer = setTimeout(() => expire(test), timeoutMs);
      post(config.url, test);
    } catch {
      finish(test, 'failed', 'Essai interrompu', 'Le navigateur n’a pas pu lancer le test.');
    }
  }

  function stop() {
    if (active) finish(active, 'idle', 'Essai annulé', 'L’écoute est arrêtée.');
  }

  if (window.self !== window.top || location.protocol !== 'https:' || !window.crypto?.randomUUID) {
    status('failed', 'Diagnostic indisponible', 'Ouvrez directement la page sur l’origine HTTPS du formulaire avec un navigateur compatible UUID v4.');
    return;
  }
  settings.disabled = false;
  showMethod();
  document.querySelectorAll('input[name="check"]').forEach(input => input.addEventListener('change', showMethod));
  byId('parent').addEventListener('click', () => start('parent'));
  byId('top').addEventListener('click', () => start('top'));
  cancel.addEventListener('click', stop);
  window.addEventListener('pagehide', () => {
    stop();
    endpoint.value = originInput.value = pathInput.value = '';
  });
})();
