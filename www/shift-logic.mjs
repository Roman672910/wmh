// --- ЛОГИКА СМЕН ПО ВРЕМЕНИ ---
// День: 09:00 - 21:00
// Ночь: 21:00 - 09:00

/**
 * Возвращает тип смены по текущему времени.
 * @returns {'day' | 'night'}
 */
export function getShiftByTime(date = new Date()) {
    const hour = date.getHours();
    // Ночь: с 21:00 до 09:00 (включительно 21, исключая 9)
    // День: с 09:00 до 21:00
    return (hour >= 21 || hour < 9) ? 'night' : 'day';
}

/**
 * Возвращает человекочитаемое название смены.
 * @param {'day' | 'night'} shift
 * @returns {string}
 */
export function getShiftLabel(shift) {
    return shift === 'night' ? 'Ночь' : 'День';
}

// 🔧 ДОБАВЛЕНО: логика «рабочего дня»
// Рабочий день — это дата, к которой относится смена.
// Дневная смена (09:00–21:00) → сегодняшняя дата.
// Ночная смена (21:00–09:00) → дата начала смены:
//   - если сейчас 21:00–23:59 → сегодняшняя дата (смена началась сегодня)
//   - если сейчас 00:00–08:59 → вчерашняя дата (смена началась вчера)
// Граница — 09:00. До 09:00 это продолжение вчерашнего рабочего дня.
/**
 * Возвращает дату «рабочего дня» для указанного момента времени.
 * @param {Date} date
 * @returns {Date}
 */
export function getWorkdayDate(date = new Date()) {
    const d = new Date(date);
    if (d.getHours() < 9) {
        // до 09:00 — продолжение вчерашнего рабочего дня
        d.setDate(d.getDate() - 1);
    }
    return d;
}

/**
 * Возвращает строку «рабочего дня» в формате YYYY-MM-DD.
 * @param {Date} date
 * @returns {string}
 */
export function getWorkdayStr(date = new Date()) {
    const d = getWorkdayDate(date);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}
// 🔧 КОНЕЦ ДОБАВЛЕНИЯ