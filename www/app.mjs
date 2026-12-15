// --- ИМПОРТЫ ---
// 🔧 ИСПРАВЛЕНО: добавлен импорт getWorkdayStr для логики «рабочего дня»
import { getShiftByTime, getWorkdayStr } from './shift-logic.mjs';
import { pushWidgetData, consumeWidgetCommands } from './widget-bridge.mjs';

// --- ПЛАГИНЫ ---
const BackgroundGeolocation = window.Capacitor ? window.Capacitor.Plugins.BackgroundGeolocation : null;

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
    workLat: null,
    workLon: null,
    workAddress: null,
    addressHistory: [],
    notifyRadius: 250,
    widgetOpacity: 80,
    remind1: '14:00',
    remind2: '02:00'
};

let workData = {};
let notes = {};
let map = null;
let marker = null;
let tempLat = null;
let tempLon = null;

let touchStartX = 0;
let touchStartY = 0;
let touchEndX = 0;
let touchEndY = 0;

let isAtWork = false;

// --- ИНИЦИАЛИЗАЦИЯ ---
async function init() {
    const savedSettings = localStorage.getItem('mwh_settings');
    if (savedSettings) {
        settings = { ...settings, ...JSON.parse(savedSettings) };
    }

    const savedNotes = localStorage.getItem('mwh_notes');
    if (savedNotes) notes = JSON.parse(savedNotes);

    applyTheme(settings.theme);
    applyColors();
    updateGeoStatus();
    renderAddressHistory();

    const savedData = localStorage.getItem('mwh_data');
    if (savedData) workData = JSON.parse(savedData);

    await syncWorkDataFromWidget();
    renderCalendar();
    pushToWidget();
    scheduleReminders();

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

    document.getElementById('btn-set-geo').addEventListener('click', openMapModal);
    document.getElementById('btn-close-map').addEventListener('click', closeMapModal);
    document.getElementById('btn-map-cancel').addEventListener('click', closeMapModal);
    document.getElementById('btn-map-save').addEventListener('click', saveMapLocation);
    document.getElementById('btn-map-search').addEventListener('click', searchAddress);

    document.getElementById('btn-request-permissions').addEventListener('click', checkAndRequestPermissions);
    document.getElementById('btn-close-permissions').addEventListener('click', () => {
        document.getElementById('permissions-modal').classList.add('hidden');
    });

    // Кнопка проверки расстояния
    const btnCheckDistance = document.getElementById('btn-check-distance');
    if (btnCheckDistance) {
        btnCheckDistance.addEventListener('click', checkDistanceToWork);
    }

    // Заметки
    document.getElementById('btn-note-view-edit').addEventListener('click', () => openNoteEdit(noteDateStr));
    document.getElementById('btn-note-view-close').addEventListener('click', closeNoteView);
    document.getElementById('btn-note-edit-save').addEventListener('click', saveNote);
    document.getElementById('btn-note-edit-delete').addEventListener('click', deleteNote);
    document.getElementById('btn-note-edit-cancel').addEventListener('click', closeNoteEdit);

    // Свайп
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

    setupGeofencing();
    processWidgetCommands();
    setInterval(processWidgetCommands, 3000);
    setInterval(pushToWidget, 30000);
}

// --- ПРОВЕРКА РАССТОЯНИЯ ---
async function checkDistanceToWork() {
    if (!settings.workLat || !settings.workLon) {
        alert('Сначала выберите рабочую точку');
        return;
    }

    const GeofencePlugin = window.Capacitor && window.Capacitor.Plugins
        ? window.Capacitor.Plugins.GeofencePlugin
        : null;

    if (!GeofencePlugin) {
        alert('GeofencePlugin недоступен (браузер?)');
        return;
    }

    try {
        const res = await GeofencePlugin.getDistanceToWork({
            lat: settings.workLat,
            lon: settings.workLon
        });
        const distance = Math.round(res.distance);
        alert(`Расстояние до работы: ${distance} м\n(ваши координаты: ${res.lat.toFixed(4)}, ${res.lon.toFixed(4)})`);
    } catch (e) {
        alert('Ошибка: ' + (e.message || e));
    }
}

// --- НАПОМИНАНИЯ ---
async function scheduleReminders() {
    const GeofencePlugin = window.Capacitor && window.Capacitor.Plugins
        ? window.Capacitor.Plugins.GeofencePlugin
        : null;

    if (!GeofencePlugin) {
        console.warn('GeofencePlugin недоступен (браузер)');
        return;
    }

    try {
        const [h1, m1] = (settings.remind1 || '14:00').split(':').map(Number);
        const [h2, m2] = (settings.remind2 || '02:00').split(':').map(Number);

        await GeofencePlugin.scheduleReminders({
            hour1: h1 || 14,
            min1: m1 || 0,
            hour2: h2 || 2,
            min2: m2 || 0
        });
        console.log('Напоминания запланированы:', settings.remind1, settings.remind2);
    } catch (e) {
        console.error('Ошибка планирования напоминаний:', e);
    }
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

        // 🔧 ИСПРАВЛЕНО: было todayStr = formatDate(new Date()) — календарная дата.
        // Теперь getWorkdayStr() — «рабочий день» (до 09:00 = вчера).
        // Это нужно, чтобы синхронизация из виджета в 00:30 применялась к вчерашнему дню,
        // а не к новой календарной дате.
        const workdayStr = getWorkdayStr();

        // 🔧 ИСПРАВЛЕНО: сравниваем json.date с рабочим днём.
        // Плюс — если в payload есть timestamp, проверяем, что он попадает
        // в тот же рабочий день (защита от устаревших данных, если приложение
        // не открывалось несколько дней).
        if (json.date !== workdayStr) return;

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
    pushWidgetData({
        workData,
        settings,
        isAtWork,
        currentAddress: settings.workAddress
    });

    if (settings.workLat && settings.workLon && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
            (position) => {
                const distance = getDistanceFromLatLonInM(
                    settings.workLat, settings.workLon,
                    position.coords.latitude, position.coords.longitude
                );
                const nowAtWork = distance < settings.notifyRadius;
                if (nowAtWork !== isAtWork) {
                    isAtWork = nowAtWork;
                    pushWidgetData({
                        workData,
                        settings,
                        isAtWork,
                        currentAddress: settings.workAddress
                    });
                }
            },
            () => {},
            { enableHighAccuracy: false, maximumAge: 60000 }
        );
    }
}

// --- ОБРАБОТКА КОМАНД ОТ ВИДЖЕТА ---
async function processWidgetCommands() {
    const commands = await consumeWidgetCommands();
    if (!commands || commands.length === 0) return;

    // 🔧 ИСПРАВЛЕНО: было todayStr = formatDate(new Date()) — календарная дата.
    // Теперь getWorkdayStr() — «рабочий день» (до 09:00 = вчера).
    // Это ключевой кейс: в 00:30 команда +12 от виджета должна уйти
    // на вчерашний рабочий день (продолжение ночной смены), а не на новую дату.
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
    document.getElementById('note-view-date').textContent = `Заметка на ${formatDateDisplay(dateStr)}`;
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
    document.getElementById('note-edit-date').textContent = `Заметка на ${formatDateDisplay(dateStr)}`;
    document.getElementById('note-edit-text').value = notes[dateStr] || '';
    document.getElementById('note-view-modal').classList.add('hidden');
    document.getElementById('note-edit-modal').classList.remove('hidden');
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
    } else {
        delete notes[noteDateStr];
    }

    localStorage.setItem('mwh_notes', JSON.stringify(notes));
    closeNoteEdit();
    renderCalendar();
}

function deleteNote() {
    if (!noteDateStr) return;
    delete notes[noteDateStr];
    localStorage.setItem('mwh_notes', JSON.stringify(notes));
    closeNoteEdit();
    renderCalendar();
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

// --- ИСТОРИЯ АДРЕСОВ ---
function renderAddressHistory() {
    const container = document.getElementById('address-history');
    const list = document.getElementById('history-list');

    if (!settings.addressHistory || settings.addressHistory.length === 0) {
        container.style.display = 'none';
        return;
    }

    container.style.display = 'block';
    list.innerHTML = '';

    settings.addressHistory.forEach(addr => {
        const btn = document.createElement('button');
        btn.className = 'btn-cancel';
        btn.style.cssText = 'text-align: left; font-size: 0.75rem; padding: 8px; width: 100%; text-overflow: ellipsis; overflow: hidden; white-space: nowrap;';
        btn.textContent = addr;
        btn.title = addr;

        btn.addEventListener('click', async () => {
            const coords = await getCoordsFromAddress(addr);
            if (coords) {
                settings.workLat = coords.lat;
                settings.workLon = coords.lon;
                settings.workAddress = addr;
                localStorage.setItem('mwh_settings', JSON.stringify(settings));
                updateGeoStatus();
                setupGeofencing();
                alert('Точка восстановлена из истории!');
            } else {
                alert('Не удалось найти координаты.');
            }
        });

        list.appendChild(btn);
    });
}

async function getCoordsFromAddress(address) {
    try {
        const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(address)}&limit=1`, {
            headers: { 'User-Agent': 'WorkHoursTracker/1.0' }
        });
        const data = await response.json();
        if (data && data.length > 0) return { lat: parseFloat(data[0].lat), lon: parseFloat(data[0].lon) };
    } catch (e) { console.error(e); }
    return null;
}

// --- ГЕОЗОНЫ ---
async function setupGeofencing() {
    if (!settings.workLat || !settings.workLon) return;

    const GeofencePlugin = window.Capacitor && window.Capacitor.Plugins
        ? window.Capacitor.Plugins.GeofencePlugin
        : null;

    if (!GeofencePlugin) {
        console.warn('GeofencePlugin недоступен');
        return;
    }

    try {
        await GeofencePlugin.removeAll();
        await GeofencePlugin.register({
            lat: settings.workLat,
            lon: settings.workLon,
            radius: settings.notifyRadius
        });
        console.log('Геофенс зарегистрирован');
    } catch (e) {
        console.error('Ошибка регистрации геофенса:', e);
    }
}

// --- РАЗРЕШЕНИЯ ---
async function checkAndRequestPermissions() {
    if (!window.Capacitor) {
        alert("Это работает только в собранном APK-приложении.");
        return;
    }

    let allGranted = true;

    if (BackgroundGeolocation) {
        try {
            await BackgroundGeolocation.setupGeofencing({
                notifyOnEntry: true,
                notifyOnExit: true,
                backgroundLocation: true
            });
        } catch (e) {
            allGranted = false;
        }
    }

    if (allGranted) {
        document.getElementById('permissions-modal').classList.remove('hidden');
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
            if (notes[todayStr] || noHoursToday) {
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
    return new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0, minimumFractionDigits: 0 }).format(amount);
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

    const radiusRadio = document.querySelector(`input[name="radius"][value="${settings.notifyRadius}"]`);
    if (radiusRadio) radiusRadio.checked = true;

    const remind1 = document.getElementById('remind1-time');
    if (remind1) remind1.value = settings.remind1 || '14:00';
    const remind2 = document.getElementById('remind2-time');
    if (remind2) remind2.value = settings.remind2 || '02:00';

    updateGeoStatus();
    renderAddressHistory();
    document.getElementById('settings-modal').classList.remove('hidden');
}

function closeSettings() {
    document.getElementById('settings-modal').classList.add('hidden');
}

function saveSettings() {
    settings.dayRate = parseInt(document.getElementById('rate-day').value) || 300;
    settings.nightRate = parseInt(document.getElementById('rate-night').value) || 360;
    settings.theme = document.getElementById('theme-select').value;
    settings.dayTextColor = document.getElementById('color-day-text').value;
    settings.dayBgColor = document.getElementById('color-day-bg').value;
    settings.nightTextColor = document.getElementById('color-night-text').value;
    settings.nightBgColor = document.getElementById('color-night-bg').value;

    const selectedRadius = document.querySelector('input[name="radius"]:checked');
    if (selectedRadius) settings.notifyRadius = parseInt(selectedRadius.value);

    const remind1 = document.getElementById('remind1-time');
    if (remind1) settings.remind1 = remind1.value || '14:00';
    const remind2 = document.getElementById('remind2-time');
    if (remind2) settings.remind2 = remind2.value || '02:00';

    localStorage.setItem('mwh_settings', JSON.stringify(settings));
    applyTheme(settings.theme);
    applyColors();
    closeSettings();
    renderCalendar();
    pushToWidget();
    scheduleReminders();

    if (settings.workLat && settings.workLon) setupGeofencing();
}

function clearAllData() {
    if (confirm("Удалить ВСЕ данные за все месяцы?")) {
        workData = {};
        localStorage.removeItem('mwh_data');
        closeSettings();
        renderCalendar();
        pushToWidget();
    }
}

// --- КАРТА ---
function openMapModal() {
    document.getElementById('map-modal').classList.remove('hidden');
    document.getElementById('map-search-input').value = '';

    if (!map) {
        map = L.map('map-container').setView([55.7558, 37.6173], 10);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors' }).addTo(map);
        map.on('click', function(e) { setTempMarker(e.latlng.lat, e.latlng.lng); });
    }

    if (settings.workLat && settings.workLon) {
        setTempMarker(settings.workLat, settings.workLon);
        map.setView([settings.workLat, settings.workLon], 15);
    } else {
        tempLat = null; tempLon = null;
        if (marker) { map.removeLayer(marker); marker = null; }
    }
    setTimeout(() => map.invalidateSize(), 100);
}

function closeMapModal() { document.getElementById('map-modal').classList.add('hidden'); }

function setTempMarker(lat, lon) {
    tempLat = lat; tempLon = lon;
    if (marker) marker.setLatLng([lat, lon]);
    else {
        marker = L.marker([lat, lon], { draggable: true }).addTo(map);
        marker.on('dragend', function() { const pos = marker.getLatLng(); tempLat = pos.lat; tempLon = pos.lng; });
    }
    map.setView([lat, lon], 15);
}

async function searchAddress() {
    const query = document.getElementById('map-search-input').value.trim();
    if (!query) return;
    try {
        const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=1`, { headers: { 'User-Agent': 'WorkHoursTracker/1.0' } });
        const data = await response.json();
        if (data && data.length > 0) setTempMarker(parseFloat(data[0].lat), parseFloat(data[0].lon));
        else alert('Адрес не найден.');
    } catch (error) { alert('Ошибка поиска адреса.'); }
}

async function getAddressFromCoords(lat, lon) {
    try {
        const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`, { headers: { 'User-Agent': 'WorkHoursTracker/1.0' } });
        const data = await response.json();
        return data.display_name || null;
    } catch (error) { return null; }
}

async function saveMapLocation() {
    if (tempLat === null || tempLon === null) { alert('Выберите точку на карте.'); return; }
    settings.workLat = tempLat; settings.workLon = tempLon;
    const statusEl = document.getElementById('geo-status');
    statusEl.textContent = "Определяем адрес...";
    const address = await getAddressFromCoords(tempLat, tempLon);
    settings.workAddress = address || "Адрес не найден";
    if (address && !settings.addressHistory.includes(address)) {
        settings.addressHistory.unshift(address);
        if (settings.addressHistory.length > 5) settings.addressHistory.pop();
    }
    localStorage.setItem('mwh_settings', JSON.stringify(settings));
    updateGeoStatus();
    renderAddressHistory();
    closeMapModal();
    setupGeofencing();
    pushToWidget();
}

function updateGeoStatus() {
    const statusEl = document.getElementById('geo-status');
    if (settings.workLat && settings.workLon) {
        const displayText = settings.workAddress ? settings.workAddress : `Широта: ${settings.workLat.toFixed(4)}, Долгота: ${settings.workLon.toFixed(4)}`;
        statusEl.textContent = displayText;
        statusEl.style.color = "var(--accent-color)";
    } else {
        statusEl.textContent = "Точка не установлена";
        statusEl.style.color = "var(--text-muted)";
    }
}

// --- ФУНКЦИЯ РАССТОЯНИЯ ---
function getDistanceFromLatLonInM(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * (Math.PI / 180);
    const dLon = (lon2 - lon1) * (Math.PI / 180);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c * 1000;
}

document.addEventListener('DOMContentLoaded', init);