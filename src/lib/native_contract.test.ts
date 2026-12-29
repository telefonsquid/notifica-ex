import { SNOOZE_CHOICES } from '#lib/reminders/reminders.ts';
import { HEARTBEAT, LOOK_BACK, type Cursor, type Dismissal } from '#lib/server/app_stream.ts';
import type { AppSchedule, Push } from '#lib/server/push.ts';
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

// The service worker and the Android app read what the server sends without sharing its types | satisfies ties each name to the server's type, so a rename there fails the type check and one in the app fails here

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
const ANDROID = 'src-tauri/gen/android/app/src/main/java/ex/notifica/app'

const worker = read('static/push-worker.js')
const notifier = read(`${ANDROID}/ReminderNotifier.kt`)
const service = read(`${ANDROID}/ReminderService.kt`)
const activity = read(`${ANDROID}/MainActivity.kt`)
const delivery = read(`${ANDROID}/ReminderDelivery.kt`)

describe('reminder pushes', () => {

    const shown = ['id', 'title', 'message', 'click', 'done', 'snooze'] satisfies (keyof Push)[]
    const shownInApp = [...shown, 'reschedule'] satisfies (keyof Push)[]

    test.each(shown)('the worker reads %s', (field) => {
        expect(worker).toContain(`push.${field}`)
    })

    test.each(shownInApp)('the app reads %s', (field) => {
        expect(notifier).toContain(`"${field}"`)
    })

    test('stream and alarms tell the same reminder time apart by its slot', () => {
        const slot = 'slot' satisfies keyof Push
        expect(notifier).toContain(`"${slot}"`)
        expect(delivery).toContain(`"${slot}"`)
    })

    test.each(['path', 'signature'] satisfies (keyof NonNullable<Push['done'] & Push['snooze']>)[])('the app answers a button with its %s', (field) => {
        expect(notifier).toContain(`link.getString("${field}")`)
    })

    test.each(['entries', 'settled'] satisfies (keyof AppSchedule)[])('the app reads %s from its schedule', (field) => {
        expect(delivery).toContain(`"${field}"`)
    })

    test.each(['cursor', 'dismiss'] satisfies (keyof Cursor | keyof Dismissal)[])('the app reads %s from its stream', (field) => {
        expect(service).toContain(`"${field}"`)
    })

    test.each([...SNOOZE_CHOICES])('the worker and the app offer snoozing by %s', (choice) => {
        expect(worker).toContain(`'${choice}'`)
        expect(notifier).toContain(`"${choice}"`)
    })

    test('the server reports settled times for as long as the app keeps missed ones', () => {
        const [, factors] = delivery.match(/MISSED_KEEP = ([\d *]+)L/) ?? []
        const kept = factors.split('*').reduce((product, factor) => product * Number(factor), 1)
        expect(LOOK_BACK).toBeGreaterThanOrEqual(kept)
    })

    test('the app waits longer than two heartbeats before it calls the stream dead', () => {
        const timeout = Number(service.match(/READ_TIMEOUT = ([\d_]+)/)?.[1].replaceAll('_', ''))
        expect(timeout).toBeGreaterThan(2 * HEARTBEAT)
    })

})

describe('Android bridge', () => {

    const exposed = [...activity.matchAll(/@JavascriptInterface\s+fun (\w+)/g)].map((match) => match[1])
    const typed = [...read('src/lib/android.ts').matchAll(/^\s{12}(\w+)\??\(/gm)].map((match) => match[1])
    const connect = [...read('src-tauri/connect/index.html').matchAll(/NotificaAndroid\?\.(\w+)/g)].map((match) => match[1])

    // The patterns above read source, an empty list would skip every case below
    test('both sides call the bridge', () => {
        expect(typed.length).toBeGreaterThan(0)
        expect(connect.length).toBeGreaterThan(0)
    })

    test.each([...typed, ...connect])('MainActivity offers %s', (name) => {
        expect(exposed).toContain(name)
    })

    test('the event the pages listen to is the one MainActivity sends', () => {
        expect(read('src/lib/android.ts')).toContain(`addEventListener('notifica-android'`)
        expect(activity).toContain(`new Event('notifica-android')`)
    })

})
