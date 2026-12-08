import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {findLineBounds, findWordStartBefore} from '../src/text.ts';

describe('findLineBounds', () => {
    it('finds a single line', () => {
        assert.deepEqual(findLineBounds('  hello', 4), {start: 0, end: 7, firstNonBlank: 2});
    });
    it('finds a middle line', () => {
        const text = 'one\n\ttwo\nthree';
        assert.deepEqual(findLineBounds(text, 6), {start: 4, end: 8, firstNonBlank: 5});
    });
    it('treats a caret at a line start as on that line', () => {
        assert.deepEqual(findLineBounds('one\ntwo', 4), {start: 4, end: 7, firstNonBlank: 4});
        assert.deepEqual(findLineBounds('\nabc', 0), {start: 0, end: 0, firstNonBlank: 0});
    });
    it('handles empty text', () => {
        assert.deepEqual(findLineBounds('', 0), {start: 0, end: 0, firstNonBlank: 0});
    });
});

describe('findWordStartBefore', () => {
    it('deletes back over spaces then one word', () => {
        assert.equal(findWordStartBefore('hello world  ', 13), 6);
        assert.equal(findWordStartBefore('hello world', 11), 6);
    });
    it('treats punctuation runs as their own word', () => {
        assert.equal(findWordStartBefore('call(foo)', 9), 8);
        assert.equal(findWordStartBefore('a --', 4), 2);
    });
    it('stops at the start', () => {
        assert.equal(findWordStartBefore('word', 4), 0);
        assert.equal(findWordStartBefore('', 0), 0);
    });
});
