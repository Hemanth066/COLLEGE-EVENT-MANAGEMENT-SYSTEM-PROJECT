// ================================================================
//  OTHER CERTIFICATES — Student Module
//  Uses the shared .uc-card design system (same as Events/Certificates tabs)
// ================================================================

let _ocPendingCertId = null;
let _ocPendingReuploadId = null;
let _ocPendingReuploadName = '';

function ocEscapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, function(ch) {
    return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
  });
}

async function ocStudentInit() {
  const loading = document.getElementById('ocStudentLoading');
  const empty   = document.getElementById('ocStudentEmpty');
  const grid    = document.getElementById('ocStudentGrid');
  if (!loading) return;
  loading.style.display = 'block';
  empty.style.display   = 'none';
  grid.style.display    = 'none';
  grid.innerHTML        = '';

  try {
    if (typeof refreshStudentData === 'function') {
      try { await refreshStudentData(); } catch(err) {}
    }
    const sData  = typeof studentData !== 'undefined' && studentData ? studentData : (JSON.parse(localStorage.getItem('studentData')) || {});
    const pin    = (sData.pinNumber || sData.studentId || sData.username || '').trim();
    const branch = (sData.branch || '').trim();

    if (!pin) {
      loading.innerHTML = '<div class="empty-state"><div class="empty-icon">⚠️</div><div class="empty-text">Student PIN not found. Please log in again.</div></div>';
      return;
    }

    const res  = await fetch('/api/other-certs/student/' + encodeURIComponent(pin) + '/' + encodeURIComponent(branch || 'ALL'));
    const data = await res.json();

    const activeWindows = Array.isArray(data) ? data.filter(function(c) { return !c.uploadStatus && !c.isExpired; }) : (Array.isArray(data.activeWindows) ? data.activeWindows : []);
    const uploads       = Array.isArray(data) ? data.filter(function(c) { return !!c.uploadStatus; }) : (Array.isArray(data.uploads) ? data.uploads : []);

    window._ocStudentCertsList = uploads;
    if (typeof displayScores === 'function') {
      try { displayScores(); } catch(err) {}
    }

    loading.style.display = 'none';

    if (!activeWindows.length && !uploads.length) {
      empty.style.display = 'block';
      return;
    }

    grid.style.display = 'grid';
    let html = '';

    if (activeWindows.length) {
      html += activeWindows.map(function(w) { return ocBuildSubmitCard(w); }).join('');
    }
    if (uploads.length) {
      html += uploads.map(function(u) { return ocBuildUploadCard(u); }).join('');
    }

    grid.innerHTML = html;
  } catch(e) {
    if (loading) loading.innerHTML = '<div class="empty-state"><div class="empty-icon">❌</div><div class="empty-text">Failed to load certificates.</div></div>';
  }
}

function ocFormatDateTime(val) {
  if (!val) return null;
  var d = new Date(val);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) + ' @ ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
}

function ocBuildSubmitCard(win) {
  var deadlineStr = ocFormatDateTime(win.endDate);
  var deadlineHtml = deadlineStr
    ? '<div class="uc-info-row"><div class="uc-info-icon">⏰</div>Deadline: ' + deadlineStr + '</div>'
    : '';

  return (
    '<div class="uc-card">' +
      '<div class="uc-card-top">' +
        '<div class="uc-icon">📤</div>' +
        '<div style="flex:1; min-width:0;">' +
          '<div class="uc-title">Submit Certificate</div>' +
          '<div class="uc-meta">' +
            '<span class="uc-pill uc-pill-green">🟢 Active Window</span>' +
            (win.semester ? '<span class="uc-pill">📘 Sem ' + win.semester + '</span>' : '') +
            '<span class="uc-pill">📌 ' + ocEscapeHtml(win.pinStart) + ' – ' + ocEscapeHtml(win.pinEnd) + '</span>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="uc-body">' +
        '<div class="uc-info-list">' +
          '<div class="uc-info-row"><div class="uc-info-icon">👤</div>' + ocEscapeHtml(win.facultyName || 'Faculty') + '</div>' +
          deadlineHtml +
        '</div>' +
        '<div style="display:flex;flex-direction:column;gap:10px;margin-top:8px;">' +
          '<div>' +
            '<label for="ocStudentCertName-' + win._id + '" style="display:block;font-size:12px;font-weight:600;color:#475569;margin-bottom:4px;">Certificate Name *</label>' +
            '<input type="text" id="ocStudentCertName-' + win._id + '" placeholder="Enter certificate name (e.g. NPTEL Python)" ' +
              'style="width:100%;padding:10px 12px;border:1px solid #cbd5e1;border-radius:10px;font-size:13px;font-family:inherit;outline:none;box-sizing:border-box;">' +
          '</div>' +
          '<div>' +
            '<label for="ocStudentFile-' + win._id + '" style="display:block;font-size:12px;font-weight:600;color:#475569;margin-bottom:4px;">Select Certificate File (PDF / JPG / PNG, max 2MB) *</label>' +
            '<input type="file" id="ocStudentFile-' + win._id + '" accept=".pdf,.jpg,.jpeg,.png" ' +
              'style="width:100%;padding:8px 10px;border:1px dashed #94a3b8;border-radius:10px;font-size:12px;background:#f8fafc;box-sizing:border-box;">' +
          '</div>' +
          '<button onclick="ocStudentSubmit(\'' + win._id + '\')" class="uc-action" style="margin-top:4px;">' +
            '📤 Upload Certificate' +
          '</button>' +
        '</div>' +
      '</div>' +
    '</div>'
  );
}

function ocBuildUploadCard(cert) {
  var marksText = cert.marksAwarded || 0;
  var statusMap = {
    pending:  { cls: 'uc-pill-yellow', text: '⏳ Pending Verification' },
    approved: { cls: 'uc-pill-green',  text: '✅ Approved (+' + marksText + ' Marks Added)' },
    rejected: { cls: 'uc-pill-red',    text: '❌ Rejected' }
  };
  var st = statusMap[cert.uploadStatus] || statusMap.pending;

  var actionHtml = '';
  if (cert.uploadStatus === 'approved') {
    actionHtml =
      '<div class="uc-status-row"><span class="uc-pill uc-pill-green" style="font-weight:700;font-size:13px;padding:6px 14px;">' + st.text + '</span></div>' +
      (cert.uploadId || cert.fileUrl ? '<button onclick="accessOtherCertificate(\'' + (cert.uploadId || '') + '\', \'' + ocEscapeHtml(cert.fileUrl || '') + '\')" class="uc-action" style="display:inline-block;text-align:center;background:rgba(34,197,94,0.12);color:#15803d;border:1px solid rgba(34,197,94,0.3);margin-top:8px;width:100%;cursor:pointer;">👁 View Submitted Certificate</button>' : '');
  } else if (cert.uploadStatus === 'rejected') {
    actionHtml =
      '<div class="uc-status-row"><span class="uc-pill uc-pill-red">❌ Rejected — contact faculty</span></div>' +
      (!cert.isWindowExpired && cert.certificateId
        ? '<button onclick="ocTriggerReupload(\'' + cert.certificateId + '\', \'' + (cert.uploadId || cert._id) + '\', \'' + ocEscapeHtml(cert.certificateName || '') + '\')" class="uc-action" style="margin-top:8px;">🔄 Re-upload Certificate</button>'
        : '');
  } else {
    actionHtml =
      '<div class="uc-status-row"><span class="uc-pill" style="background:rgba(234,179,8,0.15);color:#ca8a04;font-weight:700;padding:6px 14px;">' + st.text + '</span></div>' +
      (cert.uploadId || cert.fileUrl ? '<button onclick="accessOtherCertificate(\'' + (cert.uploadId || '') + '\', \'' + ocEscapeHtml(cert.fileUrl || '') + '\')" class="uc-action" style="display:inline-block;text-align:center;background:rgba(30,136,229,0.1);color:var(--blue);border:1px solid rgba(30,136,229,0.25);margin-top:8px;width:100%;cursor:pointer;">👁 View Uploaded File</button>' : '');
  }

  var uploadedStr = ocFormatDateTime(cert.uploadedAt);

  return (
    '<div class="uc-card">' +
      '<div class="uc-card-top">' +
        '<div class="uc-icon">📜</div>' +
        '<div style="flex:1; min-width:0;">' +
          '<div class="uc-title">' + ocEscapeHtml(cert.certificateName || 'Certificate') + '</div>' +
          '<div class="uc-meta">' +
            (cert.semester ? '<span class="uc-pill">📘 Sem ' + cert.semester + '</span>' : '') +
            (cert.uploadStatus === 'approved'
              ? '<span class="uc-pill uc-pill-green">🏆 +' + marksText + ' marks</span>'
              : '<span class="uc-pill">' + st.text + '</span>') +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="uc-body">' +
        '<div class="uc-info-list">' +
          (cert.facultyName ? '<div class="uc-info-row"><div class="uc-info-icon">👤</div>' + ocEscapeHtml(cert.facultyName) + '</div>' : '') +
          (uploadedStr ? '<div class="uc-info-row"><div class="uc-info-icon">📅</div>Submitted: ' + uploadedStr + '</div>' : '') +
        '</div>' +
        actionHtml +
      '</div>' +
    '</div>'
  );
}

async function ocStudentSubmit(certId) {
  var nameInput = document.getElementById('ocStudentCertName-' + certId);
  var fileInput = document.getElementById('ocStudentFile-' + certId);
  var certName = nameInput ? nameInput.value.trim() : '';

  if (!certName) {
    alert('Please enter the certificate name.');
    if (nameInput) nameInput.focus();
    return;
  }
  if (!fileInput || !fileInput.files || !fileInput.files[0]) {
    alert('Please select a certificate file (PDF, JPG, JPEG, PNG).');
    if (fileInput) fileInput.focus();
    return;
  }

  await ocPerformUpload(certId, certName, fileInput.files[0], null, fileInput);
}

function ocTriggerReupload(certId, uploadId, certName) {
  _ocPendingCertId = certId;
  _ocPendingReuploadId = uploadId;
  _ocPendingReuploadName = certName || '';
  var inp = document.getElementById('ocFileInput');
  if (inp) { inp.value = ''; inp.click(); }
}

async function ocStudentUpload(input) {
  if (!input.files || !input.files[0]) return;
  var certId = _ocPendingCertId;
  var reuploadId = _ocPendingReuploadId;
  var certName = _ocPendingReuploadName;
  if (!certId) return;

  if (!certName) {
    certName = (prompt('Enter certificate name:') || '').trim();
    if (!certName) { input.value = ''; return; }
  }

  await ocPerformUpload(certId, certName, input.files[0], reuploadId, input);
}

async function ocPerformUpload(certId, certName, file, reuploadId, inputEl) {
  var allowed = ['application/pdf','image/jpeg','image/jpg','image/png'];
  if (!allowed.includes(file.type)) {
    alert('Only PDF, JPG, JPEG, PNG files are allowed.');
    if (inputEl) inputEl.value = '';
    return;
  }

  var MAX_FILE_SIZE = 2 * 1024 * 1024;
  if (file.size > MAX_FILE_SIZE) {
    alert('Please compress your file to under 2MB and upload.');
    if (inputEl) inputEl.value = '';
    return;
  }

  var sData = typeof studentData !== 'undefined' && studentData ? studentData : (JSON.parse(localStorage.getItem('studentData')) || {});
  var fd = new FormData();
  fd.append('certificate', file);
  fd.append('certificateName', certName);
  fd.append('studentPin',  sData.pinNumber || sData.studentId || sData.username || '');
  fd.append('studentName', sData.fullName  || sData.username || '');
  fd.append('branch',      sData.branch    || '');
  if (reuploadId) fd.append('reuploadId', reuploadId);

  var isMobile = window.innerWidth <= 768;
  var overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;top:0;right:0;bottom:0;left:' + (isMobile ? '0' : 'var(--sidebar-w, 260px)') + ';z-index:9999;' +
    'background:rgba(15,23,42,0.35);backdrop-filter:blur(4px);' +
    'display:flex;align-items:center;justify-content:center;padding:20px;';

  var toast = document.createElement('div');
  toast.style.cssText = 'background:white;border:1px solid #e2e8f0;color:#1F2937;' +
    'padding:28px 36px;border-radius:18px;font-size:16px;font-weight:600;text-align:center;' +
    'box-shadow:0 20px 50px rgba(15,76,129,0.25);max-width:440px;width:100%;' +
    'display:flex;flex-direction:column;align-items:center;gap:12px;';

  toast.innerHTML = '<div style="font-size:36px;">⏳</div><div>Uploading certificate...</div>';
  overlay.appendChild(toast);
  document.body.appendChild(overlay);

  try {
    var res  = await fetch('/api/other-certs/upload/' + certId, { method: 'POST', body: fd });
    var data = await res.json();

    if (res.ok) {
      toast.innerHTML = '<div style="font-size:40px;">✅</div><div style="color:#16a34a;font-size:18px;font-weight:700;">Certificate Uploaded!</div><div style="font-size:13px;color:#6B7280;font-weight:400;">Waiting for faculty verification.</div>';
      toast.style.border = '1px solid rgba(34,197,94,0.4)';
      _ocPendingCertId = null;
      _ocPendingReuploadId = null;
      _ocPendingReuploadName = '';
      if (inputEl) inputEl.value = '';
      ocStudentInit();
    } else {
      toast.innerHTML = '<div style="font-size:40px;">❌</div><div style="color:#dc2626;font-size:18px;font-weight:700;">Upload Failed</div><div style="font-size:13px;color:#6B7280;font-weight:400;">' + (data.message || 'Please try again.') + '</div>';
      toast.style.border = '1px solid rgba(239,68,68,0.4)';
    }
  } catch(e) {
    toast.innerHTML = '<div style="font-size:40px;">❌</div><div style="color:#dc2626;font-size:18px;font-weight:700;">Network Error</div><div style="font-size:13px;color:#6B7280;font-weight:400;">Please check your connection and try again.</div>';
    toast.style.border = '1px solid rgba(239,68,68,0.4)';
  }

  setTimeout(function() {
    overlay.style.transition = 'opacity 0.3s ease';
    overlay.style.opacity = '0';
    setTimeout(function() { overlay.remove(); }, 300);
  }, 3000);
}

async function accessOtherCertificate(uploadId, fallbackUrl) {
  if (!uploadId) {
    if (fallbackUrl) window.open(fallbackUrl, '_blank');
    return;
  }
  const win = window.open('about:blank', '_blank');
  try {
    const res = await fetch('/api/other-certs/view/' + uploadId);
    const data = await res.json();
    if (res.ok && data.fileUrl) {
      if (win) win.location.href = data.fileUrl;
      else window.open(data.fileUrl, '_blank');
    } else if (fallbackUrl) {
      if (win) win.location.href = fallbackUrl;
      else window.open(fallbackUrl, '_blank');
    } else {
      if (win) win.close();
      alert(data.message || 'Unable to access certificate file.');
    }
  } catch (e) {
    if (fallbackUrl) {
      if (win) win.location.href = fallbackUrl;
      else window.open(fallbackUrl, '_blank');
    } else {
      if (win) win.close();
      alert('Error accessing certificate file.');
    }
  }
}
