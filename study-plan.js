const TIMETABLE_STORAGE_KEY = 'rhibmscare-study-timetable-v1';
const ROUTINE_STORAGE_KEY = 'rhibmscare-weekly-routine-v1';
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const STUDY_SESSION_MINUTES = 60;
const STUDY_WINDOW_START = 7 * 60;
const STUDY_WINDOW_END = 21 * 60;
const STUDY_SLOT_STEP = 30;
const fileInput = document.getElementById('timetable-file');
const uploadForm = document.getElementById('timetable-form');
const uploadStatus = document.getElementById('upload-status');
const scheduleList = document.getElementById('schedule-list');
const scheduleCount = document.getElementById('schedule-count');
const studyPlanSummary = document.getElementById('study-plan-summary');
const readingScheduleList = document.getElementById('reading-schedule-list');
const routineForm = document.getElementById('routine-form');
const routineTitleInput = document.getElementById('routine-title');
const routineStartInput = document.getElementById('routine-start');
const routineEndInput = document.getElementById('routine-end');
const routineStatus = document.getElementById('routine-status');
const routineList = document.getElementById('routine-list');
const clearButton = document.getElementById('clear-timetable');
let activityTokenPromise;
let timetable = loadTimetable();
let routineActivities = loadRoutineActivities();

async function recordStudyPlanActivity() {
  try {
    if (!activityTokenPromise) {
      activityTokenPromise = fetch('activity-api.php?action=token', { cache: 'no-store' })
        .then(async (response) => {
          const result = await response.json();
          if (!response.ok) throw new Error(result.error || 'Could not verify the activity request.');
          return result.csrf;
        });
    }
    const csrf = await activityTokenPromise;
    const response = await fetch('activity-api.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'study_plan_updated', csrf })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not record the study plan update.');
  } catch (error) {
    activityTokenPromise = null;
    console.error('Unable to record study plan activity:', error);
  }
}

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
    console.error('Unable to restore the saved study timetable:', error);
    uploadStatus.textContent = 'Could not load browser storage. Check this browser’s storage settings before uploading a timetable.';
    return [];
  }
}

function loadRoutineActivities() {
  try {
    const saved = localStorage.getItem(ROUTINE_STORAGE_KEY);
    const activities = saved ? JSON.parse(saved) : [];
    if (!Array.isArray(activities) || activities.some((activity) =>
      !activity
      || typeof activity.id !== 'string'
      || typeof activity.title !== 'string'
      || !activity.title.trim()
      || !Array.isArray(activity.days)
      || !activity.days.length
      || activity.days.some((day) => !DAYS.includes(day))
      || !normalizeTime(activity.startTime)
      || !normalizeTime(activity.endTime)
      || normalizeTime(activity.endTime) <= normalizeTime(activity.startTime)
    )) {
      throw new Error('Saved weekly routine data is invalid.');
    }
    return activities;
  } catch (error) {
    console.error('Unable to restore the saved weekly routine:', error);
    routineStatus.textContent = 'Could not load saved activities. Check this browser’s storage settings before adding routines.';
    return [];
  }
}

function minutesFromTime(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function formatTimeFromMinutes(totalMinutes) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function hasFreeStudySlot(dayIndex, start, classesByDay, activitiesByDay, studyByDay) {
  const end = start + STUDY_SESSION_MINUTES;
  if (start < STUDY_WINDOW_START || end > STUDY_WINDOW_END) return false;
  const overlaps = (period) => start < period.end && end > period.start;
  return !classesByDay[dayIndex].some(overlaps)
    && !activitiesByDay[dayIndex].some(overlaps)
    && !studyByDay[dayIndex].some(overlaps);
}

function buildReadingSchedule(items) {
  const classesByDay = DAYS.map(() => []);
  const activitiesByDay = DAYS.map((day) => routineActivities
    .filter((activity) => activity.days.includes(day))
    .map((activity) => ({
      start: minutesFromTime(activity.startTime),
      end: minutesFromTime(activity.endTime)
    })));
  for (const course of items) {
    const dayIndex = DAYS.indexOf(course.day);
    if (dayIndex < 0) continue;
    const start = minutesFromTime(course.startTime);
    const end = course.endTime
      ? minutesFromTime(course.endTime)
      : Math.min(start + STUDY_SESSION_MINUTES, 24 * 60);
    classesByDay[dayIndex].push({ start, end, course });
  }

  const studyByDay = DAYS.map(() => []);
  const meetings = classesByDay.flatMap((periods, dayIndex) =>
    periods.map((period) => ({ ...period, dayIndex }))
  ).sort((a, b) => a.dayIndex - b.dayIndex || a.start - b.start);
  const sessions = [];
  const unscheduled = [];

  for (const meeting of meetings) {
    let placement = null;
    for (let start = Math.min(meeting.start - STUDY_SESSION_MINUTES, STUDY_WINDOW_END - STUDY_SESSION_MINUTES);
      start >= STUDY_WINDOW_START;
      start -= STUDY_SLOT_STEP) {
      if (hasFreeStudySlot(meeting.dayIndex, start, classesByDay, activitiesByDay, studyByDay)) {
        placement = { dayIndex: meeting.dayIndex, start };
        break;
      }
    }
    if (!placement) {
      for (let start = Math.max(meeting.end, STUDY_WINDOW_START);
        start + STUDY_SESSION_MINUTES <= STUDY_WINDOW_END;
        start += STUDY_SLOT_STEP) {
        if (hasFreeStudySlot(meeting.dayIndex, start, classesByDay, activitiesByDay, studyByDay)) {
          placement = { dayIndex: meeting.dayIndex, start };
          break;
        }
      }
    }
    if (!placement) {
      for (let offset = 1; offset < DAYS.length && !placement; offset += 1) {
        const dayIndex = (meeting.dayIndex - offset + DAYS.length) % DAYS.length;
        for (let start = STUDY_WINDOW_END - STUDY_SESSION_MINUTES;
          start >= STUDY_WINDOW_START;
          start -= STUDY_SLOT_STEP) {
          if (hasFreeStudySlot(dayIndex, start, classesByDay, activitiesByDay, studyByDay)) {
            placement = { dayIndex, start };
            break;
          }
        }
      }
    }
    if (!placement) {
      unscheduled.push(meeting.course);
      continue;
    }

    const session = {
      course: meeting.course,
      dayIndex: placement.dayIndex,
      start: placement.start,
      end: placement.start + STUDY_SESSION_MINUTES,
      classDayIndex: meeting.dayIndex,
      classStart: meeting.start
    };
    studyByDay[placement.dayIndex].push(session);
    sessions.push(session);
  }

  sessions.sort((a, b) => a.dayIndex - b.dayIndex || a.start - b.start);
  return { sessions, unscheduled };
}

function saveTimetable(items) {
  try {
    localStorage.setItem(TIMETABLE_STORAGE_KEY, JSON.stringify(items));
  } catch (error) {
    throw new Error('Could not save your timetable in this browser. Check available browser storage.');
  }
  timetable = items;
  renderTimetable();
  void recordStudyPlanActivity();
}

function saveRoutineActivities(activities) {
  try {
    localStorage.setItem(ROUTINE_STORAGE_KEY, JSON.stringify(activities));
  } catch (error) {
    throw new Error('Could not save your weekly routine in this browser. Check available browser storage.');
  }
  routineActivities = activities;
  renderRoutineActivities();
  renderTimetable();
  void recordStudyPlanActivity();
}

function renderRoutineActivities() {
  routineList.replaceChildren();
  clearButton.hidden = timetable.length === 0 && routineActivities.length === 0;
  if (!routineActivities.length) {
    routineList.append(makeElement('p', 'empty-state', 'Add your regular activities and chores to personalize the plan.'));
    return;
  }

  for (const activity of routineActivities) {
    const row = document.createElement('article');
    row.className = 'routine-row';
    const details = document.createElement('div');
    details.append(makeElement('div', 'routine-title', activity.title));
    details.append(makeElement('div', 'routine-meta',
      `${activity.days.join(', ')} · ${activity.startTime}–${activity.endTime}`));
    row.append(details);
    const removeButton = makeElement('button', 'routine-remove', 'Remove');
    removeButton.type = 'button';
    removeButton.dataset.routineId = activity.id;
    removeButton.setAttribute('aria-label', `Remove ${activity.title}`);
    row.append(removeButton);
    routineList.append(row);
  }
}

function renderReadingSchedule(readingPlan) {
  readingScheduleList.replaceChildren();
  if (!timetable.length) {
    studyPlanSummary.textContent = 'Upload a timetable to build your study plan.';
    readingScheduleList.append(makeElement('p', 'empty-state', 'Your generated study plan will appear here.'));
    return;
  }

  const sessionCount = readingPlan.sessions.length;
  const unscheduledCount = readingPlan.unscheduled.length;
  const routineCount = routineActivities.length;
  const scheduleBasis = routineCount
    ? ` around your classes and ${routineCount} weekly routine item${routineCount === 1 ? '' : 's'}`
    : ' around your classes';
  studyPlanSummary.textContent = `${sessionCount} study session${sessionCount === 1 ? '' : 's'} scheduled${scheduleBasis}${unscheduledCount
    ? `; ${unscheduledCount} class meeting${unscheduledCount === 1 ? '' : 's'} could not be fitted`
    : ''}.`;
  if (!sessionCount) {
    readingScheduleList.append(makeElement('p', 'empty-state', 'No 60-minute free slot was found. Add accurate class end times or review the schedule manually.'));
    return;
  }

  for (const day of DAYS) {
    const dayIndex = DAYS.indexOf(day);
    const sessions = readingPlan.sessions.filter((session) => session.dayIndex === dayIndex);
    if (!sessions.length) continue;
    const group = document.createElement('section');
    group.className = 'day-group';
    group.append(makeElement('h3', 'day-heading', day));
    const list = document.createElement('div');
    for (const session of sessions) {
      const row = document.createElement('article');
      row.className = 'study-row';
      row.append(makeElement('div', 'study-time',
        `${formatTimeFromMinutes(session.start)}–${formatTimeFromMinutes(session.end)}`));
      const details = document.createElement('div');
      const courseLabel = `${session.course.courseCode ? `${session.course.courseCode} · ` : ''}${session.course.courseName}`;
      details.append(makeElement('div', 'study-course', courseLabel));
      const relation = session.dayIndex === session.classDayIndex && session.end > session.classStart
        ? 'Review after'
        : 'Prepare before';
      details.append(makeElement('div', 'study-meta',
        `${relation} the ${DAYS[session.classDayIndex]} class at ${formatTimeFromMinutes(session.classStart)}`));
      row.append(details);
      list.append(row);
    }
    group.append(list);
    readingScheduleList.append(group);
  }
}

function renderTimetable() {
  scheduleList.replaceChildren();
  scheduleCount.textContent = timetable.length
    ? `${timetable.length} class${timetable.length === 1 ? '' : 'es'} saved on this device`
    : 'No timetable uploaded';
  clearButton.hidden = timetable.length === 0 && routineActivities.length === 0;
  if (!timetable.length) {
    scheduleList.append(makeElement('p', 'empty-state', 'Your uploaded classes will appear here.'));
    renderReadingSchedule(buildReadingSchedule(timetable));
    return;
  }

  const sorted = [...timetable].sort((a, b) =>
    DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.startTime.localeCompare(b.startTime));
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
      row.append(makeElement('div', 'course-time',
        `${course.startTime}${course.endTime ? `–${course.endTime}` : ''}`));
      const details = document.createElement('div');
      details.append(makeElement('div', 'course-name',
        `${course.courseCode ? `${course.courseCode} · ` : ''}${course.courseName}`));
      details.append(makeElement('div', 'course-meta', `Lecturer: ${course.lecturer}`));
      row.append(details);
      row.append(makeElement('div', 'course-room', course.room ? `Room: ${course.room}` : ''));
      list.append(row);
    }
    group.append(list);
    scheduleList.append(group);
  }
  renderReadingSchedule(buildReadingSchedule(timetable));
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
    const plan = buildReadingSchedule(parsed);
    const classLabel = parsed.length === 1 ? 'class' : 'classes';
    const sessionLabel = plan.sessions.length === 1 ? 'session' : 'sessions';
    uploadStatus.textContent = `Timetable saved in this browser (${parsed.length} ${classLabel}); ${plan.sessions.length} study ${sessionLabel} generated. Uploading again replaces the timetable in this portal.`;
    fileInput.value = '';
  } catch (error) {
    uploadStatus.textContent = error.message;
  } finally {
    submitButton.disabled = false;
  }
});

routineForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const title = routineTitleInput.value.trim();
  const startTime = normalizeTime(routineStartInput.value);
  const endTime = normalizeTime(routineEndInput.value);
  const days = [...routineForm.querySelectorAll('input[name="routine-day"]:checked')]
    .map((input) => input.value);
  if (!title) {
    routineStatus.textContent = 'Enter an activity or chore.';
    return;
  }
  if (!startTime || !endTime || endTime <= startTime) {
    routineStatus.textContent = 'Choose a valid start and end time; the end must be later than the start.';
    return;
  }
  if (!days.length) {
    routineStatus.textContent = 'Choose at least one day for this activity or chore.';
    return;
  }
  if (routineActivities.length >= 100) {
    routineStatus.textContent = 'You can save up to 100 weekly activities. Remove one before adding another.';
    return;
  }

  const activity = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title,
    days,
    startTime,
    endTime
  };
  try {
    saveRoutineActivities([...routineActivities, activity]);
    routineForm.reset();
    routineStatus.textContent = 'Weekly activity saved. Your study plan has been updated.';
  } catch (error) {
    routineStatus.textContent = error.message;
  }
});

routineList.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-routine-id]');
  if (!button) return;
  try {
    saveRoutineActivities(routineActivities.filter((activity) => activity.id !== button.dataset.routineId));
    routineStatus.textContent = 'Weekly activity removed. Your study plan has been updated.';
  } catch (error) {
    routineStatus.textContent = error.message;
  }
});

clearButton.addEventListener('click', () => {
  if (!window.confirm('Clear the Study Plan timetable and routine saved in this browser?')) return;
  try {
    localStorage.removeItem(TIMETABLE_STORAGE_KEY);
    localStorage.removeItem(ROUTINE_STORAGE_KEY);
  } catch (error) {
    uploadStatus.textContent = 'Could not clear the Study Plan timetable and routine from this browser.';
    console.error('Unable to clear saved Study Plan data:', error);
    return;
  }
  timetable = [];
  routineActivities = [];
  void recordStudyPlanActivity();
  renderRoutineActivities();
  renderTimetable();
  uploadStatus.textContent = 'Saved Study Plan timetable cleared from this browser.';
  routineStatus.textContent = 'Saved weekly activities cleared from this browser.';
});

renderRoutineActivities();
renderTimetable();
