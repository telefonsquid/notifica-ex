import { createHash, randomBytes } from 'node:crypto';

// Keys and links that open something to whoever holds them | long and random, so a plain hash is enough to keep them safe at rest

export function newSecret(bytes = 24) {
    return randomBytes(bytes).toString('base64url')
}

export function hashOf(secret: string) {
    return createHash('sha256').update(secret).digest('hex')
}
