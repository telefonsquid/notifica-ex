// Moments as PocketBase stores them, and the timezones they are read in

// How PocketBase writes a time | filters compare it as text, so an ISO time would sort wrong against stored ones
export function pbTime(date: Date) {
    return date.toISOString().replace('T', ' ')
}

// Reads both pocketbase dates and iso strings | empty or broken ones come back as null
export function parseTimestamp(value: string | undefined | null): Date | null {
    if(!value) return null
    const date = new Date(value.replace(' ', 'T'))
    return isNaN(date.getTime()) ? null : date
}

export const localTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

export function isTimezone(zone: string): boolean {
    try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true }
    catch { return false }
}
