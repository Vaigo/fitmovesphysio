/**
 * Fit Moves Physio and Wellness Clinic – booking backup (Google Apps Script web app)
 *
 * Every online booking request from www.fitmovesphysio.in is saved as a row in this
 * Google Sheet, and an email alert is sent to the clinic. The website still opens
 * WhatsApp for the fastest reply; this is the safety net for patients who never
 * press Send in WhatsApp.
 *
 * SETUP (in the clinic's own Google account) – full steps in README.md, "Booking backup":
 *   1. Create a Google Sheet → Extensions → Apps Script → paste this file → Save.
 *   2. Run `testBooking` once and allow the permissions (adds a TEST row + sends a test email).
 *   3. Deploy → New deployment → Web app · Execute as: Me · Who has access: Anyone → Deploy.
 *   4. Copy the Web app URL (ends in /exec) into js/main.js → CLINIC.sheetEndpoint.
 * After changing this code later: Deploy → Manage deployments → Edit (pencil) →
 * Version: New version → Deploy. The /exec URL stays the same.
 *
 * The sheet holds patient health details: keep it private (don't share it), and
 * delete old rows (run setupMonthlyCleanup once to do that automatically).
 */

// ---------------- Settings ----------------
const NOTIFY_EMAIL = '';               // empty = the Google account that owns this script
const SHEET_NAME = 'Bookings';
const TIMEZONE = 'Asia/Kolkata';
const MAX_PER_10_MIN = 20;             // all bookings together – protects the inbox from spam floods
const MAX_PER_PHONE_PER_10_MIN = 3;    // same phone number
const KEEP_MONTHS = 12;                // deleteOldBookings() removes rows older than this

// Must match the website (js/main.js → CLINIC.slots / sundayEvening / maxDaysAhead)
const SLOTS = {
  morning: ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30', '13:00', '13:30'],
  evening: ['14:00', '14:30', '15:00', '15:30', '16:00', '16:30', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30'],
};
const SUNDAY_EVENING = true;
const MAX_DAYS_AHEAD = 60;

const VISITS = { clinic: 'Clinic visit', home: 'Home visit', online: 'Online video consultation' };
const HEADERS = ['Received (IST)', 'Ref', 'Visit type', 'Problem', 'Treatment', 'Date', 'Time',
  'Patient', 'Age', 'Phone (+91)', 'Home address', 'Notes', 'Consent', 'Check', 'Status'];

// ---------------- Web app ----------------
function doGet() {
  return ContentService.createTextOutput('Fit Moves booking backup is running.');
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) || '';
    if (raw.length > 16000) return reply_({ ok: false, error: 'too_large' });
    let b;
    try { b = JSON.parse(raw); } catch (err) { return reply_({ ok: false, error: 'bad_json' }); }
    if (!b || typeof b !== 'object') return reply_({ ok: false, error: 'bad_json' });
    if (clean_(b.website, 200)) return reply_({ ok: true });       // hidden spam-trap field: only bots fill it

    const d = {
      ref: clean_(b.ref, 40),
      visitType: clean_(b.visitType, 20),
      concern: clean_(b.concern, 60),
      service: clean_(b.service, 120),
      date: clean_(b.date, 10),
      slot: clean_(b.slot, 5),
      name: clean_(b.name, 80),
      age: clean_(b.age, 3),
      phone: String(b.phone || '').replace(/\D/g, '').slice(-10),
      address: clean_(b.address, 300),
      notes: clean_(b.notes, 1000, true),
      edited: b.edited === true,
      consent: b.consent === true,   // patient ticked "the clinic may keep these details and contact me"
    };
    const bad = [];
    if (!VISITS[d.visitType]) bad.push('visitType');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) bad.push('date');
    if (!/^\d{2}:\d{2}$/.test(d.slot)) bad.push('slot');
    if (d.name.length < 2) bad.push('name');
    if (!/^[6-9]\d{9}$/.test(d.phone)) bad.push('phone');
    if (!/^[A-Z]{2,4}-\d{6}-[A-Z0-9]{4}$/.test(d.ref)) bad.push('ref');
    if (bad.length) return reply_({ ok: false, error: 'invalid', fields: bad });

    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const cache = CacheService.getScriptCache();
      if (!bump_(cache, 'all', MAX_PER_10_MIN) || !bump_(cache, 'p' + d.phone, MAX_PER_PHONE_PER_10_MIN)) {
        return reply_({ ok: false, error: 'busy' });
      }
      const check = checks_(d);
      sheet_().appendRow([
        Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd HH:mm'),
        d.ref, VISITS[d.visitType], d.concern, d.service, d.date, d.slot,
        d.name, d.age, d.phone, d.address, d.notes,
        d.consent ? 'Yes (website form)' : 'Not recorded', check, 'New',
      ].map(safe_));
      notify_(d, check);
    } finally {
      lock.releaseLock();
    }
    return reply_({ ok: true, ref: d.ref });
  } catch (err) {
    console.error(err);
    return reply_({ ok: false, error: 'server' });
  }
}

// ---------------- Helpers ----------------
function reply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function clean_(v, max, multiline) {
  let s = String(v == null ? '' : v);
  s = multiline ? s.replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ') : s.replace(/\s+/g, ' ');
  return s.trim().slice(0, max);
}

// Stop the sheet from treating text as a formula (=, +, -, @ at the start).
function safe_(v) {
  const s = String(v == null ? '' : v);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function bump_(cache, key, max) {
  const n = Number(cache.get(key) || 0) + 1;
  if (n > max) return false;
  cache.put(key, String(n), 600);
  return true;
}

// Anything the clinic should double-check (saved anyway: a slightly odd request beats a lost one).
function checks_(d) {
  const notes = [];
  const todayIst = Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
  const nowIst = Utilities.formatDate(new Date(), TIMEZONE, 'HH:mm');
  const day = new Date(d.date + 'T00:00:00Z');
  if (isNaN(day.getTime())) return 'date is not a real date';
  const daysAhead = Math.round((day - new Date(todayIst + 'T00:00:00Z')) / 86400000);
  if (daysAhead < 0) notes.push('date is in the past');
  if (daysAhead > MAX_DAYS_AHEAD + 1) notes.push('date is far ahead');
  const isSunday = day.getUTCDay() === 0;
  const period = SLOTS.morning.indexOf(d.slot) >= 0 ? 'morning' : SLOTS.evening.indexOf(d.slot) >= 0 ? 'evening' : '';
  if (!period) notes.push('time is not a clinic slot');
  if (isSunday && period === 'evening' && !SUNDAY_EVENING) notes.push('Sunday evening (clinic closed)');
  if (daysAhead === 0 && d.slot <= nowIst) notes.push('time today has already passed');
  if (d.visitType === 'home' && d.address.length < 5) notes.push('home visit without address');
  if (d.edited) notes.push('edited by the patient – see earlier row with the same ref');
  return notes.join('; ');
}

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold').setBackground('#CCFBF1');
    sh.getRange(1, 1, sh.getMaxRows(), HEADERS.length).setNumberFormat('@');   // keep everything as plain text
    sh.setFrozenRows(1);
  }
  return sh;
}

function notify_(d, check) {
  try {
    const to = NOTIFY_EMAIL || Session.getEffectiveUser().getEmail();
    const when = d.date + ' at ' + d.slot;
    const lines = ['New appointment request from the website' + (d.edited ? ' (edited – replaces the earlier one with the same ref)' : '') + '.', ''];
    lines.push('Ref: ' + d.ref, 'Visit: ' + VISITS[d.visitType]);
    if (d.concern) lines.push('Problem: ' + d.concern);
    if (d.service) lines.push('Treatment: ' + d.service);
    lines.push('Preferred: ' + when, 'Patient: ' + d.name + (d.age ? ', ' + d.age + ' yrs' : ''));
    lines.push('Phone / WhatsApp: +91 ' + d.phone + '  (https://wa.me/91' + d.phone + ')');
    if (d.address) lines.push('Home address: ' + d.address);
    if (d.notes) lines.push('About the problem: ' + d.notes);
    if (check) lines.push('', 'Please check: ' + check);
    lines.push('', 'The patient may also send this on WhatsApp. Reply to confirm the slot.');
    lines.push('All requests: ' + SpreadsheetApp.getActiveSpreadsheet().getUrl());
    MailApp.sendEmail({
      to: to,
      subject: 'New booking request: ' + d.name + ', ' + when + (check ? ' (please check)' : ''),
      body: lines.join('\n'),
      name: 'Fit Moves website',
    });
  } catch (err) {
    console.error('Email alert failed: ' + err);   // the row is already saved
  }
}

// ---------------- Run these from the editor ----------------

// Run once during setup: grants permissions, adds a TEST row and sends a test email.
function testBooking() {
  const res = doPost({ postData: { contents: JSON.stringify({
    ref: 'TEST-000000-TEST', visitType: 'clinic', concern: 'Back pain', service: '',
    date: Utilities.formatDate(new Date(Date.now() + 86400000), TIMEZONE, 'yyyy-MM-dd'), slot: '10:00',
    name: 'TEST – please delete', age: '30', phone: '9999999999', address: '', notes: 'Setup test', consent: true,
  }) } });
  console.log(res.getContent());
}

// Deletes rows whose "Received" date is older than KEEP_MONTHS.
function deleteOldBookings() {
  const sh = sheet_();
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - KEEP_MONTHS);
  const limit = Utilities.formatDate(cutoff, TIMEZONE, 'yyyy-MM-dd HH:mm');
  const values = sh.getDataRange().getValues();
  for (let r = values.length - 1; r >= 1; r--) {
    if (String(values[r][0]) < limit) sh.deleteRow(r + 1);
  }
}

// Run once to delete old rows automatically on the 1st of every month.
function setupMonthlyCleanup() {
  ScriptApp.getProjectTriggers()
    .filter(function (t) { return t.getHandlerFunction() === 'deleteOldBookings'; })
    .forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('deleteOldBookings').timeBased().onMonthDay(1).atHour(3).create();
}
