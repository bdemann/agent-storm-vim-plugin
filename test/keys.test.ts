import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {createHintLabels, describeKeys, matchKeys, parseKeys, toVimKey} from '../src/keys.ts';

function press(key: string, modifiers: Partial<Record<'ctrl' | 'alt' | 'meta' | 'shift', boolean>> = {}) {
    return {
        key,
        ctrlKey: !!modifiers.ctrl,
        altKey: !!modifiers.alt,
        metaKey: !!modifiers.meta,
        shiftKey: !!modifiers.shift,
    };
}

describe('toVimKey', () => {
    it('names plain and shifted characters by the character', () => {
        assert.equal(toVimKey(press('j')), 'j');
        assert.equal(toVimKey(press('G', {shift: true})), 'G');
        assert.equal(toVimKey(press('?', {shift: true})), '?');
    });
    it('names modified and special keys in angle brackets', () => {
        assert.equal(toVimKey(press('w', {ctrl: true})), '<C-w>');
        assert.equal(toVimKey(press('W', {ctrl: true, shift: true})), '<C-S-w>');
        assert.equal(toVimKey(press('Escape')), '<Esc>');
        assert.equal(toVimKey(press('Tab', {shift: true})), '<S-Tab>');
        assert.equal(toVimKey(press('\\', {ctrl: true})), '<C-Bslash>');
    });
    it('ignores modifier-only presses', () => {
        assert.equal(toVimKey(press('Shift', {shift: true})), undefined);
        assert.equal(toVimKey(press('Control', {ctrl: true})), undefined);
    });
});

describe('parseKeys', () => {
    it('splits bracketed and plain keys', () => {
        assert.deepEqual(parseKeys('<C-w>jgg'), [
            '<C-w>',
            'j',
            'g',
            'g',
        ]);
    });
});

describe('matchKeys', () => {
    const bindings = {
        j: 'down',
        gg: 'top',
        gt: 'nextTab',
        '0': 'start',
        '<C-w>j': 'paneDown',
    };
    it('matches a single key', () => {
        assert.deepEqual(matchKeys({typed: ['j'], bindings}), {
            kind: 'match',
            action: 'down',
            count: undefined,
        });
    });
    it('waits on a prefix', () => {
        assert.deepEqual(matchKeys({typed: ['g'], bindings}), {kind: 'pending'});
        assert.deepEqual(matchKeys({typed: ['<C-w>'], bindings}), {kind: 'pending'});
    });
    it('reads a count', () => {
        assert.deepEqual(matchKeys({typed: ['1', '2', 'j'], bindings}), {
            kind: 'match',
            action: 'down',
            count: 12,
        });
        assert.deepEqual(matchKeys({typed: ['3'], bindings}), {kind: 'pending'});
        assert.deepEqual(matchKeys({typed: ['1', '0', 'g', 't'], bindings}), {
            kind: 'match',
            action: 'nextTab',
            count: 10,
        });
    });
    it('treats a leading zero as a key', () => {
        assert.deepEqual(matchKeys({typed: ['0'], bindings}), {
            kind: 'match',
            action: 'start',
            count: undefined,
        });
    });
    it('rejects unknown sequences', () => {
        assert.deepEqual(matchKeys({typed: ['g', 'x'], bindings}), {kind: 'none'});
        assert.deepEqual(matchKeys({typed: ['z'], bindings}), {kind: 'none'});
    });
});

describe('createHintLabels', () => {
    it('uses single characters while they suffice', () => {
        assert.deepEqual(createHintLabels(3, 'abc'), [
            'a',
            'b',
            'c',
        ]);
    });
    it('uses equal-length labels, none a prefix of another', () => {
        const labels = createHintLabels(5, 'abc');
        assert.equal(labels.length, 5);
        assert.ok(labels.every((label) => label.length === 2));
        assert.equal(new Set(labels).size, 5);
    });
    it('handles none', () => {
        assert.deepEqual(createHintLabels(0), []);
    });
});

describe('describeKeys', () => {
    it('spells out vim notation', () => {
        assert.equal(describeKeys('<C-h>'), 'Ctrl+H');
        assert.equal(describeKeys('<C-w>h'), 'Ctrl+W h');
        assert.equal(describeKeys('G'), 'Shift+G');
        assert.equal(describeKeys('gg'), 'g g');
        assert.equal(describeKeys('<C-Bslash><C-n>'), 'Ctrl+\\ Ctrl+N');
        assert.equal(describeKeys('<CR>'), 'Enter');
        assert.equal(describeKeys('?'), '?');
    });
});
