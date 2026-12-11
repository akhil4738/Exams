(() => {
  const $ = id => document.getElementById(id);
  let adminToken = '', submissions = [];
  function note(id, text, kind='muted') { $(id).textContent = text; $(id).className = `small ${kind}`; }
  async function login() {
    $('adminLoginBtn').disabled = true; note('adminLoginMsg','Authenticating…');
    try { const r=await ExamAPI.call('adminLogin',{secret:$('adminSecret').value}); adminToken=r.adminToken; $('adminLogin').classList.add('hidden'); $('dashboard').classList.remove('hidden'); await loadExams(); }
    catch(e){note('adminLoginMsg',e.message,'error');} finally{$('adminLoginBtn').disabled=false;}
  }
  async function loadExams() {
    const rows=await ExamAPI.call('listExams',{adminToken}); const select=$('examSelect'); select.innerHTML='<option value="">Choose exam</option>';
    rows.forEach(x=>{const o=document.createElement('option');o.value=x.examId;o.textContent=`${x.examId} — ${x.title} (${x.status})`;select.appendChild(o);});
    $('stats').innerHTML=`<div class="stat"><span class="small muted">Total exams</span><strong>${rows.length}</strong></div><div class="stat"><span class="small muted">Open exams</span><strong>${rows.filter(x=>x.status==='OPEN').length}</strong></div><div class="stat"><span class="small muted">Selected exam</span><strong id="selectedStat">—</strong></div><div class="stat"><span class="small muted">Candidates</span><strong id="candidateStat">—</strong></div>`;
  }
  async function createExam() {
    $('createExamBtn').disabled=true; note('createMsg','Creating examination…');
    try { const r=await ExamAPI.call('createExam',{adminToken,examId:$('newExamId').value,title:$('newTitle').value,durationMinutes:Number($('newDuration').value),marksPerQuestion:Number($('newMarks').value)}); note('createMsg',`Created ${r.examId}. Student link: ${r.studentUrl}`,'success'); await loadExams(); $('examSelect').value=r.examId; await loadSubmissions(); }
    catch(e){note('createMsg',e.message,'error');} finally{$('createExamBtn').disabled=false;}
  }
  async function loadSubmissions() {
    const examId=$('examSelect').value; if(!examId)return note('examControlMsg','Select an examination first.');
    $('submissionRows').innerHTML='<tr><td colspan="8">Loading…</td></tr>';
    try {
      submissions=await ExamAPI.call('listSubmissions',{adminToken,examId});
      $('submissionCount').textContent=`${submissions.length} candidates`; $('selectedStat').textContent=examId; $('candidateStat').textContent=submissions.length;
      $('submissionRows').innerHTML='';
      if(!submissions.length){$('submissionRows').innerHTML='<tr><td colspan="8" class="muted">No students have started this exam.</td></tr>';return;}
      submissions.forEach(s=>{
        const tr=document.createElement('tr');
        const vals=[s.name,s.rollNo,new Date(s.startedAt).toLocaleString(),s.submittedAt?new Date(s.submittedAt).toLocaleString():'In progress',s.submitted1?s.score1:'—',s.submitted2?s.score2:'—',s.finalSubmitted?s.total+'/100':'Pending'];
        vals.forEach(v=>{const td=document.createElement('td');td.textContent=v;tr.appendChild(td);});
        const td=document.createElement('td'),b=document.createElement('button');b.textContent='View';b.className='secondary';b.onclick=()=>viewSubmission(s.token);td.appendChild(b);tr.appendChild(td);$('submissionRows').appendChild(tr);
      }); note('examControlMsg','Submission list updated.','success');
    } catch(e){note('examControlMsg',e.message,'error');}
  }
  async function viewSubmission(token) {
    $('detailPane').textContent='Loading submission…';
    try {
      const d=await ExamAPI.call('getSubmission',{adminToken,token});
      const root=document.createElement('div');
      const h=document.createElement('h3');h.textContent=`${d.name} (${d.rollNo}) — ${d.score1+d.score2}/100`;root.appendChild(h);
      [1,2].forEach(i=>{
        const title=document.createElement('h4');title.textContent=`Question ${i} — ${i===1?d.score1:d.score2} marks`;root.appendChild(title);
        const pre=document.createElement('pre');pre.className='output';pre.textContent=d['code'+i]||'No code submitted';root.appendChild(pre);
        const result=document.createElement('pre');result.className='output';result.textContent=(d['result'+i]&&d['result'+i].output)||'No execution result';root.appendChild(result);
      });
      $('detailPane').replaceChildren(root);
    } catch(e){$('detailPane').textContent=e.message;}
  }
  function exportCsv() {
    if(!submissions.length)return note('examControlMsg','No submissions to export.');
    const headers=['Name','Roll Number','Started At','Submitted At','Q1 Marks','Q2 Marks','Total','Final Submitted'];
    const rows=submissions.map(s=>[s.name,s.rollNo,s.startedAt,s.submittedAt,s.score1,s.score2,s.total,s.finalSubmitted?'Yes':'No']);
    const csv=[headers,...rows].map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const a=document.createElement('a');a.href=url;a.download=`${$('examSelect').value}-results.csv`;a.click();URL.revokeObjectURL(url);
  }
  $('adminLoginBtn').addEventListener('click',login);$('createExamBtn').addEventListener('click',createExam);$('openExamBtn').addEventListener('click',loadSubmissions);$('refreshBtn').addEventListener('click',async()=>{await loadExams();await loadSubmissions();});$('exportBtn').addEventListener('click',exportCsv);
  $('examSelect').addEventListener('change',()=>{loadSubmissions();});
  $('copyLinkBtn').addEventListener('click',async()=>{const url=new URL('index.html',location.href).href;try{await navigator.clipboard.writeText(url);note('examControlMsg','Student link copied: '+url,'success');}catch(e){note('examControlMsg',url);}});
})();
