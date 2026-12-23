import { freeName } from '#lib/free_name.ts';
import { expect, test } from 'bun:test';

test('a new label or view skips names already taken, in any case', () => {
    expect(freeName('Label', [])).toBe('Label 1')
    expect(freeName('Label', [{ name: 'Work' }, { name: 'label 3' }])).toBe('Label 4')
})
