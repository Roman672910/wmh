// --- МОСТ ДЛЯ ПЕРЕДАЧИ ДАННЫХ ВИДЖЕТУ ---
import { getShiftByTime, getWorkdayStr } from './shift-logic.mjs';

const WidgetBridge = (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins)
    ? window.Capacitor.Plugins.WidgetBridgePlugin
    : null;

const GROUP = 'mwh_widget';
const WIDGET_KEY = 'widget_data';
const COMMANDS_KEY = 'widget_commands';

let widgetsRegistered = false;

async function ensureWidgetsRegistered() {
    if (widgetsRegistered || !WidgetBridge) return;
    try {
        await WidgetBridge.setRegisteredWidgets({
            widgets: ['com.mwh.app.WorkWidgetProvider']
        });
        widgetsRegistered = true;
    } catch (e) {
        console.warn('[WidgetBridge] setRegisteredWidgets error:', e);
    }
}

function buildNotesPreview(notes, notesIcons, notesRead) {
    const result = [];
    const todayStr = getWorkdayStr();

    if (notes && notes[todayStr]) {
        const day = parseInt(todayStr.slice(8, 10), 10);
        result.push({
            day,
            isToday: true,
            color: '#4caf50',
            date: todayStr,
            icon: (notesIcons && notesIcons[todayStr]) || '📝',
            isRead: !!(notesRead && notesRead[todayStr])
        });
    }

    if (result.length < 3) {
        const [ty, tm, td] = todayStr.split('-').map(Number);
        const startDate = new Date(ty, tm - 1, td);
        startDate.setDate(startDate.getDate() + 1);

        for (let i = 0; i < 365 && result.length < 3; i++) {
            const d = new Date(startDate);
            d.setDate(d.getDate() + i);
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');
            const dateStr = y + '-' + m + '-' + day;

            if (notes && notes[dateStr]) {
                result.push({
                    day: d.getDate(),
                    isToday: false,
                    color: '#888888',
                    date: dateStr,
                    icon: (notesIcons && notesIcons[dateStr]) || '📝',
                    isRead: !!(notesRead && notesRead[dateStr])
                });
            }
        }
    }

    return result;
}

export async function pushWidgetData({ workData, settings, notes, notesIcons, notesRead }) {
    if (!WidgetBridge) {
        console.log('[WidgetBridge] Плагин недоступен (браузер).');
        return;
    }

    try {
        await ensureWidgetsRegistered();

        const now = new Date();
        const todayStr = getWorkdayStr(now);
        const calendarDateStr = formatDate(now);
        const monthPrefix = todayStr.substring(0, 7);

        const today = workData[todayStr] || { day: 0, night: 0 };
        const dayHours = today.day || 0;
        const nightHours = today.night || 0;

        let totalDayHours = 0;
        let totalNightHours = 0;
        for (const dateKey in workData) {
            if (!dateKey.startsWith(monthPrefix)) continue;
            const entry = workData[dateKey];
            totalDayHours += entry.day || 0;
            totalNightHours += entry.night || 0;
        }

        const totalEarnings = (totalDayHours * settings.dayRate) + (totalNightHours * settings.nightRate);
        const hasHoursToday = dayHours > 0 || nightHours > 0;
        const shiftByTime = getShiftByTime();

        const notesPreview = buildNotesPreview(notes, notesIcons, notesRead);

        const payload = {
            date: calendarDateStr,
            workday: todayStr,
            dayHours: dayHours,
            nightHours: nightHours,
            totalDayHours: totalDayHours,
            totalNightHours: totalNightHours,
            totalEarnings: totalEarnings,
            hasHoursToday: hasHoursToday,
            shiftByTime: shiftByTime,
            widgetOpacity: settings.widgetOpacity || 80,
            dayRate: settings.dayRate,
            nightRate: settings.nightRate,
            notesPreview: notesPreview,
            timestamp: now.getTime()
        };

        await WidgetBridge.setItem({
            group: GROUP,
            key: WIDGET_KEY,
            value: JSON.stringify(payload)
        });

        try {
            await WidgetBridge.setItem({
                group: GROUP,
                key: 'notes_all',
                value: JSON.stringify(notes || {})
            });
        } catch (e) {
            console.warn('[WidgetBridge] notes_all setItem error:', e);
        }

        try {
            await WidgetBridge.reloadAllTimelines();
        } catch (e) {
            console.warn('[WidgetBridge] reloadAllTimelines error:', e);
        }

        console.log('[WidgetBridge] Данные отправлены:', payload);
    } catch (e) {
        console.error('[WidgetBridge] Ошибка отправки:', e);
    }
}

export async function consumeWidgetCommands() {
    if (!WidgetBridge) return [];
    try {
        await ensureWidgetsRegistered();

        const result = await WidgetBridge.getItem({
            group: GROUP,
            key: COMMANDS_KEY
        });
        const raw = result && result.results ? result.results : '';
        if (!raw) return [];

        let commands = [];
        try {
            commands = JSON.parse(raw);
            if (!Array.isArray(commands)) commands = [];
        } catch (e) {
            commands = [];
        }

        await WidgetBridge.removeItem({
            group: GROUP,
            key: COMMANDS_KEY
        });

        return commands;
    } catch (e) {
        console.error('[WidgetBridge] Ошибка чтения команд:', e);
        return [];
    }
}

function formatDate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
}