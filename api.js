(function () {
  const pending = new Map();
  let frame;

  function getFrame() {
    if (frame) return frame;
    frame = document.createElement('iframe');
    frame.name = 'exam-api-bridge';
    frame.id = 'exam-api-bridge';
    frame.hidden = true;
    document.body.appendChild(frame);
    return frame;
  }

  window.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || data.type !== 'JAVA_DSA_API_RESULT' || !data.nonce) return;
    const item = pending.get(data.nonce);
    if (!item || event.source !== getFrame().contentWindow) return;
    pending.delete(data.nonce);
    clearTimeout(item.timer);
    data.ok ? item.resolve(data.result) : item.reject(new Error(data.error || 'Request failed'));
  });

  window.ExamAPI = {
    call(action, payload = {}) {
      const endpoint = window.EXAM_CONFIG && window.EXAM_CONFIG.API_URL;
      if (!endpoint || endpoint.includes('PASTE_YOUR')) {
        return Promise.reject(new Error('Admin setup required: add your Apps Script Web App URL in config.js.'));
      }
      const nonce = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()).replace(/[^a-zA-Z0-9-]/g, '');
      const form = document.createElement('form');
      form.method = 'POST';
      form.action = endpoint;
      form.target = getFrame().name;
      form.enctype = 'application/x-www-form-urlencoded';
      form.style.display = 'none';
      const input = document.createElement('input');
      input.name = 'payload';
      input.value = JSON.stringify({ action, payload, nonce });
      form.appendChild(input);
      document.body.appendChild(form);
      const promise = new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(nonce);
          reject(new Error('The server did not respond. Check your Apps Script deployment and try again.'));
        }, 45000);
        pending.set(nonce, { resolve, reject, timer });
      });
      form.submit();
      form.remove();
      return promise;
    }
  };
})();
