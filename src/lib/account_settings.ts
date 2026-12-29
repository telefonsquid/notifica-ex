import { invalidateAll } from '$app/navigation';
import { safeAction } from '#lib/safe_action.ts';
import type { AccountSettings } from '#lib/schemas/users.ts';
import { setAccountSettings } from '#api/settings.remote.ts';

// Stores them and lets the page follow | false once the server refused
export async function saveSettings(changes: AccountSettings): Promise<boolean> {
    if(!await safeAction(setAccountSettings(changes))) return false
    await invalidateAll()
    return true
}
