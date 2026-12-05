/* =========================================================
   Fit Moves Physio and Wellness Clinic – site script
   Vanilla JS, no dependencies. Loaded with `defer`.
   ========================================================= */
(() => {
  'use strict';

  /* ---------- Clinic settings (keep in sync with index.html) ---------- */
  const CLINIC = {
    name: "Fit Moves Physio and Wellness Clinic",
    phoneDisplay: '+91 78279 05430',
    whatsapp: '917827905430',                  // country code + number, digits only
    address: 'P-16, Street 9, Pratap Nagar, Mayur Vihar Phase 1, New Delhi, Delhi 110091',
    mapQuery: '28.60578,77.29538',               // or the exact clinic name once it is on Google Maps
    // Google Sheet backup: the Apps Script web app URL (ends in /exec) from tools/google-apps-script/Code.gs.
    // Empty = WhatsApp only. Every booking is saved there (plus an email alert) before WhatsApp opens.
    sheetEndpoint: 'https://script.google.com/macros/s/AKfycbxPlwrH93-3WNwuLZNvlW8OFAw6fDVunQz9pldXaHJMb7pA3-y3tOq3qTx0EuLsoIc/exec',
    sessionMinutes: 45,
    maxDaysAhead: 60,
    bufferMinutes: 60,                         // earliest slot today = now + buffer
    slots: {
      morning: ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30', '13:00', '13:30'],
      evening: ['14:00', '14:30', '15:00', '15:30', '16:00', '16:30', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30'],
    },
    sundayEvening: true,
  };

  const VISIT_LABELS = {
    clinic: 'Clinic Visit (Mayur Vihar Phase 1)',
    home: 'Home Visit',
    online: 'Online Video Consultation',
  };

  /* ---------- Helpers ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const pad = (n) => String(n).padStart(2, '0');
  const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const toMinutes = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const partOfDay = (t) => { const m = toMinutes(t); return m < 12 * 60 ? 'Morning' : m < 16 * 60 ? 'Afternoon' : 'Evening'; };
  const fmtTime = (t) => {
    const [h, m] = t.split(':').map(Number);
    return `${h % 12 || 12}:${pad(m)} ${h >= 12 ? 'PM' : 'AM'}`;
  };
  const fmtDate = (iso) => parseISO(iso).toLocaleDateString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  });
  // The clinic runs on India time (IST, UTC+5:30), whatever the visitor's phone is set to
  // (e.g. a relative booking from abroad). "Today" and the earliest slot always follow IST.
  const istNow = () => {
    const d = new Date(Date.now() + 330 * 60000);
    return { iso: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, minutes: d.getUTCHours() * 60 + d.getUTCMinutes() };
  };
  const addDaysISO = (iso, n) => {
    const [y, m, d] = iso.split('-').map(Number);
    const t = new Date(Date.UTC(y, m - 1, d + n));
    return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
  };
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scrollBehavior = reduceMotion ? 'auto' : 'smooth';

  document.documentElement.classList.add('js');
  $$('[data-year]').forEach((el) => { el.textContent = String(new Date().getFullYear()); });

  /* ---------- Header: shadow on scroll + mobile menu ---------- */
  const header = $('.site-header');
  const navToggle = $('.nav-toggle');
  const nav = $('#primary-nav');

  const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 8);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  function setNav(open) {
    header.classList.toggle('nav-open', open);
    navToggle.setAttribute('aria-expanded', String(open));
    navToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  }
  navToggle.addEventListener('click', () => setNav(navToggle.getAttribute('aria-expanded') !== 'true'));
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) setNav(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && header.classList.contains('nav-open')) { setNav(false); navToggle.focus(); }
  });

  /* ---------- "Where does it hurt?" body map (tabs + hotspots) ---------- */
  const areaTabs = $$('.area-tab');
  const hotspots = $$('.hotspot');

  function selectArea(area, focusTab = false) {
    areaTabs.forEach((tab) => {
      const on = tab.dataset.area === area;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(tab.getAttribute('aria-controls'));
      if (panel) panel.classList.toggle('is-active', on);
      if (on && focusTab) tab.focus();
    });
    hotspots.forEach((h) => h.classList.toggle('is-active', h.dataset.area === area));
  }
  areaTabs.forEach((tab, i) => {
    tab.addEventListener('click', () => selectArea(tab.dataset.area));
    tab.addEventListener('keydown', (e) => {
      const keys = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: areaTabs.length - 1 };
      if (!(e.key in keys)) return;
      e.preventDefault();
      const next = areaTabs[(keys[e.key] + areaTabs.length) % areaTabs.length];
      selectArea(next.dataset.area, true);
    });
  });
  hotspots.forEach((h) => h.addEventListener('click', () => selectArea(h.dataset.area)));
  const initialTab = areaTabs.find((t) => t.getAttribute('aria-selected') === 'true');
  if (initialTab) selectArea(initialTab.dataset.area);

  /* ---------- Services filter ---------- */
  const groups = $$('.service-group');
  const chips = $$('[data-filter]');
  const filterStatus = $('#filter-status');

  function applyFilter(filter) {
    let count = 0;
    chips.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.filter === filter)));
    groups.forEach((g) => {
      const show = filter === 'all' || g.dataset.category === filter;
      g.hidden = !show;
      if (show) count += $$('.service-card', g).length;
    });
    if (filterStatus) filterStatus.textContent = `Showing ${count} service${count === 1 ? '' : 's'}`;
  }
  chips.forEach((chip) => chip.addEventListener('click', () => applyFilter(chip.dataset.filter)));

  // "See … treatments" links in the body map jump to a filtered services list
  document.addEventListener('click', (e) => {
    const link = e.target.closest('[data-filter-link]');
    if (!link) return;
    e.preventDefault();
    applyFilter(link.dataset.filterLink);
    $('#services').scrollIntoView({ behavior: scrollBehavior, block: 'start' });
  });

  /* ---------- Service images: drop any that haven't been generated yet (no broken icons) ---------- */
  $$('.service-img').forEach((img) => {
    if (img.complete && img.naturalWidth === 0) img.remove();
    else img.addEventListener('error', () => img.remove(), { once: true });
  });

  /* ---------- Scroll reveal ---------- */
  // Sections are only hidden for the fade-in once this script is running, so a slow or failed
  // script load can never leave the page blank.
  document.documentElement.classList.add('reveal-ready');
  const revealEls = $$('.reveal');
  if ('IntersectionObserver' in window && !reduceMotion) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) { entry.target.classList.add('in'); io.unobserve(entry.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    revealEls.forEach((el) => io.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('in'));
  }

  /* ---------- Map facade (loads Google Maps only on request) ---------- */
  const mapBtn = $('[data-load-map]');
  if (mapBtn) {
    mapBtn.addEventListener('click', () => {
      const iframe = document.createElement('iframe');
      iframe.src = `https://www.google.com/maps?q=${encodeURIComponent(CLINIC.mapQuery)}&z=16&output=embed`;
      iframe.title = "Map showing Fit Moves Physio and Wellness Clinic, Pratap Nagar, Mayur Vihar Phase 1, New Delhi";
      iframe.loading = 'lazy';
      iframe.referrerPolicy = 'no-referrer-when-downgrade';
      iframe.allowFullscreen = true;
      const mapBox = $('#map');
      mapBox.textContent = '';
      mapBox.append(iframe);
      iframe.focus();   // the button that had focus is gone; keep keyboard users in place
    });
  }

  /* =========================================================
     BOOKING
     ========================================================= */
  const booking = $('#booking');
  const form = $('#booking-form');
  if (!booking || !form) return;

  const summary = $('#booking-summary');
  const steps = $$('.step', form);
  const indicators = $$('[data-ind]', form);
  const btnPrev = $('[data-prev]', form);
  const btnNext = $('[data-next]', form);
  const btnSubmit = $('[data-submit]', form);
  const serviceSelect = $('#bk-service');
  const dateInput = $('#bk-date');
  const TOTAL = steps.length;
  let current = 1;
  let lastBooking = null;
  let editingRef = null;   // keep the same ref when a patient edits and resends

  // Optional "specific treatment" options are generated from the Services section.
  groups.forEach((g) => {
    const og = document.createElement('optgroup');
    og.label = g.dataset.label;
    $$('.service-card', g).forEach((card) => og.append(new Option(card.dataset.service, card.dataset.service)));
    serviceSelect.append(og);
  });

  /* ----- Field helpers ----- */
  function getVal(name) {
    const els = $$(`[name="${name}"]`, form);
    if (!els.length) return '';
    if (els[0].type === 'radio') { const c = els.find((e) => e.checked); return c ? c.value : ''; }
    if (els[0].type === 'checkbox') return els[0].checked ? 'yes' : '';
    return els[0].value.trim();
  }
  function setRadio(name, value) {
    const r = $$(`input[name="${name}"]`, form).find((e) => e.value === value);
    if (r) r.checked = true;
  }
  function setError(name, msg) {
    const err = $(`#err-${name}`, form);
    $$(`[name="${name}"]`, form).forEach((f) => {
      if (msg) f.setAttribute('aria-invalid', 'true'); else f.removeAttribute('aria-invalid');
    });
    if (err) err.textContent = msg || '';
  }
  function clearErrors() {
    $$('.field-error', form).forEach((e) => { e.textContent = ''; });
    $$('[aria-invalid]', form).forEach((f) => f.removeAttribute('aria-invalid'));
  }
  const normPhone = (v) => {
    let d = String(v).replace(/\D/g, '');
    if (d.length === 14 && d.startsWith('0091')) d = d.slice(4);
    if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
    if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
    return d;
  };

  /* ----- Date & slots ----- */
  function slotState(iso) {
    const d = parseISO(iso);
    const isSunday = d.getDay() === 0;
    const now = istNow();
    const isToday = now.iso === iso;
    const earliest = now.minutes + CLINIC.bufferMinutes;
    const ok = (t, period) => {
      if (isSunday && period === 'evening' && !CLINIC.sundayEvening) return false;
      if (isToday && toMinutes(t) < earliest) return false;
      return true;
    };
    return {
      isSunday,
      isToday,
      morning: CLINIC.slots.morning.map((t) => ({ t, ok: ok(t, 'morning') })),
      evening: CLINIC.slots.evening.map((t) => ({ t, ok: ok(t, 'evening') })),
    };
  }

  function firstAvailableDate() {
    const today = istNow().iso;
    for (let i = 0; i < 14; i += 1) {
      const iso = addDaysISO(today, i);
      const s = slotState(iso);
      if ([...s.morning, ...s.evening].some((x) => x.ok)) return iso;
    }
    return today;
  }

  function renderSlots() {
    const iso = dateInput.value;
    const previous = getVal('slot');
    const valid = iso && iso >= dateInput.min && iso <= dateInput.max;
    const state = valid ? slotState(iso) : null;

    ['morning', 'evening'].forEach((period) => {
      const wrap = $(`[data-slots="${period}"]`, form);
      wrap.textContent = '';   // (not replaceChildren: that breaks booking on older iPhones/Android)
      if (!state) {
        const p = document.createElement('p');
        p.className = 'slots-empty';
        p.textContent = 'Choose a date to see available times.';
        wrap.append(p);
        return;
      }
      let any = false;
      state[period].forEach(({ t, ok }) => {
        const label = document.createElement('label');
        label.className = 'slot';
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = 'slot';
        input.value = t;
        input.disabled = !ok;
        input.setAttribute('aria-describedby', 'err-slot');
        if (ok && t === previous) input.checked = true;
        const span = document.createElement('span');
        span.textContent = fmtTime(t);
        label.append(input, span);
        wrap.append(label);
        any = any || ok;
      });
      if (!any) {
        const p = document.createElement('p');
        p.className = 'slots-empty';
        const noneAtAll = !state.morning.some((x) => x.ok) && !state.evening.some((x) => x.ok);
        if (period === 'evening' && state.isSunday && !CLINIC.sundayEvening) p.textContent = 'Closed on Sunday evenings.';
        else p.textContent = `No ${period} slots left today.${noneAtAll ? ' Please pick another date.' : ''}`;
        wrap.append(p);
      }
    });
  }

  // Also re-run when the booking opens, on step 3, on submit and when the tab comes back into view,
  // so a page left open overnight never offers yesterday's slots.
  function initDate() {
    const today = istNow().iso;
    dateInput.min = today;
    dateInput.max = addDaysISO(today, CLINIC.maxDaysAhead);
    if (!dateInput.value || dateInput.value < dateInput.min) dateInput.value = firstAvailableDate();
    renderSlots();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) initDate(); });
  dateInput.addEventListener('change', () => { setError('date', ''); renderSlots(); });

  /* ----- Visit type → home address field ----- */
  function updateVisitDependent() {
    const isHome = getVal('visitType') === 'home';
    $$('[data-home-only]', form).forEach((el) => { el.hidden = !isHome; });
  }
  form.addEventListener('change', (e) => {
    if (e.target.name === 'visitType') updateVisitDependent();
    if (e.target.name === 'service' && e.target.value) setError('concern', '');
    if (e.target.name) setError(e.target.name, '');
  });

  /* ----- Validation ----- */
  function validateStep(n) {
    const bad = [];
    const check = (name, msg) => { setError(name, msg); if (msg) bad.push(name); };

    if (n === 1) {
      check('visitType', getVal('visitType') ? '' : 'Please choose clinic, home or online.');
    }
    if (n === 2) {
      check('concern', getVal('concern') || getVal('service') ? '' : 'Please choose what\'s bothering you, or pick "Not sure".');
    }
    if (n === 3) {
      const d = dateInput.value;
      let msg = '';
      if (!d) msg = 'Please choose a date.';
      else if (d < dateInput.min || d > dateInput.max) msg = `Please choose a date within the next ${CLINIC.maxDaysAhead} days.`;
      check('date', msg);
      check('slot', !msg && !getVal('slot') ? 'Please pick a time slot.' : '');
    }
    if (n === 4) {
      check('name', getVal('name').length >= 2 ? '' : "Please enter the patient's name.");
      const ageRaw = getVal('age');
      const age = Number(ageRaw);
      check('age', ageRaw !== '' && Number.isInteger(age) && age >= 0 && age <= 110 ? '' : 'Enter a valid age.');
      check('phone', /^[6-9]\d{9}$/.test(normPhone(getVal('phone'))) ? '' : 'Enter a valid 10-digit Indian mobile number.');
      if (getVal('visitType') === 'home') {
        check('address', getVal('address').length >= 8 ? '' : 'Please enter the home address for the visit.');
      } else {
        setError('address', '');
      }
      check('consent', getVal('consent') ? '' : 'Please agree so the clinic can contact you.');
    }

    if (bad.length) {
      const first = $$(`[name="${bad[0]}"]`, form).find((el) => !el.disabled);
      if (first) first.focus();
    }
    return bad.length === 0;
  }

  /* ----- Step navigation ----- */
  function showStep(n, moveFocus = true) {
    current = Math.min(Math.max(n, 1), TOTAL);
    steps.forEach((s) => { s.hidden = Number(s.dataset.step) !== current; });
    indicators.forEach((li) => {
      const i = Number(li.dataset.ind);
      li.classList.toggle('done', i < current);
      if (i === current) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
    form.style.setProperty('--progress', `${(current / TOTAL) * 100}%`);
    btnPrev.hidden = current === 1;
    btnNext.hidden = current === TOTAL;
    btnSubmit.hidden = current !== TOTAL;
    if (current === 3) initDate();

    if (moveFocus) {
      const title = $('.step-title', steps[current - 1]);
      title.setAttribute('tabindex', '-1');
      title.focus({ preventScroll: true });
      scrollBookingTop();
    }
  }

  function scrollBookingTop() {
    const body = booking.closest('.dialog-body');
    if (body) { body.scrollTop = 0; return; }
    const rect = booking.getBoundingClientRect();
    const headerH = header.offsetHeight;
    if (rect.top < headerH || rect.top > window.innerHeight * 0.5) {
      window.scrollTo({ top: window.scrollY + rect.top - headerH - 12, behavior: scrollBehavior });
    }
  }

  btnNext.addEventListener('click', () => { if (validateStep(current)) showStep(current + 1); });
  btnPrev.addEventListener('click', () => showStep(current - 1));

  /* ----- Submit → summary ----- */
  const makeRef = () => {
    const ist = istNow().iso; // yyyy-mm-dd in India time
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const rnd = new Uint8Array(4);
    window.crypto.getRandomValues(rnd);
    const code = Array.from(rnd, (b) => chars[b % chars.length]).join('');
    return `DRP-${ist.slice(2, 4)}${ist.slice(5, 7)}${ist.slice(8, 10)}-${code}`;
  };

  function collect() {
    const visit = getVal('visitType');
    return {
      ref: editingRef || makeRef(),
      edited: !!editingRef,
      visitType: visit,
      visitLabel: VISIT_LABELS[visit],
      concern: getVal('concern'),
      service: getVal('service'),
      date: dateInput.value,
      slot: getVal('slot'),
      name: getVal('name'),
      age: getVal('age'),
      phone: normPhone(getVal('phone')),
      address: visit === 'home' ? getVal('address') : '',
      notes: getVal('notes'),
      consent: getVal('consent') === 'yes',   // the patient ticked "the clinic may keep these details…"
      website: getVal('website'), // hidden spam trap – real people leave it empty
    };
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (current < TOTAL) { if (validateStep(current)) showStep(current + 1); return; }
    if (!validateStep(current)) return;
    // The page may have been open for hours: make sure the chosen date and time are still bookable.
    initDate();
    if (!validateStep(3)) { showStep(3); validateStep(3); return; }
    const data = collect();
    renderSummary(data);
    saveToSheet(data);
  });

  function renderSummary(b) {
    lastBooking = b;
    const set = (key, value) => { const el = $(`[data-sum="${key}"]`, summary); if (el) el.textContent = value; };
    const row = (key, show) => { $(`[data-sum-row="${key}"]`, summary).hidden = !show; };
    set('ref', b.ref);
    set('visit', b.visitLabel);
    set('concern', b.concern);
    set('service', b.service);
    set('date', fmtDate(b.date));
    set('time', `${fmtTime(b.slot)} (${partOfDay(b.slot)})`);
    set('patient', `${b.name}, ${b.age} yrs`);
    set('phone', `+91 ${b.phone.slice(0, 5)} ${b.phone.slice(5)}`);
    set('address', b.address);
    set('notes', b.notes);
    set('status', '');
    setSummaryText('notSent');
    row('concern', !!b.concern);
    row('service', !!b.service);
    row('address', !!b.address);
    row('notes', !!b.notes);
    $('[data-sum-wa]', summary).href = waLink(waMessage(b));
    $('[data-sum-gcal]', summary).href = gcalLink(b);

    form.hidden = true;
    summary.hidden = false;
    summary.focus({ preventScroll: true });
    scrollBookingTop();
  }

  /* ----- Summary wording: "Request received" only once the Sheet has saved it ----- */
  const SUMMARY_TEXT = {
    notSent: {
      title: 'Almost done: send it on WhatsApp',
      lead: '<strong>Not sent yet.</strong> Tap <strong>Send booking on WhatsApp</strong>, then press <strong>Send</strong> in WhatsApp. The clinic receives your request only after that, and will reply to confirm your slot.',
    },
    saved: {
      title: 'Request received',
      lead: '<strong>The clinic has your request</strong> and will contact you to confirm your slot. For the fastest reply, also tap <strong>Send booking on WhatsApp</strong> and press <strong>Send</strong>.',
    },
  };
  let saveState = 'off'; // off | pending | saved | failed
  function setSummaryText(key) {
    $('[data-sum-title]', summary).textContent = SUMMARY_TEXT[key].title;
    $('[data-sum-lead]', summary).innerHTML = SUMMARY_TEXT[key].lead;   // static text only
    summary.dataset.saved = key === 'saved' ? 'true' : 'false';
  }

  async function saveToSheet(b) {
    const status = $('[data-sum="status"]', summary);
    if (!CLINIC.sheetEndpoint || window.location.protocol === 'file:') { saveState = 'off'; return; }
    saveState = 'pending';
    status.dataset.state = 'pending';
    status.textContent = 'Saving your request for the clinic…';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const res = await fetch(CLINIC.sheetEndpoint, {
        method: 'POST',
        // text/plain keeps this a "simple" request (no CORS preflight), which Apps Script needs
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(b),
        signal: ctrl.signal,
      });
      const json = await res.json().catch(() => ({}));
      if (lastBooking !== b) return;            // the patient has moved on to another booking
      if (!res.ok || !json.ok) throw new Error(json.error || `HTTP ${res.status}`);
      saveState = 'saved';
      setSummaryText('saved');
      status.textContent = '';
      delete status.dataset.state;
    } catch (err) {
      if (lastBooking !== b) return;
      saveState = 'failed';
      setSummaryText('notSent');
      status.dataset.state = 'warn';
      status.textContent = `We couldn't save your request online. Please tap Send booking on WhatsApp and press Send, or call ${CLINIC.phoneDisplay}.`;
    } finally {
      clearTimeout(timer);
    }
  }

  /* ----- WhatsApp & calendar ----- */
  // The message the patient sends on WhatsApp: plain and professional, with *bold* section headings only.
  function waMessage(b) {
    const period = partOfDay(b.slot);
    const lines = [
      `Hello ${CLINIC.name},`,
      '',
      'I would like to request an appointment. My details are below.',
      '',
      `*Booking reference:* ${b.ref}`,
      '',
      '*Appointment details*',
      `Visit: ${b.visitLabel}`,
    ];
    if (b.concern) lines.push(`Problem: ${b.concern}`);
    if (b.service) lines.push(`Treatment: ${b.service}`);
    lines.push(
      `Date: ${fmtDate(b.date)}`,
      `Time: ${fmtTime(b.slot)} (${period})`,
      '',
      '*Patient details*',
      `Name: ${b.name}`,
      `Age: ${b.age} years`,
      `Phone: +91 ${b.phone.slice(0, 5)} ${b.phone.slice(5)}`,
    );
    if (b.address) lines.push(`Home address: ${b.address}`);
    const notes = b.notes.split('\n').map((l) => l.trim()).filter(Boolean);
    if (notes.length) lines.push('', '*About the problem*', ...notes);
    lines.push('', 'Kindly confirm the appointment. Thank you.');
    return lines.join('\n');
  }
  const waLink = (text) => `https://wa.me/${CLINIC.whatsapp}?text=${encodeURIComponent(text)}`;

  function eventTimes(b) {
    const [y, m, d] = b.date.split('-').map(Number);
    const [hh, mm] = b.slot.split(':').map(Number);
    const startMs = Date.UTC(y, m - 1, d, hh, mm) - 330 * 60000; // IST is UTC+5:30
    const endMs = startMs + CLINIC.sessionMinutes * 60000;
    const f = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    return { start: f(startMs), end: f(endMs) };
  }
  function eventLocation(b) {
    if (b.visitType === 'home') return `Home visit: ${b.address}`;
    if (b.visitType === 'online') return 'Online video consultation (link shared on WhatsApp)';
    return `${CLINIC.name}, ${CLINIC.address}`;
  }
  function eventDetails(b) {
    return [
      `Booking ref: ${b.ref}`,
      b.concern ? `Problem: ${b.concern}` : '',
      b.service ? `Treatment: ${b.service}` : '',
      'Status: TENTATIVE, not confirmed yet. It is confirmed only when the clinic replies on WhatsApp or phone.',
      `Clinic phone: ${CLINIC.phoneDisplay}`,
    ].filter(Boolean).join('\n');
  }
  function gcalLink(b) {
    const { start, end } = eventTimes(b);
    const params = new URLSearchParams({
      action: 'TEMPLATE',
      text: `Tentative: Physiotherapy – ${CLINIC.name}`,
      dates: `${start}/${end}`,
      details: eventDetails(b),
      location: eventLocation(b),
      ctz: 'Asia/Kolkata',
    });
    return `https://calendar.google.com/calendar/render?${params}`;
  }

  const icsEscape = (s) => String(s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
  function icsFold(line) {
    // RFC 5545: lines longer than 75 octets are folded with CRLF + space.
    const enc = new TextEncoder();
    let out = '';
    let chunk = '';
    let bytes = 0;
    for (const ch of line) {
      const len = enc.encode(ch).length;
      if (bytes + len > 75) { out += `${chunk}\r\n `; chunk = ''; bytes = 1; }
      chunk += ch;
      bytes += len;
    }
    return out + chunk;
  }
  function downloadICS(b) {
    const { start, end } = eventTimes(b);
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const host = window.location.hostname || 'fitmovesphysio.in';
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      "PRODID:-//Fit Moves Physio//Online Booking//EN",
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:${b.ref}@${host}`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${start}`,
      `DTEND:${end}`,
      `SUMMARY:${icsEscape(`Tentative: Physiotherapy appointment – ${CLINIC.name}`)}`,
      `DESCRIPTION:${icsEscape(eventDetails(b))}`,
      `LOCATION:${icsEscape(eventLocation(b))}`,
      'STATUS:TENTATIVE',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'DESCRIPTION:Physiotherapy appointment in 1 hour',
      'TRIGGER:-PT1H',
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR',
    ];
    const ics = lines.map(icsFold).join('\r\n');
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `physio-appointment-${b.date}.ics`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  $('[data-sum-ics]', summary).addEventListener('click', () => { if (lastBooking) downloadICS(lastBooking); });
  // Remind the patient to actually press Send in WhatsApp (the only channel if the Sheet save failed or is off).
  $('[data-sum-wa]', summary).addEventListener('click', () => {
    const status = $('[data-sum="status"]', summary);
    status.dataset.state = 'info';
    status.textContent = saveState === 'saved'
      ? 'WhatsApp should open with your details filled in. Press Send there for the fastest reply.'
      : `WhatsApp should open with your details filled in. Press Send there: the clinic receives your request only then. If WhatsApp didn't open, please call ${CLINIC.phoneDisplay}.`;
  });
  $('[data-sum-edit]', summary).addEventListener('click', () => {
    editingRef = lastBooking ? lastBooking.ref : null;
    summary.hidden = true;
    form.hidden = false;
    showStep(TOTAL);
  });
  $('[data-sum-new]', summary).addEventListener('click', () => { resetBooking(); showStep(1); });

  function resetBooking() {
    form.reset();
    clearErrors();
    lastBooking = null;
    editingRef = null;
    saveState = 'off';
    summary.hidden = true;
    form.hidden = false;
    initDate();
    updateVisitDependent();
  }

  /* ----- Modal: one form, moved between the page and the dialog ----- */
  const dialog = $('#booking-dialog');
  const dialogBody = $('#booking-dialog-body');
  const bookingHome = $('#booking-home');
  const placeholder = $('.booking-placeholder');
  const canModal = !!dialog && typeof dialog.showModal === 'function';
  let lastTrigger = null;

  function applyPreselect({ visit, service, concern }) {
    if (!(visit || service || concern)) return; // keep whatever the patient already filled in
    if (!summary.hidden) resetBooking();
    clearErrors();
    if (visit) setRadio('visitType', visit);
    // A new "Book" choice for a problem or treatment replaces the earlier one, so one request
    // never mixes, say, "Knee pain" with "Frozen Shoulder".
    if (service || concern) {
      $$('input[name="concern"]', form).forEach((r) => { r.checked = r.value === concern; });
      serviceSelect.value = service || '';
    }
    // Drop a treatment that only exists for another visit type (e.g. Tele-Rehab after "Book Home Visit").
    const card = $$('.service-card').find((c) => c.dataset.service === serviceSelect.value);
    if (card && card.dataset.visit && getVal('visitType') && card.dataset.visit !== getVal('visitType')) serviceSelect.value = '';
    updateVisitDependent();
    let step = 1;
    if (getVal('visitType')) step = 2;
    if (step === 2 && (getVal('concern') || getVal('service'))) step = 3;
    showStep(step, false);
  }

  function bookingSectionInView() {
    const r = bookingHome.getBoundingClientRect();
    return r.top < window.innerHeight * 0.6 && r.bottom > window.innerHeight * 0.4;
  }

  function focusCurrentStep() {
    const target = summary.hidden ? $('.step-title', steps[current - 1]) : summary;
    target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  }

  function openBooking(opts = {}) {
    initDate();   // the page may have been open since yesterday
    applyPreselect(opts);
    if (dialog && dialog.open) { focusCurrentStep(); return; }
    if (!canModal || bookingSectionInView()) {
      bookingHome.scrollIntoView({ behavior: scrollBehavior, block: 'start' });
      setTimeout(focusCurrentStep, reduceMotion ? 0 : 450);
      return;
    }
    dialogBody.append(booking);
    placeholder.hidden = false;
    document.documentElement.classList.add('modal-open');
    dialog.showModal();
    // Phone "Back" button / swipe-back closes the booking sheet instead of leaving the site.
    history.pushState({ bookingSheet: true }, '');
    dialogBody.scrollTop = 0;
    focusCurrentStep();
  }

  if (dialog && canModal) {
    dialog.addEventListener('close', () => {
      bookingHome.prepend(booking);
      placeholder.hidden = true;
      document.documentElement.classList.remove('modal-open');
      if (history.state && history.state.bookingSheet) history.back();   // drop the entry added on open
      if (lastTrigger && document.contains(lastTrigger)) lastTrigger.focus({ preventScroll: true });
    });
    window.addEventListener('popstate', () => { if (dialog.open) dialog.close(); });
    // Close on a backdrop tap, but not when a drag that started inside the form ends on the backdrop.
    let downOnBackdrop = false;
    dialog.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === dialog; });
    dialog.addEventListener('click', (e) => { if (e.target === dialog && downOnBackdrop) dialog.close(); downOnBackdrop = false; });
    $$('[data-close]', dialog).forEach((btn) => btn.addEventListener('click', () => dialog.close()));
  }

  // Every "Book" button / link on the page
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-book]');
    if (!trigger) return;
    e.preventDefault();
    setNav(false);
    lastTrigger = trigger;
    const card = trigger.closest('.service-card');
    openBooking({
      visit: trigger.dataset.visit || (card && card.dataset.visit),
      service: trigger.dataset.service || (card && card.dataset.service),
      concern: trigger.dataset.concern,
    });
  });

  /* ----- Init ----- */
  initDate();
  updateVisitDependent();
  showStep(1, false);
})();
