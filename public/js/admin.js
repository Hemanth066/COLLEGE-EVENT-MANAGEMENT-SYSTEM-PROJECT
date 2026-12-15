if (typeof BroadcastChannel !== 'undefined') {
  const sessionChannel = new BroadcastChannel('CEM_ACTIVE_TAB_CHANNEL');
  sessionChannel.onmessage = (event) => {
    if (event.data === 'PING') {
      sessionChannel.postMessage({ type: 'PONG', role: 'Admin' });
    }
  };
}

window.addEventListener('pageshow', (event) => {
  if (event.persisted || !localStorage.getItem('adminData')) {
    window.location.replace('index.html');
  }
});

function startAdminSessionVerification() {
  setInterval(async () => {
    const aData = JSON.parse(localStorage.getItem('adminData') || '{}');
    const sessId = localStorage.getItem('sessionId');
    if (!aData.username && !aData._id) return;
    try {
      const res = await fetch('/api/admin/verify-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: aData._id, username: aData.username, sessionId: sessId })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.valid === false) {
          alert('⚠️ Your account was logged in on another device. You have been logged out.');
          localStorage.clear();
          window.location.replace('index.html');
        }
      }
    } catch (e) {}
  }, 4000);
}

let currentAdmin = null;
let allFaculty = [], allStudents = [], allEvents = [], allRegs = [], allCoordinators = [], allBranches = [];
let modalMode = '', modalId = '';

document.addEventListener('DOMContentLoaded', () => {
  startAdminSessionVerification();
  currentAdmin = JSON.parse(localStorage.getItem('adminData'));
  if (!currentAdmin) { window.location.replace('index.html'); return; }
  document.getElementById('adminName').textContent = currentAdmin.fullName || currentAdmin.username || 'Admin';
  loadStats();
  loadBranches();
});

// ── TAB ────────────────────────────────────────────────
function showTab(tab, element) {
  document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.menu-item').forEach(m => m.classList.remove('active'));
  
  const targetTab = document.getElementById(tab);
  if (targetTab) targetTab.classList.add('active');

  const btn = element || (window.event ? (window.event.currentTarget || window.event.srcElement) : null);
  if (btn && btn.classList) btn.classList.add('active');

  if (tab === 'faculty')       loadFaculty();
  if (tab === 'students')      loadStudents();
  if (tab === 'branches')      loadBranches();
  if (tab === 'semesters')     loadSemesterConfig();
  if (tab === 'events')        loadEvents();
  if (tab === 'registrations') loadRegistrations();
  if (tab === 'hods')          loadHods();
  if (tab === 'deans')         loadDeans();
  if (tab === 'coordinators')  loadCoordinators();
  if (tab === 'settings')      loadSettings();
}

async function loadSettings() {
  try {
    const res = await fetch('/api/admin/settings');
    const data = await res.json();
    const inputEvent = document.getElementById('certRetentionInput');
    const inputOther = document.getElementById('otherCertRetentionInput');
    if (inputEvent && data.certificateRetentionDays !== undefined) {
      inputEvent.value = data.certificateRetentionDays;
    }
    if (inputOther && data.otherCertRetentionDays !== undefined) {
      inputOther.value = data.otherCertRetentionDays;
    }
  } catch (e) {
    console.error('Error loading settings:', e);
  }
}

async function saveCertificateSettings() {
  const inputEvent = document.getElementById('certRetentionInput');
  const inputOther = document.getElementById('otherCertRetentionInput');
  if (!inputEvent || !inputOther) return;

  const eventDays = Number(inputEvent.value);
  const otherDays = Number(inputOther.value);

  if (isNaN(eventDays) || eventDays < 0 || isNaN(otherDays) || otherDays < 0) {
    showPopup('⚠️', 'Invalid Input', 'Please enter valid numbers (0 or greater) for retention days.', 'error');
    return;
  }
  try {
    showPopup('⏳', 'Saving...', 'Updating certificate retention settings...', 'info');
    const res = await fetch('/api/admin/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        certificateRetentionDays: eventDays,
        otherCertRetentionDays: otherDays
      })
    });
    const data = await res.json();
    if (res.ok) {
      showPopup('✅', 'Settings Saved', `Event Cert Retention: ${eventDays} days | Other Cert Retention: ${otherDays} days.`, 'success');
    } else {
      showPopup('❌', 'Error', data.message || 'Failed to save settings.', 'error');
    }
  } catch (e) {
    showPopup('❌', 'Error', 'Failed to save settings: ' + e.message, 'error');
  }
}

async function triggerManualCleanup() {
  if (!confirm('Are you sure you want to run certificate cleanup now? This will remove generated PDF files older than the retention period from server/Cloudinary storage.')) {
    return;
  }
  try {
    showPopup('⏳', 'Cleaning Up...', 'Removing expired certificate files...', 'info');
    const res = await fetch('/api/admin/cleanup-certificates', { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
      showPopup('✅', 'Cleanup Completed', data.message || 'Certificate storage cleanup completed successfully.', 'success');
    } else {
      showPopup('❌', 'Cleanup Failed', data.message || 'Error running cleanup.', 'error');
    }
  } catch (e) {
    showPopup('❌', 'Error', 'Cleanup failed: ' + e.message, 'error');
  }
}

async function logout() {
  const aData = JSON.parse(localStorage.getItem('adminData') || '{}');
  try {
    await fetch('/api/admin/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: aData.username, id: aData._id })
    });
  } catch (e) {}
  localStorage.removeItem('adminData');
  window.location.replace('index.html');
}

// ── STATS ──────────────────────────────────────────────
async function loadStats() {
  const r = await fetch('/api/admin/stats');
  const d = await r.json();
  document.getElementById('statStudents').textContent = d.students;
  document.getElementById('statFaculty').textContent  = d.faculty;
  document.getElementById('statEvents').textContent   = d.events;
  document.getElementById('statRegs').textContent     = d.registrations;
}

// ── FACULTY ────────────────────────────────────────────
async function loadFaculty() {
  const r = await fetch('/api/admin/faculty');
  allFaculty = await r.json();
  renderFaculty(allFaculty);
}

function filterFaculty() {
  const q    = (document.getElementById('filterFacultyName')?.value || '').toLowerCase();
  const dept = document.getElementById('filterDept')?.value || '';
  const filtered = allFaculty.filter(f => {
    const matchText = !q || (f.fullName||'').toLowerCase().includes(q) || (f.username||'').toLowerCase().includes(q);
    const matchDept = !dept || f.department === dept;
    return matchText && matchDept;
  });
  renderFaculty(filtered);
}

function renderFaculty(list) {
  const tbody   = document.getElementById('facultyBody');
  const countEl = document.getElementById('facultyCount');
  if (countEl) countEl.textContent = `Showing ${list.length} of ${allFaculty.length} faculty`;
  if (!list.length) { tbody.innerHTML = '<tr><td colspan="7" class="no-data">No faculty match the filter</td></tr>'; return; }
  tbody.innerHTML = list.map((f, i) => `
    <tr>
      <td>${i+1}</td>
      <td>${f.fullName || '—'}</td>
      <td><span class="badge badge-blue">${f.username}</span></td>
      <td>${f.department || '—'}</td>
      <td>${f.email || '—'}</td>
      <td>${f.phone || '—'}</td>
      <td style="display:flex;gap:6px;">
        <button class="btn btn-primary btn-sm" onclick="openEditFaculty('${f._id}')">✏️ Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteFaculty('${f._id}','${(f.fullName||f.username||'').replace(/'/g,'')}')">🗑️</button>
      </td>
    </tr>`).join('');
}

function openAddFaculty() {
  modalMode = 'addFaculty'; modalId = '';
  document.getElementById('modalTitle').textContent = 'Add Faculty';
  document.getElementById('modalBody').innerHTML = facultyForm({});
  document.getElementById('modalOverlay').classList.add('show');
}

function openEditFaculty(id) {
  const f = allFaculty.find(x => x._id === id);
  if (!f) return;
  modalMode = 'editFaculty'; modalId = id;
  document.getElementById('modalTitle').textContent = 'Edit Faculty';
  document.getElementById('modalBody').innerHTML = facultyForm(f);
  document.getElementById('modalOverlay').classList.add('show');
}

function facultyForm(f) {
  const branchNames = allBranches.length
    ? allBranches.map(b => b.name)
    : ['CSE', 'ECE', 'EEE', 'MECH', 'CIVIL', 'IT', 'DS', 'AIML'];

  const currentDept = (f.department || '').trim().toUpperCase();
  const deptOpts = branchNames.map(b =>
    `<option value="${b}" ${currentDept === b ? 'selected' : ''}>${b}</option>`
  ).join('');

  return `
    <div class="form-group"><label>Full Name</label><input id="mFullName" value="${f.fullName||''}"></div>
    <div class="form-group"><label>Username *</label><input id="mUsername" value="${f.username||''}"></div>
    <div class="form-group"><label>Password ${modalMode==='editFaculty'?'(leave blank to keep)':' *'}</label><input id="mPassword" type="password"></div>
    <div class="form-group">
      <label>Department / Branch *</label>
      <select id="mDept">
        <option value="">Select Branch</option>
        ${deptOpts}
      </select>
    </div>
    <div class="form-group"><label>Email</label><input id="mEmail" value="${f.email||''}"></div>
    <div class="form-group"><label>Phone</label><input id="mPhone" value="${f.phone||''}"></div>`;
}

async function deleteFaculty(id, name) {
  if (!confirm(`Remove faculty "${name}"?`)) return;
  const r = await fetch(`/api/admin/faculty/${id}`, { method:'DELETE' });
  const d = await r.json();
  showPopup('✅', 'Done', d.message);
  loadFaculty(); loadStats();
}

// ── STUDENTS ───────────────────────────────────────────
function matchBranchValue(studentBranch, selectedBranch) {
  if (!selectedBranch) return true;
  if (!studentBranch) return false;
  return String(studentBranch).trim().toLowerCase() === String(selectedBranch).trim().toLowerCase();
}

function matchYearValue(studentYear, selectedYear) {
  if (!selectedYear) return true;
  if (studentYear === undefined || studentYear === null || studentYear === '') return false;

  const sStr = String(studentYear).trim().toLowerCase();
  const selStr = String(selectedYear).trim().toLowerCase();

  if (sStr === selStr) return true;

  const sDigit = sStr.replace(/[^0-9]/g, '');
  const selDigit = selStr.replace(/[^0-9]/g, '');

  if (sDigit && selDigit && sDigit === selDigit) return true;

  return false;
}

function populateBranchOptions(students) {
  const select = document.getElementById('filterBranch');
  if (!select) return;

  const existingValues = new Set(Array.from(select.options).map(o => o.value.trim().toUpperCase()));
  const newBranches = new Set();

  (students || []).forEach(s => {
    if (s.branch) {
      const b = String(s.branch).trim().toUpperCase();
      if (b && !existingValues.has(b)) {
        newBranches.add(b);
      }
    }
  });

  Array.from(newBranches).sort().forEach(b => {
    const opt = document.createElement('option');
    opt.value = b;
    opt.textContent = b;
    select.appendChild(opt);
  });
}

async function loadStudents() {
  const r = await fetch('/api/admin/students');
  allStudents = await r.json();
  populateBranchOptions(allStudents);
  filterStudents();
}

function filterStudents() {
  const q       = (document.getElementById('filterStudentName')?.value || '').toLowerCase().trim();
  const branch  = document.getElementById('filterBranch')?.value || '';
  const year    = document.getElementById('filterYear')?.value || '';

  const filtered = allStudents.filter(s => {
    const matchText = !q ||
      (s.fullName||'').toLowerCase().includes(q) ||
      (s.studentId||'').toLowerCase().includes(q) ||
      (s.username||'').toLowerCase().includes(q) ||
      (s.pinNumber||'').toLowerCase().includes(q) ||
      (s.email||'').toLowerCase().includes(q);

    const matchBranch  = matchBranchValue(s.branch, branch);
    const matchYear    = matchYearValue(s.year, year);
    return matchText && matchBranch && matchYear;
  });
  renderStudents(filtered);
}

function renderStudents(list) {
  const tbody = document.getElementById('studentsBody');
  const countEl = document.getElementById('studentCount');
  if (countEl) countEl.textContent = `Showing ${list.length} of ${allStudents.length} students`;
  if (!list.length) { tbody.innerHTML = '<tr><td colspan="8" class="no-data">No students match the filter</td></tr>'; return; }
  tbody.innerHTML = list.map((s, i) => `
    <tr>
      <td>${i+1}</td>
      <td>${s.fullName || '—'}</td>
      <td><span class="badge badge-green">${s.studentId||'—'}</span></td>
      <td>${s.branch||'—'}</td>
      <td>${s.year||'—'}</td>
      <td>${s.email||'—'}</td>
      <td style="display:flex;gap:6px;">
        <button class="btn btn-primary btn-sm" onclick="openEditStudent('${s._id}')">✏️ Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteStudent('${s._id}','${(s.fullName||s.username||'').replace(/'/g,'')}')">🗑️</button>
      </td>
    </tr>`).join('');
}

function openAddStudent() {
  modalMode = 'addStudent'; modalId = '';
  document.getElementById('modalTitle').textContent = 'Add Student';
  document.getElementById('modalBody').innerHTML = studentForm({});
  document.getElementById('modalOverlay').classList.add('show');
}

function openEditStudent(id) {
  const s = allStudents.find(x => x._id === id);
  if (!s) return;
  modalMode = 'editStudent'; modalId = id;
  document.getElementById('modalTitle').textContent = 'Edit Student';
  document.getElementById('modalBody').innerHTML = studentForm(s);
  document.getElementById('modalOverlay').classList.add('show');
}

function studentForm(s) {
  const branches = ['CSE','ECE','EEE','MECH','CIVIL','IT','DS','AIML'];
  const branchOpts = branches.map(b => `<option value="${b}" ${s.branch===b?'selected':''}>${b}</option>`).join('');
  const yearOpts = ['1','2','3','4'].map(y => `<option value="${y}" ${s.year===y?'selected':''}>${y}</option>`).join('');
  return `
    <div class="form-group"><label>Full Name</label><input id="mFullName" value="${s.fullName||''}"></div>
    <div class="form-group"><label>Username *</label><input id="mUsername" value="${s.username||''}"></div>
    <div class="form-group"><label>Password ${modalMode==='editStudent'?'(leave blank to keep)':' *'}</label><input id="mPassword" type="password"></div>
    <div class="form-group"><label>Student ID</label><input id="mStudentId" value="${s.studentId||''}"></div>
    <div class="form-group"><label>Branch</label>
      <select id="mBranch"><option value="">Select Branch</option>${branchOpts}</select></div>
    <div class="form-group"><label>Year</label>
      <select id="mYear"><option value="">Select Year</option>${yearOpts}</select></div>
    <div class="form-group"><label>Email</label><input id="mEmail" value="${s.email||''}"></div>
    <div class="form-group"><label>Phone</label><input id="mPhone" value="${s.phone||''}"></div>`;
}

async function deleteStudent(id, name) {
  if (!confirm(`Remove student "${name}"?`)) return;
  const r = await fetch(`/api/admin/students/${id}`, { method:'DELETE' });
  const d = await r.json();
  showPopup('✅', 'Done', d.message);
  loadStudents(); loadStats();
}

// ── BRANCHES ───────────────────────────────────────────
async function loadBranches() {
  try {
    const r = await fetch('/api/admin/branches');
    if (r.ok) {
      allBranches = await r.json();
      renderBranches(allBranches);
      updateBranchDropdowns();
    }
  } catch (e) {
    console.error('Error loading branches:', e);
  }
}

function filterBranches() {
  const q = (document.getElementById('filterBranchName')?.value || '').toLowerCase().trim();
  const filtered = allBranches.filter(b =>
    (b.name || '').toLowerCase().includes(q) ||
    (b.code || '').toLowerCase().includes(q) ||
    (b.description || '').toLowerCase().includes(q)
  );
  renderBranches(filtered);
}

function renderBranches(list) {
  const tbody = document.getElementById('branchesBody');
  const countEl = document.getElementById('branchCount');
  if (countEl) countEl.textContent = `Showing ${list.length} of ${allBranches.length} branches`;
  if (!tbody) return;
  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="no-data">No branches match the search</td></tr>';
    return;
  }
  tbody.innerHTML = list.map((b, i) => `
    <tr>
      <td>${i + 1}</td>
      <td><strong style="color:var(--blue-dark);font-size:15px;">🌿 ${b.name}</strong></td>
      <td>${b.description || '—'}</td>
      <td>${b.createdAt ? new Date(b.createdAt).toLocaleDateString() : '—'}</td>
      <td style="display:flex;gap:6px;">
        <button class="btn btn-primary btn-sm" onclick="openEditBranch('${b._id}')">✏️ Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteBranch('${b._id}','${(b.name||'').replace(/'/g,'')}')">🗑️</button>
      </td>
    </tr>
  `).join('');
}

function openAddBranch() {
  modalMode = 'addBranch'; modalId = '';
  document.getElementById('modalTitle').textContent = 'Add New College Branch';
  document.getElementById('modalBody').innerHTML = branchForm({});
  document.getElementById('modalOverlay').classList.add('show');
}

function openEditBranch(id) {
  const b = allBranches.find(x => x._id === id);
  if (!b) return;
  modalMode = 'editBranch'; modalId = id;
  document.getElementById('modalTitle').textContent = 'Edit Branch';
  document.getElementById('modalBody').innerHTML = branchForm(b);
  document.getElementById('modalOverlay').classList.add('show');
}

function branchForm(b) {
  return `
    <div class="form-group">
      <label>Branch Name / Acronym * (e.g. CSE, AIML, ROBOTICS, AIDS)</label>
      <input id="mBranchName" value="${b.name || ''}" placeholder="e.g. ROBOTICS" style="text-transform:uppercase;">
    </div>
    <div class="form-group">
      <label>Full Branch Title / Description</label>
      <input id="mBranchDesc" value="${b.description || ''}" placeholder="e.g. Department of Robotics & Automation">
    </div>
  `;
}

async function deleteBranch(id, name) {
  if (!confirm(`Delete branch "${name}"?`)) return;
  try {
    const r = await fetch(`/api/admin/branches/${id}`, { method: 'DELETE' });
    const d = await r.json();
    showPopup(r.ok ? '✅' : '❌', r.ok ? 'Done' : 'Error', d.message);
    loadBranches();
  } catch (e) {
    showPopup('❌', 'Error', 'Network error.');
  }
}

function updateBranchDropdowns() {
  if (!allBranches.length) return;
  const branchNames = allBranches.map(b => b.name);

  // Update filter dropdowns if present
  ['filterDept', 'filterBranch'].forEach(id => {
    const select = document.getElementById(id);
    if (!select) return;
    const currentVal = select.value;
    const firstOptLabel = id === 'filterDept' ? 'All Departments' : 'All Branches';
    select.innerHTML = `<option value="">${firstOptLabel}</option>` +
      branchNames.map(b => `<option value="${b}">${b}</option>`).join('');
    if (currentVal && branchNames.includes(currentVal)) select.value = currentVal;
  });

  populateRegistrationBranchDropdown();
}

// ── EVENTS ─────────────────────────────────────────────
async function loadEvents() {
  const r = await fetch('/api/admin/events');
  allEvents = await r.json();
  const tbody = document.getElementById('eventsBody');
  if (!allEvents.length) { tbody.innerHTML = '<tr><td colspan="6" class="no-data">No events found</td></tr>'; return; }
  tbody.innerHTML = allEvents.map((e, i) => `
    <tr>
      <td>${i+1}</td>
      <td>${e.title||'—'}</td>
      <td>${e.date ? new Date(e.date).toLocaleDateString() : '—'}</td>
      <td>${e.venue||'—'}</td>
      <td>${e.faculty||'—'}</td>
      <td><button class="btn btn-danger btn-sm" onclick="deleteEvent('${e._id}','${(e.title||'').replace(/'/g,'')}')">🗑️ Delete</button></td>
    </tr>`).join('');
}

async function deleteEvent(id, title) {
  if (!confirm(`Delete event "${title}"? All registrations will also be removed.`)) return;
  const r = await fetch(`/api/admin/events/${id}`, { method:'DELETE' });
  const d = await r.json();
  showPopup('✅', 'Done', d.message);
  loadEvents(); loadStats();
}

// ── REGISTRATIONS ──────────────────────────────────────
async function loadRegistrations() {
  try {
    if (!allBranches || !allBranches.length) {
      const rB = await fetch('/api/admin/branches');
      if (rB.ok) allBranches = await rB.json();
    }
    const r = await fetch('/api/admin/registrations');
    if (r.ok) {
      allRegs = await r.json();
    } else {
      allRegs = [];
    }

    populateRegistrationEventDropdown();
    populateRegistrationBranchDropdown();
    filterRegistrations();
  } catch (e) {
    console.error('Error loading registrations:', e);
    const tbody = document.getElementById('regsBody');
    if (tbody) tbody.innerHTML = '<tr><td colspan="8" class="no-data">Failed to load registrations.</td></tr>';
  }
}

function populateRegistrationEventDropdown() {
  const select = document.getElementById('regEventFilter');
  if (!select) return;

  const currentVal = select.value;
  const eventMap = new Map();

  allRegs.forEach(reg => {
    if (reg.eventId && typeof reg.eventId === 'object' && reg.eventId.title) {
      eventMap.set(String(reg.eventId._id), reg.eventId.title);
    } else if (typeof reg.eventId === 'string') {
      eventMap.set(reg.eventId, 'Event ID: ' + reg.eventId);
    }
  });

  if (Array.isArray(allEvents)) {
    allEvents.forEach(ev => {
      if (ev._id && ev.title && !eventMap.has(String(ev._id))) {
        eventMap.set(String(ev._id), ev.title);
      }
    });
  }

  let html = '<option value="">🎯 All Events (' + eventMap.size + ')</option>';
  Array.from(eventMap.entries())
    .sort((a, b) => a[1].localeCompare(b[1]))
    .forEach(([id, title]) => {
      html += `<option value="${id}">${title}</option>`;
    });

  select.innerHTML = html;
  if (currentVal && Array.from(eventMap.keys()).includes(currentVal)) {
    select.value = currentVal;
  }
}

function populateRegistrationBranchDropdown() {
  const select = document.getElementById('regBranchFilter');
  if (!select) return;

  const currentVal = select.value;
  const defaultBranches = ['CSE', 'ECE', 'EEE', 'MECH', 'CIVIL', 'IT', 'AIML', 'DS', 'MCA', 'MBA'];
  const branchSet = new Set(defaultBranches);

  if (Array.isArray(allBranches) && allBranches.length > 0) {
    allBranches.forEach(b => {
      if (b.name) branchSet.add(b.name.trim().toUpperCase());
    });
  }

  if (Array.isArray(allRegs)) {
    allRegs.forEach(reg => {
      if (reg.branch) branchSet.add(reg.branch.trim().toUpperCase());
    });
  }

  let html = '<option value="">🏛️ All Branches</option>';
  Array.from(branchSet)
    .sort()
    .forEach(b => {
      html += `<option value="${b}">${b}</option>`;
    });

  select.innerHTML = html;
  if (currentVal && branchSet.has(currentVal)) {
    select.value = currentVal;
  }
}

function filterRegistrations() {
  const q = (document.getElementById('regSearchInput')?.value || '').toLowerCase().trim();
  const eventFilter = (document.getElementById('regEventFilter')?.value || '').trim();
  const branchFilter = (document.getElementById('regBranchFilter')?.value || '').toLowerCase().trim();
  const yearFilter = (document.getElementById('regYearFilter')?.value || '').trim();
  const statusFilter = (document.getElementById('regStatusFilter')?.value || '').toLowerCase().trim();

  let filtered = allRegs.filter(reg => {
    // 1. Event filter match
    if (eventFilter) {
      const regEvId = reg.eventId && typeof reg.eventId === 'object' ? String(reg.eventId._id) : String(reg.eventId || '');
      if (regEvId !== eventFilter) return false;
    }

    // 2. Branch filter match
    if (branchFilter) {
      const regBranch = (reg.branch || '').toLowerCase().trim();
      if (regBranch !== branchFilter) return false;
    }

    // 3. Year filter match
    if (yearFilter) {
      const rYr = String(reg.year || '').trim().toLowerCase();
      const rDigit = rYr.replace(/[^0-9]/g, '');
      const targetDigit = String(yearFilter).replace(/[^0-9]/g, '');

      const matchYear = rYr === yearFilter.toLowerCase() || (rDigit && targetDigit && rDigit === targetDigit);
      if (!matchYear) return false;
    }

    // 4. Status filter match
    if (statusFilter) {
      if (statusFilter === 'attended' && !reg.attended) return false;
      if (statusFilter === 'registered' && reg.attended) return false;
    }

    // 5. Search input match
    if (q) {
      const sName = (reg.studentName || reg.studentId || '').toLowerCase();
      const sPin = (reg.pinNumber || '').toLowerCase();
      const evTitle = reg.eventId && typeof reg.eventId === 'object' ? (reg.eventId.title || '').toLowerCase() : '';
      const branch = (reg.branch || '').toLowerCase();
      const year = (reg.year || '').toLowerCase();
      const statusText = reg.attended ? 'attended' : 'registered';

      const match = sName.includes(q) || sPin.includes(q) || evTitle.includes(q) || branch.includes(q) || year.includes(q) || statusText.includes(q);
      if (!match) return false;
    }

    return true;
  });

  renderRegistrationsTable(filtered);
}

function renderRegistrationsTable(list) {
  const tbody = document.getElementById('regsBody');
  if (!tbody) return;

  const statTotal = document.getElementById('statRegTotal');
  const statAttended = document.getElementById('statRegAttended');
  const statPending = document.getElementById('statRegPending');
  const summaryText = document.getElementById('regSummaryText');

  const attendedCount = list.filter(r => r.attended).length;
  const pendingCount = list.length - attendedCount;

  if (statTotal) statTotal.textContent = list.length;
  if (statAttended) statAttended.textContent = attendedCount;
  if (statPending) statPending.textContent = pendingCount;
  if (summaryText) {
    summaryText.textContent = `Showing ${list.length} of ${allRegs.length} total event registration records`;
  }

  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="8" class="no-data" style="text-align:center;padding:32px;color:var(--muted);">No registrations found for selected event or search criteria</td></tr>';
    return;
  }

  tbody.innerHTML = list.map((reg, i) => {
    const evTitle = reg.eventId && typeof reg.eventId === 'object' ? (reg.eventId.title || '—') : (reg.eventId || '—');
    const evDept = reg.eventId && typeof reg.eventId === 'object' && reg.eventId.department ? reg.eventId.department : '';
    const dateStr = reg.registeredAt ? new Date(reg.registeredAt).toLocaleDateString() : (reg._id ? new Date(parseInt(reg._id.substring(0,8), 16)*1000).toLocaleDateString() : '—');
    const scoreVal = typeof reg.score === 'number' ? reg.score : 0;

    return `
      <tr>
        <td><strong>${i + 1}</strong></td>
        <td>
          <div style="display:flex;align-items:center;gap:8px;">
            <div style="width:30px;height:30px;border-radius:50%;background:linear-gradient(135deg,var(--blue),var(--blue-dark));color:white;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;">
              ${(reg.studentName || 'S').charAt(0).toUpperCase()}
            </div>
            <div>
              <div style="font-weight:600;color:var(--text);">${reg.studentName || '—'}</div>
            </div>
          </div>
        </td>
        <td><code style="background:#f1f5f9;padding:3px 8px;border-radius:6px;font-size:12px;font-weight:700;color:var(--blue-dark);">${reg.pinNumber || reg.studentId || '—'}</code></td>
        <td><span class="badge badge-blue" style="font-size:11.5px;">${reg.branch || '—'} ${reg.year ? '· Yr ' + reg.year : ''}</span></td>
        <td>
          <div style="font-weight:600;color:var(--primary);">${evTitle}</div>
          ${evDept ? `<div style="font-size:11px;color:var(--muted);">${evDept} Department</div>` : ''}
        </td>
        <td>
          <span class="badge ${reg.attended ? 'badge-green' : 'badge-blue'}" style="font-size:12px;padding:4px 10px;">
            ${reg.attended ? '✅ Attended' : '🔵 Registered'}
          </span>
        </td>
        <td><strong style="color:${scoreVal > 0 ? '#16a34a' : 'var(--muted)'};">${scoreVal} pts</strong></td>
        <td style="font-size:12.5px;color:var(--muted);">${dateStr}</td>
      </tr>`;
  }).join('');
}

function resetRegistrationFilters() {
  const searchInput = document.getElementById('regSearchInput');
  const eventFilter = document.getElementById('regEventFilter');
  const branchFilter = document.getElementById('regBranchFilter');
  const yearFilter = document.getElementById('regYearFilter');
  const statusFilter = document.getElementById('regStatusFilter');

  if (searchInput) searchInput.value = '';
  if (eventFilter) eventFilter.value = '';
  if (branchFilter) branchFilter.value = '';
  if (yearFilter) yearFilter.value = '';
  if (statusFilter) statusFilter.value = '';

  filterRegistrations();
}

// ── MODAL SAVE ─────────────────────────────────────────
async function modalSave() {
  const get = id => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };

  if (modalMode === 'addBranch' || modalMode === 'editBranch') {
    const name = get('mBranchName').toUpperCase();
    const description = get('mBranchDesc');
    if (!name) { alert('Branch Name is required'); return; }

    const url = modalMode === 'addBranch' ? '/api/admin/branches' : `/api/admin/branches/${modalId}`;
    const method = modalMode === 'addBranch' ? 'POST' : 'PUT';
    try {
      const r = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description })
      });
      const d = await r.json();
      if (r.ok) {
        closeModal();
        showPopup('✅', 'Done', d.message);
        loadBranches();
      } else {
        alert(d.message || 'Error saving branch');
      }
    } catch (e) {
      alert('Network error. Please try again.');
    }
  }

  if (modalMode === 'addFaculty' || modalMode === 'editFaculty') {
    const body = { fullName:get('mFullName'), username:get('mUsername'),
                   department:get('mDept'), email:get('mEmail'), phone:get('mPhone') };
    const pwd = get('mPassword');
    if (pwd) body.password = pwd;
    else if (modalMode === 'addFaculty') { alert('Password is required'); return; }

    const url    = modalMode === 'addFaculty' ? '/api/admin/faculty' : `/api/admin/faculty/${modalId}`;
    const method = modalMode === 'addFaculty' ? 'POST' : 'PUT';
    const r = await fetch(url, { method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
    const d = await r.json();
    closeModal();
    showPopup('✅', 'Done', d.message);
    loadFaculty(); loadStats();
  }

  if (modalMode === 'addStudent' || modalMode === 'editStudent') {
    const body = { fullName:get('mFullName'), username:get('mUsername'), studentId:get('mStudentId'),
                   branch:get('mBranch'), year:get('mYear'),
                   email:get('mEmail'), phone:get('mPhone') };
    const pwd = get('mPassword');
    if (pwd) body.password = pwd;
    else if (modalMode === 'addStudent') { alert('Password is required'); return; }

    const url    = modalMode === 'addStudent' ? '/api/admin/students' : `/api/admin/students/${modalId}`;
    const method = modalMode === 'addStudent' ? 'POST' : 'PUT';
    const r = await fetch(url, { method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
    const d = await r.json();
    closeModal();
    showPopup('✅', 'Done', d.message);
    loadStudents(); loadStats();
  }

  if (modalMode === 'addHod' || modalMode === 'editHod') {
    const body = { fullName:get('mFullName'), username:get('mUsername'),
                   department:get('mDept'), year:get('mYear'), email:get('mEmail'), phone:get('mPhone') };
    const pwd = get('mPassword');
    if (pwd) body.password = pwd;
    else if (modalMode === 'addHod') { alert('Password is required'); return; }
    const url    = modalMode === 'addHod' ? '/api/admin/hods' : `/api/admin/hods/${modalId}`;
    const method = modalMode === 'addHod' ? 'POST' : 'PUT';
    const r = await fetch(url, { method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
    const d = await r.json();
    closeModal(); showPopup('✅', 'Done', d.message); loadHods();
  }

  if (modalMode === 'addDean' || modalMode === 'editDean') {
    let branchesVal = 'ALL';
    const allBranchMaster = document.getElementById('mDeanBranchAll');
    if (allBranchMaster && !allBranchMaster.checked) {
      const selectedBranches = Array.from(document.querySelectorAll('.dean-branch-cb:checked')).map(cb => cb.value);
      if (selectedBranches.length) branchesVal = selectedBranches.join(', ');
    }

    let yearsVal = 'ALL';
    const allYearMaster = document.getElementById('mDeanYearAll');
    if (allYearMaster && !allYearMaster.checked) {
      const selectedYears = Array.from(document.querySelectorAll('.dean-year-cb:checked')).map(cb => cb.value);
      if (selectedYears.length) yearsVal = selectedYears.join(', ');
    }

    const body = {
      fullName: get('mFullName'),
      username: get('mUsername'),
      faculty: get('mFaculty'),
      branches: branchesVal,
      year: yearsVal,
      email: get('mEmail'),
      phone: get('mPhone')
    };
    const pwd = get('mPassword');
    if (pwd) body.password = pwd;
    else if (modalMode === 'addDean') { alert('Password is required'); return; }
    const url    = modalMode === 'addDean' ? '/api/admin/deans' : `/api/admin/deans/${modalId}`;
    const method = modalMode === 'addDean' ? 'POST' : 'PUT';
    const r = await fetch(url, { method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
    const d = await r.json();
    closeModal(); showPopup('✅', 'Done', d.message); loadDeans();
  }

  if (modalMode === 'assignCoordinator' || modalMode === 'editCoordinator') {
    const facultyId = get('mCoordFaculty');
    
    let branches = [];
    const allBranchMaster = document.getElementById('mCoordBranchAll');
    if (allBranchMaster && allBranchMaster.checked) {
      const branchesList = allBranches.length ? allBranches.map(b => b.name) : ['CSE','ECE','EEE','MECH','CIVIL','IT','DS','AIML'];
      branches = branchesList;
    } else {
      const branchBoxes = document.querySelectorAll('input[name="mCoordBranch"]:checked');
      branches = Array.from(branchBoxes).map(cb => cb.value);
    }

    const yearBoxes = document.querySelectorAll('input[name="mCoordYear"]:checked');
    const years = Array.from(yearBoxes).map(cb => cb.value);

    if (!facultyId) { alert('Please select a Faculty Member'); return; }
    if (!branches.length) { alert('Please select at least one assigned branch (tick mark)'); return; }
    if (!years.length) { alert('Please select at least one assigned academic year (tick mark)'); return; }

    try {
      const url = modalMode === 'editCoordinator' ? `/api/admin/coordinators/${modalId}` : '/api/admin/coordinators';
      const method = modalMode === 'editCoordinator' ? 'PUT' : 'POST';

      const r = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ facultyId, branch: branches.join(', '), branches, years })
      });

      const d = await r.json();
      if (!r.ok) { alert(d.message || 'Saving failed'); return; }

      closeModal();
      showPopup('✅', 'Done', d.message || 'Coordinator details updated successfully!');
      loadCoordinators();
    } catch (err) {
      console.error('Error saving coordinator:', err);
      alert('Error saving coordinator: ' + err.message);
    }
  }
}

function closeModal() { document.getElementById('modalOverlay').classList.remove('show'); }

// ── SEARCH FILTER ──────────────────────────────────────
function filterTable(tableId, query) {
  const q = query.toLowerCase();
  document.querySelectorAll(`#${tableId} tbody tr`).forEach(row => {
    row.style.display = row.textContent.toLowerCase().includes(q) ? '' : 'none';
  });
}

// ── POPUP ──────────────────────────────────────────────
function showPopup(icon, title, msg) {
  document.getElementById('popupIcon').textContent  = icon;
  document.getElementById('popupTitle').textContent = title;
  document.getElementById('popupMsg').textContent   = msg;
  document.getElementById('popupOverlay').classList.add('show');
  document.getElementById('popup').classList.add('show');
}
function closePopup() {
  document.getElementById('popupOverlay').classList.remove('show');
  document.getElementById('popup').classList.remove('show');
}

// ── HOD ────────────────────────────────────────────────
let allHods = [], allDeans = [];

async function loadHods() {
  const r = await fetch('/api/admin/hods');
  allHods = await r.json();
  renderHods(allHods);
}

function filterHods() {
  const q    = (document.getElementById('filterHodName')?.value || '').toLowerCase();
  const dept = document.getElementById('filterHodDept')?.value || '';
  const year = document.getElementById('filterHodYear')?.value || '';
  const filtered = allHods.filter(h =>
    (!q    || (h.fullName||'').toLowerCase().includes(q) || (h.username||'').toLowerCase().includes(q)) &&
    (!dept || h.department === dept) &&
    (!year || h.year === year)
  );
  renderHods(filtered);
}

function renderHods(list) {
  const tbody = document.getElementById('hodsBody');
  const countEl = document.getElementById('hodCount');
  if (countEl) countEl.textContent = `Showing ${list.length} of ${allHods.length} HODs`;
  if (!list.length) { tbody.innerHTML = '<tr><td colspan="8" class="no-data">No HODs found</td></tr>'; return; }
  tbody.innerHTML = list.map((h, i) => `
    <tr>
      <td>${i+1}</td>
      <td>${h.fullName||'—'}</td>
      <td><span class="badge badge-blue">${h.username}</span></td>
      <td>${h.department||'—'}</td>
      <td>${h.year||'—'}</td>
      <td>${h.email||'—'}</td>
      <td>${h.phone||'—'}</td>
      <td style="display:flex;gap:6px;">
        <button class="btn btn-primary btn-sm" onclick="openEditHod('${h._id}')">✏️ Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteHod('${h._id}','${(h.fullName||h.username||'').replace(/'/g,'')}')">🗑️</button>
      </td>
    </tr>`).join('');
}

function openAddHod() {
  modalMode = 'addHod'; modalId = '';
  document.getElementById('modalTitle').textContent = 'Add HOD';
  document.getElementById('modalBody').innerHTML = hodForm({});
  document.getElementById('modalOverlay').classList.add('show');
}
function openEditHod(id) {
  const h = allHods.find(x => x._id === id); if (!h) return;
  modalMode = 'editHod'; modalId = id;
  document.getElementById('modalTitle').textContent = 'Edit HOD';
  document.getElementById('modalBody').innerHTML = hodForm(h);
  document.getElementById('modalOverlay').classList.add('show');
}
function hodForm(h) {
  const depts = allBranches.length
    ? allBranches.map(b => b.name)
    : ['CSE','ECE','EEE','MECH','CIVIL','IT','DS','AIML','MCA','MBA'];
  const currentDept = (h.department || '').trim().toUpperCase();
  const deptOpts = depts.map(d => `<option value="${d}" ${currentDept===d?'selected':''}>${d}</option>`).join('');
  // Year groups: Year 1 is separate, Years 2-3-4 share one HOD
  const yearGroups = [
    { value:'1',     label:'Year 1 (1st Year HOD)' },
    { value:'2-3-4', label:'Years 2, 3 & 4 (Senior HOD)' }
  ];
  const yearOpts = yearGroups.map(y => `<option value="${y.value}" ${h.year===y.value?'selected':''}>${y.label}</option>`).join('');
  return `
    <div class="form-group"><label>Full Name</label><input id="mFullName" value="${h.fullName||''}"></div>
    <div class="form-group"><label>Username *</label><input id="mUsername" value="${h.username||''}"></div>
    <div class="form-group"><label>Password ${modalMode==='editHod'?'(leave blank to keep)':' *'}</label><input id="mPassword" type="password"></div>
    <div class="form-group"><label>Department</label>
      <select id="mDept"><option value="">Select Department</option>${deptOpts}</select></div>
    <div class="form-group"><label>Year Group</label>
      <select id="mYear"><option value="">Select Year Group</option>${yearOpts}</select></div>
    <div class="form-group"><label>Email</label><input id="mEmail" value="${h.email||''}"></div>
    <div class="form-group"><label>Phone</label><input id="mPhone" value="${h.phone||''}"></div>`;
}
async function deleteHod(id, name) {
  if (!confirm(`Remove HOD "${name}"?`)) return;
  const r = await fetch(`/api/admin/hods/${id}`, { method:'DELETE' });
  const d = await r.json();
  showPopup('✅', 'Done', d.message);
  loadHods();
}

// ── DEAN ───────────────────────────────────────────────
async function loadDeans() {
  const r = await fetch('/api/admin/deans');
  allDeans = await r.json();
  renderDeans(allDeans);
}

function filterDeans() {
  const q    = (document.getElementById('filterDeanName')?.value || '').toLowerCase();
  const year = document.getElementById('filterDeanYear')?.value || '';
  const filtered = allDeans.filter(d =>
    (!q    || (d.fullName||'').toLowerCase().includes(q) || (d.username||'').toLowerCase().includes(q)) &&
    (!year || d.year === year)
  );
  renderDeans(filtered);
}

function renderDeans(list) {
  const tbody = document.getElementById('deansBody');
  const countEl = document.getElementById('deanCount');
  if (countEl) countEl.textContent = `Showing ${list.length} of ${allDeans.length} Deans`;
  if (!list.length) { tbody.innerHTML = '<tr><td colspan="9" class="no-data">No Deans found</td></tr>'; return; }
  tbody.innerHTML = list.map((d, i) => `
    <tr>
      <td>${i+1}</td>
      <td>${d.fullName||'—'}</td>
      <td><span class="badge badge-blue">${d.username}</span></td>
      <td>${d.faculty||'—'}</td>
      <td><span class="badge badge-green">${d.branches || 'ALL'}</span></td>
      <td><span class="badge badge-blue">${d.year || 'ALL'}</span></td>
      <td>${d.email||'—'}</td>
      <td>${d.phone||'—'}</td>
      <td style="display:flex;gap:6px;">
        <button class="btn btn-primary btn-sm" onclick="openEditDean('${d._id}')">✏️ Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteDean('${d._id}','${(d.fullName||d.username||'').replace(/'/g,'')}')">🗑️</button>
      </td>
    </tr>`).join('');
}

function openAddDean() {
  modalMode = 'addDean'; modalId = '';
  document.getElementById('modalTitle').textContent = 'Add Dean';
  document.getElementById('modalBody').innerHTML = deanForm({});
  document.getElementById('modalOverlay').classList.add('show');
}
function openEditDean(id) {
  const d = allDeans.find(x => x._id === id); if (!d) return;
  modalMode = 'editDean'; modalId = id;
  document.getElementById('modalTitle').textContent = 'Edit Dean';
  document.getElementById('modalBody').innerHTML = deanForm(d);
  document.getElementById('modalOverlay').classList.add('show');
}

function toggleDeanAllBranches(master) {
  if (master.checked) {
    document.querySelectorAll('.dean-branch-cb').forEach(cb => { cb.checked = false; });
  }
}
function uncheckDeanBranchAll() {
  const master = document.getElementById('mDeanBranchAll');
  if (master) master.checked = false;
}
function toggleDeanAllYears(master) {
  if (master.checked) {
    document.querySelectorAll('.dean-year-cb').forEach(cb => { cb.checked = false; });
  }
}
function uncheckDeanYearAll() {
  const master = document.getElementById('mDeanYearAll');
  if (master) master.checked = false;
}

function deanForm(d) {
  const branchesList = allBranches.length
    ? allBranches.map(b => b.name)
    : ['CSE', 'ECE', 'EEE', 'MECH', 'CIVIL', 'IT', 'DS', 'AIML', 'MCA', 'MBA'];
  const yearsList = ['1', '2', '3', '4'];

  const currentBranches = (d.branches || 'ALL').split(',').map(b => b.trim().toUpperCase());
  const currentYears = (d.year || 'ALL').split(',').map(y => y.trim().replace(/[^0-9]/g, ''));

  const isAllBranches = !d.branches || currentBranches.includes('ALL');
  const isAllYears = !d.year || currentYears.includes('ALL');

  const branchCbs = `
    <label style="font-weight:700;color:var(--blue);display:flex;align-items:center;gap:8px;cursor:pointer;padding-bottom:4px;border-bottom:1px solid var(--border);">
      <input type="checkbox" id="mDeanBranchAll" onchange="toggleDeanAllBranches(this)" ${isAllBranches ? 'checked' : ''} style="width:16px;height:16px;"> All Branches
    </label>
    ${branchesList.map(b => `
      <label style="font-size:13px;display:flex;align-items:center;gap:8px;cursor:pointer;">
        <input type="checkbox" class="dean-branch-cb" value="${b}" ${!isAllBranches && currentBranches.includes(b) ? 'checked' : ''} onchange="uncheckDeanBranchAll()" style="width:16px;height:16px;"> ${b}
      </label>
    `).join('')}`;

  const yearCbs = `
    <label style="font-weight:700;color:var(--blue);display:flex;align-items:center;gap:8px;cursor:pointer;padding-bottom:4px;border-bottom:1px solid var(--border);">
      <input type="checkbox" id="mDeanYearAll" onchange="toggleDeanAllYears(this)" ${isAllYears ? 'checked' : ''} style="width:16px;height:16px;"> All Years
    </label>
    ${yearsList.map(y => `
      <label style="font-size:13px;display:flex;align-items:center;gap:8px;cursor:pointer;">
        <input type="checkbox" class="dean-year-cb" value="${y}" ${!isAllYears && currentYears.includes(y) ? 'checked' : ''} onchange="uncheckDeanYearAll()" style="width:16px;height:16px;"> Year ${y}
      </label>
    `).join('')}`;

  return `
    <div class="form-group"><label>Full Name</label><input id="mFullName" value="${d.fullName||''}"></div>
    <div class="form-group"><label>Username *</label><input id="mUsername" value="${d.username||''}"></div>
    <div class="form-group"><label>Password ${modalMode==='editDean'?'(leave blank to keep)':' *'}</label><input id="mPassword" type="password"></div>
    <div class="form-group"><label>Faculty / Division</label><input id="mFaculty" value="${d.faculty||''}"></div>
    <div class="form-group">
      <label>Assigned Branch(es) * (Selected line by line)</label>
      <div style="display:flex;flex-direction:column;gap:8px;max-height:180px;overflow-y:auto;background:#f8fafc;padding:12px;border-radius:10px;border:1px solid var(--border);">
        ${branchCbs}
      </div>
    </div>
    <div class="form-group">
      <label>Assigned Year(s) * (Selected line by line)</label>
      <div style="display:flex;flex-direction:column;gap:8px;max-height:150px;overflow-y:auto;background:#f8fafc;padding:12px;border-radius:10px;border:1px solid var(--border);">
        ${yearCbs}
      </div>
    </div>
    <div class="form-group"><label>Email</label><input id="mEmail" value="${d.email||''}"></div>
    <div class="form-group"><label>Phone</label><input id="mPhone" value="${d.phone||''}"></div>`;
}
async function deleteDean(id, name) {
  if (!confirm(`Remove Dean "${name}"?`)) return;
  const r = await fetch(`/api/admin/deans/${id}`, { method:'DELETE' });
  const d = await r.json();
  showPopup('✅', 'Done', d.message);
  loadDeans();
}

// ── COORDINATORS ──────────────────────────────────────
async function loadCoordinators() {
  const [rCoords, rFac] = await Promise.all([
    fetch('/api/admin/coordinators'),
    fetch('/api/admin/faculty')
  ]);
  allCoordinators = await rCoords.json();
  allFaculty = await rFac.json();
  renderCoordinators();
}

function renderCoordinators() {
  filterCoordinators();
}

function toggleCoordAllBranches(master) {
  const cbs = document.querySelectorAll('.coord-branch-cb');
  cbs.forEach(cb => { cb.checked = master.checked; });
}

function uncheckCoordBranchAll() {
  const master = document.getElementById('mCoordBranchAll');
  if (master) {
    const cbs = document.querySelectorAll('.coord-branch-cb');
    const checked = document.querySelectorAll('.coord-branch-cb:checked');
    master.checked = (cbs.length > 0 && cbs.length === checked.length);
  }
}

function filterCoordinators() {
  const tbody = document.getElementById('coordinatorsBody');
  if (!tbody) return;

  const nameQ = (document.getElementById('filterCoordName')?.value || '').toLowerCase().trim();
  const branchQ = (document.getElementById('filterCoordBranch')?.value || '').trim().toLowerCase();
  const yearQ = (document.getElementById('filterCoordYear')?.value || '').trim();

  const activeCoords = allCoordinators.filter(c => {
    if (!c.isCoordinator) return false;
    
    if (nameQ) {
      const matchName = (c.fullName || '').toLowerCase().includes(nameQ) ||
                        (c.username || '').toLowerCase().includes(nameQ) ||
                        (c.email || '').toLowerCase().includes(nameQ);
      if (!matchName) return false;
    }

    const cBranches = Array.isArray(c.coordinatorBranches) && c.coordinatorBranches.length
      ? c.coordinatorBranches
      : (c.coordinatorBranch ? c.coordinatorBranch.split(',').map(b=>b.trim()) : [c.department]);

    if (branchQ && !cBranches.some(b => b.toLowerCase() === branchQ)) {
      return false;
    }

    const cYears = Array.isArray(c.coordinatorYears) && c.coordinatorYears.length
      ? c.coordinatorYears
      : ['1', '2', '3', '4'];

    if (yearQ && !cYears.includes(String(yearQ))) {
      return false;
    }

    return true;
  });

  if (!activeCoords.length) {
    tbody.innerHTML = '<tr><td colspan="9" class="no-data" style="text-align:center;padding:30px;">No coordinators match the selected filter</td></tr>';
    return;
  }

  tbody.innerHTML = activeCoords.map((c, i) => {
    const cBranches = Array.isArray(c.coordinatorBranches) && c.coordinatorBranches.length
      ? c.coordinatorBranches
      : (c.coordinatorBranch ? c.coordinatorBranch.split(',').map(b=>b.trim()) : [c.department]);

    const branchesBadge = cBranches.map(b => `<span style="font-size:11px;background:#e0f2fe;color:#0369a1;border:1px solid #7dd3fc;padding:3px 10px;border-radius:12px;font-weight:700;margin-right:4px;">${b}</span>`).join('');

    const cYears = Array.isArray(c.coordinatorYears) && c.coordinatorYears.length
      ? c.coordinatorYears
      : ['1', '2', '3', '4'];

    const yearsBadge = cYears.map(y => `<span style="font-size:11px;background:#fef3c7;color:#b45309;border:1px solid #fde68a;padding:3px 8px;border-radius:12px;font-weight:600;margin-right:4px;">Year ${y}</span>`).join('');

    return `
      <tr>
        <td>${i + 1}</td>
        <td><strong>${c.fullName || c.username}</strong> <span style="font-size:11px;background:rgba(234,179,8,0.15);color:#b45309;padding:2px 8px;border-radius:12px;font-weight:600;margin-left:4px;">⭐ Coordinator</span></td>
        <td>${branchesBadge}</td>
        <td>${yearsBadge}</td>
        <td><span class="badge badge-blue">${c.username}</span></td>
        <td>${c.department || '—'}</td>
        <td>${c.email || '—'}</td>
        <td>${c.phone || '—'}</td>
        <td style="display:flex;gap:6px;">
          <button class="btn btn-warning btn-sm" style="padding:5px 12px;font-size:12px;font-weight:600;" onclick="openEditCoordinator('${c._id}')">✏️ Edit</button>
          <button class="btn btn-danger btn-sm" style="padding:5px 12px;font-size:12px;font-weight:600;" onclick="removeCoordinator('${c._id}','${cBranches.join(', ')}')">Unassign</button>
        </td>
      </tr>`;
  }).join('');
}

function openAssignCoordinator(defaultBranch = '', editCoord = null) {
  modalMode = editCoord ? 'editCoordinator' : 'assignCoordinator';
  modalId = editCoord ? editCoord._id : '';
  document.getElementById('modalTitle').textContent = editCoord ? '✏️ Edit Coordinator Details' : '⭐ Assign Branch Coordinator';

  const branchesList = allBranches.length
    ? allBranches.map(b => b.name)
    : ['CSE','ECE','EEE','MECH','CIVIL','IT','DS','AIML'];

  let assignedBranches = [];
  if (editCoord) {
    if (Array.isArray(editCoord.coordinatorBranches) && editCoord.coordinatorBranches.length) {
      assignedBranches = editCoord.coordinatorBranches;
    } else if (editCoord.coordinatorBranch) {
      assignedBranches = editCoord.coordinatorBranch.split(',').map(b => b.trim().toUpperCase());
    }
  } else if (defaultBranch) {
    assignedBranches = [defaultBranch.toUpperCase()];
  }

  const isAllBranches = assignedBranches.includes('ALL') || (assignedBranches.length === branchesList.length && branchesList.length > 0);

  const branchCbs = `
    <label style="font-weight:700;color:var(--blue);display:flex;align-items:center;gap:8px;cursor:pointer;padding-bottom:4px;border-bottom:1px solid #cbd5e1;width:100%;">
      <input type="checkbox" id="mCoordBranchAll" onchange="toggleCoordAllBranches(this)" ${isAllBranches ? 'checked' : ''} style="width:16px;height:16px;"> All Branches
    </label>
    <div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(110px, 1fr));gap:8px;width:100%;margin-top:6px;">
      ${branchesList.map(b => `
        <label style="font-size:13px;display:flex;align-items:center;gap:6px;cursor:pointer;font-weight:600;">
          <input type="checkbox" class="coord-branch-cb" name="mCoordBranch" value="${b}" ${isAllBranches || assignedBranches.includes(b) ? 'checked' : ''} onchange="uncheckCoordBranchAll()" style="width:16px;height:16px;"> ${b}
        </label>
      `).join('')}
    </div>`;

  const selectedFacultyId = editCoord ? editCoord._id : '';
  const facultyOpts = '<option value="">Select Faculty Member</option>' +
    allFaculty.map(f => `<option value="${f._id}" ${selectedFacultyId === f._id ? 'selected' : ''}>${f.fullName || f.username} (${f.department || 'No Dept'})</option>`).join('');

  const selectedYears = editCoord && Array.isArray(editCoord.coordinatorYears) && editCoord.coordinatorYears.length
    ? editCoord.coordinatorYears
    : ['1', '2', '3', '4'];

  const yrChecked = (y) => selectedYears.includes(String(y)) ? 'checked' : '';

  document.getElementById('modalBody').innerHTML = `
    <div class="form-group">
      <label>Select Faculty Member *</label>
      <input type="text" id="mCoordFacultySearch" placeholder="🔍 Search faculty by name, username, or department..."
        oninput="filterCoordFacultySelect()" style="margin-bottom:8px;">
      <select id="mCoordFaculty">${facultyOpts}</select>
    </div>
    <div class="form-group">
      <label>Assigned Branch(es) * (Selected with tick marks)</label>
      <div style="display:flex;flex-direction:column;gap:8px;max-height:180px;overflow-y:auto;background:#f8fafc;padding:12px;border-radius:10px;border:1px solid #cbd5e1;margin-top:4px;">
        ${branchCbs}
      </div>
    </div>
    <div class="form-group">
      <label>Assign Academic Years *</label>
      <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;padding:10px 14px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;margin-top:4px;">
        <label style="font-size:13px;font-weight:600;color:var(--text);cursor:pointer;display:flex;align-items:center;gap:4px;">
          <input type="checkbox" name="mCoordYear" value="1" ${yrChecked(1)}> 1st Year
        </label>
        <label style="font-size:13px;font-weight:600;color:var(--text);cursor:pointer;display:flex;align-items:center;gap:4px;">
          <input type="checkbox" name="mCoordYear" value="2" ${yrChecked(2)}> 2nd Year
        </label>
        <label style="font-size:13px;font-weight:600;color:var(--text);cursor:pointer;display:flex;align-items:center;gap:4px;">
          <input type="checkbox" name="mCoordYear" value="3" ${yrChecked(3)}> 3rd Year
        </label>
        <label style="font-size:13px;font-weight:600;color:var(--text);cursor:pointer;display:flex;align-items:center;gap:4px;">
          <input type="checkbox" name="mCoordYear" value="4" ${yrChecked(4)}> 4th Year
        </label>
      </div>
    </div>
    <div style="font-size:12px;color:var(--muted);margin-top:8px;">
      ℹ️ Select assigned branches and academic years for this coordinator using tick marks.
    </div>`;

  document.getElementById('modalOverlay').classList.add('show');
}

function openEditCoordinator(coordId) {
  const coord = allCoordinators.find(x => x._id === coordId);
  if (!coord) { alert('Coordinator details not found'); return; }
  openAssignCoordinator('', coord);
}

async function removeCoordinator(id, branch) {
  if (!confirm(`Remove Coordinator role for branch(es) "${branch}"?`)) return;
  const r = await fetch(`/api/admin/coordinators/${id}`, { method:'DELETE' });
  const d = await r.json();
  showPopup('✅', 'Done', d.message);
  loadCoordinators();
}
function filterCoordFacultySelect() {
  const select = document.getElementById('mCoordFaculty');
  const searchEl = document.getElementById('mCoordFacultySearch');
  if (!select || !searchEl) return;

  const q = searchEl.value.toLowerCase().trim();
  const prevVal = select.value;

  const filtered = allFaculty.filter(f => {
    if (!q) return true;
    return (f.fullName || '').toLowerCase().includes(q) ||
           (f.username || '').toLowerCase().includes(q) ||
           (f.department || '').toLowerCase().includes(q) ||
           (f.facultyId || '').toLowerCase().includes(q) ||
           (f.email || '').toLowerCase().includes(q);
  });

  if (!filtered.length) {
    select.innerHTML = '<option value="">No matching faculty found</option>';
    return;
  }

  const autoSelectId = filtered.length === 1 ? filtered[0]._id : prevVal;
  select.innerHTML = '<option value="">Select Faculty Member</option>' +
    filtered.map(f => `<option value="${f._id}" ${autoSelectId === f._id ? 'selected' : ''}>${f.fullName || f.username} (${f.department || 'No Dept'})</option>`).join('');
}

function triggerFacultyExcelUpload() {
  const fileInput = document.getElementById('excelFacultyFileInput');
  if (fileInput) {
    fileInput.value = '';
    fileInput.click();
  }
}

async function handleFacultyExcelUpload(e) {
  const file = e.target.files[0];
  if (!file) return;

  if (typeof XLSX === 'undefined') {
    alert('Excel parser library loading... Please try again in 2 seconds.');
    return;
  }

  const reader = new FileReader();
  reader.onload = async (evt) => {
    try {
      const wb = XLSX.read(evt.target.result, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });

      if (!rows || !rows.length) {
        showPopup('⚠️', 'Empty File', 'No data rows found in the uploaded Excel file.', 'error');
        return;
      }

      const cleanStr = val => (val === undefined || val === null) ? '' : String(val).trim();

      const parsedFaculty = rows.map(r => {
        const getVal = (...keys) => {
          for (const k of keys) {
            const matchKey = Object.keys(r).find(rk => rk.trim().toLowerCase() === k.toLowerCase());
            if (matchKey && r[matchKey] !== '') return cleanStr(r[matchKey]);
          }
          return '';
        };

        const username = getVal('username', 'user name', 'faculty id', 'facultyid', 'faculty_id', 'id', 'email');
        if (!username) return null;

        return {
          facultyId: getVal('faculty id', 'facultyid', 'faculty_id', 'id') || username,
          username,
          fullName: getVal('full name', 'fullname', 'name', 'faculty name') || username,
          department: getVal('department', 'dept', 'branch') || 'CSE',
          email: getVal('email', 'mail'),
          phone: getVal('phone', 'mobile', 'contact'),
          password: getVal('password', 'pass')
        };
      }).filter(Boolean);

      if (!parsedFaculty.length) {
        showPopup('⚠️', 'Invalid Format', 'Could not find valid faculty rows. Ensure columns like "Username" (or "Faculty ID"), "Full Name", "Department", "Email", "Phone", "Password" exist.', 'error');
        return;
      }

      showPopup('⏳', 'Importing Faculty...', `Uploading ${parsedFaculty.length} faculty records...`);

      const res = await fetch('/api/admin/faculty/bulk-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ faculty: parsedFaculty })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Faculty import failed');

      showPopup('✅', 'Faculty Import Complete', data.message, 'success');
      loadFaculty();
      loadStats();
    } catch (err) {
      console.error('Faculty Excel upload error:', err);
      showPopup('❌', 'Import Failed', err.message || 'Error parsing or uploading Excel file', 'error');
    }
  };
  reader.readAsArrayBuffer(file);
}

function triggerStudentExcelUpload() {
  const fileInput = document.getElementById('excelStudentFileInput');
  if (fileInput) {
    fileInput.value = '';
    fileInput.click();
  }
}

function triggerMarksExcelUpload() {
  const fileInput = document.getElementById('excelMarksFileInput');
  if (fileInput) {
    fileInput.value = '';
    fileInput.click();
  }
}

async function handleMarksExcelUpload(e) {
  const file = e.target.files[0];
  if (!file) return;

  if (typeof XLSX === 'undefined') {
    alert('Excel parser library loading... Please try again in 2 seconds.');
    return;
  }

  const reader = new FileReader();
  reader.onload = async (evt) => {
    try {
      const wb = XLSX.read(evt.target.result, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });

      if (!rows || !rows.length) {
        showPopup('⚠️', 'Empty File', 'No data rows found in the uploaded Excel file.', 'error');
        return;
      }

      const cleanStr = val => (val === undefined || val === null) ? '' : String(val).trim();

      const parsedMarks = rows.map(r => {
        const getVal = (...keys) => {
          for (const k of keys) {
            const matchKey = Object.keys(r).find(rk => rk.trim().toLowerCase() === k.toLowerCase());
            if (matchKey && r[matchKey] !== '') return cleanStr(r[matchKey]);
          }
          return '';
        };

        const sId = getVal('student id', 'studentid', 'student_id', 'pin number', 'pin', 'pinnumber', 'id', 'username', 'roll no', 'roll number', 's.no', 'htno', 'hallticket', 'ht no', 'regd no', 'regdno');
        if (!sId) return null;

        const sem1Raw = getVal('1st sem', '1stsem', 'sem1', 'sem 1', '1st semester', 'sem_1', 'sem-1', 'sem 1 score', 'sem 1 marks');
        const sem2Raw = getVal('2nd sem', '2ndsem', 'sem2', 'sem 2', '2nd semester', 'sem_2', 'sem-2', 'sem 2 score', 'sem 2 marks');
        const sem3Raw = getVal('3rd sem', '3rdsem', 'sem3', 'sem 3', '3rd semester', 'sem_3', 'sem-3', 'sem 3 score', 'sem 3 marks');
        const sem4Raw = getVal('4th sem', '4thsem', 'sem4', 'sem 4', '4th semester', 'sem_4', 'sem-4', 'sem 4 score', 'sem 4 marks');
        const sem5Raw = getVal('5th sem', '5thsem', 'sem5', 'sem 5', '5th semester', 'sem_5', 'sem-5', 'sem 5 score', 'sem 5 marks');
        const sem6Raw = getVal('6th sem', '6thsem', 'sem6', 'sem 6', '6th semester', 'sem_6', 'sem-6', 'sem 6 score', 'sem 6 marks');
        const sem7Raw = getVal('7th sem', '7thsem', 'sem7', 'sem 7', '7th semester', 'sem_7', 'sem-7', 'sem 7 score', 'sem 7 marks');
        const sem8Raw = getVal('8th sem', '8thsem', 'sem8', 'sem 8', '8th semester', 'sem_8', 'sem-8', 'sem 8 score', 'sem 8 marks');
        const scoreRaw = getVal('score', 'total score', 'points', 'total points', 'marks', 'total marks', 'base score', 'grade points', 'total');

        const item = { studentId: sId };
        if (sem1Raw !== '' && !isNaN(Number(sem1Raw))) item.sem1Score = Number(sem1Raw);
        if (sem2Raw !== '' && !isNaN(Number(sem2Raw))) item.sem2Score = Number(sem2Raw);
        if (sem3Raw !== '' && !isNaN(Number(sem3Raw))) item.sem3Score = Number(sem3Raw);
        if (sem4Raw !== '' && !isNaN(Number(sem4Raw))) item.sem4Score = Number(sem4Raw);
        if (sem5Raw !== '' && !isNaN(Number(sem5Raw))) item.sem5Score = Number(sem5Raw);
        if (sem6Raw !== '' && !isNaN(Number(sem6Raw))) item.sem6Score = Number(sem6Raw);
        if (sem7Raw !== '' && !isNaN(Number(sem7Raw))) item.sem7Score = Number(sem7Raw);
        if (sem8Raw !== '' && !isNaN(Number(sem8Raw))) item.sem8Score = Number(sem8Raw);
        if (scoreRaw !== '' && !isNaN(Number(scoreRaw))) item.score = Number(scoreRaw);

        if (Object.keys(item).length <= 1) return null;

        return item;
      }).filter(Boolean);

      if (!parsedMarks.length) {
        showPopup('⚠️', 'No Valid Marks Data', 'Could not detect any valid student rows with a Student ID column and Marks/Semester columns.', 'error');
        return;
      }

      const BATCH_SIZE = 2500;
      let totalUpdated = 0, totalProcessed = 0;

      for (let i = 0; i < parsedMarks.length; i += BATCH_SIZE) {
        const chunk = parsedMarks.slice(i, i + BATCH_SIZE);
        const currentEnd = Math.min(i + BATCH_SIZE, parsedMarks.length);
        showPopup('⌛', 'Importing Marks', `Updating marks for ${currentEnd} of ${parsedMarks.length} students...`);

        const res = await fetch('/api/admin/students/import-marks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ students: chunk })
        });

        const contentType = res.headers.get('content-type') || '';
        let d = {};
        if (contentType.includes('application/json')) {
          d = await res.json();
        } else {
          const text = await res.text();
          throw new Error(`Server response error (${res.status}): ${text.substring(0, 150)}`);
        }

        if (!res.ok) throw new Error(d.message || 'Marks import failed');

        totalUpdated += (d.updated || 0);
        totalProcessed += (d.processed || 0);
      }

      showPopup('✅', 'Marks Import Complete', `Successfully updated marks for ${totalUpdated} student(s) in database (${totalProcessed} Excel rows matched)!`);
      loadStudents();
    } catch (err) {
      console.error('Error importing Marks Excel:', err);
      showPopup('❌', 'Import Failed', err.message || 'Failed to import marks Excel file.', 'error');
    }
  };

  reader.readAsArrayBuffer(file);
}

async function handleStudentExcelUpload(e) {
  const file = e.target.files[0];
  if (!file) return;

  if (typeof XLSX === 'undefined') {
    alert('Excel parser library loading... Please try again in 2 seconds.');
    return;
  }

  const reader = new FileReader();
  reader.onload = async (evt) => {
    try {
      const wb = XLSX.read(evt.target.result, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });

      if (!rows || !rows.length) {
        showPopup('⚠️', 'Empty File', 'No data rows found in the uploaded Excel file.', 'error');
        return;
      }

      const cleanStr = val => (val === undefined || val === null) ? '' : String(val).trim();

      const parsedStudents = rows.map(r => {
        const getVal = (...keys) => {
          for (const k of keys) {
            const matchKey = Object.keys(r).find(rk => rk.trim().toLowerCase() === k.toLowerCase());
            if (matchKey && r[matchKey] !== '') return cleanStr(r[matchKey]);
          }
          return '';
        };

        const sId = getVal('student id', 'studentid', 'student_id', 'pin number', 'pin', 'pinnumber', 'id', 'username', 'roll no', 'roll number');
        if (!sId) return null;

        const sem1Raw = getVal('1st sem', '1stsem', 'sem1', 'sem 1', '1st semester');
        const sem2Raw = getVal('2nd sem', '2ndsem', 'sem2', 'sem 2', '2nd semester');
        const sem3Raw = getVal('3rd sem', '3rdsem', 'sem3', 'sem 3', '3rd semester');
        const sem4Raw = getVal('4th sem', '4thsem', 'sem4', 'sem 4', '4th semester');

        const sem1Val = sem1Raw !== '' && !isNaN(Number(sem1Raw)) ? Number(sem1Raw) : 0;
        const sem2Val = sem2Raw !== '' && !isNaN(Number(sem2Raw)) ? Number(sem2Raw) : 0;
        const sem3Val = sem3Raw !== '' && !isNaN(Number(sem3Raw)) ? Number(sem3Raw) : 0;
        const sem4Val = sem4Raw !== '' && !isNaN(Number(sem4Raw)) ? Number(sem4Raw) : 0;

        const rawScore = getVal('score', 'total score', 'points', 'total points', 'marks');
        const parsedScore = Number(rawScore);
        const scoreVal = (rawScore !== '' && !isNaN(parsedScore)) ? parsedScore : (sem1Val + sem2Val + sem3Val + sem4Val);

        return {
          studentId: sId,
          username: getVal('username') || sId,
          password: getVal('password', 'pass'),
          pinNumber: getVal('pin number', 'pin', 'pinnumber', 'pin_number') || sId,
          fullName: getVal('full name', 'fullname', 'name', 'student name'),
          branch: getVal('branch', 'dept', 'department') || 'CSE',
          year: getVal('year') || '1',
          section: getVal('section', 'sec') || '1',
          email: getVal('email', 'mail'),
          phone: getVal('phone', 'mobile', 'contact'),
          sem1Score: sem1Val,
          sem2Score: sem2Val,
          sem3Score: sem3Val,
          sem4Score: sem4Val,
          sem5Score: Number(getVal('5th sem', '5thsem', 'sem5', 'sem 5')) || 0,
          sem6Score: Number(getVal('6th sem', '6thsem', 'sem6', 'sem 6')) || 0,
          sem7Score: Number(getVal('7th sem', '7thsem', 'sem7', 'sem 7')) || 0,
          sem8Score: Number(getVal('8th sem', '8thsem', 'sem8', 'sem 8')) || 0,
          score: scoreVal
        };
      }).filter(Boolean);

      if (!parsedStudents.length) {
        showPopup('⚠️', 'No Valid Records', 'Could not detect any valid student rows with a Student ID/PIN column.', 'error');
        return;
      }

      const BATCH_SIZE = 2500;
      let totalInserted = 0, totalUpdated = 0;

      for (let i = 0; i < parsedStudents.length; i += BATCH_SIZE) {
        const chunk = parsedStudents.slice(i, i + BATCH_SIZE);
        const currentEnd = Math.min(i + BATCH_SIZE, parsedStudents.length);
        showPopup('⌛', 'Importing Data', `Processing ${currentEnd} of ${parsedStudents.length} students...`);

        const res = await fetch('/api/admin/students/bulk-import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ students: chunk })
        });

        const contentType = res.headers.get('content-type') || '';
        let d = {};
        if (contentType.includes('application/json')) {
          d = await res.json();
        } else {
          const text = await res.text();
          throw new Error(`Server response error (${res.status}): ${text.substring(0, 150)}`);
        }

        if (!res.ok) throw new Error(d.message || 'Import failed');

        totalInserted += (d.inserted || 0);
        totalUpdated += (d.updated || 0);
      }

      showPopup('✅', 'Import Complete', `Successfully processed ${parsedStudents.length} students! (${totalInserted} added, ${totalUpdated} updated)`);
      loadStudents();
      loadStats();
    } catch (err) {
      console.error('Error importing Excel:', err);
      showPopup('❌', 'Import Failed', err.message || 'Failed to import student Excel file.', 'error');
    }
  };

  reader.readAsArrayBuffer(file);
}

function toggleSidebar(e) {
  if (e && e.stopPropagation) e.stopPropagation();
  const sidebar = document.querySelector(".sidebar");
  if (sidebar) sidebar.classList.toggle("show");
}

document.addEventListener("click", function(e) {
  const sidebar = document.querySelector(".sidebar");
  const btn = document.querySelector(".hamburger-btn") || document.querySelector(".mobile-menu-btn");

  if (window.innerWidth <= 768 && sidebar && sidebar.classList.contains("show")) {
    if (!sidebar.contains(e.target) && (!btn || !btn.contains(e.target))) {
      sidebar.classList.remove("show");
    }
  }
});

function promoteAcademicYears() {
  openPromoteModal();
}

function openPromoteModal() {
  const modal = document.getElementById('promoteModal');
  if (!modal) return;

  const container = document.getElementById('pmBranchCheckboxes');
  const allCb = document.getElementById('pmBranchAll');
  if (container) {
    const branchSet = new Set(['CSE', 'ECE', 'EEE', 'MECH', 'CIVIL', 'IT', 'DS', 'AIML', 'MCA', 'MBA']);
    if (Array.isArray(allBranches)) {
      allBranches.forEach(b => { if (b && b.name) branchSet.add(b.name.trim().toUpperCase()); });
    }
    if (Array.isArray(allStudents)) {
      allStudents.forEach(s => { if (s && s.branch) branchSet.add(s.branch.trim().toUpperCase()); });
    }
    const sorted = Array.from(branchSet).sort();
    container.innerHTML = sorted.map(b => `
      <label style="font-size:12px;display:flex;align-items:center;gap:6px;cursor:pointer;font-weight:600;">
        <input type="checkbox" class="pm-branch-cb" value="${b}" onchange="onPromoteBranchCheckboxChange()" style="width:15px;height:15px;"> ${b}
      </label>
    `).join('');
  }
  if (allCb) allCb.checked = false;

  modal.style.display = 'flex';
  updatePromotePreview();
  syncPromoteSemesterCheckboxes();
}

function togglePromoteAllBranches(master) {
  document.querySelectorAll('.pm-branch-cb').forEach(cb => {
    cb.checked = master.checked;
  });
  updatePromotePreview();
}

function onPromoteBranchCheckboxChange() {
  const allCb = document.getElementById('pmBranchAll');
  const cbs = document.querySelectorAll('.pm-branch-cb');
  const checked = document.querySelectorAll('.pm-branch-cb:checked');
  if (allCb) allCb.checked = (cbs.length > 0 && cbs.length === checked.length);
  updatePromotePreview();
}

function getSelectedPromoteBranches() {
  const allCb = document.getElementById('pmBranchAll');
  const cbs = document.querySelectorAll('.pm-branch-cb');
  const checked = Array.from(document.querySelectorAll('.pm-branch-cb:checked')).map(cb => cb.value);
  if (allCb && allCb.checked) return 'ALL';
  if (cbs.length > 0 && checked.length === cbs.length) return 'ALL';
  return checked;
}

function getCumulativeSemsForYear(yr) {
  const n = String(yr).toLowerCase().includes('grad') ? 4 : Math.min(4, Math.max(1, Number(yr) || 1));
  return Array.from({ length: n * 2 }, (_, idx) => idx + 1);
}

function syncPromoteSemesterCheckboxes() {
  const currentYear = document.getElementById('pmCurrentYearSelect')?.value || 'ALL';
  const targetYear = document.getElementById('pmTargetYearSelect')?.value || 'NEXT';
  const hint = document.getElementById('pmSemHint');

  let defaultSems = [1, 2, 3, 4, 5, 6, 7, 8];
  let hintText = '';

  if (targetYear === 'NEXT') {
    if (currentYear === 'ALL') {
      defaultSems = [1, 2, 3, 4, 5, 6, 7, 8];
      hintText = 'Each promoted year automatically enables cumulative semesters: Year 2 → Sem 1–4, Year 3 → Sem 1–6, Year 4 → Sem 1–8.';
    } else {
      const nextYr = Math.min(4, (Number(currentYear) || 1) + 1);
      defaultSems = getCumulativeSemsForYear(nextYr);
      hintText = `Year ${currentYear} → ${Number(currentYear) >= 4 ? 'Graduated' : 'Year ' + nextYr}: Semesters ${defaultSems.join(', ')} will be enabled.`;
    }
  } else if (targetYear === 'PREVIOUS') {
    if (currentYear === 'ALL') {
      defaultSems = [1, 2, 3, 4, 5, 6, 7, 8];
      hintText = 'Each reversed year automatically enables cumulative semesters: Year 1 → Sem 1–2, Year 2 → Sem 1–4, Year 3 → Sem 1–6.';
    } else {
      const prevYr = Math.max(1, (Number(currentYear) || 2) - 1);
      defaultSems = getCumulativeSemsForYear(prevYr);
      hintText = `Year ${currentYear} → Year ${prevYr}: Semesters ${defaultSems.join(', ')} will be enabled.`;
    }
  } else {
    defaultSems = getCumulativeSemsForYear(targetYear);
    hintText = `Target ${targetYear === 'Graduated' ? 'Graduated' : 'Year ' + targetYear}: Semesters ${defaultSems.join(', ')} will be enabled.`;
  }

  for (let s = 1; s <= 8; s++) {
    const chk = document.getElementById(`pmSemCheck${s}`);
    if (chk) {
      chk.checked = defaultSems.includes(s);
      chk.disabled = (currentYear === 'ALL' && (targetYear === 'NEXT' || targetYear === 'PREVIOUS'));
    }
  }
  if (hint) hint.textContent = hintText;
}

function closePromoteModal() {
  const modal = document.getElementById('promoteModal');
  if (modal) modal.style.display = 'none';
}

async function updatePromotePreview() {
  const branch = getSelectedPromoteBranches();
  const currentYear = document.getElementById('pmCurrentYearSelect')?.value || 'ALL';
  const badge = document.getElementById('pmMatchCountBadge');
  const text = document.getElementById('pmPreviewText');
  const btn = document.getElementById('pmSubmitBtn');

  if (Array.isArray(branch) && branch.length === 0) {
    if (badge) badge.textContent = '0 Student(s)';
    if (text) text.textContent = 'Please select at least one branch above to preview matching students.';
    if (btn) btn.disabled = true;
    return;
  }

  if (badge) badge.textContent = '⏳ Counting...';

  try {
    const res = await fetch('/api/admin/students/promote-count', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ branch, currentYear })
    });

    const contentType = res.headers.get('content-type') || '';
    let data = {};
    if (contentType.includes('application/json')) {
      data = await res.json();
    } else {
      throw new Error(`Server endpoint non-JSON response`);
    }

    const count = data.count || 0;

    if (badge) badge.textContent = `${count} Student(s)`;
    if (btn) btn.disabled = count === 0;

    let branchText = branch === 'ALL' ? 'All Branches' : `${branch.join(', ')} Branch(es)`;
    let yearText = currentYear === 'ALL' ? 'All Academic Years' : `Year ${currentYear} Students`;

    if (text) {
      text.textContent = `Targeting ${count} student(s) in ${branchText} (${yearText}).`;
    }
  } catch (err) {
    if (badge) badge.textContent = 'N/A';
  }
}

async function executePromoteYears() {
  const branch = getSelectedPromoteBranches();
  if (Array.isArray(branch) && branch.length === 0) {
    showPopup('⚠️', 'Select Branch', 'Please select at least one branch before promoting.', 'error');
    return;
  }
  const currentYear = document.getElementById('pmCurrentYearSelect').value;
  const targetYear = document.getElementById('pmTargetYearSelect').value;

  const enabledSemesters = [];
  for (let s = 1; s <= 8; s++) {
    const chk = document.getElementById(`pmSemCheck${s}`);
    if (chk && chk.checked) enabledSemesters.push(s);
  }

  let branchLabel = branch === 'ALL' ? 'ALL Branches' : `${branch.join(', ')} Branch(es)`;
  let yearLabel = currentYear === 'ALL' ? 'ALL Years' : `Year ${currentYear}`;
  let targetLabel = targetYear === 'NEXT' ? 'Next Academic Year (+1)' : (targetYear === 'PREVIOUS' ? 'Previous Academic Year (-1)' : (targetYear === 'Graduated' ? 'Graduated Status' : `Year ${targetYear}`));

  const confirmMsg = `Are you sure you want to promote/update students?\n\n` +
                     `• Target Branch: ${branchLabel}\n` +
                     `• Current Year Filter: ${yearLabel}\n` +
                     `• Target Action: ${targetLabel}\n\n` +
                     `This operation will update student records in MongoDB.`;

  if (!confirm(confirmMsg)) return;

  const btn = document.getElementById('pmSubmitBtn');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Executing...'; }

  try {
    const payload = { branch, currentYear, targetYear };
    if (!(currentYear === 'ALL' && (targetYear === 'NEXT' || targetYear === 'PREVIOUS'))) {
      payload.enabledSemesters = enabledSemesters;
    }
    const res = await fetch('/api/admin/students/promote-years', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const contentType = res.headers.get('content-type') || '';
    let data = {};
    if (contentType.includes('application/json')) {
      data = await res.json();
    } else {
      const text = await res.text();
      throw new Error(`Server returned HTML error response (${res.status}). Please restart server.js`);
    }

    if (!res.ok) throw new Error(data.message || 'Promotion failed');

    closePromoteModal();
    showPopup('🎓', 'Academic Year Updated', data.message || 'Promotion completed successfully!', 'success');
    loadStudents();
    loadStats();
  } catch (err) {
    console.error('Promotion error:', err);
    showPopup('❌', 'Update Failed', err.message || 'Failed to update academic years', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '🚀 Execute Promotion'; }
  }
}

// ── BULK DELETE STUDENTS BY BRANCH & YEAR ────────────────
function openBulkDeleteModal() {
  const modal = document.getElementById('bulkDeleteModal');
  if (!modal) return;

  const branchSel = document.getElementById('bdBranchSelect');
  if (branchSel) {
    const branchSet = new Set(['CSE', 'ECE', 'EEE', 'MECH', 'CIVIL', 'IT', 'DS', 'AIML', 'MCA', 'MBA']);
    if (Array.isArray(allBranches)) {
      allBranches.forEach(b => { if (b && b.name) branchSet.add(b.name.trim().toUpperCase()); });
    }
    if (Array.isArray(allStudents)) {
      allStudents.forEach(s => { if (s && s.branch) branchSet.add(s.branch.trim().toUpperCase()); });
    }
    const sorted = Array.from(branchSet).sort();
    branchSel.innerHTML = '<option value="ALL">🏛️ All Branches</option>' +
      sorted.map(b => `<option value="${b}">${b}</option>`).join('');
  }

  modal.style.display = 'flex';
  updateBulkDeletePreview();
}

function closeBulkDeleteModal() {
  const modal = document.getElementById('bulkDeleteModal');
  if (modal) modal.style.display = 'none';
}

async function updateBulkDeletePreview() {
  const branch = document.getElementById('bdBranchSelect')?.value || 'ALL';
  const year = document.getElementById('bdYearSelect')?.value || 'ALL';
  const badge = document.getElementById('bdMatchCountBadge');
  const text = document.getElementById('bdPreviewText');
  const submitBtn = document.getElementById('bdSubmitBtn');

  if (badge) badge.textContent = '⏳ Counting...';

  try {
    const res = await fetch('/api/admin/students/promote-count', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ branch, currentYear: year })
    });
    const data = await res.json();
    const count = data.count || 0;

    if (badge) badge.textContent = `${count} Student(s)`;
    if (submitBtn) submitBtn.disabled = count === 0;

    const branchText = branch === 'ALL' ? 'All Branches' : `${branch} Branch`;
    const yearText = year === 'ALL' ? 'All Years' : (year === 'Graduated' ? 'Graduated' : `Year ${year}`);
    if (text) {
      text.textContent = count > 0
        ? `This will permanently delete ${count} student(s) in ${branchText} (${yearText}).`
        : `No students found in ${branchText} (${yearText}).`;
    }
  } catch (err) {
    if (badge) badge.textContent = 'N/A';
  }
}

async function executeBulkDelete() {
  const branch = document.getElementById('bdBranchSelect')?.value || 'ALL';
  const year = document.getElementById('bdYearSelect')?.value || 'ALL';
  const badgeText = document.getElementById('bdMatchCountBadge')?.textContent || '';

  const branchLabel = branch === 'ALL' ? 'ALL Branches' : `${branch} Branch`;
  const yearLabel = year === 'ALL' ? 'ALL Years' : (year === 'Graduated' ? 'Graduated' : `Year ${year}`);

  const confirmMsg = `⚠️ PERMANENT DELETE WARNING\n\n` +
    `• Branch: ${branchLabel}\n` +
    `• Academic Year: ${yearLabel}\n` +
    `• Matching Records: ${badgeText}\n\n` +
    `Are you sure you want to permanently delete these student records? This cannot be undone.`;

  if (!confirm(confirmMsg)) return;

  const btn = document.getElementById('bdSubmitBtn');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Deleting...'; }

  try {
    const res = await fetch('/api/admin/students/bulk-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ branch, year })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Bulk delete failed');

    closeBulkDeleteModal();
    showPopup('🗑️', 'Students Deleted', data.message || 'Bulk delete completed!', 'success');
    loadStudents();
    loadStats();
  } catch (err) {
    console.error('Bulk delete error:', err);
    showPopup('❌', 'Delete Failed', err.message || 'Failed to delete students', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '🗑️ Delete Students'; }
  }
}

// ── ADMIN CHANGE PASSWORD ─────────────────────────────
function openChangePasswordModal() {
  const modal = document.getElementById('adminPasswordModal');
  if (modal) {
    document.getElementById('adminCurrentPassInput').value = '';
    document.getElementById('adminNewPassInput').value = '';
    document.getElementById('adminConfirmPassInput').value = '';
    modal.style.display = 'flex';
  }
}

function closeAdminPasswordModal() {
  const modal = document.getElementById('adminPasswordModal');
  if (modal) modal.style.display = 'none';
}

async function submitAdminChangePassword() {
  const curPass = document.getElementById('adminCurrentPassInput').value;
  const newPass = document.getElementById('adminNewPassInput').value;
  const confPass = document.getElementById('adminConfirmPassInput').value;

  if (!curPass || !newPass || !confPass) {
    showPopup('⚠️', 'Missing Fields', 'Please fill in all password fields.', 'error');
    return;
  }
  if (newPass.length < 6) {
    showPopup('⚠️', 'Invalid Password', 'New password must be at least 6 characters long.', 'error');
    return;
  }
  if (newPass !== confPass) {
    showPopup('⚠️', 'Mismatch', 'New password and confirm password do not match.', 'error');
    return;
  }

  const adminData = JSON.parse(localStorage.getItem('adminData') || '{}');
  const adminId = adminData._id || adminData.id || '';
  const currentUsername = adminData.username || '';

  try {
    const endpoint = adminId ? `/api/admin/change-password/${adminId}` : '/api/admin/change-password';
    const res = await fetch(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        adminId,
        currentUsername,
        currentPassword: curPass,
        newPassword: newPass
      })
    });

    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch (parseErr) {
      console.error('Non-JSON response from server:', text);
      if (text.includes('<!DOCTYPE') || res.status === 404) {
        throw new Error(`Server route not active (HTTP ${res.status}). Please restart 'node server.js' in your terminal!`);
      }
      throw new Error(`Server error (HTTP ${res.status}): ${text.slice(0, 150)}`);
    }

    if (!res.ok) throw new Error(data.message || 'Failed to change password');

    closeAdminPasswordModal();
    showPopup('🔑', 'Password Changed', data.message || 'Admin password changed successfully!', 'success');
  } catch (err) {
    console.error('Change password error:', err);
    showPopup('❌', 'Password Change Failed', err.message || 'Error changing password', 'error');
  }
}

// ── ADMIN PROFILE & USERNAME UPDATE ──────────────────
async function openAdminProfileModal() {
  const modal = document.getElementById('adminProfileModal');
  if (!modal) return;
  const adminData = JSON.parse(localStorage.getItem('adminData') || '{}');
  document.getElementById('adminUsernameInput').value = adminData.username || '';
  document.getElementById('adminFullNameInput').value = adminData.fullName || '';
  document.getElementById('adminEmailInput').value = adminData.email || '';

  const targetId = adminData._id || adminData.id || '';
  const queryParam = targetId ? `adminId=${encodeURIComponent(targetId)}` : `currentUsername=${encodeURIComponent(adminData.username || '')}`;

  try {
    const res = await fetch(`/api/admin/profile?${queryParam}`);
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const freshData = await res.json();
      if (freshData.username) document.getElementById('adminUsernameInput').value = freshData.username;
      if (freshData.fullName) document.getElementById('adminFullNameInput').value = freshData.fullName;
      if (freshData.email !== undefined) document.getElementById('adminEmailInput').value = freshData.email || '';
    }
  } catch(e) {
    console.warn('Could not fetch fresh admin profile:', e);
  }

  modal.style.display = 'flex';
}

function closeAdminProfileModal() {
  const modal = document.getElementById('adminProfileModal');
  if (modal) modal.style.display = 'none';
}

async function submitAdminProfileUpdate() {
  const username = document.getElementById('adminUsernameInput').value.trim();
  const fullName = document.getElementById('adminFullNameInput').value.trim();
  const email = document.getElementById('adminEmailInput').value.trim();

  if (!username) {
    showPopup('⚠️', 'Missing Field', 'Username cannot be empty.', 'error');
    return;
  }

  const adminData = JSON.parse(localStorage.getItem('adminData') || '{}');
  const adminId = adminData._id || adminData.id || '';
  const currentUsername = adminData.username || '';

  try {
    const endpoint = adminId ? `/api/admin/profile/${adminId}` : '/api/admin/profile';
    const res = await fetch(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        adminId,
        currentUsername,
        username,
        fullName,
        email
      })
    });

    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch (parseErr) {
      console.error('Non-JSON response from server:', text);
      if (text.includes('<!DOCTYPE') || res.status === 404) {
        throw new Error(`Server route not active (HTTP ${res.status}). Please restart 'node server.js' in your terminal!`);
      }
      throw new Error(`Server error (HTTP ${res.status}): ${text.slice(0, 150)}`);
    }

    if (!res.ok) throw new Error(data.message || 'Failed to update profile');

    const updatedAdmin = Object.assign({}, adminData, data.admin);
    localStorage.setItem('adminData', JSON.stringify(updatedAdmin));
    currentAdmin = updatedAdmin;

    const adminNameEl = document.getElementById('adminName');
    if (adminNameEl) {
      adminNameEl.textContent = updatedAdmin.fullName || updatedAdmin.username || 'Admin';
    }

    closeAdminProfileModal();
    showPopup('👤', 'Profile Updated', data.message || 'Admin username and profile updated successfully!', 'success');
  } catch (err) {
    console.error('Update profile error:', err);
    showPopup('❌', 'Update Failed', err.message || 'Error updating profile', 'error');
  }
}

// ── MANAGE SEMESTERS TAB LOGIC ────────────────────────
async function loadSemesterConfig() {
  try {
    const r = await fetch('/api/admin/branches');
    if (r.ok) {
      allBranches = await r.json();
      renderSemesterTable(allBranches);
    }
  } catch (e) {
    console.error('Error loading branch semester configs:', e);
  }
}

function filterSemesterBranches() {
  const q = (document.getElementById('filterSemBranchName')?.value || '').toLowerCase().trim();
  const filtered = allBranches.filter(b =>
    (b.name || '').toLowerCase().includes(q) ||
    (b.code || '').toLowerCase().includes(q) ||
    (b.description || '').toLowerCase().includes(q)
  );
  renderSemesterTable(filtered);
}

function renderSemesterTable(list) {
  const tbody = document.getElementById('semestersBody');
  const countEl = document.getElementById('semesterBranchCount');
  if (countEl) countEl.textContent = `Showing ${list.length} of ${allBranches.length} branch curriculum configurations`;
  if (!tbody) return;
  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="no-data">No branches match the search</td></tr>';
    return;
  }

  tbody.innerHTML = list.map((b, i) => {
    const active = Array.isArray(b.activeSemesters) && b.activeSemesters.length
      ? b.activeSemesters.sort((x, y) => x - y)
      : [1, 2, 3, 4, 5, 6, 7, 8];
    const totalCount = b.totalSemesters || active.length;

    let programLabel = '4 Years (Engineering)';
    if (totalCount === 4) programLabel = '2 Years (MBA / M.Tech)';
    else if (totalCount === 6) programLabel = '3 Years (MCA / Diploma)';
    else if (totalCount < 4) programLabel = `${totalCount} Semesters`;
    else if (totalCount === 8) programLabel = '4 Years (B.Tech / Engg)';

    const badgesHtml = [1, 2, 3, 4, 5, 6, 7, 8].map(s => {
      const isActive = active.includes(s);
      if (isActive) {
        return `<span style="display:inline-block;padding:2px 8px;margin:2px;border-radius:6px;font-size:11px;font-weight:700;background:rgba(30,136,229,0.14);color:#0F4C81;border:1px solid rgba(30,136,229,0.3);">Sem ${s}</span>`;
      } else {
        return `<span style="display:inline-block;padding:2px 8px;margin:2px;border-radius:6px;font-size:11px;font-weight:500;background:#f1f5f9;color:#94a3b8;border:1px dashed #cbd5e1;">Sem ${s}</span>`;
      }
    }).join('');

    return `
      <tr>
        <td>${i + 1}</td>
        <td>
          <strong style="color:var(--blue-dark);font-size:15px;">🌿 ${b.name}</strong>
          <div style="font-size:11px;color:var(--muted);margin-top:2px;">${b.description || 'Department'}</div>
        </td>
        <td>
          <span style="display:inline-block;padding:3px 10px;border-radius:20px;font-size:11px;font-weight:700;background:#f0fdf4;color:#166534;border:1px solid #bbf7d0;">
            ${programLabel}
          </span>
        </td>
        <td style="max-width:320px;">${badgesHtml}</td>
        <td>
          <strong style="font-size:14px;color:var(--text);">${totalCount}</strong>
          <span style="font-size:12px;color:var(--muted);">/ 8 Sems</span>
        </td>
        <td>
          <button class="btn btn-primary btn-sm" onclick="openConfigureSemesters('${b._id}')" style="display:inline-flex;align-items:center;gap:6px;">
            ⚙️ Configure
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

function openConfigureSemesters(branchId) {
  const b = allBranches.find(x => x._id === branchId);
  if (!b) return;

  document.getElementById('mSemBranchId').value = b._id;
  document.getElementById('mSemBranchTitle').textContent = `${b.name} (${b.description || 'Department'})`;

  const active = Array.isArray(b.activeSemesters) && b.activeSemesters.length
    ? b.activeSemesters
    : [1, 2, 3, 4, 5, 6, 7, 8];

  for (let s = 1; s <= 8; s++) {
    const chk = document.getElementById(`semCheck${s}`);
    if (chk) chk.checked = active.includes(s);
  }

  updateSemesterCheckCount();
  document.getElementById('adminSemesterModal').style.display = 'flex';
}

function applySemesterPreset(count) {
  for (let s = 1; s <= 8; s++) {
    const chk = document.getElementById(`semCheck${s}`);
    if (chk) chk.checked = s <= count;
  }
  updateSemesterCheckCount();
}

function updateSemesterCheckCount() {
  let count = 0;
  for (let s = 1; s <= 8; s++) {
    const chk = document.getElementById(`semCheck${s}`);
    if (chk && chk.checked) count++;
  }
  const countEl = document.getElementById('mSemSelectedCount');
  if (countEl) countEl.textContent = `${count} Semesters`;

  const progEl = document.getElementById('mSemProgramType');
  if (progEl) {
    if (count === 8) progEl.textContent = '4-Year Engineering Degree';
    else if (count === 6) progEl.textContent = '3-Year Program (MCA / Diploma)';
    else if (count === 4) progEl.textContent = '2-Year Program (MBA / M.Tech)';
    else progEl.textContent = `${count} Active Semesters`;
  }
}

function closeAdminSemesterModal() {
  const modal = document.getElementById('adminSemesterModal');
  if (modal) modal.style.display = 'none';
}

async function submitBranchSemesterConfig() {
  const branchId = document.getElementById('mSemBranchId').value;
  if (!branchId) return;

  const activeSemesters = [];
  for (let s = 1; s <= 8; s++) {
    const chk = document.getElementById(`semCheck${s}`);
    if (chk && chk.checked) activeSemesters.push(s);
  }

  if (!activeSemesters.length) {
    alert('Please select at least one active semester.');
    return;
  }

  try {
    const res = await fetch(`/api/admin/branches/${branchId}/semesters`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        totalSemesters: activeSemesters.length,
        activeSemesters
      })
    });
    const d = await res.json();
    if (res.ok) {
      closeAdminSemesterModal();
      showPopup('✅', 'Semesters Updated', d.message || 'Branch semester configuration saved successfully!');
      loadSemesterConfig();
      loadBranches();
    } else {
      alert(d.message || 'Error updating semesters');
    }
  } catch (err) {
    console.error('Error saving branch semesters:', err);
    alert('Network error while saving branch semesters');
  }
}

async function bulkSetAllBranchesTo8Semesters() {
  if (!confirm('Are you sure you want to configure ALL branches to standard 8 Semesters (4-Year Program)?')) return;

  try {
    const res = await fetch('/api/admin/branches/bulk-set-semesters', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        totalSemesters: 8,
        activeSemesters: [1, 2, 3, 4, 5, 6, 7, 8]
      })
    });
    const d = await res.json();
    if (res.ok) {
      showPopup('⚡', 'Bulk Update Complete', d.message || 'All branches set to 8 semesters successfully!');
      loadSemesterConfig();
      loadBranches();
    } else {
      alert(d.message || 'Error updating all branches');
    }
  } catch (err) {
    console.error('Error bulk updating semesters:', err);
    alert('Network error while updating all branches');
  }
}
