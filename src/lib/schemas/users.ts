import { LIMITS, MB } from '#lib/schema_limits.ts';
import { idSchema, limitedText, type RecordModel } from '#lib/schemas/base.ts';
import { noteColorSchema, type NoteColor } from '#lib/schemas/notes.ts';
import { BAR_KEYS } from '#lib/selection_bar.ts';
import z from 'zod';

// FILE LIMITS =============================================
const uploadBytesSchema = z.number().int().min(MB, 'A size limit must be at least 1 MB.').max(LIMITS.UPLOAD_BYTES, `A file must not be larger than ${LIMITS.UPLOAD_BYTES / MB} MB.`);
const storageBytesSchema = z.number().int().min(0).max(LIMITS.STORAGE_BYTES);
const noteCharsSchema = z.number().int()
    .min(LIMITS.NOTE_BODY_MIN, `Notes must be allowed at least ${LIMITS.NOTE_BODY_MIN} characters.`)
    .max(LIMITS.NOTE_BODY, `Notes can be allowed at most ${LIMITS.NOTE_BODY} characters.`);

// What one account may do with files and text
export type FileLimits = z.infer<typeof fileLimitsSchema>;
export type LimitOverrides = Partial<FileLimits>;
const fileLimitsSchema = z.object({
    attachments: z.boolean(),           // May attach files besides images
    attachmentBytes: uploadBytesSchema, // One attachment
    imageBytes: uploadBytesSchema,      // One image
    storageBytes: storageBytesSchema,   // Everything on the notes they own
    noteChars: noteCharsSchema,         // The text of one note
    aiAccess: z.boolean()               // May reach their notes through API keys and the MCP server
});

export const defaultLimitChangesSchema = fileLimitsSchema.partial();

// Null hands that limit back to the default
export const userLimitChangesSchema = z.object({
    attachments: fileLimitsSchema.shape.attachments.nullable(),
    attachmentBytes: uploadBytesSchema.nullable(),
    imageBytes: uploadBytesSchema.nullable(),
    storageBytes: storageBytesSchema.nullable(),
    noteChars: noteCharsSchema.nullable(),
    aiAccess: fileLimitsSchema.shape.aiAccess.nullable()
} satisfies Record<keyof FileLimits, z.ZodType>).partial();



// USER ===================================================================
export const userStateSchema = z.enum(['active', 'inactive']);

export type AuthorizationLevel = z.infer<typeof authorizationLevelSchema>;
const authorizationLevelSchema = z.enum(['user', 'admin']);

// Where this user's reminders get published
const ntfyTopicSchema = limitedText('Topic', LIMITS.NTFY_TOPIC)
    .regex(/^[-_A-Za-z0-9]*$/, 'Topic may only contain letters, numbers, underscores and dashes.');

export const userInputSchema = z.object({
    name: z.string()
        .min(1, 'Name is required')
        .max(LIMITS.USER_NAME, `Name must be less than ${LIMITS.USER_NAME} characters`)
        .trim(),
    email: z.email('Invalid email address')
        .min(1, 'Email is required')
        .max(LIMITS.USER_EMAIL, `Email must be less than ${LIMITS.USER_EMAIL} characters`)
        .trim()
        .toLowerCase(),
    authorizationLevel: authorizationLevelSchema
});

export const userEditSchema = userInputSchema.extend({ id: idSchema });

export type User = RecordModel & z.infer<typeof userInputSchema> & {
    state: z.infer<typeof userStateSchema>;
    emailVisibility: boolean;
    verified: boolean;
    password?: string;
    passwordConfirm?: string;
    'tokenKey:autogenerate'?: string;
    ntfyTopic?: string;
    ntfyPaused?: boolean;
    appPaused?: boolean;
    appResumed?: string;        // What the phones missed before this stays missed
    limits?: LimitOverrides | null;
    streamEpoch?: number;
    noteLock?: NoteLock | null;
    noteColor?: NoteColor;      // New notes start with it
    checkedLast?: boolean;      // Checked items move to the end of their list
    remindersStay?: boolean;    // Notes keep their place when a reminder goes off, unset they move to the top
    selectionBar?: string[] | null;     // Actions the selection bar shows, null for the default set
}

// ACCOUNT SETTINGS | what someone sets for themself, on every device
export const accountSettingsSchema = z.object({
    noteColor: noteColorSchema,
    checkedLast: z.boolean(),
    remindersStay: z.boolean(),
    selectionBar: z.array(z.enum(BAR_KEYS)).max(BAR_KEYS.length),
    ntfyTopic: ntfyTopicSchema,
    ntfyPaused: z.boolean(),
    appPaused: z.boolean()          // Holds for the whole account, so a browser can silence the phones too
}).partial()
export type AccountSettings = z.infer<typeof accountSettingsSchema>

// NOTE LOCK | the key of locked notes, itself locked by the account password
export type NoteLock = z.infer<typeof noteLockSchema>;
export const base64url = (length: number) => z.string().length(length).regex(/^[\w-]+$/)
export const noteLockSchema = z.object({
    id: base64url(12),                                  // Sealed bodies name the key they need
    salt: base64url(22),
    iterations: z.number().int().min(100_000).max(10_000_000),
    iv: base64url(16),
    key: base64url(64)                                  // The note key, encrypted with one derived from the password
});

// What the user admin gets to see of every account
export type UserSummary = Pick<User, 'id' | 'name' | 'email' | 'authorizationLevel' | 'state'>;



// PUSH ===================================================================

// One browser that wants reminders | https only, the server posts to this address
export const pushSubscriptionSchema = z.object({
    endpoint: z.url({ protocol: /^https$/ }).max(LIMITS.PUSH_ENDPOINT),
    p256dh: limitedText('Key', LIMITS.PUSH_P256DH),
    auth: limitedText('Key', LIMITS.PUSH_AUTH),
});

export type PushSubscriptionRecord = RecordModel & z.infer<typeof pushSubscriptionSchema> & { owner: string }



// LOGIN ===================================================================
export const loginInputSchema = z.object({
    email: userInputSchema.shape.email,
    password: limitedText('Password', LIMITS.PASSWORD).min(1, 'Password is required')
});

const newPasswordSchema = z.string()
    .min(LIMITS.PASSWORD_MIN, `Password must be at least ${LIMITS.PASSWORD_MIN} characters`)
    .max(LIMITS.PASSWORD, `Password must be less than ${LIMITS.PASSWORD} characters`);

export const changePasswordSchema = z.object({
    oldPassword: loginInputSchema.shape.password,
    password: newPasswordSchema,
    noteLock: noteLockSchema.nullable()                 // Locked again with the new password, null while nothing is locked
});

export const startNoteLockSchema = z.object({
    password: loginInputSchema.shape.password,
    noteLock: noteLockSchema
});

export const setPasswordSchema = z.object({
    token: limitedText('Link', LIMITS.RESET_TOKEN).min(1, 'This link is incomplete.'),
    password: newPasswordSchema,
    passwordConfirm: limitedText('Password', LIMITS.PASSWORD)
}).refine((data) => data.password === data.passwordConfirm, { message: 'Passwords do not match', path: ['passwordConfirm'] });
