/** Where vim's insert commands put the caret in a block of text, by its line structure. */

export type LineBounds = Readonly<{
    /** Index of the line's first character. */
    start: number;
    /** Index just past the line's last character, before its newline. */
    end: number;
    /** Index of the line's first character that isn't a space or tab, or `end`. */
    firstNonBlank: number;
}>;

/** The bounds of the line holding index `caret` in `text`. */
export function findLineBounds(text: string, caret: number): LineBounds {
    const clamped = Math.min(Math.max(caret, 0), text.length);
    const start = clamped === 0 ? 0 : text.lastIndexOf('\n', clamped - 1) + 1;
    const newline = text.indexOf('\n', clamped);
    const end = newline < 0 ? text.length : newline;
    const indent = text.slice(start, end).match(/^[ \t]*/)?.[0].length ?? 0;
    return {
        start,
        end,
        firstNonBlank: start + indent,
    };
}

/**
 * Where vim's insert-mode `<C-w>` stops deleting backward from `caret`: past any spaces, then past
 * one run of word characters, or of other non-space characters.
 */
export function findWordStartBefore(text: string, caret: number): number {
    let index = Math.min(Math.max(caret, 0), text.length);
    while (index > 0 && /\s/.test(text[index - 1] || '')) {
        index--;
    }
    const isWord = /\w/.test(text[index - 1] || '');
    while (
        index > 0 &&
        !/\s/.test(text[index - 1] || '') &&
        /\w/.test(text[index - 1] || '') === isWord
    ) {
        index--;
    }
    return index;
}
