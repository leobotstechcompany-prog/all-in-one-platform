const TIMETABLE_STORAGE_KEY = 'rhibmscare-timetable-v1';
const REMINDER_LOG_KEY = 'rhibmscare-reminder-log-v1';
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const sentReminderKeys = new Set();
const fileInput = document.getElementById('timetable-file');
const uploadForm = document.getElementById('timetable-form');
const uploadStatus = document.getElementById('upload-status');
const scheduleList = document.getElementById('schedule-list');
const scheduleCount = document.getElementById('schedule-count');
const reminderStatus = document.getElementById('reminder-status');
const enableRemindersButton = document.getElementById('enable-reminders');
const clearButton = document.getElementById('clear-timetable');
let timetable = loadTimetable();

function normalizeHeader(value) {
  return String(value || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function normalizeTime(value) {
  const text = String(value || '').trim();
  const match = text.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return '';
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  if (minute > 59 || hour > 23) return '';
  const suffix = (match[3] || '').toUpperCase();
  if (suffix) {
    if (hour < 1 || hour > 12) return '';
    hour = hour % 12 + (suffix === 'PM' ? 12 : 0);
  }
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function recordsFromRows(rows) {
  rows = rows.filter((row) => row.some((cell) => String(cell || '').trim() !== ''));
  if (rows.length < 2) throw new Error('The timetable needs a header row and at least one class.');
  const headers = rows[0].map(normalizeHeader);
  const columns = {
    day: headers.findIndex((header) => ['day', 'weekday'].includes(header)),
    start_time: headers.findIndex((header) => ['start_time', 'start', 'starttime'].includes(header)),
    end_time: headers.findIndex((header) => ['end_time', 'end', 'endtime'].includes(header)),
    course_code: headers.findIndex((header) => ['course_code', 'code'].includes(header)),
    course_name: headers.findIndex((header) => ['course_name', 'course', 'subject'].includes(header)),
    lecturer: headers.findIndex((header) => ['lecturer', 'instructor'].includes(header)),
    room: headers.findIndex((header) => ['room', 'venue', 'location'].includes(header))
  };
  const required = ['day', 'start_time', 'course_name', 'lecturer'];
  const missing = required.filter((key) => columns[key] < 0);
  if (missing.length) {
    throw new Error(`Missing required column${missing.length === 1 ? '' : 's'}: ${missing.join(', ')}.`);
  }

  const result = [];
  for (const cells of rows.slice(1)) {
    const dayText = String(cells[columns.day] || '').trim().toLowerCase();
    const day = DAYS.find((name) => name.toLowerCase() === dayText);
    const startTime = normalizeTime(cells[columns.start_time]);
    const endTime = columns.end_time < 0 ? '' : normalizeTime(cells[columns.end_time]);
    const courseName = String(cells[columns.course_name] || '').trim();
    const lecturer = String(cells[columns.lecturer] || '').trim();
    if (!day || !startTime || !courseName || !lecturer || (cells[columns.end_time] && !endTime)) {
      throw new Error(`Invalid timetable row ${result.length + 2}. Check the day, time, course name, and lecturer.`);
    }
    if (endTime && endTime <= startTime) {
      throw new Error(`The end time must be after the start time in row ${result.length + 2}.`);
    }
    result.push({
      id: `${Date.now()}-${result.length}-${Math.random().toString(36).slice(2, 8)}`,
      day,
      startTime,
      endTime,
      courseCode: String(cells[columns.course_code] || '').trim(),
      courseName,
      lecturer,
      room: columns.room < 0 ? '' : String(cells[columns.room] || '').trim()
    });
    if (result.length > 200) throw new Error('A timetable can contain at most 200 classes.');
  }
  return result;
}

function loadTimetable() {
  try {
    const saved = localStorage.getItem(TIMETABLE_STORAGE_KEY);
    const items = saved ? JSON.parse(saved) : [];
    return Array.isArray(items) ? items : [];
  } catch (error) {
    console.error('Unable to restore the saved timetable:', error);
    uploadStatus.textContent = 'Could not load browser storage. Check this browser’s storage settings before uploading a timetable.';
    return [];
  }
}

function saveTimetable(items) {
  try {
    localStorage.setItem(TIMETABLE_STORAGE_KEY, JSON.stringify(items));
  } catch (error) {
    throw new Error('Could not save your timetable in this browser. Check available browser storage.');
  }
  timetable = items;
  renderTimetable();
}

function renderTimetable() {
  scheduleList.replaceChildren();
  scheduleCount.textContent = timetable.length
    ? `${timetable.length} class${timetable.length === 1 ? '' : 'es'} saved on this device`
    : 'No timetable uploaded';
  clearButton.hidden = timetable.length === 0;
  if (!timetable.length) {
    scheduleList.append(makeElement('p', 'empty-state', 'Your timetable will appear here after upload.'));
    return;
  }

  const sorted = [...timetable].sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.startTime.localeCompare(b.startTime));
  for (const day of DAYS) {
    const classes = sorted.filter((course) => course.day === day);
    if (!classes.length) continue;
    const group = document.createElement('section');
    group.className = 'day-group';
    group.append(makeElement('h3', 'day-heading', day));
    const list = document.createElement('div');
    list.className = 'course-list';
    for (const course of classes) {
      const row = document.createElement('article');
      row.className = 'course-row';
      row.append(makeElement('div', 'course-time', `${course.startTime}${course.endTime ? `–${course.endTime}` : ''}`));
      const details = document.createElement('div');
      details.append(makeElement('div', 'course-name', `${course.courseCode ? `${course.courseCode} · ` : ''}${course.courseName}`));
      details.append(makeElement('div', 'course-meta', `Lecturer: ${course.lecturer}`));
      row.append(details);
      row.append(makeElement('div', 'course-room', course.room ? `Room: ${course.room}` : ''));
      list.append(row);
    }
    group.append(list);
    scheduleList.append(group);
  }
}

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

async function parseTimetableDocument(file) {
  const formData = new FormData();
  formData.append('file', file);
  const response = await fetch('timetable.php', { method: 'POST', body: formData, cache: 'no-store' });
  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error('The server could not read this timetable document.');
  }
  if (!response.ok) throw new Error(result.error || 'The timetable document could not be processed.');
  return result.rows;
}

uploadForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const file = fileInput.files[0];
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) {
    uploadStatus.textContent = 'Choose a timetable smaller than 10 MB.';
    return;
  }
  uploadStatus.textContent = 'Reading your timetable…';
  const submitButton = uploadForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  try {
    const extension = file.name.split('.').pop().toLowerCase();
    if (!['pdf', 'docx'].includes(extension)) throw new Error('Choose a searchable PDF or a .docx timetable.');
    const rows = await parseTimetableDocument(file);
    const parsed = recordsFromRows(rows);
    saveTimetable(parsed);
    const classLabel = parsed.length === 1 ? 'class' : 'classes';
    uploadStatus.textContent = `Timetable saved in this browser (${parsed.length} ${classLabel}). Uploading again replaces the current timetable for reminders.`;
    fileInput.value = '';
    showTodayReminder();
  } catch (error) {
    uploadStatus.textContent = error.message;
  } finally {
    submitButton.disabled = false;
  }
});

function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function reminderReadyMessage() {
  if ('Notification' in window && Notification.permission === 'granted') {
    return 'Class reminders are enabled for this browser. Keep this portal open to receive them.';
  }
  return 'Browser reminders are optional. The portal must stay open for reminders to run.';
}

function showTodayReminder() {
  if (!timetable.length) return;
  const now = new Date();
  const today = new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(now);
  const dueCourses = timetable.map((course) => {
    if (course.day !== today) return null;
    const [hour, minute] = course.startTime.split(':').map(Number);
    const classStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute).getTime();
    const untilStart = classStart - now.getTime();
    return untilStart > 0 && untilStart <= 5 * 60 * 1000 ? { course, classStart } : null;
  }).filter(Boolean);
  if (!dueCourses.length) {
    if (reminderStatus.dataset.reminderActive === 'true') {
      reminderStatus.textContent = reminderReadyMessage();
      delete reminderStatus.dataset.reminderActive;
    }
    return;
  }

  let sent = {};
  try {
    sent = JSON.parse(localStorage.getItem(REMINDER_LOG_KEY) || '{}');
    if (!sent || typeof sent !== 'object' || Array.isArray(sent)) sent = {};
  } catch (error) {
    console.error('Unable to read sent reminder records:', error);
  }
  const datePrefix = `${localDateKey(now)}:`;
  sent = Object.fromEntries(Object.entries(sent).filter(([key]) => key.startsWith(datePrefix)));
  const firstCourse = dueCourses[0].course;
  reminderStatus.textContent = `Coming up: ${firstCourse.courseName} starts at ${firstCourse.startTime}. Lecturer: ${firstCourse.lecturer}${firstCourse.room ? `. Room: ${firstCourse.room}.` : '.'}`;
  reminderStatus.dataset.reminderActive = 'true';
  for (const { course, classStart } of dueCourses) {
    const reminderKey = `${datePrefix}${course.id}`;
    if (sent[reminderKey] || sentReminderKeys.has(reminderKey)) continue;
    const message = `${course.courseName}${course.courseCode ? ` (${course.courseCode})` : ''} starts at ${course.startTime}. Lecturer: ${course.lecturer}${course.room ? `. Room: ${course.room}.` : '.'}`;
    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        const notification = new Notification('RHIBMSCARE-Notification Portal', { body: message, icon: 'IMAGES/NOTIFY LOGO.jpg' });
        window.setTimeout(() => notification.close(), Math.max(0, classStart - Date.now()));
        notification.onclick = () => {
          window.focus();
          notification.close();
        };
      } catch (error) {
        console.error('Unable to show a class notification:', error);
      }
    }
    sentReminderKeys.add(reminderKey);
    sent[reminderKey] = true;
  }
  try {
    localStorage.setItem(REMINDER_LOG_KEY, JSON.stringify(sent));
  } catch (error) {
    console.error('Unable to save reminder delivery state:', error);
  }
}

enableRemindersButton.addEventListener('click', async () => {
  if (!('Notification' in window)) {
    reminderStatus.textContent = 'This browser does not support notifications. Keep the portal open to see class reminders on this page.';
    return;
  }
  try {
    const permission = Notification.permission === 'default'
      ? await Notification.requestPermission()
      : Notification.permission;
    if (permission !== 'granted') {
      reminderStatus.textContent = 'Notifications were not enabled. Course reminders can still appear on this page while it is open.';
      return;
    }
    reminderStatus.textContent = 'Class reminders are enabled for this browser. Keep this portal open to receive them.';
    enableRemindersButton.textContent = 'Reminders enabled';
    enableRemindersButton.disabled = true;
    showTodayReminder();
  } catch (error) {
    reminderStatus.textContent = 'Could not enable browser notifications.';
    console.error('Unable to enable class reminders:', error);
  }
});

clearButton.addEventListener('click', () => {
  if (!window.confirm('Clear the notification timetable saved in this browser?')) return;
  try {
    localStorage.removeItem(TIMETABLE_STORAGE_KEY);
    localStorage.removeItem(REMINDER_LOG_KEY);
  } catch (error) {
    uploadStatus.textContent = 'Could not clear the notification timetable from this browser.';
    console.error('Unable to clear notification timetable:', error);
    return;
  }
  timetable = [];
  renderTimetable();
  uploadStatus.textContent = 'Saved timetable cleared from this browser.';
  reminderStatus.textContent = 'Upload a timetable to set up course reminders.';
});

if ('Notification' in window && Notification.permission === 'granted') {
  enableRemindersButton.textContent = 'Reminders enabled';
  enableRemindersButton.disabled = true;
  reminderStatus.textContent = reminderReadyMessage();
}
renderTimetable();
showTodayReminder();
window.setInterval(showTodayReminder, 15000);
