import { describe, expect, test } from 'bun:test';
import { broadcast, dismiss, endStreams, streamFor } from '#lib/server/app_stream.ts';
import type { Push } from '#lib/server/push.ts';

const USER = 'stream-test'
const push = { title: 'a push' } as unknown as Push

// Reads like a phone | until() waits for that many lines, all() for the end of the stream
function phone(stream: ReadableStream<Uint8Array>) {
    const reader = stream.getReader()
    const decoder = new TextDecoder()
    let text = ''
    const lines = () => text.split('\n').filter(Boolean).map((line) => JSON.parse(line))

    async function read(enough: () => boolean) {
        while(!enough()){
            const { done, value } = await reader.read()
            if(done) break
            text += decoder.decode(value, { stream: true })
        }
        return lines()
    }

    return { until: (count: number) => read(() => lines().length >= count), all: () => read(() => false) }
}

describe('the phone stream', () => {
    test('sends the cursor, then what was missed', async () => {
        const stream = streamFor(USER, 'cursor', async () => [push])
        const reader = phone(stream)
        await reader.until(2)
        endStreams(USER)
        expect(await reader.all()).toEqual([{ cursor: 'cursor' }, push])
    })

    test('a catch up that fails ends the stream', async () => {
        const stream = streamFor(USER, 'cursor', async () => { throw new Error('database gone') })
        expect(await phone(stream).all()).toEqual([{ cursor: 'cursor' }])
        expect(broadcast(USER, push)).toBe(0)
    })

    test('a hang up during the catch up does not throw', async () => {
        let answer = (pushes: Push[]) => { void pushes }
        const stream = streamFor(USER, 'cursor', () => new Promise((resolve) => { answer = resolve }))
        const reader = phone(stream)
        await reader.until(1)

        endStreams(USER)
        answer([push])
        expect(await reader.all()).toEqual([{ cursor: 'cursor' }])
    })

    test('times checked off elsewhere go out as one line', async () => {
        const stream = streamFor(USER, 'cursor', async () => [])
        const reader = phone(stream)
        await reader.until(1)

        expect(dismiss(USER, [])).toBe(0)
        expect(dismiss(USER, ['reminder@1', 'reminder@2'])).toBe(1)
        endStreams(USER)
        expect(await reader.all()).toEqual([{ cursor: 'cursor' }, { dismiss: ['reminder@1', 'reminder@2'] }])
    })

    test('a phone that left hears nothing more', async () => {
        const reader = streamFor(USER, 'cursor', async () => []).getReader()
        await reader.read()
        await reader.cancel()

        expect(broadcast(USER, push)).toBe(0)
    })
})
