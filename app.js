const $ = (selector) => document.querySelector(selector);
const content = $('.content');
const intro = $('#intro');
const formPanel = $('#form-panel');
const resultView = $('#result-view');
const lookupForm = $('#lookup-form');
const otpForm = $('#otp-form');
const message = $('#message');
const stepLabel = $('#step-label');
const formTitle = $('#form-title');
const lookupButton = $('#lookup-button');
const verifyButton = $('#verify-button');
const resendButton = $('#resend-button');
const backButton = $('#back-button');
const seasonPicker = $('#season-picker');
const seasonInput = $('#season');
const seasonTrigger = $('#season-trigger');
const seasonValue = $('#season-value');
const seasonMenu = $('#season-options');
const seasonOptions = [...seasonMenu.querySelectorAll('[role="option"]')];
const fields = { prn: $('#prn'), season: seasonTrigger, seatno: $('#seatno'), otp: $('#otp') };
let details = null;
let pdfUrl = null;
let busy = false;

function updateThemeLabel() {
  $('#theme-label').textContent = document.documentElement.dataset.theme === 'dark' ? 'Light mode' : 'Dark mode';
}

updateThemeLabel();
$('#theme-toggle').addEventListener('click', () => {
  const nextTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = nextTheme;
  $('meta[name="theme-color"]').content = nextTheme === 'dark' ? '#111111' : '#f9f9f8';
  try { localStorage.setItem('siu-theme', nextTheme); } catch { /* Storage may be unavailable. */ }
  updateThemeLabel();
});

function showMessage(text, kind = 'info') {
  message.textContent = text;
  message.className = `message ${kind}`;
  message.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  message.hidden = !text;
}

function setFieldError(name, text) {
  const error = $(`#${name}-error`);
  error.textContent = text;
  error.hidden = !text;
  if (text) fields[name].setAttribute('aria-invalid', 'true');
  else fields[name].removeAttribute('aria-invalid');
}

function clearErrors() {
  for (const name of Object.keys(fields)) setFieldError(name, '');
}

for (const name of ['prn', 'seatno', 'otp']) {
  fields[name].addEventListener('input', () => {
    setFieldError(name, '');
    showMessage('');
  });
}

function validateLookup() {
  const values = {
    prn: fields.prn.value.trim(),
    season: seasonInput.value,
    seatno: fields.seatno.value.trim(),
  };
  setFieldError('prn', values.prn ? '' : 'Enter your PRN.');
  setFieldError('season', values.season ? '' : 'Select an exam season.');
  setFieldError('seatno', values.seatno ? '' : 'Enter your seat number.');
  const firstInvalid = ['prn', 'season', 'seatno'].find((name) => fields[name].hasAttribute('aria-invalid'));
  if (firstInvalid) {
    fields[firstInvalid].focus();
    return null;
  }
  return values;
}

function openSeasonMenu(last = false) {
  const position = seasonTrigger.getBoundingClientRect();
  const menuHeight = Math.min(232, seasonOptions.length * 39 + 8);
  seasonMenu.classList.toggle('opens-up', window.innerHeight - position.bottom < menuHeight + 4 && position.top > menuHeight + 4);
  seasonMenu.hidden = false;
  seasonTrigger.setAttribute('aria-expanded', 'true');
  const selected = seasonOptions.findIndex((option) => option.dataset.value === seasonInput.value);
  seasonOptions[selected >= 0 ? selected : (last ? seasonOptions.length - 1 : 0)].focus();
}

function closeSeasonMenu(restoreFocus = false) {
  seasonMenu.hidden = true;
  seasonTrigger.setAttribute('aria-expanded', 'false');
  if (restoreFocus) seasonTrigger.focus();
}

function chooseSeason(option) {
  seasonInput.value = option.dataset.value;
  seasonValue.textContent = option.dataset.value;
  seasonTrigger.classList.remove('is-placeholder');
  for (const item of seasonOptions) item.setAttribute('aria-selected', String(item === option));
  setFieldError('season', '');
  showMessage('');
  closeSeasonMenu(true);
}

seasonTrigger.addEventListener('click', () => {
  if (seasonMenu.hidden) openSeasonMenu();
  else closeSeasonMenu(true);
});
seasonTrigger.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    openSeasonMenu(event.key === 'ArrowUp');
  }
});
for (const [index, option] of seasonOptions.entries()) {
  option.addEventListener('click', () => chooseSeason(option));
  option.addEventListener('keydown', (event) => {
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? seasonOptions.length - 1
        : (index + (event.key === 'ArrowDown' ? 1 : -1) + seasonOptions.length) % seasonOptions.length;
      seasonOptions[next].focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeSeasonMenu(true);
    } else if (event.key === 'Tab') {
      setTimeout(() => closeSeasonMenu(), 0);
    }
  });
}
document.addEventListener('pointerdown', (event) => {
  if (!seasonPicker.contains(event.target)) closeSeasonMenu();
});

function setBusy(button, active, label = '') {
  busy = active;
  formPanel.setAttribute('aria-busy', String(active));
  for (const control of [fields.prn, fields.seatno, fields.otp, seasonTrigger, lookupButton, verifyButton, resendButton, backButton]) {
    control.disabled = active;
  }
  if (button) {
    button.classList.toggle('is-loading', active);
    button.querySelector('span').textContent = active ? label : button.dataset.label;
  }
}

for (const button of [lookupButton, verifyButton]) {
  button.dataset.label = button.querySelector('span').textContent;
}

async function post(path, body) {
  let response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
  } catch {
    throw new Error('Couldn’t connect. Please try again.');
  }
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    const failure = new Error(error.error || 'The request failed. Please try again.');
    failure.status = response.status;
    throw failure;
  }
  return response;
}

function showOtpStep() {
  lookupForm.hidden = true;
  otpForm.hidden = false;
  stepLabel.textContent = '02 / 02';
  formTitle.textContent = 'Enter your OTP';
  fields.otp.focus();
}

function releasePdf() {
  $('#pdf-frame').removeAttribute('src');
  $('#open-link').removeAttribute('href');
  $('#download-link').removeAttribute('href');
  if (pdfUrl) URL.revokeObjectURL(pdfUrl);
  pdfUrl = null;
}

function showResult(blob) {
  releasePdf();
  pdfUrl = URL.createObjectURL(blob);
  const filename = `result-${details.seatno.replace(/[^a-zA-Z0-9_-]/g, '')}.pdf`;
  $('#pdf-frame').src = pdfUrl;
  $('#open-link').href = pdfUrl;
  $('#download-link').href = pdfUrl;
  $('#download-link').download = filename;
  intro.hidden = true;
  formPanel.hidden = true;
  resultView.hidden = false;
  content.classList.add('result-mode');
  $('#result-title').focus();
}

lookupForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy) return;
  showMessage('');
  const values = validateLookup();
  if (!values) return;
  details = values;
  setBusy(lookupButton, true, 'Sending OTP…');
  try {
    await post('/api/lookup', details);
    setBusy(lookupButton, false);
    showOtpStep();
  } catch (error) {
    showMessage(error.message, 'error');
  } finally {
    setBusy(lookupButton, false);
  }
});

otpForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy) return;
  showMessage('');
  const otp = fields.otp.value.trim();
  if (!/^\d{6}$/.test(otp)) {
    setFieldError('otp', 'Enter the six-digit OTP.');
    fields.otp.focus();
    return;
  }
  setFieldError('otp', '');
  setBusy(verifyButton, true, 'Checking OTP…');
  try {
    const response = await post('/api/verify', { ...details, otp });
    const blob = await response.blob();
    showResult(blob);
  } catch (error) {
    setBusy(verifyButton, false);
    if (error.status === 400) {
      setFieldError('otp', error.message);
      fields.otp.focus();
    } else {
      showMessage(error.message, 'error');
    }
  } finally {
    setBusy(verifyButton, false);
  }
});

resendButton.addEventListener('click', async () => {
  if (busy) return;
  setBusy(null, true);
  resendButton.textContent = 'Sending OTP…';
  showMessage('');
  try {
    await post('/api/lookup', details);
  } catch (error) {
    showMessage(error.message, 'error');
  } finally {
    resendButton.textContent = 'Resend OTP';
    setBusy(null, false);
  }
});

backButton.addEventListener('click', () => {
  if (busy) return;
  otpForm.reset();
  setFieldError('otp', '');
  otpForm.hidden = true;
  lookupForm.hidden = false;
  stepLabel.textContent = '01 / 02';
  formTitle.textContent = 'Your details';
  showMessage('');
  fields.prn.focus();
});

$('#new-result-button').addEventListener('click', () => {
  releasePdf();
  details = null;
  clearErrors();
  lookupForm.reset();
  otpForm.reset();
  seasonInput.value = '';
  seasonValue.textContent = 'Select exam season';
  seasonTrigger.classList.add('is-placeholder');
  for (const option of seasonOptions) option.setAttribute('aria-selected', 'false');
  closeSeasonMenu();
  resultView.hidden = true;
  intro.hidden = false;
  formPanel.hidden = false;
  content.classList.remove('result-mode');
  otpForm.hidden = true;
  lookupForm.hidden = false;
  stepLabel.textContent = '01 / 02';
  formTitle.textContent = 'Your details';
  showMessage('');
  fields.prn.focus();
});

window.addEventListener('pagehide', releasePdf);
