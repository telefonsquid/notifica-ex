import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { PB_VERSION_ROUTE } from '#lib/server/pocketbase_routes.ts';

const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8')

describe('PocketBase version', () => {

    test('the hook serves the route the About page asks', () => {
        expect(read('pocketbase/cronjobs/about.pb.js')).toContain(`"${PB_VERSION_ROUTE}"`)
    })

    test('the image hands its version to the hook', () => {
        expect(read('pocketbase/Dockerfile')).toContain('ENV PB_VERSION=')
        expect(read('pocketbase/cronjobs/about.pb.js')).toContain('$os.getenv("PB_VERSION")')
    })

})
