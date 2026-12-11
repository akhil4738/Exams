(() => {
  const $ = id => document.getElementById(id);
  let session = null, exam = null, questions = [], current = 0, editor = null, timerHandle = null, locked = false;
  const drafts = ['', ''];
  const submissions = [false, false];
  const monacoBase = `https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/${window.EXAM_CONFIG.MONACO_VERSION}/min`;

  function message(el, text, kind='muted') { el.textContent = text; el.className = `small ${kind}`; }
  function show(view) { ['loginView','examView','doneView'].forEach(id => $(id).classList.toggle('hidden', id !== view)); }
  function loadMonaco() {
    return new Promise((resolve, reject) => {
      if (window.monaco) return resolve();
      window.require = { paths: { vs: `${monacoBase}/vs` } };
      const script = document.createElement('script'); script.src = `${monacoBase}/vs/loader.min.js`;
      script.onload = () => window.require(['vs/editor/editor.main'], resolve);
      script.onerror = () => reject(new Error('Could not load Monaco editor. Check your internet connection.'));
      document.head.appendChild(script);
    });
  }
  function renderQuestion() {
    const q = questions[current];
    $('questionTag').textContent = `Question ${current + 1} of ${questions.length}`;
    $('questionTitle').textContent = q.title;
    $('questionMarks').textContent = `${q.marks} marks`;
    $('questionDescription').innerHTML = q.descriptionHtml;
    $('questionConstraints').textContent = `Constraints: ${q.constraints}`;
    $('questionStatus').textContent = submissions[current] ? 'Answer submitted. You may update it until final exam submission.' : 'Not submitted yet.';
    if (editor) editor.setValue(drafts[current] || q.starterCode);
    $('prevBtn').disabled = current === 0;
    $('nextBtn').disabled = current === questions.length - 1;
    $('questionNav').innerHTML = '';
    questions.forEach((_, i) => {
      const b = document.createElement('button'); b.className = i === current ? '' : 'secondary';
      b.textContent = `${i + 1}${submissions[i] ? ' ✓' : ''}`; b.onclick = () => switchQuestion(i); $('questionNav').appendChild(b);
    });
  }
  function switchQuestion(i) {
    if (locked || i < 0 || i >= questions.length) return;
    if (editor) drafts[current] = editor.getValue();
    const previous = current; current = i; renderQuestion(); $('output').textContent = 'Run your code to see the output.';
    if (session && drafts[previous]) ExamAPI.call('saveDraft', { token: session.token, questionIndex: previous, sourceCode: drafts[previous] }).catch(() => {});
  }
  function startTimer() {
    const tick = () => {
      const left = Math.max(0, Math.floor((session.expiresAt - Date.now()) / 1000));
      $('timer').textContent = `${String(Math.floor(left / 60)).padStart(2,'0')}:${String(left % 60).padStart(2,'0')}`;
      if (left <= 300) $('timer').style.color = '#c93446';
      if (left <= 0) { clearInterval(timerHandle); finishExam(true); }
    };
    tick(); timerHandle = setInterval(tick, 1000);
  }
  async function login() {
    const examId = $('examId').value.trim(), rollNo = $('rollNo').value.trim(), name = $('studentName').value.trim();
    if (!examId || !rollNo || !name) return message($('loginMessage'), 'Enter Exam ID, roll number and full name.', 'error');
    $('loginBtn').disabled = true; message($('loginMessage'), 'Checking exam details…');
    try {
      const result = await ExamAPI.call('studentLogin', { examId, rollNo, name });
      session = result.session; exam = result.exam; questions = result.questions;
      drafts[0] = result.drafts[0] || ''; drafts[1] = result.drafts[1] || '';
      submissions[0] = !!result.submitted[0]; submissions[1] = !!result.submitted[1];
      if (result.finalSubmitted) { $('doneMessage').textContent = 'A final submission already exists for this candidate.'; show('doneView'); return; }
      $('examTitle').textContent = exam.title; $('studentInfo').textContent = `${name} • ${rollNo}`;
      $('sideName').textContent = name; $('sideRoll').textContent = rollNo;
      show('examView'); await loadMonaco();
      editor = monaco.editor.create($('editor'), { value: drafts[0] || questions[0].starterCode, language: 'java', theme: 'vs-dark', automaticLayout: true, minimap: { enabled: false }, fontSize: 14, tabSize: 4, scrollBeyondLastLine: false });
      renderQuestion(); startTimer();
      setInterval(() => { if (!locked && session && editor) { drafts[current] = editor.getValue(); if (drafts[current]) ExamAPI.call('saveDraft', { token: session.token, questionIndex: current, sourceCode: drafts[current] }).catch(() => {}); } }, 20000);
    } catch (e) { message($('loginMessage'), e.message, 'error'); }
    finally { $('loginBtn').disabled = false; }
  }
  async function runCode() {
    if (locked) return;
    drafts[current] = editor.getValue(); $('runBtn').disabled = true; $('output').textContent = 'Compiling and running sample tests…';
    try {
      const r = await ExamAPI.call('runCode', { token: session.token, questionIndex: current, sourceCode: drafts[current] });
      $('output').textContent = r.output || r.message || 'Execution completed.';
      if (r.error) $('output').textContent += `\n${r.error}`;
    } catch (e) { $('output').textContent = e.message; }
    finally { $('runBtn').disabled = false; }
  }
  async function saveDraft() {
    if (locked) return;
    drafts[current] = editor.getValue(); $('saveBtn').disabled = true;
    try { await ExamAPI.call('saveDraft', { token: session.token, questionIndex: current, sourceCode: drafts[current] }); message($('questionStatus'), 'Draft saved securely.'); }
    catch (e) { message($('questionStatus'), e.message, 'error'); }
    finally { $('saveBtn').disabled = false; }
  }
  async function submitAnswer() {
    if (locked) return;
    drafts[current] = editor.getValue(); $('submitQuestionBtn').disabled = true;
    try {
      const r = await ExamAPI.call('submitAnswer', { token: session.token, questionIndex: current, sourceCode: drafts[current] });
      submissions[current] = true; renderQuestion(); $('output').textContent = r.output || 'Answer submitted.';
      message($('questionStatus'), `Answer recorded. Test cases passed: ${r.passed}/${r.total}.`, 'success');
    } catch (e) { message($('questionStatus'), e.message, 'error'); }
    finally { $('submitQuestionBtn').disabled = false; }
  }
  async function finishExam(auto=false) {
    if (locked || !session) return;
    if (!auto && !confirm('Submit the entire examination? You cannot change answers afterwards.')) return;
    locked = true; if (editor) drafts[current] = editor.getValue(); clearInterval(timerHandle);
    $('finalSubmitBtn').disabled = true;
    try {
      const r = await ExamAPI.call('finalSubmit', { token: session.token, drafts });
      show('doneView'); $('doneMessage').textContent = auto ? 'Time expired. Your examination was automatically submitted.' : 'Your final submission has been recorded successfully.';
      $('doneScore').textContent = `Automated score: ${r.score} / 100`;
    } catch (e) { locked = false; $('finalSubmitBtn').disabled = false; message($('questionStatus'), e.message, 'error'); }
  }
  $('loginBtn').addEventListener('click', login);
  $('runBtn').addEventListener('click', runCode);
  $('saveBtn').addEventListener('click', saveDraft);
  $('submitQuestionBtn').addEventListener('click', submitAnswer);
  $('prevBtn').addEventListener('click', () => switchQuestion(current - 1));
  $('nextBtn').addEventListener('click', () => switchQuestion(current + 1));
  $('finalSubmitBtn').addEventListener('click', () => finishExam(false));
  window.addEventListener('beforeunload', e => { if (session && !locked) { e.preventDefault(); e.returnValue = ''; } });
})();
