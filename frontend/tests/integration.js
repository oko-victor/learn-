/* Run from a local static server at http://127.0.0.1:5500/tests/integration.html. */
const output = document.querySelector('#result');
const waitFor = async (predicate, message) => {
  const deadline = Date.now() + 6000;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 40));
  }
  throw new Error(`Timed out: ${message}`);
};
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const closeEnough = (a, b) => Math.abs(a - b) <= Math.max(1, Math.abs(a), Math.abs(b)) * 1e-14;

document.addEventListener('DOMContentLoaded', async () => {
  try {
    const frame = document.querySelector('#app');
    const appURL = new URL(frame.getAttribute('src'), window.location.href).href;
    if (frame.contentDocument.URL !== appURL || frame.contentDocument.readyState !== 'complete') {
      await new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
    }
    const doc = frame.contentDocument;
    output.textContent = 'Checking selected Python backend…';
    await waitFor(() => doc.querySelector('#status-dot').getAttribute('aria-label') === 'python backend online', 'Python health check');
    output.textContent = 'Checking API arithmetic and validation…';
    assert(!frame.contentWindow.matchMedia('(max-width: 760px)').matches, 'desktop responsive breakpoint');
    frame.style.width = '375px';
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    assert(frame.contentWindow.matchMedia('(max-width: 760px)').matches, 'mobile responsive breakpoint');
    frame.style.width = '1000px';

    const cases = [
      [1.25, 'add', 2.5, 3.75], [-4, 'subtract', 2, -6], [-3, 'multiply', 2, -6],
      [-7, 'divide', 2, -3.5], [-7, 'modulus', 3, -1], [2, 'power', -3, 0.125],
      [1e150, 'multiply', 1e150, 1e300],
    ];
    for (const [a, operation, b, expected] of cases) {
      const outputs = [];
      for (const engine of ['python', 'go']) {
        const response = await fetch(`http://127.0.0.1:${engine === 'python' ? 8000 : 8001}/api/calculate`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ a, operation, b }),
        });
        const payload = await response.json();
        assert(response.ok && closeEnough(payload.result, expected), `${engine} ${operation} result mismatch`);
        outputs.push(payload.result);
      }
      assert(closeEnough(outputs[0], outputs[1]), `${operation} differs between engines`);
    }

    for (const engine of ['python', 'go']) {
      const health = await fetch(`http://127.0.0.1:${engine === 'python' ? 8000 : 8001}/api/health`);
      assert(health.ok && (await health.json()).backend === engine, `${engine} health API`);
      const invalid = await fetch(`http://127.0.0.1:${engine === 'python' ? 8000 : 8001}/api/calculate`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ a: 1, operation: 'divide', b: 0 }),
      });
      assert(invalid.status === 400 && (await invalid.json()).error, `${engine} invalid request status`);
    }

    doc.querySelector('#clear-history').click();
    doc.querySelector('[data-action="clear"]').click();
    doc.querySelector('[data-action="sign"]').click();
    doc.querySelector('[data-digit="1"]').click();
    doc.querySelector('[data-op="add"]').click();
    doc.querySelector('[data-action="sign"]').click();
    doc.querySelector('[data-digit="2"]').click();
    doc.querySelector('[data-action="calculate"]').click();
    assert(doc.querySelector('[data-action="calculate"]').disabled, 'loading state disables calculator keys');
    await waitFor(() => doc.querySelector('#history-count').textContent === '1 calculation', 'Python UI calculation');
    assert(doc.querySelector('#display').textContent === '-3', `Python UI negative result: ${doc.querySelector('#display').textContent}`);
    assert(doc.querySelector('.history-meta').textContent.includes('Python'), 'Python engine recorded in history');

    const enginePicker = doc.querySelector('#backend');
    enginePicker.value = 'go';
    enginePicker.dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(() => doc.querySelector('#status-dot').getAttribute('aria-label') === 'go backend online', 'Go health check');
    doc.querySelector('[data-action="clear"]').click();
    doc.dispatchEvent(new KeyboardEvent('keydown', { key: '2', bubbles: true }));
    doc.dispatchEvent(new KeyboardEvent('keydown', { key: '^', bubbles: true }));
    doc.dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true }));
    doc.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await waitFor(() => doc.querySelector('#history-count').textContent === '2 calculations', 'Go keyboard calculation');
    assert(doc.querySelector('#display').textContent === '8', 'Go keyboard exponent result');
    assert([...doc.querySelectorAll('.history-meta')][0].textContent.includes('Go'), 'Go engine recorded in history');

    doc.querySelector('[data-action="clear"]').click();
    for (const key of ['-', '4', '+', '-', '2', 'Enter']) {
      doc.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    }
    await waitFor(() => doc.querySelector('#history-count').textContent === '3 calculations', 'negative keyboard operands');
    assert(doc.querySelector('#display').textContent === '-6', 'keyboard negative operands');

    doc.querySelector('[data-action="clear"]').click();
    doc.querySelector('[data-digit="1"]').click();
    doc.querySelector('[data-op="divide"]').click();
    doc.querySelector('[data-digit="0"]').click();
    doc.querySelector('[data-action="calculate"]').click();
    await waitFor(() => doc.querySelector('#notice').textContent.toLowerCase().includes('divide by zero'), 'UI API error state');
    assert(doc.querySelector('#history-count').textContent === '3 calculations', 'failed calculations are not added to history');

    const theme = doc.documentElement.dataset.theme;
    output.textContent = 'Checking theme and history controls…';
    doc.querySelector('#theme-toggle').click();
    assert(doc.documentElement.dataset.theme !== theme, 'theme toggle');
    doc.querySelector('#clear-history').click();
    assert(doc.querySelector('#history-count').textContent === '0 calculations', 'clear history');
    output.dataset.status = 'passed';
    output.textContent = 'Passed: both APIs, arithmetic parity, invalid requests, Python and Go UI flows, loading/error states, keyboard controls, themes, and history.';
  } catch (error) {
    output.dataset.status = 'failed';
    output.textContent = `${error.name}: ${error.message}\n${error.stack || ''}`;
  }
});
