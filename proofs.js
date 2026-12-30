(() => {
  const cards = [...document.querySelectorAll('.proof-card')];
  let compiledModule = null;
  function normalize(value) {
    let out = String(value ?? '');
    if (out.startsWith('"') && out.endsWith('"')) {
      try { out = JSON.parse(out) || ''; } catch { /* keep raw */ }
    }
    return out.replace(/\r\n/g, '\n').trimEnd();
  }
  function runOnce(source, args) {
    return new Promise(resolve => {
      let settled = false;
      const worker = new Worker('assets/play/worker.js', { type: 'module' });
      let timer, loadTimer;
      const done = result => {
        if (settled) return;
        settled = true;
        clearTimeout(timer); clearTimeout(loadTimer);
        worker.terminate();
        resolve(result);
      };
      loadTimer = setTimeout(() => done({ error: 'Load timed out. Check your connection.' }), 60000);
      worker.onmessage = ({ data }) => {
        if (data.ready) {
          compiledModule = data.module;
          clearTimeout(loadTimer); clearTimeout(timer);
          timer = setTimeout(() => done({ error: 'Stopped after 5 seconds.' }), 5000);
        } else if ('error' in data) done({ error: data.error });
        else done({ value: data.value });
      };
      worker.onerror = () => done({ error: 'Runtime unavailable. Reload in a browser with WebAssembly support.' });
      worker.postMessage({ module: compiledModule, source, args });
    });
  }
  fetch('assets/proofs/proofs.json?v=orbit').then(r => r.json()).then(proofs => {
    const byId = new Map(proofs.map(p => [p.id, p]));
    for (const card of cards) {
      const proof = byId.get(card.dataset.proof);
      if (!proof) {
        card.querySelector('.proof-status').textContent = 'Example unavailable. Reload to retry.';
        continue;
      }
      const button = card.querySelector('.run-proof');
      const box = card.querySelector('.proof-result');
      const status = card.querySelector('.proof-status');
      const output = card.querySelector('.proof-output');
      status.textContent = 'Not run';
      button.disabled = false;
      button.addEventListener('click', async () => {
        if (button.disabled) return;
        button.disabled = true;
        status.textContent = 'Running…';
        box.classList.remove('pass', 'fail');
        output.textContent = '';
        try {
          const source = await fetch(proof.file).then(r => r.text());
          const result = await runOnce(source, proof.args);
          if (result.error) {
            box.classList.add('fail'); status.textContent = 'Error';
            output.textContent = result.error;
          } else {
            const actual = normalize(result.value);
            const expected = normalize(proof.expected);
            const pass = actual === expected;
            box.classList.add(pass ? 'pass' : 'fail');
            status.textContent = pass ? 'Pass · matches expected output' : 'Output differs from receipt';
            output.textContent = 'Actual: ' + actual + (pass ? '' : '\nExpected: ' + expected);
          }
        } catch (error) {
          box.classList.add('fail'); status.textContent = 'Error'; output.textContent = String(error);
        }
        button.disabled = false;
      });
    }
  }).catch(() => {
    for (const card of cards) card.querySelector('.proof-status').textContent = 'Could not load receipts';
  });
})();
