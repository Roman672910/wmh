// --- МОСТ ДЛЯ ПЕРЕДАЧИ ДАННЫХ ВИДЖЕТУ ---
import { getShiftByTime } from './shift-logic.mjs';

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

export async function pushWidgetData({ workData, settings, isAtWork, currentAddress }) {
    if (!WidgetBridge) {
        console.log('[WidgetBridge] Плагин недоступен (браузер).');
        return;
    }

    try {
        await ensureWidgetsRegistered();

        const now = new Date();
        const todayStr = formatDate(now);
        const monthPrefix = todayStr.substring(0, 7); // "YYYY-MM"

        const today = workData[todayStr] || { day: 0, night: 0 };
        const dayHours = today.day || 0;
        const nightHours = today.night || 0;

        // Считаем общие часы за текущий месяц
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

        const payload = {
            date: todayStr,
            dayHours: dayHours,
            nightHours: nightHours,
            totalDayHours: totalDayHours,
            totalNightHours: totalNightHours,
            totalEarnings: totalEarnings,
            hasHoursToday: hasHoursToday,
            isAtWork: !!isAtWork,
            shiftByTime: shiftByTime,
            address: currentAddress || '',
            widgetOpacity: settings.widgetOpacity || 80,
            dayRate: settings.dayRate,
            nightRate: settings.nightRate
        };

        await WidgetBridge.setItem({
            group: GROUP,
            key: WIDGET_KEY,
            value: JSON.stringify(payload)
        });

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
    return `${y}-${m}-${d}`;
}