const STORAGE_KEY = 'leo-bots-tech-hnd-report-v1';
const THEME_STORAGE_KEY = 'leo-bots-tech-hnd-theme-v1';
const fields = Array.from(document.querySelectorAll('[data-field]'));
const linksContainer = document.getElementById('project-links');
const saveStatus = document.getElementById('save-status');
const themeToggles = Array.from(document.querySelectorAll('.theme-toggle'));
const navToggle = document.getElementById('nav-toggle');
const wizardSteps = Array.from(document.querySelectorAll('.wizard-step'));
const wizardProgressLabel = document.getElementById('wizard-progress-label');
const wizardProgressValue = document.getElementById('wizard-progress-value');
const wizardProgressBar = document.getElementById('wizard-progressbar');
const wizardProgressFill = document.getElementById('wizard-progress-fill');
const evidenceInput = document.getElementById('evidence-upload');
const evidenceGallery = document.getElementById('evidence-gallery');
const evidenceStatus = document.getElementById('evidence-status');
const wordDialog = document.getElementById('word-dialog');
const paymentInstructions = document.getElementById('payment-instructions');
const paymentRequestForm = document.getElementById('payment-request-form');
const paymentStatus = document.getElementById('payment-status');
const paymentOrderActions = document.getElementById('payment-order-actions');
const checkPaymentButton = document.getElementById('check-payment');
const downloadWordButton = document.getElementById('download-word');
const newPaymentReferenceButton = document.getElementById('new-payment-reference');
const WORD_ORDER_STORAGE_KEY = 'leo-bots-tech-hnd-word-order-v1';
const EVIDENCE_DB_NAME = 'leo-bots-tech-hnd-evidence-v1';
const EVIDENCE_STORE_NAME = 'screenshots';
const ALLOWED_EVIDENCE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
let evidenceDatabasePromise;
let evidenceRecords = [];
let evidenceObjectUrls = [];
let reportObjectUrls = [];
let saveTimer;
let wordOrderToken = '';
let currentWizardStep = 0;
let reportDraftId = null;

try {
  wordOrderToken = sessionStorage.getItem(WORD_ORDER_STORAGE_KEY) || '';
} catch (error) {
  console.error('Unable to restore the pending Word payment request:', error);
}

function applyTheme(theme) {
  const isDark = theme === 'dark';
  document.body.dataset.theme = isDark ? 'dark' : 'light';
  themeToggles.forEach((toggle) => {
    toggle.setAttribute('aria-pressed', String(isDark));
    toggle.setAttribute('aria-label', `Switch to ${isDark ? 'light' : 'dark'} mode`);
    toggle.querySelector('.theme-icon').textContent = isDark ? '☀' : '☾';
    toggle.querySelector('.theme-label').textContent = `${isDark ? 'Light' : 'Dark'} mode`;
  });
  document.querySelector('meta[name="theme-color"]').content = isDark ? '#11171d' : '#f7f8f6';
}

function restoreTheme() {
  try {
    applyTheme(localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light');
  } catch (error) {
    applyTheme('light');
    console.error('Unable to restore display theme:', error);
  }
}

function toggleTheme() {
  const theme = document.body.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(theme);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch (error) {
    console.error('Unable to save display theme:', error);
  }
}

function openEvidenceDatabase() {
  if (!evidenceDatabasePromise) {
    evidenceDatabasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(EVIDENCE_DB_NAME, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(EVIDENCE_STORE_NAME)) {
          request.result.createObjectStore(EVIDENCE_STORE_NAME, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Could not open screenshot storage.'));
      request.onblocked = () => reject(new Error('Screenshot storage is blocked by another browser tab.'));
    });
  }
  return evidenceDatabasePromise;
}

async function getSavedEvidence() {
  const database = await openEvidenceDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(EVIDENCE_STORE_NAME, 'readonly')
      .objectStore(EVIDENCE_STORE_NAME).getAll();
    request.onsuccess = () => resolve(request.result.sort((a, b) => a.createdAt - b.createdAt));
    request.onerror = () => reject(request.error || new Error('Could not load saved screenshots.'));
  });
}

async function saveEvidence(file) {
  const database = await openEvidenceDatabase();
  const record = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    name: file.name,
    type: file.type,
    blob: file,
    createdAt: Date.now()
  };
  await new Promise((resolve, reject) => {
    const transaction = database.transaction(EVIDENCE_STORE_NAME, 'readwrite');
    transaction.objectStore(EVIDENCE_STORE_NAME).add(record);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error('Could not save this screenshot.'));
    transaction.onabort = () => reject(transaction.error || new Error('Screenshot saving was cancelled.'));
  });
  return record;
}

async function deleteEvidence(id) {
  const database = await openEvidenceDatabase();
  await new Promise((resolve, reject) => {
    const transaction = database.transaction(EVIDENCE_STORE_NAME, 'readwrite');
    transaction.objectStore(EVIDENCE_STORE_NAME).delete(id);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error('Could not remove this screenshot.'));
    transaction.onabort = () => reject(transaction.error || new Error('Screenshot removal was cancelled.'));
  });
}

async function clearSavedEvidence() {
  const database = await openEvidenceDatabase();
  await new Promise((resolve, reject) => {
    const transaction = database.transaction(EVIDENCE_STORE_NAME, 'readwrite');
    transaction.objectStore(EVIDENCE_STORE_NAME).clear();
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error('Could not clear saved screenshots.'));
    transaction.onabort = () => reject(transaction.error || new Error('Screenshot clearing was cancelled.'));
  });
}

function renderEvidence() {
  evidenceObjectUrls.forEach((url) => URL.revokeObjectURL(url));
  evidenceObjectUrls = [];
  evidenceGallery.replaceChildren();

  for (const record of evidenceRecords) {
    const item = document.createElement('article');
    item.className = 'evidence-item';
    const image = document.createElement('img');
    image.src = URL.createObjectURL(record.blob);
    evidenceObjectUrls.push(image.src);
    image.alt = `Screenshot evidence: ${record.name}`;
    image.loading = 'lazy';
    const footer = document.createElement('div');
    footer.className = 'evidence-item-footer';
    const name = document.createElement('span');
    name.className = 'evidence-item-name';
    name.textContent = record.name;
    name.title = record.name;
    const remove = document.createElement('button');
    remove.className = 'remove-evidence';
    remove.type = 'button';
    remove.dataset.removeEvidence = record.id;
    remove.setAttribute('aria-label', `Remove screenshot ${record.name}`);
    remove.textContent = 'Remove';
    footer.append(name, remove);
    item.append(image, footer);
    evidenceGallery.append(item);
  }
}

async function restoreEvidence() {
  try {
    evidenceRecords = await getSavedEvidence();
    renderEvidence();
    if (evidenceRecords.length) {
      evidenceStatus.textContent = `${evidenceRecords.length} screenshot${evidenceRecords.length === 1 ? '' : 's'} saved on this device for report exports.`;
      updatePageCount();
    }
  } catch (error) {
    evidenceStatus.textContent = 'Could not load saved screenshots. Check browser storage before printing.';
    console.error('Unable to restore screenshot evidence:', error);
  }
}

async function uploadEvidence(files) {
  const selected = Array.from(files);
  const supported = selected.filter((file) => ALLOWED_EVIDENCE_TYPES.includes(file.type));
  const rejectedCount = selected.length - supported.length;
  const failures = [];
  let savedCount = 0;

  if (!selected.length) return;
  if (rejectedCount) failures.push(`${rejectedCount} file${rejectedCount === 1 ? '' : 's'} skipped: choose PNG, JPG, WEBP or GIF screenshots.`);

  for (const file of supported) {
    try {
      evidenceRecords.push(await saveEvidence(file));
      savedCount += 1;
    } catch (error) {
      console.error(`Unable to save screenshot "${file.name}":`, error);
      failures.push(`Could not save ${file.name}: ${error.message}`);
    }
  }

  evidenceRecords.sort((a, b) => a.createdAt - b.createdAt);
  renderEvidence();
  if (savedCount) {
    evidenceStatus.textContent = `${savedCount} screenshot${savedCount === 1 ? '' : 's'} saved on this device for report exports.${failures.length ? ` ${failures.join(' ')}` : ''}`;
    updatePageCount();
  } else if (failures.length) {
    evidenceStatus.textContent = failures.join(' ');
  }
  evidenceInput.value = '';
}

function readForm() {
  const data = {};
  for (const field of fields) data[field.dataset.field] = field.value.trim();
  if (!data.institution) data.institution = 'RHIBMS';
  data.projectLinks = Array.from(linksContainer.querySelectorAll('.project-link-row')).map((row) => ({
    label: row.querySelector('.link-label').value.trim(),
    url: row.querySelector('.link-url').value.trim()
  })).filter((link) => link.label || link.url);
  return data;
}

function addProjectLink(link = {}) {
  const row = document.createElement('div');
  row.className = 'project-link-row';
  const label = document.createElement('input');
  label.className = 'link-input link-label';
  label.placeholder = 'Project name';
  label.setAttribute('aria-label', 'Project name');
  label.value = link.label || '';
  const url = document.createElement('input');
  url.className = 'link-input link-url';
  url.type = 'url';
  url.placeholder = 'https://…';
  url.setAttribute('aria-label', 'Project URL');
  url.value = link.url || '';
  const remove = document.createElement('button');
  remove.className = 'remove-link';
  remove.type = 'button';
  remove.setAttribute('aria-label', 'Remove project link');
  remove.textContent = '×';
  row.append(label, url, remove);
  linksContainer.append(row);
}

function saveDraft() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(readForm()));
    saveStatus.textContent = 'Saved on this device';
  } catch (error) {
    saveStatus.textContent = 'Could not save — browser storage is unavailable';
    console.error('Unable to save report draft:', error);
  }
  const account = window.LEOBOTS_ACCOUNT;
  if (!account || !account.user || !account.csrf) return;
  saveStatus.textContent = 'Saving personal draft…';
  fetch('reports-api.php', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      csrf: account.csrf,
      draftId: reportDraftId,
      title: readForm().studentName
        ? `${readForm().studentName} - HND Internship Report`
        : 'HND Internship Report',
      data: readForm()
    })
  }).then(async (response) => {
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not save the personal draft.');
    reportDraftId = result.draftId;
    saveStatus.textContent = 'Saved to personal account';
  }).catch((error) => {
    saveStatus.textContent = 'Could not save personal draft';
    console.error(error);
  });
}

function scheduleSave() {
  saveStatus.textContent = 'Saving…';
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveDraft, 250);
}

function restoreDraft() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) {
      addProjectLink();
      return;
    }
    const data = JSON.parse(saved);
    for (const field of fields) field.value = typeof data[field.dataset.field] === 'string' ? data[field.dataset.field] : '';
    const links = Array.isArray(data.projectLinks) ? data.projectLinks : [];
    if (links.length) links.forEach(addProjectLink);
    else addProjectLink();
  } catch (error) {
    addProjectLink();
    saveStatus.textContent = 'Could not load browser storage';
    console.error('Unable to restore report draft:', error);
  }
}

window.addEventListener('leobots-account-state', async (event) => {
  const account = event.detail;
  if (!account || !account.user) return;
  try {
    const response = await fetch('reports-api.php', {
      credentials: 'same-origin',
      cache: 'no-store'
    });
    if (!response.ok) return;
    const result = await response.json();
    const draft = Array.isArray(result.drafts) ? result.drafts[0] : null;
    if (!draft || !draft.data) return;
    reportDraftId = draft.id;
    for (const field of fields) {
      field.value = typeof draft.data[field.dataset.field] === 'string'
        ? draft.data[field.dataset.field]
        : '';
    }
    const links = Array.isArray(draft.data.projectLinks) ? draft.data.projectLinks : [];
    document.querySelectorAll('.project-link-row').forEach((row) => row.remove());
    if (links.length) links.forEach(addProjectLink);
    else addProjectLink();
    saveStatus.textContent = 'Personal draft restored';
  } catch (error) {
    console.error('Unable to restore personal report draft:', error);
  }
});

const pageSpecs = [
  { title: 'CERTIFICATION', field: '_certification', roman: 'I', front: true, certification: true },
  { title: 'DEDICATION', field: 'dedication', roman: 'II', front: true },
  { title: 'ACKNOWLEDGEMENTS', field: 'acknowledgements', roman: 'III', front: true },
  { title: 'EXECUTIVE SUMMARY', field: 'executiveSummary', roman: 'IV', front: true },
  { title: 'TABLE OF CONTENTS', field: '_contents', roman: 'V', front: true, contents: true },
  { title: 'LIST OF FIGURES', field: 'figuresList', emptyText: 'No figures are listed.', roman: 'VI', front: true, optional: true },
  { chapter: 'CHAPTER ONE', title: 'GENERAL INTRODUCTION', field: 'background', heading: '1.1 Background Information on Internship', number: 1 },
  { title: 'AIMS AND OBJECTIVES OF INTERNSHIP', field: 'objectives', heading: '1.2 Aims and Objectives of Internship', number: 2 },
  { title: 'IMPORTANCE OF INTERNSHIP', field: 'importance', heading: '1.3 Importance of Internship', number: 3 },
  { title: 'OPERATIONAL DEFINITION', field: 'definitions', heading: '1.4.1 Operational Definition', number: 4 },
  { title: 'LIST OF ABBREVIATIONS', field: 'abbreviations', heading: '1.4.2 List of Abbreviations', number: 5 },
  { chapter: 'CHAPTER TWO', title: 'PRESENTATION OF THE ORGANISATION', field: 'orgHistory', heading: '2.1 Historical Background of the Organisation', number: 6 },
  { title: 'AIMS AND OBJECTIVES OF THE ORGANISATION', field: 'orgObjectives', heading: '2.2 Aims and Objectives of the Organisation', number: 7 },
  { title: 'ORGANISATIONAL STRUCTURE', field: 'orgStructure', heading: '2.3 The Organisational Structure', number: 8 },
  { title: 'PRODUCTS AND SERVICES', field: 'products', heading: '2.4 Products and Services of the Organisation', number: 9 },
  { chapter: 'CHAPTER THREE', title: 'ACTIVITIES CARRIED OUT BY THE INTERN', field: 'activities', heading: '3.1 Activities Carried Out by the Intern', number: 10 },
  { title: 'ACTIVITIES AND RESPONSIBILITIES', field: 'keyTasks', heading: 'Key Tasks and Responsibilities', number: 11 },
  { title: 'FOCUS AREA', field: 'focusArea', heading: '3.2 Focus Area', number: 12 },
  { title: 'TOOLS AND METHODS', field: 'workMethods', heading: 'Work Methods and Tools', number: 13 },
  { title: 'THEORY AND PRACTICE', field: 'theoryPractice', heading: 'Theory and Practice', number: 14 },
  { title: 'SIMILARITIES', field: 'theorySimilarities', heading: 'Similarities Between Theory and Practice', number: 15 },
  { title: 'DIFFERENCES', field: 'theoryDifferences', heading: 'Differences Between Theory and Practice', number: 16 },
  { title: 'SKILLS AND LESSONS LEARNED', field: 'skillsLearned', heading: 'Skills, Tools and Lessons Learned', number: 17 },
  { title: 'PROJECT WORK', field: 'projectSummary', heading: 'Project Work and Practical Contributions', extraField: '_projectLinks', extraHeading: 'Related Project Links', number: 18 },
  { chapter: 'CHAPTER FOUR', title: 'EVALUATION OF THE INTERNSHIP', field: 'strengths', heading: '4.1 SWOT Analysis of the Organisation — 4.1.1 Strengths', number: 19 },
  { title: 'WEAKNESSES', field: 'weaknesses', heading: '4.1.2 Weaknesses of the Organisation', number: 20 },
  { title: 'OPPORTUNITIES', field: 'opportunities', heading: '4.1.3 Opportunities of the Organisation', number: 21 },
  { title: 'THREATS', field: 'threats', heading: '4.1.4 Threats to the Organisation', number: 22 },
  { title: 'EVALUATION OF INTERNSHIP', field: 'experiences', heading: '4.2 Evaluation of Internship', experienceEvaluation: true, number: 23 },
  { chapter: 'CHAPTER FIVE', title: 'RECOMMENDATIONS AND CONCLUSION', field: 'recommendations', heading: '5.1 Recommendations', number: 24 },
  { title: 'CONCLUSION', field: 'conclusion', heading: '5.2 Conclusion', number: 25 },
  { title: 'REFERENCES', field: 'references', heading: 'References', number: 26 },
  { title: 'APPENDICES', field: 'appendices', heading: 'Appendices and Supporting Evidence', number: 27 }
];

const contentsRows = [
  ['Certification', 'I'], ['Dedication', 'II'], ['Acknowledgements', 'III'],
  ['Executive Summary', 'IV'], ['Table of Contents', 'V'], ['List of Figures', 'VI'],
  ['Chapter One: General Introduction', '1'], ['Chapter Two: Presentation of the Organisation', '6'],
  ['Chapter Three: Activities Carried Out by the Intern', '10'], ['Chapter Four: Evaluation of the Internship', '19'],
  ['Chapter Five: Recommendations and Conclusion', '24'], ['References', '26'], ['Appendices', '27']
];

function safeText(value, fallback = '') {
  return value && value.trim() ? value.trim() : fallback;
}

function createReportCover(data) {
  const page = document.createElement('section');
  page.className = 'report-page report-cover';
  const coverColour = data.coverColour === 'green' ? '#3d7556' : '#254e78';
  page.style.setProperty('--cover-colour', coverColour);

  const borderLeft = document.createElement('div');
  borderLeft.className = 'cover-pine-border cover-pine-left';
  borderLeft.setAttribute('aria-hidden', 'true');
  borderLeft.textContent = '🌲'.repeat(18);
  const borderRight = borderLeft.cloneNode(true);
  borderRight.className = 'cover-pine-border cover-pine-right';

  const topPines = document.createElement('div');
  topPines.className = 'cover-pine-top';
  topPines.setAttribute('aria-hidden', 'true');
  topPines.textContent = '🌲'.repeat(18);

  const bottomPines = topPines.cloneNode(true);
  bottomPines.className = 'cover-pine-bottom';

  const header = document.createElement('div');
  header.className = 'cover-government-header';
  const headerLeft = document.createElement('div');
  headerLeft.innerHTML = '<strong>REPUBLIQUE DU CAMEROUN</strong><span>Paix-Travail-Patrie</span><strong>MINISTERE DE L’ENSEIGNEMENT SUPERIEUR</strong>';
  const headerRight = document.createElement('div');
  headerRight.innerHTML = '<strong>REPUBLIC OF CAMEROON</strong><span>Peace-Work-Fatherland</span><strong>MINISTRY OF HIGHER EDUCATION</strong>';
  header.append(headerLeft, headerRight);

  const logo = document.createElement('img');
  logo.className = 'cover-logo';
  logo.src = '../IMAGES/image1.jpg';
  logo.alt = '';

  const identity = document.createElement('div');
  identity.className = 'cover-institution';
  const institution = document.createElement('p');
  institution.className = 'cover-inst';
  institution.textContent = safeText(data.institution, '[INSTITUTION NAME]');
  const department = document.createElement('p');
  department.className = 'cover-department';
  department.textContent = safeText(data.department, '[DEPARTMENT / SPECIALISATION]');
  identity.append(institution, department);

  const title = document.createElement('h1');
  title.className = 'cover-title';
  title.textContent = `AN INTERNSHIP REPORT BASED ON A TWO MONTHS INTERNSHIP CARRIED OUT AT ${safeText(data.organisation, '[ORGANISATION]').toUpperCase()} FROM ${safeText(data.startDate, '[START DATE]').toUpperCase()} TO ${safeText(data.endDate, '[END DATE]').toUpperCase()}`;

  const focus = document.createElement('p');
  focus.className = 'cover-focus';
  focus.textContent = `FOCUS AREA: ${safeText(data.focusArea, '[FOCUS AREA / PROJECT TITLE]').toUpperCase()}`;

  const subtitle = document.createElement('p');
  subtitle.className = 'cover-subtitle';
  subtitle.textContent = `An Internship Report Submitted to ${safeText(data.institution, '[INSTITUTION NAME]')} in partial fulfillment of the requirement for the award of Higher National Diploma (HND) in ${safeText(data.qualification, '[QUALIFICATION]').replace(/^higher national diploma(?: in )?/i, '')}.`;

  const presented = document.createElement('p');
  presented.className = 'cover-presented';
  presented.textContent = 'PRESENTED BY';

  const student = document.createElement('p');
  student.className = 'cover-student';
  student.textContent = safeText(data.studentName, '[STUDENT NAME]').toUpperCase();

  const matricule = document.createElement('p');
  matricule.className = 'cover-matricule';
  matricule.textContent = safeText(data.matricNumber, '[REGISTRATION NUMBER]').toUpperCase();

  const supervisors = document.createElement('div');
  supervisors.className = 'cover-supervisors';
  supervisors.innerHTML = `<div><strong>ACADEMIC SUPERVISOR</strong><span>${safeText(data.academicSupervisor, '[ACADEMIC SUPERVISOR]')}</span></div><div><strong>FIELD SUPERVISOR</strong><span>${safeText(data.workSupervisor, '[FIELD SUPERVISOR]')}</span></div>`;

  const reportDate = document.createElement('p');
  reportDate.className = 'cover-report-date';
  reportDate.textContent = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }).toUpperCase();

  page.append(topPines, borderLeft, borderRight, header, logo, identity, title, focus, subtitle, presented, student, matricule, supervisors, reportDate, bottomPines);
  return page;
}

function createReportPage(spec, data) {
  const page = document.createElement('section');
  page.className = `report-page${spec.front ? ' report-front' : ''}`;
  if (spec.certification) page.classList.add('report-cert');
  if (spec.contents) page.classList.add('report-toc');
  const coverColour = data.coverColour === 'green' ? '#3d7556' : '#254e78';
  page.style.setProperty('--cover-colour', coverColour);

  if (spec.chapter) {
    const chapter = document.createElement('h2');
    chapter.textContent = spec.chapter;
    page.append(chapter);
  }
  const heading = document.createElement('h1');
  heading.textContent = spec.title;
  page.append(heading);

  if (spec.certification) {
    const p = document.createElement('p');
    p.className = 'report-text';
    p.textContent = `${safeText(data.studentName, '[STUDENT NAME]')} (Registration number: ${safeText(data.matricNumber, '[REGISTRATION NUMBER]')}), a student of ${safeText(data.institution, '[INSTITUTION NAME]')}, hereby presents this report on the internship completed at ${safeText(data.organisation, '[ORGANISATION NAME]')} from ${safeText(data.startDate, '[START DATE]')} to ${safeText(data.endDate, '[END DATE]')}.`;
    const note = document.createElement('p');
    note.className = 'report-text';
    note.textContent = 'This report is submitted in partial fulfilment of the requirements for the award of the Higher National Diploma.';
    page.append(p, note);
    const spacer = document.createElement('div');
    spacer.className = 'report-spacer';
    const workplace = document.createElement('p');
    workplace.className = 'report-text';
    workplace.textContent = `Workplace supervisor: ${safeText(data.workSupervisor, '________________________')}\nSignature and date: ________________________`;
    const academic = document.createElement('p');
    academic.className = 'report-text';
    academic.textContent = `Academic supervisor: ${safeText(data.academicSupervisor, '________________________')}\nSignature and date: ________________________`;
    page.append(spacer, workplace, academic);
  } else if (spec.contents) {
    const rows = data.evidenceCount
      ? [...contentsRows, ['Screenshot Evidence', String(pageSpecs.filter((item) => !item.front).length + 1)]]
      : contentsRows;
    for (const [label, number] of rows) {
      const row = document.createElement('p');
      const name = document.createElement('span');
      name.textContent = label;
      const pageNumber = document.createElement('span');
      pageNumber.textContent = number;
      row.append(name, pageNumber);
      page.append(row);
    }
  } else {
    if (spec.heading) {
      const subheading = document.createElement('h3');
      subheading.textContent = spec.heading;
      page.append(subheading);
    }
    if (spec.experienceEvaluation && (data.positiveExperiences || data.negativeExperiences)) {
      [
        ['4.2.1 Positive Experiences', 'positiveExperiences'],
        ['4.2.2 Negative Experiences', 'negativeExperiences']
      ].forEach(([label, key]) => {
        const subheading = document.createElement('h3');
        subheading.textContent = label;
        page.append(subheading);
        appendReportText(page, key, data);
      });
      if (data.experiences) {
        const subheading = document.createElement('h3');
        subheading.textContent = 'Additional Evaluation Notes';
        page.append(subheading);
        appendReportText(page, 'experiences', data);
      }
    } else {
      appendReportText(page, spec.field, data, spec.emptyText);
    }
    if (spec.extraField) {
      const extraHeading = document.createElement('h3');
      extraHeading.textContent = spec.extraHeading;
      page.append(extraHeading);
      appendReportText(page, spec.extraField, data);
    }
  }
  const number = document.createElement('span');
  number.className = 'page-number';
  number.textContent = spec.roman || String(spec.number);
  page.append(number);
  return page;
}

function appendReportText(page, key, data, emptyText) {
  if (key === '_projectLinks') {
    const validLinks = (data.projectLinks || []).filter((link) => link.url);
    if (!validLinks.length) {
      const empty = document.createElement('p');
      empty.className = 'report-text report-small';
      empty.textContent = 'No project links have been added.';
      page.append(empty);
      return;
    }
    for (const link of validLinks) {
      const anchor = document.createElement('a');
      anchor.className = 'report-link';
      anchor.href = safeUrl(link.url);
      anchor.textContent = `${safeText(link.label, 'Project')}: ${link.url}`;
      page.append(anchor);
    }
    return;
  }
  const content = data[key];
  if (content) {
    const paragraph = document.createElement('p');
    paragraph.className = 'report-text';
    paragraph.textContent = content;
    page.append(paragraph);
  } else {
    const prompt = document.createElement('p');
    prompt.className = 'report-text report-small';
    prompt.textContent = emptyText || 'Complete this section with specific, verified details from your internship before submitting.';
    page.append(prompt);
  }
}

function safeUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '#';
  } catch {
    return '#';
  }
}

function buildReport() {
  reportObjectUrls.forEach((url) => URL.revokeObjectURL(url));
  reportObjectUrls = [];
  const data = readForm();
  data.evidenceCount = evidenceRecords.length;
  const output = document.getElementById('report-output');
  output.replaceChildren();
  output.append(createReportCover(data));
  pageSpecs.forEach((spec) => output.append(createReportPage(spec, data)));
  evidenceRecords.forEach((record, index) => {
    const page = document.createElement('section');
    page.className = 'report-page report-evidence';
    const heading = document.createElement('h1');
    heading.textContent = 'SCREENSHOT EVIDENCE';
    const caption = document.createElement('p');
    caption.className = 'report-evidence-caption';
    caption.textContent = record.name;
    const image = document.createElement('img');
    image.src = URL.createObjectURL(record.blob);
    reportObjectUrls.push(image.src);
    image.alt = `Screenshot evidence: ${record.name}`;
    page.append(heading, caption, image);
    const number = document.createElement('span');
    number.className = 'page-number';
    number.textContent = String(pageSpecs.filter((spec) => !spec.front).length + index + 1);
    page.append(number);
    output.append(page);
  });
  updatePageCount();
}

function updatePageCount() {
  document.getElementById('page-count').innerHTML = `${pageSpecs.length + 1 + evidenceRecords.length} <span>pages</span>`;
}

function missingReportSectionCount(data) {
  const requiredFields = Array.from(new Set(pageSpecs.flatMap((spec) => spec.experienceEvaluation || spec.optional ? [] : [spec.field, spec.extraField])
    .filter((key) => key && !key.startsWith('_'))));
  const legacyExperiencesOnly = data.experiences && !data.positiveExperiences && !data.negativeExperiences;
  if (!legacyExperiencesOnly) requiredFields.push('positiveExperiences', 'negativeExperiences');
  return requiredFields.filter((key) => !data[key]).length;
}

async function printReport() {
  const data = readForm();
  const missingCount = missingReportSectionCount(data);
  saveDraft();
  buildReport();
  if (missingCount && !window.confirm(`${missingCount} report sections still need content. They will appear as reminders in the printout. Print this as a draft anyway?`)) return;
  try {
    await Promise.all(Array.from(document.querySelectorAll('#report-output img'), (image) => image.decode()));
  } catch (error) {
    saveStatus.textContent = 'Could not prepare screenshot evidence for printing';
    console.error('Unable to prepare screenshot evidence:', error);
    return;
  }
  const originalTitle = document.title;
  const reportTitle = data.studentName
    ? `${data.studentName.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')}-HND-Report`
    : 'HND-Internship-Report';
  document.title = reportTitle;
  window.print();
  document.title = originalTitle;
}

function setPaymentStatus(message, state = '') {
  paymentStatus.textContent = message;
  paymentStatus.classList.toggle('is-error', state === 'error');
  paymentStatus.classList.toggle('is-success', state === 'success');
}

async function readPaymentResponse(response) {
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('The PHP payment service returned an invalid response. Check that Apache is running PHP.');
  }
  return response.json();
}

function resetPaymentOrder() {
  wordOrderToken = '';
  try {
    sessionStorage.removeItem(WORD_ORDER_STORAGE_KEY);
  } catch (error) {
    console.error('Unable to clear the saved Word payment request:', error);
  }
  paymentInstructions.hidden = false;
  paymentRequestForm.hidden = false;
  paymentOrderActions.hidden = true;
  checkPaymentButton.hidden = false;
  downloadWordButton.hidden = true;
  newPaymentReferenceButton.hidden = true;
  paymentRequestForm.reset();
  setPaymentStatus('');
}

function openWordExport() {
  const missingCount = missingReportSectionCount(readForm());
  if (missingCount && !window.confirm(`${missingCount} report sections still need content. The Word file will include reminders for those sections. Continue to payment?`)) return;
  if (!wordDialog.open) wordDialog.showModal();
  paymentInstructions.hidden = true;
  paymentRequestForm.hidden = true;
  paymentOrderActions.hidden = true;
  if (wordOrderToken) {
    paymentInstructions.hidden = false;
    paymentOrderActions.hidden = false;
    checkPaymentStatus();
  } else if (window.location.protocol === 'file:') {
    setPaymentStatus('Manual payment verification requires the PHP site. Start XAMPP Apache and open http://localhost/report_builder/ to request a Word export.', 'error');
  } else {
    checkPaymentAvailability();
  }
}

async function checkPaymentAvailability() {
  setPaymentStatus('Checking that manual payment review is available…');
  try {
    const response = await fetch('payment.php?action=availability', { cache: 'no-store' });
    const result = await readPaymentResponse(response);
    if (!response.ok) throw new Error(result.error || 'Paid Word export is unavailable.');
    paymentInstructions.hidden = false;
    paymentRequestForm.hidden = false;
    setPaymentStatus('');
  } catch (error) {
    setPaymentStatus(error.message || 'Could not reach the payment server. PDF export remains available.', 'error');
  }
}

function setPaymentOrderStatus(status) {
  paymentRequestForm.hidden = true;
  paymentOrderActions.hidden = false;
  checkPaymentButton.hidden = status !== 'pending';
  downloadWordButton.hidden = status !== 'approved';
  newPaymentReferenceButton.hidden = !['denied', 'used'].includes(status);
  const messages = {
    pending: 'Payment reference submitted. The administrator will check the transfer; no report content has been sent.',
    approved: 'Payment approved. You can now securely generate your Word document.',
    denied: 'This payment reference was not approved. Check the reference and contact the administrator before submitting another.',
    processing: 'Your Word document is being prepared.',
    used: 'This approved download has already been used.'
  };
  setPaymentStatus(messages[status] || 'The payment request has an unknown status.', status === 'approved' ? 'success' : '');
}

async function checkPaymentStatus() {
  if (!wordOrderToken) return;
  checkPaymentButton.disabled = true;
  try {
    const response = await fetch(`payment.php?action=status&token=${encodeURIComponent(wordOrderToken)}`, { cache: 'no-store' });
    const result = await readPaymentResponse(response);
    if (!response.ok) throw new Error(result.error || 'Could not check the payment status.');
    setPaymentOrderStatus(result.status);
  } catch (error) {
    setPaymentStatus(error.message || 'Could not reach the payment server. Keep this tab open and try again.', 'error');
  } finally {
    checkPaymentButton.disabled = false;
  }
}

paymentRequestForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (window.location.protocol === 'file:') {
    setPaymentStatus('Open the website through XAMPP Apache at http://localhost/report_builder/ before submitting a payment reference.', 'error');
    return;
  }
  const submitButton = document.getElementById('submit-payment');
  submitButton.disabled = true;
  setPaymentStatus('Submitting the transaction reference for manual review…');
  try {
    const response = await fetch('payment.php?action=create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transactionReference: document.getElementById('transaction-reference').value.trim() })
    });
    const result = await readPaymentResponse(response);
    if (!response.ok) throw new Error(result.error || 'Could not submit the payment reference.');
    wordOrderToken = result.orderToken;
    try {
      sessionStorage.setItem(WORD_ORDER_STORAGE_KEY, wordOrderToken);
    } catch (error) {
      console.error('Unable to persist the pending Word payment request:', error);
      setPaymentStatus('Keep this tab open: browser storage is unavailable for saving the payment request.', 'error');
    }
    paymentOrderActions.hidden = false;
    setPaymentOrderStatus(result.status);
  } catch (error) {
    setPaymentStatus(error.message || 'Could not reach the payment server. Try again later.', 'error');
  } finally {
    submitButton.disabled = false;
  }
});

async function wordEvidenceBlob(record) {
  if (record.blob.type === 'image/png' || record.blob.type === 'image/jpeg') return record.blob;
  const bitmap = await createImageBitmap(record.blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error(`Could not convert screenshot "${record.name}" for Word export.`));
    }, 'image/jpeg', 0.9);
  });
}

async function downloadApprovedWord() {
  if (!wordOrderToken) {
    setPaymentStatus('Submit a payment reference and wait for administrator approval first.', 'error');
    return;
  }
  downloadWordButton.disabled = true;
  setPaymentStatus('Preparing your report and screenshots for Word export…');
  try {
    const formData = new FormData();
    formData.append('orderToken', wordOrderToken);
    formData.append('report', JSON.stringify(readForm()));
    for (const [index, record] of evidenceRecords.entries()) {
      const blob = await wordEvidenceBlob(record);
      formData.append('evidence[]', blob, `screenshot-${index + 1}.${blob.type === 'image/png' ? 'png' : 'jpg'}`);
    }
    const response = await fetch('payment.php?action=download', { method: 'POST', body: formData });
    if (!response.ok) {
      const result = await readPaymentResponse(response);
      throw new Error(result.error || 'The Word document could not be generated.');
    }
    const file = await response.blob();
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'HND-Internship-Report.docx';
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setPaymentOrderStatus('used');
    wordOrderToken = '';
    try {
      sessionStorage.removeItem(WORD_ORDER_STORAGE_KEY);
    } catch (error) {
      console.error('Unable to clear the completed Word payment request:', error);
    }
  } catch (error) {
    setPaymentStatus(error.message || 'Word export failed. Your approval remains available; try again.', 'error');
  } finally {
    downloadWordButton.disabled = false;
  }
}

document.body.dataset.themeManaged = 'true';
restoreTheme();
restoreDraft();
restoreEvidence();
themeToggles.forEach((toggle) => toggle.addEventListener('click', toggleTheme));

function showWizardStep(index, shouldScroll = true) {
  const stepIndex = Number(index);
  if (!Number.isInteger(stepIndex) || stepIndex < 0 || stepIndex >= wizardSteps.length) return;

  currentWizardStep = stepIndex;
  wizardSteps.forEach((step, position) => {
    step.hidden = position !== stepIndex;
  });

  const title = wizardSteps[stepIndex].querySelector('h2').textContent.trim();
  const stepNumber = stepIndex + 1;
  const progress = Math.round((stepNumber / wizardSteps.length) * 100);
  wizardProgressLabel.textContent = `Step ${stepNumber} of ${wizardSteps.length} · ${title}`;
  wizardProgressValue.textContent = `${progress}%`;
  wizardProgressBar.setAttribute('aria-valuenow', String(stepNumber));
  wizardProgressBar.setAttribute('aria-valuetext', `Step ${stepNumber} of ${wizardSteps.length}: ${title}`);
  wizardProgressFill.style.width = `${progress}%`;

  if (shouldScroll) {
    wizardProgressLabel.setAttribute('tabindex', '-1');
    wizardProgressLabel.focus({ preventScroll: true });
    document.getElementById('wizard-progressbar').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

showWizardStep(0, false);

function showView(view) {
  setNavOpen(false);
  document.body.dataset.view = view;
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  window.scrollTo(0, 0);
}

function setNavOpen(isOpen) {
  document.body.classList.toggle('nav-open', isOpen);
  navToggle.setAttribute('aria-expanded', String(isOpen));
}

navToggle.addEventListener('click', () => {
  setNavOpen(navToggle.getAttribute('aria-expanded') !== 'true');
});
document.addEventListener('click', (event) => {
  const nextButton = event.target.closest('[data-wizard-next]');
  const backButton = event.target.closest('[data-wizard-back]');
  if (nextButton) {
    const invalidField = wizardSteps[currentWizardStep].querySelector(':invalid');
    if (invalidField) {
      invalidField.reportValidity();
      invalidField.focus();
      return;
    }
    showWizardStep(nextButton.dataset.wizardNext);
  } else if (backButton) {
    showWizardStep(backButton.dataset.wizardBack);
  }
});
document.addEventListener('click', (event) => {
  if (document.body.classList.contains('nav-open')
    && !event.target.closest('#report-sidebar')) setNavOpen(false);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') setNavOpen(false);
});

document.getElementById('start-report').addEventListener('click', () => showView('builder'));
document.getElementById('directives-start').addEventListener('click', () => showView('builder'));
document.getElementById('open-directives').addEventListener('click', () => showView('directives'));
document.querySelectorAll('.brand[href="#home"]').forEach((brand) => {
  brand.addEventListener('click', (event) => {
    event.preventDefault();
    setNavOpen(false);
    delete document.body.dataset.view;
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    window.scrollTo(0, 0);
  });
});
document.getElementById('footer-guide').addEventListener('click', () => showView('directives'));
document.addEventListener('input', (event) => {
  if (event.target.matches('[data-field], .link-input')) scheduleSave();
});
document.addEventListener('change', (event) => {
  if (event.target.matches('[data-field]')) scheduleSave();
});
document.getElementById('add-link').addEventListener('click', () => {
  addProjectLink();
  scheduleSave();
});
evidenceInput.addEventListener('change', () => uploadEvidence(evidenceInput.files));
evidenceGallery.addEventListener('click', async (event) => {
  const remove = event.target.closest('[data-remove-evidence]');
  if (!remove) return;
  try {
    await deleteEvidence(remove.dataset.removeEvidence);
    evidenceRecords = evidenceRecords.filter((record) => record.id !== remove.dataset.removeEvidence);
    renderEvidence();
    evidenceStatus.textContent = evidenceRecords.length
      ? `${evidenceRecords.length} screenshot${evidenceRecords.length === 1 ? '' : 's'} saved on this device.`
      : 'Screenshots are stored locally in this browser.';
    updatePageCount();
  } catch (error) {
    evidenceStatus.textContent = `Could not remove screenshot: ${error.message}`;
    console.error('Unable to remove screenshot evidence:', error);
  }
});
linksContainer.addEventListener('click', (event) => {
  if (event.target.closest('.remove-link')) {
    event.target.closest('.project-link-row').remove();
    scheduleSave();
  }
});
document.getElementById('print-report').addEventListener('click', printReport);
document.querySelectorAll('.word-export').forEach((button) => button.addEventListener('click', openWordExport));
document.getElementById('close-word-dialog').addEventListener('click', () => wordDialog.close());
checkPaymentButton.addEventListener('click', checkPaymentStatus);
downloadWordButton.addEventListener('click', downloadApprovedWord);
newPaymentReferenceButton.addEventListener('click', resetPaymentOrder);
wordDialog.addEventListener('click', (event) => {
  if (event.target === wordDialog) wordDialog.close();
});
document.getElementById('clear-data').addEventListener('click', async () => {
  if (!window.confirm('Start a new report? This will remove saved report details and screenshots from this browser.')) return;
  try {
    await clearSavedEvidence();
    localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    saveStatus.textContent = 'Could not clear all saved report data';
    console.error('Unable to clear report data and screenshot evidence:', error);
    return;
  }
  fields.forEach((field) => { field.value = ''; });
  linksContainer.replaceChildren();
  addProjectLink();
  evidenceRecords = [];
  renderEvidence();
  evidenceStatus.textContent = 'Screenshots are stored locally in this browser.';
  updatePageCount();
  saveStatus.textContent = 'New report started';
  showWizardStep(0, false);
  showView('builder');
});
