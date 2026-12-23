// What the server said went wrong, a failed remote function carries it in its body
export function serverMessage(err: unknown): string | undefined {
    return (err as { body?: { message?: string } } | null)?.body?.message
}
