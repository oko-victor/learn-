(() => {
  'use strict';

  const API = window.CALCULATOR_API_URLS || {
    python: 'http://127.0.0.1:8000',
    go: 'http://127.0.0.1:8001',
  };
  const labels = { add: '+', subtract: '−', multiply: '×', divide: '÷', modulus: '%', power: '^' };
  const historyKey = 'arithmetica-history-v1';
  const themeKey = 'arithmetica-theme';
  const keypad = document.querySelector('#keypad');
  const display = document.querySelector('#display');
  const expression = document.querySelector('#expression');
  const notice = document.querySelector('#notice');
  const backendPicker = document.querySelector('#backend');
  const historyList = document.querySelector('#history-list');
  const historyCount = document.querySelector('#history-count');
  const statusDot = document.querySelector('#status-dot');
  const themeToggle = document.querySelector('#theme-toggle');
  const formatter = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 15 });

  let current = '0';
  let firstOperand = null;
  let operation = null;
  let replaceCurrent = false;
  let pending = false;
  let history = loadHistory();

  function safeGet(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }

  function safeSet(key, value) {
    try { localStorage.setItem(key, value); } catch { /* Storage may be disabled or full. */ }
  }

  function loadHistory() {
    try {
      const saved = JSON.parse(safeGet(historyKey) || '[]');
      if (!Array.isArray(saved)) return [];
      return saved.filter(item => item && typeof item.a === 'string' && typeof item.b === 'string'
        && typeof item.result === 'string' && labels[item.op] && ['python', 'go'].includes(item.backend))
        .slice(0, 50);
    } catch { return []; }
  }

  function updateScreen() {
    const numericValue = Number(current);
    display.textContent = Number.isFinite(numericValue) ? formatter.format(numericValue) : current;
    expression.textContent = firstOperand === null ? '\u00a0' : `${formatter.format(firstOperand)} ${labels[operation]}`;
  }

  function setNotice(message, state = '') {
    notice.textContent = message;
    notice.classList.toggle('is-loading', state === 'loading');
    keypad.setAttribute('aria-busy', String(state === 'loading'));
    keypad.querySelectorAll('button').forEach(button => { button.disabled = state === 'loading'; });
    pending = state === 'loading';
  }

  function enterDigit(digit) {
    if (pending) return;
    setNotice('');
    if (replaceCurrent) {
      current = digit === '.' ? '0.' : digit;
      replaceCurrent = false;
    } else if (digit === '.' && current.includes('.')) {
      return;
    } else if (current === '0' && digit !== '.') {
      current = digit;
    } else if (current === '-0' && digit !== '.') {
      current = `-${digit}`;
    } else if (current.length < 18) {
      current += digit;
    }
    updateScreen();
  }

  function toggleSign() {
    if (pending) return;
    setNotice('');
    if (replaceCurrent && operation !== null) {
      current = '-0';
    } else {
      current = current.startsWith('-') ? current.slice(1) : `-${current}`;
    }
    replaceCurrent = false;
    updateScreen();
  }

  async function chooseOperation(name) {
    if (pending) return;
    setNotice('');
    if (operation && !replaceCurrent) {
      await calculate();
      if (notice.textContent) return;
    }
    firstOperand = Number(current);
    operation = name;
    replaceCurrent = true;
    updateScreen();
  }

  function formatValue(value) {
    return Number(value).toPrecision(15).replace(/(?:\.0+|(?:(\.\d*?)0+))(?=e|$)/, '$1').replace('e+', 'e');
  }

  async function calculate() {
    if (pending || firstOperand === null || !operation || replaceCurrent) return;
    const a = firstOperand;
    const b = Number(current);
    const op = operation;
    const backend = backendPicker.value;
    setNotice('Calculating…', 'loading');

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8_000);
    try {
      const response = await fetch(`${API[backend]}/api/calculate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ a, operation: op, b }),
        signal: controller.signal,
      });
      let data;
      try { data = await response.json(); }
      catch { throw new Error('The selected backend returned an invalid response.'); }
      if (!response.ok) throw new Error(data.error || `Calculation failed (HTTP ${response.status}).`);
      if (typeof data.result !== 'number' || !Number.isFinite(data.result)) {
        throw new Error('The selected backend returned an invalid result.');
      }

      const result = formatValue(data.result);
      history.unshift({
        a: formatValue(a), b: formatValue(b), op, result, backend,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      });
      history = history.slice(0, 50);
      safeSet(historyKey, JSON.stringify(history));
      current = String(data.result);
      firstOperand = null;
      operation = null;
      replaceCurrent = true;
      renderHistory();
      updateScreen();
      expression.textContent = `${formatter.format(a)} ${labels[op]} ${formatter.format(b)} =`;
      setNotice('');
    } catch (error) {
      const message = error.name === 'AbortError'
        ? 'The request timed out. Check that the backend is running.'
        : error instanceof TypeError
          ? `${backend === 'python' ? 'Python' : 'Go'} backend is unavailable at ${API[backend]}. Check the API URL, CORS allowlist, and service status.`
          : error.message;
      setNotice(message);
    } finally {
      window.clearTimeout(timeout);
      if (pending) setNotice('');
    }
  }

  function clearAll() {
    if (pending) return;
    current = '0';
    firstOperand = null;
    operation = null;
    replaceCurrent = false;
    setNotice('');
    updateScreen();
  }

  function deleteLast() {
    if (pending || replaceCurrent) return;
    setNotice('');
    current = current.length <= 1 || (current.length === 2 && current.startsWith('-'))
      ? '0' : current.slice(0, -1);
    updateScreen();
  }

  function renderHistory() {
    historyCount.textContent = `${history.length} calculation${history.length === 1 ? '' : 's'}`;
    if (history.length === 0) {
      historyList.innerHTML = '<div class="empty-state"><span class="empty-icon" aria-hidden="true">↗</span><p>Your calculations will appear here.</p><small>Complete a calculation to start your history.</small></div>';
      return;
    }
    historyList.innerHTML = history.map(item => `
      <article class="history-item">
        <div class="history-copy">
          <div class="history-equation">${escapeHTML(item.a)} ${labels[item.op]} ${escapeHTML(item.b)}</div>
          <div class="history-result">= ${escapeHTML(item.result)}</div>
          <div class="history-meta">${item.backend === 'python' ? 'Python' : 'Go'} · ${escapeHTML(item.time || '')}</div>
        </div>
      </article>`).join('');
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[character]);
  }

  let healthCheckID = 0;
  async function checkBackend() {
    const checkID = ++healthCheckID;
    const backend = backendPicker.value;
    statusDot.classList.add('is-checking');
    statusDot.classList.remove('is-offline');
    statusDot.setAttribute('aria-label', `Checking ${backend} backend`);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 2_500);
    try {
      const response = await fetch(`${API[backend]}/api/health`, { signal: controller.signal });
      const data = await response.json();
      const online = response.ok && data.status === 'ok' && data.backend === backend;
      if (checkID === healthCheckID) {
        statusDot.classList.toggle('is-offline', !online);
        statusDot.setAttribute('aria-label', `${backend} backend ${online ? 'online' : 'offline'}`);
      }
    } catch {
      if (checkID === healthCheckID) {
        statusDot.classList.add('is-offline');
        statusDot.setAttribute('aria-label', `${backend} backend offline`);
      }
    } finally {
      window.clearTimeout(timeout);
      if (checkID === healthCheckID) statusDot.classList.remove('is-checking');
    }
  }

  function setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const switchTo = theme === 'dark' ? 'light' : 'dark';
    themeToggle.setAttribute('aria-label', `Switch to ${switchTo} theme`);
    themeToggle.title = `Switch to ${switchTo} theme`;
    themeToggle.querySelector('.theme-icon').textContent = theme === 'dark' ? '☼' : '☾';
    safeSet(themeKey, theme);
  }

  keypad.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || pending) return;
    if (button.dataset.digit !== undefined) enterDigit(button.dataset.digit);
    else if (button.dataset.op) chooseOperation(button.dataset.op);
    else if (button.dataset.action === 'calculate') calculate();
    else if (button.dataset.action === 'clear') clearAll();
    else if (button.dataset.action === 'delete') deleteLast();
    else if (button.dataset.action === 'sign') toggleSign();
  });

  document.querySelector('#clear-history').addEventListener('click', () => {
    history = [];
    try { localStorage.removeItem(historyKey); } catch { /* Storage may be disabled. */ }
    renderHistory();
  });

  document.addEventListener('keydown', event => {
    if (event.target instanceof Element && event.target.closest('select, input, textarea')) return;
    if (/^[0-9.]$/.test(event.key)) enterDigit(event.key);
    else if (event.key === 'Enter' || event.key === '=') {
      if (event.target.tagName !== 'BUTTON') { event.preventDefault(); calculate(); }
    } else if (event.key === 'Backspace') { event.preventDefault(); deleteLast(); }
    else if (event.key === 'Escape') clearAll();
    else if (event.key === 'F9' || event.key === '_') toggleSign();
    else if (event.key === '+') chooseOperation('add');
    else if (event.key === '-') {
      if ((replaceCurrent && operation !== null) || (!replaceCurrent && current === '0' && firstOperand === null)) toggleSign();
      else chooseOperation('subtract');
    } else if (event.key === '*') chooseOperation('multiply');
    else if (event.key === '/') { event.preventDefault(); chooseOperation('divide'); }
    else if (event.key === '%') chooseOperation('modulus');
    else if (event.key === '^') chooseOperation('power');
  });

  backendPicker.addEventListener('change', checkBackend);
  themeToggle.addEventListener('click', () => {
    setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  });

  renderHistory();
  updateScreen();
  setTheme(safeGet(themeKey) === 'light' ? 'light' : 'dark');
  checkBackend();
})();
