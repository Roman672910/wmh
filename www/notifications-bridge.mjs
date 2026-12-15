// --- МОСТ ДЛЯ УВЕДОМЛЕНИЙ О ЗАМЕТКАХ ---
const NotificationPlugin = (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins)
    ? window.Capacitor.Plugins.NotificationPlugin
    : null;

export async function requestNotificationPermission() {
    if (!NotificationPlugin) return false;
    try {
        const res = await NotificationPlugin.requestPermission();
        return !!(res && res.granted);
    } catch (e) {
        console.warn('[NotificationBridge] requestPermission error:', e);
        return false;
    }
}

export async function scheduleNoteNotification(dateStr, text, remindTime, icon) {
    if (!NotificationPlugin) return;
    try {
        const [h, m] = (remindTime || '09:00').split(':').map(Number);
        await NotificationPlugin.schedule({
            date: dateStr,
            text: text || '',
            icon: icon || '📝',
            hour: isNaN(h) ? 9 : h,
            minute: isNaN(m) ? 0 : m
        });
    } catch (e) {
        console.warn('[NotificationBridge] schedule error:', e);
    }
}

export async function cancelNoteNotification(dateStr) {
    if (!NotificationPlugin) return;
    try {
        await NotificationPlugin.cancel({ date: dateStr });
    } catch (e) {
        console.warn('[NotificationBridge] cancel error:', e);
    }
}

export async function syncAllNoteNotifications(notes, notesIcons, remindTime) {
    if (!NotificationPlugin) return;
    try {
        for (const dateStr in notes) {
            const icon = (notesIcons && notesIcons[dateStr]) || '📝';
            await scheduleNoteNotification(dateStr, notes[dateStr], remindTime, icon);
        }
    } catch (e) {
        console.warn('[NotificationBridge] syncAll error:', e);
    }
}