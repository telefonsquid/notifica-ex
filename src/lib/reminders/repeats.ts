// What a rule can be made of | the schema and the recurrence engine both build on it
export const REPEATS = ['never', 'minutes', 'hours', 'days', 'weeks', 'weekdays', 'months', 'years'] as const

// Monday first, as on the picker
export const WEEKDAY_CODES = ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'] as const
