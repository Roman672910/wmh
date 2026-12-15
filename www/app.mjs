// --- ИМПОРТЫ ---
import { getShiftByTime, getWorkdayStr } from './shift-logic.mjs';
import { pushWidgetData, consumeWidgetCommands } from './widget-bridge.mjs';
import {
    requestNotificationPermission,
    scheduleNoteNotification,
    cancelNoteNotification,
    syncAllNoteNotifications
} from './notifications-bridge.mjs';

// --- ПЕРЕМЕННЫЕ ---
let currentDate = new Date();
let selectedDateStr = null;
let noteDateStr = null;

let settings = {
    dayRate: 300,
    nightRate: 360,
    theme: 'dark',
    dayTextColor: '#4caf50',
    dayBgColor: '#4caf50',
    nightTextColor: '#9c27b0',
    nightBgColor: '#9c27b0',
    widgetOpacity: 80,
    remindTime: '09:00'
};

let workData = {};
let notes = {};
let notesIcons = {};
let notesRead = {}; // 🔧 ДОБАВЛЕНО: { 'YYYY-MM-DD': true }

// 🔧 ДОБАВЛЕНО: список иконок (15 штук)
const NOTE_ICONS = ['📝', '🎉', '🎂', '🤝', '💼', '🏖️', '🏥', '📚', '🎊', '❗', '💰', '🏋️', '🏠', '⏰', '📞'];
const DEFAULT_NOTE_ICON = '📝';

let touchStartX = 0;
let touchStartY = 0;
let touchEndX = 0;
let touchEndY = 0;

// --- ОЧИСТКА СТАРЫХ ЗАМЕТОК ---
function cleanupOldNotes() {
    const todayStr = formatDate(new Date());
    let changed = false;

    for (const dateStr in notes) {
        if (dateStr < todayStr) {
            delete notes[dateStr];
            delete notesIcons[dateStr];
            delete notesRead[dateStr];
            changed = true;
            cancelNoteNotification(dateStr);
        }
    }

    if (changed) {
        localStorage.setItem('mwh_notes', JSON.stringify(notes));
        localStorage.setItem('mwh_notes_icons', JSON.stringify(notesIcons));
        localStorage.setItem('mwh_notes_read', JSON.stringify(notesRead));
    }

    return changed;
}

// --- ОБРАБОТКА ОТКРЫТИЯ ЗАМЕТКИ ИЗ ВИДЖЕТА ---
async function checkPendingNoteIntent() {
    const plugin = window.Capacitor && window.Capacitor.Plugins
        ? window.Capacitor.Plugins.NoteIntentPlugin
        : null;
    if (!plugin) return;

    try {
        const res = await plugin.getPendingNoteDate();
        const dateStr = res && res.date ? res.date : '';
        if (!dateStr) return;

        const [y, m, d] = dateStr.split('-').map(Number);
        if (y && m) {
            currentDate = new Date(y, m - 1, 1);
            renderCalendar();
        }

        if (notes[dateStr]) {
            openNoteView(dateStr);
        }
    } catch (e) {
        console.warn('checkPendingNoteIntent error:', e);
    }
}

// --- ИНИЦИАЛИЗАЦИЯ ---
async function init() {
    const savedSettings = localStorage.getItem('mwh_settings');
    if (savedSettings) {
        settings = { ...settings, ...JSON.parse(savedSettings) };
    }

    const savedNotes = localStorage.getItem('mwh_notes');
    if (savedNotes) notes = JSON.parse(savedNotes);

    const savedIcons = localStorage.getItem('mwh_notes_icons');
    if (savedIcons) notesIcons = JSON.parse(savedIcons);

    const savedRead = localStorage.getItem('mwh_notes_read');
    if (savedRead) notesRead = JSON.parse(savedRead);

    cleanupOldNotes();

    applyTheme(settings.theme);
    applyColors();

    const savedData = localStorage.getItem('mwh_data');
    if (savedData) workData = JSON.parse(savedData);

    await syncWorkDataFromWidget();
    renderCalendar();
    pushToWidget();

    // Обработчики
    document.getElementById('btn-prev').addEventListener('click', () => changeMonth(-1));
    document.getElementById('btn-next').addEventListener('click', () => changeMonth(1));
    document.getElementById('btn-home').addEventListener('click', () => {
        currentDate = new Date();
        renderCalendar();
    });

    document.getElementById('btn-save-day').addEventListener('click', () => saveShift('day'));
    document.getElementById('btn-clear-day').addEventListener('click', () => clearShift('day'));
    document.getElementById('btn-cancel-day').addEventListener('click', () => closeShiftModal());
    document.getElementById('btn-quick-day').addEventListener('click', () => quickShift('day'));

    document.getElementById('btn-save-night').addEventListener('click', () => saveShift('night'));
    document.getElementById('btn-clear-night').addEventListener('click', () => clearShift('night'));
    document.getElementById('btn-cancel-night').addEventListener('click', () => closeShiftModal());
    document.getElementById('btn-quick-night').addEventListener('click', () => quickShift('night'));

    document.getElementById('btn-settings').addEventListener('click', openSettings);
    document.getElementById('btn-settings-cancel').addEventListener('click', closeSettings);
    document.getElementById('btn-settings-close').addEventListener('click', closeSettings);
    document.getElementById('btn-settings-save').addEventListener('click', saveSettings);
    document.getElementById('btn-clear-all').addEventListener('click', clearAllData);

    document.getElementById('btn-note-view-edit').addEventListener('click', () => openNoteEdit(noteDateStr));
    document.getElementById('btn-note-view-close').addEventListener('click', closeNoteView);
    document.getElementById('btn-note-edit-save').addEventListener('click', saveNote);
    document.getElementById('btn-note-edit-delete').addEventListener('click', deleteNote);
    document.getElementById('btn-note-edit-cancel-top').addEventListener('click', closeNoteEdit);

    // 🔧 ДОБАВЛЕНО: пикер иконок
    document.getElementById('btn-note-icon-picker').addEventListener('click', toggleIconPicker);
    buildIconPicker();

    const calendarGrid = document.getElementById('calendar-grid');
    calendarGrid.addEventListener('touchstart', (e) => {
        touchStartX = e.changedTouches[0].screenX;
        touchStartY = e.changedTouches[0].screenY;
    }, { passive: true });

    calendarGrid.addEventListener('touchend', (e) => {
        touchEndX = e.changedTouches[0].screenX;
        touchEndY = e.changedTouches[0].screenY;
        handleSwipe();
    }, { passive: true });

    const permGranted = await requestNotificationPermission();
    if (!permGranted) {
        console.warn('Уведомления не разрешены. Можно запросить в Настройках.');
    }

    await syncAllNoteNotifications(notes, notesIcons, settings.remindTime);

    await checkPendingNoteIntent();

    processWidgetCommands();
    setInterval(processWidgetCommands, 3000);
    setInterval(pushToWidget, 30000);
    setInterval(checkPendingNoteIntent, 3000);
}

// --- ПИКЕР ИКОНОК ---
function buildIconPicker() {
    const row = document.getElementById('note-icon-row');
    if (!row) return;
    row.innerHTML = '';
    NOTE_ICONS.forEach(icon => {
        const btn = document.createElement('button');
        btn.className = 'note-icon-choice';
        btn.textContent = icon;
        btn.addEventListener('click', () => {
            if (!noteDateStr) return;
            notesIcons[noteDateStr] = icon;
            localStorage.setItem('mwh_notes_icons', JSON.stringify(notesIcons));
            updateIconPickerSelection();
            renderCalendar();
            pushToWidget();
        });
        row.appendChild(btn);
    });
}

function toggleIconPicker() {
    const row = document.getElementById('note-icon-row');
    if (!row) return;
    if (row.style.display === 'none') {
        row.style.display = 'flex';
        updateIconPickerSelection();
    } else {
        row.style.display = 'none';
    }
}

function updateIconPickerSelection() {
    const row = document.getElementById('note-icon-row');
    if (!row) return;
    const currentIcon = (noteDateStr && notesIcons[noteDateStr]) ? notesIcons[noteDateStr] : DEFAULT_NOTE_ICON;
    Array.from(row.children).forEach(btn => {
        btn.classList.toggle('selected', btn.textContent === currentIcon);
    });
}

// --- СИНХРОНИЗАЦИЯ ИЗ ВИДЖЕТА ---
async function syncWorkDataFromWidget() {
    if (!window.Capacitor || !window.Capacitor.Plugins.WidgetBridgePlugin) return;
    try {
        const result = await window.Capacitor.Plugins.WidgetBridgePlugin.getItem({
            group: 'mwh_widget',
            key: 'widget_data'
        });
        const raw = result && result.results ? result.results : '';
        if (!raw) return;

        const json = JSON.parse(raw);
        const workdayStr = getWorkdayStr();
        if (json.workday !== workdayStr) return;

        if (json.timestamp) {
            const payloadWorkday = getWorkdayStr(new Date(json.timestamp));
            if (payloadWorkday !== workdayStr) return;
        }

        const dayHours = json.dayHours || 0;
        const nightHours = json.nightHours || 0;
        if (dayHours === 0 && nightHours === 0) return;

        if (!workData[workdayStr]) workData[workdayStr] = { day: 0, night: 0 };

        let changed = false;

        if (workData[workdayStr].day === 0 && dayHours > 0) {
            workData[workdayStr].day = dayHours;
            changed = true;
        }
        if (workData[workdayStr].night === 0 && nightHours > 0) {
            workData[workdayStr].night = nightHours;
            changed = true;
        }

        if (changed) {
            localStorage.setItem('mwh_data', JSON.stringify(workData));
            renderCalendar();
        }
    } catch (e) {
        console.warn('syncWorkDataFromWidget error:', e);
    }
}

// --- ОТПРАВКА ДАННЫХ ВИДЖЕТУ ---
function pushToWidget() {
    if (cleanupOldNotes()) {
        renderCalendar();
    }

    pushWidgetData({
        workData,
        settings,
        notes,
        notesIcons,
        notesRead
    });
}

// 🔧 ДОБАВЛЕНО: обработка pending_note_action (кнопка «Удалить» в уведомлении)
async function processPendingNoteAction() {
    if (!window.Capacitor || !window.Capacitor.Plugins.WidgetBridgePlugin) return;
    try {
        const result = await window.Capacitor.Plugins.WidgetBridgePlugin.getItem({
            group: 'mwh_widget',
            key: 'pending_note_action'
        });
        const raw = result && result.results ? result.results : '';
        if (!raw) return;

        await window.Capacitor.Plugins.WidgetBridgePlugin.removeItem({
            group: 'mwh_widget',
            key: 'pending_note_action'
        });

        const parts = raw.split(':');
        const action = parts[0];
        const dateStr = parts[1];
        if (!dateStr) return;

        if (action === 'delete') {
            delete notes[dateStr];
            delete notesIcons[dateStr];
            delete notesRead[dateStr];
            cancelNoteNotification(dateStr);
            localStorage.setItem('mwh_notes', JSON.stringify(notes));
            localStorage.setItem('mwh_notes_icons', JSON.stringify(notesIcons));
            localStorage.setItem('mwh_notes_read', JSON.stringify(notesRead));
            renderCalendar();
            pushToWidget();
        }
    } catch (e) {
        console.warn('processPendingNoteAction error:', e);
    }
}
// --- ОБРАБОТКА КОМАНД ОТ ВИДЖЕТА ---
async function processWidgetCommands() {
    // 🔧 ДОБАВЛЕНО: обработка pending_note_action (кнопка «Удалить» в уведомлении)
    await processPendingNoteAction();

    const commands = await consumeWidgetCommands();
    if (!commands || commands.length === 0) return;

    const todayStr = getWorkdayStr();

    for (const cmd of commands) {
        if (cmd === '+12') {
            const shift = getShiftByTime();
            if (!workData[todayStr]) workData[todayStr] = { day: 0, night: 0 };
            if (shift === 'day') workData[todayStr].day += 12;
            else workData[todayStr].night += 12;

            localStorage.setItem('mwh_data', JSON.stringify(workData));
            renderCalendar();
        }
    }

    pushToWidget();
}

// --- ЗАМЕТКИ ---
function openNoteView(dateStr) {
    const note = notes[dateStr];
    if (!note) return;

    noteDateStr = dateStr;
    // 🔧 ДОБАВЛЕНО: открыл заметку → прочитано
    if (!notesRead[dateStr]) {
        notesRead[dateStr] = true;
        localStorage.setItem('mwh_notes_read', JSON.stringify(notesRead));
        renderCalendar();
        pushToWidget();
    }
    const icon = notesIcons[dateStr] || DEFAULT_NOTE_ICON;
    document.getElementById('note-view-icon').textContent = icon;
    document.getElementById('note-view-date').textContent = formatDateDisplay(dateStr);
    document.getElementById('note-view-text').textContent = note;
    document.getElementById('note-view-modal').classList.remove('hidden');
}

function closeNoteView() {
    document.getElementById('note-view-modal').classList.add('hidden');
    noteDateStr = null;
}

function openNoteEdit(dateStr) {
    if (!dateStr) return;
    noteDateStr = dateStr;
    const icon = notesIcons[dateStr] || DEFAULT_NOTE_ICON;
    document.getElementById('btn-note-icon-picker').textContent = icon;
    document.getElementById('note-edit-date').textContent = formatDateDisplay(dateStr);
    document.getElementById('note-edit-text').value = notes[dateStr] || '';
    document.getElementById('note-view-modal').classList.add('hidden');
    document.getElementById('note-edit-modal').classList.remove('hidden');
    // Сбрасываем пикер
    const row = document.getElementById('note-icon-row');
    if (row) row.style.display = 'none';
}

function closeNoteEdit() {
    document.getElementById('note-edit-modal').classList.add('hidden');
    noteDateStr = null;
}

function saveNote() {
    if (!noteDateStr) return;
    const text = document.getElementById('note-edit-text').value.trim();

    if (text) {
        notes[noteDateStr] = text;
        if (!notesIcons[noteDateStr]) notesIcons[noteDateStr] = DEFAULT_NOTE_ICON;
        scheduleNoteNotification(noteDateStr, text, settings.remindTime, notesIcons[noteDateStr]);
    } else {
        delete notes[noteDateStr];
        delete notesIcons[noteDateStr];
        cancelNoteNotification(noteDateStr);
    }

    localStorage.setItem('mwh_notes', JSON.stringify(notes));
    localStorage.setItem('mwh_notes_icons', JSON.stringify(notesIcons));
    closeNoteEdit();
    renderCalendar();
    pushToWidget();
}

function deleteNote() {
    if (!noteDateStr) return;
    delete notes[noteDateStr];
    delete notesIcons[noteDateStr];
    cancelNoteNotification(noteDateStr);
    localStorage.setItem('mwh_notes', JSON.stringify(notes));
    localStorage.setItem('mwh_notes_icons', JSON.stringify(notesIcons));
    closeNoteEdit();
    renderCalendar();
    pushToWidget();
}

function formatDateDisplay(dateStr) {
    const [y, m, d] = dateStr.split('-');
    return `${d}.${m}`;
}

// --- БЫСТРАЯ СМЕНА (12ч) ---
async function quickShift(mode) {
    if (!selectedDateStr) return;
    if (!workData[selectedDateStr]) workData[selectedDateStr] = { day: 0, night: 0 };

    if (mode === 'day') workData[selectedDateStr].day = 12;
    else workData[selectedDateStr].night = 12;

    localStorage.setItem('mwh_data', JSON.stringify(workData));

    closeShiftModal();
    renderCalendar();
    pushToWidget();
}

// --- СВАЙП ---
function handleSwipe() {
    const swipeThreshold = 50;
    const xDiff = touchEndX - touchStartX;
    const yDiff = touchEndY - touchStartY;

    if (Math.abs(xDiff) > Math.abs(yDiff) && Math.abs(xDiff) > swipeThreshold) {
        if (xDiff > 0) changeMonth(-1);
        else changeMonth(1);
    }
}

// --- ОКНА ДЕНЬ/НОЧЬ ---
function openShiftModal(dateStr, mode) {
    selectedDateStr = dateStr;
    const data = workData[dateStr] || { day: 0, night: 0 };
    const val = mode === 'day' ? data.day : data.night;

    if (mode === 'day') {
        document.getElementById('input-day-hours').value = val > 0 ? val : '';
        document.getElementById('day-modal').classList.remove('hidden');
    } else {
        document.getElementById('input-night-hours').value = val > 0 ? val : '';
        document.getElementById('night-modal').classList.remove('hidden');
    }
}

function closeShiftModal() {
    document.getElementById('day-modal').classList.add('hidden');
    document.getElementById('night-modal').classList.add('hidden');
    selectedDateStr = null;
}

async function saveShift(mode) {
    if (!selectedDateStr) return;
    const val = parseFloat(document.getElementById(mode === 'day' ? 'input-day-hours' : 'input-night-hours').value) || 0;

    if (!workData[selectedDateStr]) workData[selectedDateStr] = { day: 0, night: 0 };
    if (mode === 'day') workData[selectedDateStr].day = val;
    else workData[selectedDateStr].night = val;

    if (workData[selectedDateStr].day === 0 && workData[selectedDateStr].night === 0) delete workData[selectedDateStr];

    localStorage.setItem('mwh_data', JSON.stringify(workData));

    closeShiftModal();
    renderCalendar();
    pushToWidget();
}

async function clearShift(mode) {
    if (!selectedDateStr || !workData[selectedDateStr]) return;

    if (mode === 'day') workData[selectedDateStr].day = 0;
    else workData[selectedDateStr].night = 0;

    if (workData[selectedDateStr].day === 0 && workData[selectedDateStr].night === 0) delete workData[selectedDateStr];

    localStorage.setItem('mwh_data', JSON.stringify(workData));

    closeShiftModal();
    renderCalendar();
    pushToWidget();
}

// --- КАЛЕНДАРЬ ---
function renderCalendar() {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const monthNames = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
    document.getElementById('month-title').textContent = `${monthNames[month]} ${year}`;

    const grid = document.getElementById('calendar-grid');
    grid.innerHTML = '';

    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    let offset = firstDay === 0 ? 6 : firstDay - 1;
    const prevMonthDays = new Date(year, month, 0).getDate();
    const today = new Date();
    const todayStr = formatDate(today);

    let totalDayHours = 0, totalNightHours = 0;

    for (let i = 0; i < 42; i++) {
        const cell = document.createElement('div');
        cell.className = 'day-cell';

        let dayNum, cellMonth, cellYear, isCurrentMonth = false;

        if (i < offset) {
            dayNum = prevMonthDays - offset + i + 1;
            cellMonth = month - 1; cellYear = year;
            cell.classList.add('other-month');
        } else if (i < offset + daysInMonth) {
            dayNum = i - offset + 1;
            cellMonth = month; cellYear = year;
            isCurrentMonth = true;
        } else {
            dayNum = i - offset - daysInMonth + 1;
            cellMonth = month + 1; cellYear = year;
            cell.classList.add('other-month');
        }

        const dateObj = new Date(cellYear, cellMonth, dayNum);
        const dateStr = formatDate(dateObj);

        const dayOfWeek = dateObj.getDay();
        if (dayOfWeek === 0 || dayOfWeek === 6) cell.classList.add('weekend');

        if (dateStr === todayStr) cell.classList.add('today');

        cell.innerHTML = `
            <div class="day-number">${dayNum}</div>
            <div class="day-hours"></div>
            <div class="night-hours"></div>
        `;

        if (notes[dateStr]) {
            const noteIcon = document.createElement('div');
            noteIcon.className = 'note-icon';
            // 🔧 ИСПРАВЛЕНО: эмодзи вместо SVG-блокнота
            noteIcon.textContent = notesIcons[dateStr] || DEFAULT_NOTE_ICON;
            if (notesRead[dateStr]) {
                noteIcon.classList.add('read');
            }
            noteIcon.style.background = 'none';
            noteIcon.style.webkitMaskImage = 'none';
            noteIcon.style.maskImage = 'none';
            noteIcon.style.fontSize = '11px';
            noteIcon.style.lineHeight = '1';
            noteIcon.style.display = 'flex';
            noteIcon.style.alignItems = 'center';
            noteIcon.style.justifyContent = 'center';
            noteIcon.style.width = 'auto';
            noteIcon.style.height = 'auto';
            noteIcon.style.padding = '2px';
            if (dateStr === todayStr) {
                noteIcon.classList.add('pulse-note');
            }
            cell.appendChild(noteIcon);
        }

        if (workData[dateStr]) {
            const d = workData[dateStr].day || 0;
            const n = workData[dateStr].night || 0;

            if (d > 0) { cell.classList.add('has-day'); cell.querySelector('.day-hours').textContent = `${d}ч`; }
            if (n > 0) { cell.classList.add('has-night'); cell.querySelector('.night-hours').textContent = `${n}ч`; }

            if (isCurrentMonth) { totalDayHours += d; totalNightHours += n; }
        }

        if (dateStr === todayStr) {
            const todayData = workData[todayStr] || { day: 0, night: 0 };
            const noHoursToday = (todayData.day || 0) === 0 && (todayData.night || 0) === 0;
            if (noHoursToday) {
                cell.classList.add('pulse');
            }
        }

        if (isCurrentMonth) {
            const dayHoursEl = cell.querySelector('.day-hours');
            const nightHoursEl = cell.querySelector('.night-hours');
            const dayNumEl = cell.querySelector('.day-number');

            dayHoursEl.addEventListener('click', (e) => { e.stopPropagation(); openShiftModal(dateStr, 'day'); });
            nightHoursEl.addEventListener('click', (e) => { e.stopPropagation(); openShiftModal(dateStr, 'night'); });

            let pressTimer = null;
            let longPressed = false;

            dayNumEl.addEventListener('touchstart', (e) => {
                longPressed = false;
                pressTimer = setTimeout(() => {
                    longPressed = true;
                    openNoteEdit(dateStr);
                }, 500);
            }, { passive: true });

            dayNumEl.addEventListener('touchend', (e) => {
                clearTimeout(pressTimer);
                if (!longPressed) {
                    if (notes[dateStr]) openNoteView(dateStr);
                }
            });

            dayNumEl.addEventListener('touchmove', () => {
                clearTimeout(pressTimer);
            }, { passive: true });

            dayNumEl.addEventListener('click', (e) => {
                e.stopPropagation();
                if (notes[dateStr]) openNoteView(dateStr);
            });
        }

        grid.appendChild(cell);
    }

    updateBottomPanel(totalDayHours, totalNightHours);
}

// --- ВСПОМОГАТЕЛЬНЫЕ ---
function updateBottomPanel(totalDay, totalNight) {
    document.getElementById('total-day').textContent = `${totalDay} ч`;
    document.getElementById('total-night').textContent = `${totalNight} ч`;

    const totalEarnings = (totalDay * settings.dayRate) + (totalNight * settings.nightRate);
    const totalHours = totalDay + totalNight;
    const avgEarnings = totalHours > 0 ? (totalEarnings / totalHours) : 0;

    const earningsEl = document.getElementById('total-earnings');
    const avgEl = document.getElementById('avg-earnings');

    earningsEl.textContent = formatMoney(totalEarnings);
    avgEl.textContent = formatMoney(avgEarnings);

    earningsEl.classList.add('updating');
    avgEl.classList.add('updating');
    setTimeout(() => { earningsEl.classList.remove('updating'); avgEl.classList.remove('updating'); }, 300);
}

function formatDate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function formatMoney(amount) {
    return new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
}

function changeMonth(delta) {
    const grid = document.getElementById('calendar-grid');
    grid.style.opacity = '0.4';
    setTimeout(() => {
        currentDate.setMonth(currentDate.getMonth() + delta);
        renderCalendar();
        grid.style.opacity = '1';
    }, 200);
}

function applyTheme(theme) {
    if (theme === 'light') document.body.classList.add('light-theme');
    else document.body.classList.remove('light-theme');
}

function hexToRgba(hex, alpha) {
    let r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function applyColors() {
    const root = document.documentElement;
    root.style.setProperty('--cal-day-text', settings.dayTextColor);
    root.style.setProperty('--cal-day-bg', hexToRgba(settings.dayBgColor, 0.25));
    root.style.setProperty('--cal-night-text', settings.nightTextColor);
    root.style.setProperty('--cal-night-bg', hexToRgba(settings.nightBgColor, 0.25));
}

// --- НАСТРОЙКИ ---
function openSettings() {
    document.getElementById('rate-day').value = settings.dayRate;
    document.getElementById('rate-night').value = settings.nightRate;
    document.getElementById('theme-select').value = settings.theme;
    document.getElementById('color-day-text').value = settings.dayTextColor;
    document.getElementById('color-day-bg').value = settings.dayBgColor;
    document.getElementById('color-night-text').value = settings.nightTextColor;
    document.getElementById('color-night-bg').value = settings.nightBgColor;

    const remindEl = document.getElementById('remind-time');
    if (remindEl) remindEl.value = settings.remindTime || '09:00';

    document.getElementById('settings-modal').classList.remove('hidden');
}

function closeSettings() {
    document.getElementById('settings-modal').classList.add('hidden');
}

async function saveSettings() {
    settings.dayRate = parseFloat(String(document.getElementById('rate-day').value).replace(',', '.')) || 300;
    settings.nightRate = parseFloat(String(document.getElementById('rate-night').value).replace(',', '.')) || 360;
    settings.theme = document.getElementById('theme-select').value;
    settings.dayTextColor = document.getElementById('color-day-text').value;
    settings.dayBgColor = document.getElementById('color-day-bg').value;
    settings.nightTextColor = document.getElementById('color-night-text').value;
    settings.nightBgColor = document.getElementById('color-night-bg').value;

    const remindEl = document.getElementById('remind-time');
    if (remindEl) settings.remindTime = remindEl.value || '09:00';

    localStorage.setItem('mwh_settings', JSON.stringify(settings));
    applyTheme(settings.theme);
    applyColors();
    closeSettings();
    renderCalendar();
    pushToWidget();

    await syncAllNoteNotifications(notes, notesIcons, settings.remindTime);
}

function clearAllData() {
    if (confirm("Удалить ВСЕ данные за все месяцы?")) {
        for (const dateStr in notes) {
            cancelNoteNotification(dateStr);
        }
        workData = {};
        notes = {};
        notesIcons = {};
        localStorage.removeItem('mwh_data');
        localStorage.removeItem('mwh_notes');
        localStorage.removeItem('mwh_notes_icons');
        localStorage.removeItem('mwh_notes_read');
        closeSettings();
        renderCalendar();
        pushToWidget();
    }
}

document.addEventListener('DOMContentLoaded', init);