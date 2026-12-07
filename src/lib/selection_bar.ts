/*
    What the selection bar offers. Each account picks its own set in Settings, the rest stays in the right click menu.
*/

export const BAR_ACTIONS = [
    { key: 'color', name: 'Color' },
    { key: 'labels', name: 'Labels' },
    { key: 'pin', name: 'Pin' },
    { key: 'reminders', name: 'Remove reminders' },
    { key: 'duplicate', name: 'Duplicate' },
    { key: 'stack', name: 'Stack' },
    { key: 'unstack', name: 'Unstack' },
    { key: 'lock', name: 'Lock' },
    { key: 'archive', name: 'Archive' },
    { key: 'delete', name: 'Delete' },
    { key: 'selectAll', name: 'Select all' }
] as const

export type BarAction = typeof BAR_ACTIONS[number]['key']

export const BAR_KEYS = BAR_ACTIONS.map((action) => action.key) as [BarAction, ...BarAction[]]

const LEFT_OUT: BarAction[] = ['pin', 'reminders', 'unstack', 'selectAll']
export const DEFAULT_BAR = BAR_KEYS.filter((key) => !LEFT_OUT.includes(key))

// An account that never picked gets the default, unknown keys from a newer server drop out
export const barActions = (stored: string[] | null | undefined): BarAction[] => stored ? BAR_KEYS.filter((key) => stored.includes(key)) : DEFAULT_BAR
