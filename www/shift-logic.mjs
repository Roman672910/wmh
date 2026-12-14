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