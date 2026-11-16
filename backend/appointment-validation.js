function isValidAppointmentDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

    const parsedDate = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== value) return false;

    const today = new Date();
    const todayString = [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, '0'),
        String(today.getDate()).padStart(2, '0')
    ].join('-');

    return value >= todayString;
}

function getLocalDateString(date) {
    return [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, '0'),
        String(date.getDate()).padStart(2, '0')
    ].join('-');
}

function resolveAppointmentDate(text, referenceDate = new Date()) {
    if (typeof text !== 'string') return null;

    const explicitDate = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
    if (explicitDate) return isValidAppointmentDate(explicitDate) ? explicitDate : null;

    const normalizedText = text.toLowerCase();
    if (/\b(?:today|aaj)\b|आज/.test(normalizedText)) return getLocalDateString(referenceDate);

    if (/\b(?:tomorrow|kal)\b|कल/.test(normalizedText)) {
        const tomorrow = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate() + 1);
        return getLocalDateString(tomorrow);
    }

    return null;
}

function getCurrentDateTimeContext(date = new Date()) {
    const localTime = [
        String(date.getHours()).padStart(2, '0'),
        String(date.getMinutes()).padStart(2, '0')
    ].join(':');
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'server local time';
    return `Current local date/time (${timeZone}): ${getLocalDateString(date)} ${localTime}`;
}

module.exports = { isValidAppointmentDate, resolveAppointmentDate, getCurrentDateTimeContext };