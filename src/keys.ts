/**
 * Key handling that doesn't touch the DOM: naming key presses the way vim's docs do, and matching
 * sequences of them, with an optional count, against the bindings.
 */

/** The parts of a `KeyboardEvent` that name the key. */
export type KeyPress = Readonly<
    Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'metaKey' | 'shiftKey'>
>;

const namedKeys: Readonly<Record<string, string>> = {
    Escape: 'Esc',
    Enter: 'CR',
    Tab: 'Tab',
    Backspace: 'BS',
    ' ': 'Space',
    ArrowUp: 'Up',
    ArrowDown: 'Down',
    ArrowLeft: 'Left',
    ArrowRight: 'Right',
    '<': 'lt',
    '\\': 'Bslash',
};

const modifierOnlyKeys = new Set([
    'Shift',
    'Control',
    'Alt',
    'Meta',
    'CapsLock',
    'Fn',
    'Dead',
    'Unidentified',
    'Process',
]);

/**
 * The key as vim writes it: `j`, `G`, `<C-w>`, `<Esc>`, `<S-Tab>`. Undefined for a press of only a
 * modifier. Shift shows only for keys whose character it doesn't already change, like `<S-Tab>`.
 */
export function toVimKey(press: KeyPress): string | undefined {
    if (modifierOnlyKeys.has(press.key)) {
        return undefined;
    }
    const named = namedKeys[press.key];
    const isCharacter = press.key.length === 1 && !named;
    const base = isCharacter ? press.key : named || press.key;
    const modifiers = [
        press.ctrlKey ? 'C-' : '',
        press.altKey ? 'A-' : '',
        press.metaKey ? 'D-' : '',
        /** A character already carries Shift, unless another modifier hides it, as in `<C-S-w>`. */
        press.shiftKey && (!isCharacter || press.ctrlKey || press.altKey || press.metaKey)
            ? 'S-'
            : '',
    ].join('');
    if (!modifiers && isCharacter) {
        return base;
    }
    /** `<C-W>` and `<C-w>` are the same key to vim. Shift is already in the modifiers. */
    const key = isCharacter && modifiers ? base.toLowerCase() : base;
    return `<${modifiers}${key}>`;
}

/** Splits `"gg"` or `"<C-w>j"` into the keys it presses. */
export function parseKeys(sequence: string): ReadonlyArray<string> {
    return sequence.match(/<[^<>]+>|./g) || [];
}

export type MatchResult<Action> =
    | Readonly<{
          kind: 'match';
          action: Action;
          /** Undefined when no count was typed, so the action can tell `G` from `1G`. */
          count: number | undefined;
      }>
    /** The keys so far start one or more bindings: wait for the next. */
    | Readonly<{
          kind: 'pending';
      }>
    | Readonly<{
          kind: 'none';
      }>;

/**
 * Matches typed keys against `bindings`, keyed by their sequences like `"gt"`. Leading digits are a
 * count, except a leading `0` which can be a binding of its own.
 */
export function matchKeys<Action>({
    typed,
    bindings,
}: Readonly<{
    typed: ReadonlyArray<string>;
    bindings: Readonly<Record<string, Action>>;
}>): MatchResult<Action> {
    const countDigits: string[] = [];
    for (const key of typed) {
        if (/^[0-9]$/.test(key) && !(key === '0' && !countDigits.length)) {
            countDigits.push(key);
        } else {
            break;
        }
    }
    const rest = typed.slice(countDigits.length).join('');
    if (!rest) {
        return countDigits.length
            ? {
                  kind: 'pending',
              }
            : {
                  kind: 'none',
              };
    }
    const count = countDigits.length ? Number(countDigits.join('')) : undefined;
    if (Object.hasOwn(bindings, rest)) {
        return {
            kind: 'match',
            action: bindings[rest] as Action,
            count,
        };
    }
    const restKeys = parseKeys(rest);
    const isPrefix = Object.keys(bindings).some((sequence) => {
        const keys = parseKeys(sequence);
        return (
            keys.length > restKeys.length &&
            restKeys.every((key, index) => {
                return keys[index] === key;
            })
        );
    });
    return isPrefix
        ? {
              kind: 'pending',
          }
        : {
              kind: 'none',
          };
}

/** The home-row-first characters Vimium labels hints with. */
export const defaultHintCharacters = 'sadfjklewcmpgh';

/**
 * `count` distinct labels, none a prefix of another, using as few characters per label as possible
 * and keeping them all one length so typing never has to guess when a label ends.
 */
export function createHintLabels(
    count: number,
    characters: string = defaultHintCharacters,
): ReadonlyArray<string> {
    if (count <= 0) {
        return [];
    }
    const alphabet = [...new Set(characters)];
    if (alphabet.length < 2) {
        throw new Error('Hints need at least two characters to label with.');
    }
    let length = 1;
    while (alphabet.length ** length < count) {
        length++;
    }
    return Array.from({length: count}, (_unused, index) => {
        let label = '';
        let remaining = index;
        for (let position = 0; position < length; position++) {
            label = alphabet[remaining % alphabet.length] + label;
            remaining = Math.floor(remaining / alphabet.length);
        }
        return label;
    });
}

const readableKeyNames: Readonly<Record<string, string>> = {
    Esc: 'Esc',
    CR: 'Enter',
    BS: 'Backspace',
    Bslash: '\\',
    lt: '<',
    Space: 'Space',
    Tab: 'Tab',
    Up: 'Up',
    Down: 'Down',
    Left: 'Left',
    Right: 'Right',
};

const readableModifiers: Readonly<Record<string, string>> = {
    C: 'Ctrl',
    A: 'Alt',
    D: 'Cmd',
    S: 'Shift',
};

/**
 * A key sequence as someone who doesn't read vim's notation presses it: `<C-w>h` is "Ctrl+W h", `G`
 * is "Shift+G", `gg` is "g g".
 */
export function describeKeys(sequence: string): string {
    return parseKeys(sequence)
        .map((key) => {
            const bracketed = key.match(/^<(.+)>$/)?.[1];
            if (!bracketed) {
                return /^[A-Z]$/.test(key) ? `Shift+${key}` : key;
            }
            const parts = bracketed.split('-');
            const name = parts.at(-1) || '';
            const modifiers = parts.slice(0, -1).map((modifier) => readableModifiers[modifier] || modifier);
            const readableName = readableKeyNames[name] || (name.length === 1 ? name.toUpperCase() : name);
            return [
                ...modifiers,
                readableName,
            ].join('+');
        })
        .join(' ');
}
