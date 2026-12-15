const express    = require('express');
const router     = express.Router();
const multer     = require('multer');
const path       = require('path');
const fs         = require('fs');
const mongoose   = require('mongoose');
const OtherCertificate = require('../models/OtherCertificate');
const OtherCertUpload  = require('../models/OtherCertUpload');
const Student          = require('../models/Student');
const Notification     = require('../models/Notification');

// Base URL for serving files — set SERVER_BASE_URL in .env on Ubuntu server
// e.g.  SERVER_BASE_URL=http://65.21.44.100:5000
const rawBaseUrl = (process.env.SERVER_BASE_URL || '').replace(/\/$/, '');
const BASE_URL = (rawBaseUrl && !rawBaseUrl.includes('YOUR_UBUNTU_SERVER_IP')) ? rawBaseUrl : '';

// Permanent storage directory for student-uploaded certificates
const OTHER_CERT_DIR = path.join(__dirname, '../uploads/other-certs');
if (!fs.existsSync(OTHER_CERT_DIR)) fs.mkdirSync(OTHER_CERT_DIR, { recursive: true });

// ── Multer: save directly to permanent uploads/other-certs directory ──
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, OTHER_CERT_DIR),
  filename:    (_req, file, cb) => {
    const ext = path.extname(file.originalname) || '.pdf';
    cb(null, `oc_${Date.now()}_${Math.random().toString(36).slice(2,8)}${ext}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 }, // 2 MB limit
  fileFilter: (_req, file, cb) => {
    const allowed = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new Error('Only PDF, JPG, JPEG, PNG files are allowed'));
  }
});

// ── Date parser helper ──
function parseDateInput(value, timeValue = null) {
  if (!value) return null;
  const str = String(value).trim();
  const dateMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (dateMatch) {
    const y = Number(dateMatch[1]);
    const m = Number(dateMatch[2]);
    const d = Number(dateMatch[3]);
    let hours = 23, minutes = 59;
    if (timeValue && typeof timeValue === 'string') {
      const tp = timeValue.trim().match(/^(\d{1,2}):(\d{2})/);
      if (tp) { hours = Number(tp[1]); minutes = Number(tp[2]); }
    }
    return new Date(y, m - 1, d, hours, minutes, 0);
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function isCertificateVisible(cert) {
  if (!cert || cert.status !== 'active') return false;
  if (cert.endDate && new Date(cert.endDate) < new Date()) return false;
  return true;
}

function pinInRange(pin, pinStart, pinEnd) {
  const s = String(pin || '').trim().toUpperCase();
  const start = String(pinStart || '').trim().toUpperCase();
  const end = String(pinEnd || '').trim().toUpperCase();
  if (!start || !end) return true;
  if (!s) return false;
  return s >= start && s <= end;
}

// ──────────────────────────────────────────────────────────
//  FACULTY — CREATE certificate eligibility
// ──────────────────────────────────────────────────────────

router.post('/create', async (req, res) => {
  try {
    const { certificateName, branch, pinStart, pinEnd, marks, description,
            facultyId, facultyName, endDate, endTime, semester } = req.body;
    const cleanPinStart = String(pinStart || '').trim().toUpperCase();
    const cleanPinEnd   = String(pinEnd || '').trim().toUpperCase();
    const finalEndDate  = parseDateInput(endDate, endTime);
    const semNum        = Number(semester);

    if (!cleanPinStart || !cleanPinEnd || !finalEndDate || !facultyId || !Number.isInteger(semNum) || semNum < 1 || semNum > 8) {
      return res.status(400).json({ message: 'PIN Start, PIN End, Semester (1-8), End Date, and End Time are required' });
    }
    if (cleanPinStart > cleanPinEnd) {
      return res.status(400).json({ message: 'PIN Start must be less than or equal to PIN End' });
    }

    const cleanBranch = (branch && String(branch).trim()) ? String(branch).trim() : 'ALL';
    const cleanName   = (certificateName && String(certificateName).trim()) ? String(certificateName).trim() : 'Certificate Upload Window';
    const cleanMarks  = (marks !== undefined && marks !== null && marks !== '') ? Number(marks) : 0;

    const cert = await OtherCertificate.create({
      certificateName: cleanName,
      branch: cleanBranch,
      pinStart: cleanPinStart,
      pinEnd: cleanPinEnd,
      semester: semNum,
      marks: Number.isNaN(cleanMarks) ? 0 : cleanMarks,
      description: description || '',
      facultyId,
      facultyName: facultyName || '',
      startDate: new Date(),
      endDate: finalEndDate,
      extendDate: finalEndDate
    });

    // Notify eligible students
    try {
      const studentQuery = cleanBranch.toUpperCase() === 'ALL'
        ? {}
        : { branch: new RegExp(`^${cleanBranch}$`, 'i') };
      const eligibleStudents = await Student.find(studentQuery);
      const notifs = eligibleStudents
        .filter(s => {
          const pin = s.pinNumber || s.studentId || s.username || '';
          return pinInRange(pin, cleanPinStart, cleanPinEnd);
        })
        .map(s => ({
          type: 'certificate',
          title: '📜 Certificate Upload Activated',
          message: `Faculty ${cert.facultyName || ''} activated Sem ${semNum} certificate upload for PIN ${cleanPinStart} – ${cleanPinEnd}. Enter your certificate name and upload your file before the deadline!`,
          pinNumber: s.pinNumber || s.studentId || s.username
        }));

      if (notifs.length > 0) await Notification.insertMany(notifs);
    } catch (notifErr) {
      console.error('Notification error:', notifErr);
    }

    res.json({ message: 'Certificate upload activated successfully ✅', certificate: cert });
  } catch (err) {
    res.status(500).json({ message: 'Server Error: ' + err.message });
  }
});

router.get('/all', async (req, res) => {
  try {
    res.json(await OtherCertificate.find().sort({ createdAt: -1 }));
  } catch (err) {
    res.status(500).json({ message: 'Server Error' });
  }
});

router.get('/faculty/:facultyId', async (req, res) => {
  try {
    const fId = (req.params.facultyId || '').trim();
    let query = {};
    if (fId && fId !== 'all' && fId !== 'undefined' && fId !== 'null') {
      query = { $or: [{ facultyId: fId }, { facultyId: new RegExp(`^${fId}$`, 'i') }] };
    }
    res.json(await OtherCertificate.find(query).sort({ createdAt: -1 }));
  } catch (err) {
    res.status(500).json({ message: 'Server Error' });
  }
});

router.post('/extend/:certId', async (req, res) => {
  try {
    const cert = await OtherCertificate.findById(req.params.certId);
    if (!cert) return res.status(404).json({ message: 'Certificate not found' });

    const newEndDate = parseDateInput(req.body.endDate, req.body.endTime);
    if (!newEndDate) return res.status(400).json({ message: 'A valid end date is required' });

    const currentEndDate = cert.endDate ? new Date(cert.endDate) : null;
    if (currentEndDate && newEndDate <= currentEndDate) {
      return res.status(400).json({ message: 'The new end date & time must be later than the current one' });
    }

    cert.endDate = newEndDate;
    cert.extendDate = newEndDate;
    await cert.save();

    try {
      const studentQuery = (!cert.branch || /^all$/i.test(cert.branch))
        ? {}
        : { branch: new RegExp(`^${cert.branch}$`, 'i') };
      const eligibleStudents = await Student.find(studentQuery);
      const notifs = eligibleStudents
        .filter(s => {
          const pin = s.pinNumber || s.studentId || s.username || '';
          return pinInRange(pin, cert.pinStart, cert.pinEnd);
        })
        .map(s => ({
          type: 'certificate',
          title: '⏰ Certificate Deadline Extended',
          message: `Certificate upload deadline for PIN ${cert.pinStart} – ${cert.pinEnd} has been extended.`,
          pinNumber: s.pinNumber || s.studentId || s.username
        }));
      if (notifs.length > 0) await Notification.insertMany(notifs);
    } catch (notifErr) {
      console.error('Extension notification error:', notifErr);
    }

    res.json({ message: 'Certificate visibility extended successfully ✅', certificate: cert });
  } catch (err) {
    res.status(500).json({ message: 'Server Error: ' + err.message });
  }
});

async function deleteCertHandler(req, res) {
  try {
    const { certId } = req.params;
    let cert = null;
    if (mongoose.Types.ObjectId.isValid(certId)) {
      cert = await OtherCertificate.findByIdAndDelete(certId);
    }
    if (!cert) cert = await OtherCertificate.findOneAndDelete({ _id: certId });
    if (!cert) return res.status(404).json({ message: 'Certificate not found' });

    // Delete associated uploaded files from disk
    const uploads = await OtherCertUpload.find({ certificateId: cert._id });
    for (const u of uploads) {
      if (u.fileName) {
        const filePath = path.join(OTHER_CERT_DIR, u.fileName);
        if (fs.existsSync(filePath)) { try { fs.unlinkSync(filePath); } catch(e) {} }
      }
    }
    await OtherCertUpload.deleteMany({ certificateId: cert._id });

    res.json({ message: 'Certificate deleted successfully 🗑️' });
  } catch (err) {
    console.error('Delete cert error:', err);
    res.status(500).json({ message: 'Server Error: ' + err.message });
  }
}
router.delete('/:certId', deleteCertHandler);
router.post('/delete/:certId', deleteCertHandler);

// ──────────────────────────────────────────────────────────
//  FACULTY — VERIFICATION: list uploads for a certificate
// ──────────────────────────────────────────────────────────

router.get('/uploads/faculty/:facultyId', async (req, res) => {
  try {
    const fId = (req.params.facultyId || '').trim();
    let certQuery = {};
    if (fId && !['all', 'undefined', 'null'].includes(fId.toLowerCase())) {
      certQuery = { $or: [{ facultyId: fId }, { facultyId: new RegExp(`^${fId}$`, 'i') }] };
    }
    const certs = await OtherCertificate.find(certQuery, '_id semester');
    const certIds = certs.map(c => c._id);
    if (!certIds.length) return res.json([]);
    const semByCertId = new Map(certs.map(c => [c._id.toString(), c.semester || null]));
    const uploads = await OtherCertUpload.find({ certificateId: { $in: certIds } }).sort({ uploadedAt: -1 });
    res.json(uploads.map(u => {
      const obj = u.toObject();
      if (!obj.semester && obj.certificateId) {
        obj.semester = semByCertId.get(obj.certificateId.toString()) || null;
      }
      return obj;
    }));
  } catch (err) {
    res.status(500).json({ message: 'Server Error' });
  }
});

router.get('/uploads/:certId', async (req, res) => {
  try {
    let query = { certificateId: req.params.certId };
    if (['all', 'undefined', 'null'].includes(req.params.certId)) query = {};
    const uploads = await OtherCertUpload.find(query).populate('certificateId', 'semester').sort({ uploadedAt: -1 });
    res.json(uploads.map(u => {
      const obj = u.toObject();
      const parentSem = obj.certificateId && typeof obj.certificateId === 'object' ? obj.certificateId.semester : null;
      if (obj.certificateId && typeof obj.certificateId === 'object') obj.certificateId = obj.certificateId._id;
      if (!obj.semester && parentSem) obj.semester = parentSem;
      return obj;
    }));
  } catch (err) {
    res.status(500).json({ message: 'Server Error' });
  }
});

router.post('/approve/:uploadId', async (req, res) => {
  try {
    const upload = await OtherCertUpload.findById(req.params.uploadId);
    if (!upload) return res.status(404).json({ message: 'Upload not found' });
    if (upload.status === 'approved') return res.status(400).json({ message: 'Already approved' });

    const cert = await OtherCertificate.findById(upload.certificateId);
    const rawMarks = req.body ? req.body.marks : undefined;
    let marks;
    if (rawMarks !== undefined && rawMarks !== null && String(rawMarks).trim() !== '') {
      marks = Number(rawMarks);
    } else if (cert && cert.marks > 0) {
      marks = Number(cert.marks);
    } else {
      return res.status(400).json({ message: 'Please enter valid marks before approving' });
    }

    if (!Number.isFinite(marks) || marks < 0) {
      return res.status(400).json({ message: 'Marks must be a valid non-negative number' });
    }

    upload.status       = 'approved';
    upload.marksAwarded = marks;
    if (!upload.semester && cert && cert.semester) upload.semester = cert.semester;
    upload.reviewedAt   = new Date();
    await upload.save();

    const pinRegex = new RegExp(`^${String(upload.studentPin || '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    const student = await Student.findOne({ $or: [{ pinNumber: pinRegex }, { studentId: pinRegex }, { username: pinRegex }] });
    if (student) { student.eventScore = (student.eventScore || 0) + marks; await student.save(); }

    try {
      await Notification.create({
        type: 'certificate', title: '✅ Other Certificate Approved!',
        message: `Your uploaded certificate "${upload.certificateName || 'Certificate'}" has been approved! +${marks} marks added.`,
        pinNumber: upload.studentPin
      });
    } catch(e) {}

    res.json({ message: `Approved ✅ — ${marks} marks added to student's score`, upload });
  } catch (err) {
    res.status(500).json({ message: 'Server Error: ' + err.message });
  }
});

router.post('/reject/:uploadId', async (req, res) => {
  try {
    const upload = await OtherCertUpload.findById(req.params.uploadId);
    if (!upload) return res.status(404).json({ message: 'Upload not found' });

    const prevMarks = upload.status === 'approved' ? (Number(upload.marksAwarded) || 0) : 0;
    upload.status = 'rejected';
    upload.marksAwarded = 0;
    upload.reviewedAt = new Date();
    await upload.save();

    if (prevMarks > 0) {
      const pinRegex = new RegExp(`^${String(upload.studentPin || '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
      const student = await Student.findOne({ $or: [{ pinNumber: pinRegex }, { studentId: pinRegex }, { username: pinRegex }] });
      if (student) {
        student.eventScore = Math.max(0, (student.eventScore || 0) - prevMarks);
        await student.save();
      }
    }

    try {
      await Notification.create({
        type: 'certificate', title: '❌ Other Certificate Rejected',
        message: `Your uploaded certificate "${upload.certificateName || 'Certificate'}" was rejected by faculty.`,
        pinNumber: upload.studentPin
      });
    } catch(e) {}
    res.json({ message: 'Certificate rejected' });
  } catch (err) {
    res.status(500).json({ message: 'Server Error: ' + err.message });
  }
});

// Coordinator rejects an (already approved or pending) certificate, deducts marks, and removes proof
router.post('/coordinator-reject/:uploadId', async (req, res) => {
  try {
    const { facultyId } = req.body || {};
    if (!facultyId) {
      return res.status(400).json({ message: 'Coordinator facultyId is required' });
    }

    const Faculty = require('../models/Faculty');
    const fid = String(facultyId).trim();
    let faculty = null;
    if (mongoose.Types.ObjectId.isValid(fid)) {
      try { faculty = await Faculty.findById(fid); } catch(e) {}
    }
    if (!faculty) faculty = await Faculty.findOne({ facultyId: fid });
    if (!faculty) faculty = await Faculty.findOne({ username: fid });

    if (!faculty || !(faculty.isCoordinator === true || faculty.isCoordinator === 'true')) {
      return res.status(403).json({ message: 'Access denied. Only coordinators can reject approved certificates.' });
    }

    const upload = await OtherCertUpload.findById(req.params.uploadId);
    if (!upload) return res.status(404).json({ message: 'Certificate upload not found' });

    const prevMarks = upload.status === 'approved' ? (Number(upload.marksAwarded) || 0) : 0;

    // Remove physical proof file from disk if present
    if (upload.fileName) {
      const filePath = path.join(OTHER_CERT_DIR, path.basename(upload.fileName));
      if (fs.existsSync(filePath)) {
        try { fs.unlinkSync(filePath); } catch(e) {}
      }
    }

    upload.status = 'rejected';
    upload.marksAwarded = 0;
    upload.fileUrl = null;
    upload.fileName = '';
    upload.reviewedAt = new Date();
    await upload.save();

    // Deduct marks and resync student eventScore
    try {
      const { resyncStudentScores } = require('../utils/scoreSync');
      await resyncStudentScores(upload.studentPin);
    } catch (syncErr) {
      if (prevMarks > 0) {
        const pinRegex = new RegExp(`^${String(upload.studentPin || '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
        const student = await Student.findOne({ $or: [{ pinNumber: pinRegex }, { studentId: pinRegex }, { username: pinRegex }] });
        if (student) {
          student.eventScore = Math.max(0, (student.eventScore || 0) - prevMarks);
          await student.save();
        }
      }
    }

    try {
      await Notification.create({
        type: 'certificate',
        title: '❌ Certificate Rejected by Coordinator',
        message: `Your certificate "${upload.certificateName || 'Certificate'}" was rejected by coordinator ${faculty.fullName || faculty.username}.${prevMarks > 0 ? ` ${prevMarks} marks deducted and proof removed.` : ' Proof removed.'}`,
        pinNumber: upload.studentPin
      });
    } catch(e) {}

    res.json({
      message: prevMarks > 0
        ? `Certificate rejected ❌ — ${prevMarks} marks deducted & proof removed`
        : 'Certificate rejected ❌ — proof removed',
      deductedMarks: prevMarks
    });
  } catch (err) {
    console.error('Coordinator reject cert error:', err);
    res.status(500).json({ message: 'Server Error: ' + err.message });
  }
});

// ──────────────────────────────────────────────────────────
//  STUDENT — fetch eligible active windows & student uploads
// ──────────────────────────────────────────────────────────

router.get('/student/:pin/:branch', async (req, res) => {
  try {
    const pin    = (req.params.pin    || '').trim();
    const branch = (req.params.branch || '').trim();
    const pinEscaped = pin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pinRegex = new RegExp(`^${pinEscaped}$`, 'i');

    const studentUploads = await OtherCertUpload.find({ studentPin: pinRegex }).sort({ uploadedAt: -1 });
    const uploadedCertIds = studentUploads.map(u => u.certificateId).filter(Boolean);

    const candidateCerts = await OtherCertificate.find({
      $or: [
        { _id: { $in: uploadedCertIds } },
        {
          status: 'active',
          $or: [
            { branch: new RegExp(`^${branch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
            { branch: /^all$/i },
            { branch: '' },
            { branch: { $exists: false } }
          ]
        }
      ]
    }).sort({ createdAt: -1 });

    const certById = new Map(candidateCerts.map(c => [c._id.toString(), c]));
    const now = new Date();

    const activeWindows = candidateCerts
      .filter(cert => isCertificateVisible(cert) && pinInRange(pin, cert.pinStart, cert.pinEnd))
      .map(cert => cert.toObject());

    const uploads = studentUploads.map(u => {
      const parentCert = u.certificateId ? certById.get(u.certificateId.toString()) : null;
      const isWindowExpired = parentCert && parentCert.endDate ? new Date(parentCert.endDate) < now : false;
      return {
        ...u.toObject(),
        uploadId: u._id,
        uploadStatus: u.status,
        marksAwarded: u.marksAwarded || 0,
        semester: u.semester || (parentCert ? parentCert.semester : null) || null,
        endDate: parentCert ? parentCert.endDate : null,
        facultyName: parentCert ? parentCert.facultyName : '',
        isWindowExpired
      };
    });

    res.json({ activeWindows, uploads });
  } catch (err) {
    console.error('Error fetching student certificates:', err);
    res.status(500).json({ message: 'Server Error: ' + err.message });
  }
});

// ── STUDENT — Upload certificate (saved to server disk) ──
router.post('/upload/:certId', (req, res, next) => {
  upload.single('certificate')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE' || (err.message || '').includes('File too large')) {
        return res.status(400).json({ message: 'Please compress your file to under 2MB and upload' });
      }
      return res.status(400).json({ message: err.message || 'File upload error' });
    }
    next();
  });
}, async (req, res) => {
  try {
    const { studentPin, studentName, branch, certificateName, reuploadId } = req.body;
    const cleanCertName = String(certificateName || '').trim();
    if (!studentPin || !cleanCertName || !req.file) {
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(400).json({ message: 'Student PIN, certificate name, and certificate file are required' });
    }

    if (req.file.size > 2 * 1024 * 1024) {
      if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(400).json({ message: 'Please compress your file to under 2MB and upload' });
    }

    const cert = await OtherCertificate.findById(req.params.certId);
    if (!cert) {
      if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(404).json({ message: 'Certificate upload window not found' });
    }

    if (!isCertificateVisible(cert)) {
      if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(403).json({ message: 'This certificate upload window is closed. Please contact the faculty to extend the date.' });
    }

    if (!pinInRange(studentPin, cert.pinStart, cert.pinEnd)) {
      if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(403).json({ message: 'Your PIN is not within the eligible PIN range for this certificate window.' });
    }

    // File is already saved on disk by multer — build the public URL
    const savedFilename = path.basename(req.file.path);
    const fileUrl = `${BASE_URL}/uploads/other-certs/${savedFilename}`;

    let savedUpload = null;
    if (reuploadId && mongoose.Types.ObjectId.isValid(reuploadId)) {
      const existing = await OtherCertUpload.findOne({ _id: reuploadId, studentPin: new RegExp(`^${studentPin.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
      if (existing) {
        if (existing.status === 'approved') {
          if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
          return res.status(400).json({ message: 'Already approved — cannot re-upload' });
        }
        if (existing.fileName) {
          const oldPath = path.join(OTHER_CERT_DIR, existing.fileName);
          if (fs.existsSync(oldPath)) { try { fs.unlinkSync(oldPath); } catch(e) {} }
        }
        existing.certificateName = cleanCertName;
        existing.semester   = cert.semester || existing.semester || null;
        existing.fileUrl    = fileUrl;
        existing.fileName   = savedFilename;
        existing.status     = 'pending';
        existing.marksAwarded = 0;
        existing.uploadedAt = new Date();
        existing.reviewedAt = null;
        savedUpload = await existing.save();
      }
    }

    if (!savedUpload) {
      savedUpload = await OtherCertUpload.create({
        certificateId:   cert._id,
        certificateName: cleanCertName,
        semester:        cert.semester || null,
        studentPin:      studentPin.trim(),
        studentName:     studentName || '',
        branch:          branch || cert.branch || '',
        fileUrl,
        fileName:        savedFilename
      });
    }

    // Notify faculty
    try {
      if (cert.facultyId) {
        await Notification.create({
          type: 'certificate', title: '📥 New Certificate Uploaded',
          message: `Student ${studentName || 'Student'} (${studentPin}) uploaded "${cleanCertName}" for verification.`,
          facultyId: String(cert.facultyId), pinNumber: null
        });
      }
    } catch(e) {}

    res.json({ message: 'Certificate uploaded successfully. Waiting for faculty verification.', upload: savedUpload });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    res.status(500).json({ message: 'Upload failed: ' + err.message });
  }
});

// ── VIEW certificate — return the URL (file is served as static) ──
router.get('/view/:uploadId', async (req, res) => {
  try {
    const upload = await OtherCertUpload.findById(req.params.uploadId);
    if (!upload) return res.status(404).json({ message: 'Certificate upload record not found' });

    const SystemSetting = require('../models/SystemSetting');
    let setting = await SystemSetting.findOne({ key: 'otherCertRetentionDays' });
    let retentionDays = (setting && setting.value != null) ? Number(setting.value) : 30;
    if (isNaN(retentionDays) || retentionDays < 0) retentionDays = 30;

    // Check if file still exists on disk
    const fileOnDisk = upload.fileName
      ? fs.existsSync(path.join(OTHER_CERT_DIR, upload.fileName))
      : false;

    // Check expiry (only for approved certs with reviewedAt set)
    let isExpired = false;
    if (upload.status === 'approved' && upload.reviewedAt) {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - retentionDays);
      if (upload.reviewedAt < cutoff) isExpired = true;
    }

    if (upload.fileUrl && fileOnDisk && !isExpired) {
      return res.json({ fileUrl: upload.fileUrl, restored: false });
    }

    // File expired or missing
    if (upload.fileUrl && !fileOnDisk) {
      // URL in DB but file deleted — clear it
      upload.fileUrl = null;
      await upload.save();
    }

    return res.status(404).json({ message: 'Certificate file has expired or is no longer available. Please re-upload if needed.' });
  } catch (err) {
    console.error('OtherCert view error:', err);
    res.status(500).json({ message: 'Failed to access certificate: ' + err.message });
  }
});

module.exports = router;
