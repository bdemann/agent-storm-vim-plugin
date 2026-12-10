import {describeKeys} from './keys.ts';

/** One line of the cheat sheet: the keys, each a vim sequence like `<C-h>`, and what they do. */
type HelpEntry = Readonly<{
    keys: ReadonlyArray<string>;
    description: string;
}>;

type HelpSection = Readonly<{
    title: string;
    note?: string;
    entries: ReadonlyArray<HelpEntry>;
}>;

/** The controls most worth knowing, by task. The full list follows them. */
export const commonControls: ReadonlyArray<HelpSection> = [
    {
        title: 'Typing',
        note: 'The corner shows the mode. In NORMAL, keys move around; in INSERT, they type.',
        entries: [
            {
                keys: [
                    'i',
                ],
                description: 'Start typing in the chat box (or the terminal) of this pane',
            },
            {
                keys: [
                    'I',
                    'A',
                ],
                description: 'Start typing at the start / end of the line',
            },
            {
                keys: [
                    'o',
                    'O',
                ],
                description: 'Start typing on a new line below / above',
            },
            {
                keys: [
                    '<Esc>',
                    '<C-[>',
                ],
                description: 'Stop typing, back to NORMAL',
            },
            {
                keys: [
                    '<C-w>',
                    '<C-h>',
                    '<C-u>',
                ],
                description: 'While typing: delete the word / character / line before the caret',
            },
            {
                keys: [
                    '<Esc><Esc>',
                    '<C-Bslash><C-n>',
                ],
                description: 'Leave a terminal or the Notes editor: Esc twice quickly (the first still reaches it)',
            },
            {
                keys: ['<C-c>'],
                description: "Interrupt the chat's agent (in NORMAL)",
            },
        ],
    },
    {
        title: 'Threads and tabs',
        entries: [
            {
                keys: [
                    'J',
                    'K',
                ],
                description: 'Open the next / previous thread',
            },
            {
                keys: ['<C-h>'],
                description: 'Go to the thread list, to browse before opening',
            },
            {
                keys: [
                    'gt',
                    'gT',
                ],
                description: 'Next / previous tab. 3gt goes to the third tab',
            },
            {
                keys: [
                    '<C-h>',
                    '<C-l>',
                    '<C-j>',
                    '<C-k>',
                ],
                description: 'Go to the tab group left / right / below / above',
            },
            {
                keys: [
                    't',
                    '<C-w>v',
                    '<C-w>s',
                ],
                description: 'New tab here / in a split right / in a split below. j / k / l pick from the menu',
            },
            {
                keys: [
                    '<C-w>H',
                    '<C-w>J',
                    '<C-w>K',
                    '<C-w>L',
                ],
                description: 'Move this tab to the group left / below / above / right, or split it off that way',
            },
            {
                keys: [
                    '<C-w>m',
                    '<C-w>M',
                ],
                description: 'Move this tab to the next / previous tab group',
            },
            {
                keys: [
                    '<C-w>w',
                    '<C-w>W',
                ],
                description: 'Go to the next / previous tab group',
            },
            {
                keys: ['/'],
                description: 'Search threads. <CR> keeps the search and goes to the results; <Esc> clears it',
            },
        ],
    },
    {
        title: 'In the thread list (or Review\'s PR list)',
        note: 'Folders fold like code in vim: a closed folder is one line that j and k step over.',
        entries: [
            {
                keys: [
                    'j',
                    'k',
                ],
                description: 'Move down / up. 10j moves ten',
            },
            {
                keys: [
                    'gg',
                    'G',
                ],
                description: 'First / last line',
            },
            {
                keys: [
                    '<CR>',
                    'o',
                ],
                description: 'Open the thread and go to it. On a folder, start a new thread in it',
            },
            {
                keys: ['O'],
                description: "Start a new thread in the cursor's folder",
            },
            {
                keys: [
                    'za',
                    'zo',
                    'zc',
                ],
                description: 'Toggle / open / close the folder (zc on a thread closes its folder)',
            },
            {
                keys: [
                    'zR',
                    'zM',
                ],
                description: 'Open / close every folder',
            },
            {
                keys: [
                    'h',
                    'l',
                ],
                description: 'Close / open the folder, like a file tree. h on a thread goes to its folder',
            },
            {
                keys: [
                    '<Esc>',
                    '<C-l>',
                ],
                description: 'Back to the pane without opening',
            },
        ],
    },
    {
        title: 'Answering the agent',
        note: 'When a question card shows in the chat, in NORMAL:',
        entries: [
            {
                keys: [
                    '1',
                    '2',
                    '3',
                ],
                description: 'Pick that option. A single choice moves on by itself',
            },
            {
                keys: ['<CR>'],
                description: 'Submit the answer, or go to the next question',
            },
            {
                keys: ['i'],
                description: 'Type your own answer instead',
            },
            {
                keys: ['f'],
                description: 'Approve, decline, dismiss, or go back a question with hints',
            },
        ],
    },
    {
        title: 'Menus',
        entries: [
            {
                keys: [
                    'j',
                    'k',
                ],
                description: 'Move through the items',
            },
            {
                keys: [
                    'l',
                    '<CR>',
                ],
                description: 'Pick the item',
            },
            {
                keys: [
                    'h',
                    '<Esc>',
                ],
                description: 'Close the menu',
            },
            {
                keys: [
                    '<C-n>',
                    '<C-p>',
                ],
                description: "In a menu's search box: go to the items. <CR> picks the first match",
            },
        ],
    },
    {
        title: 'Sections',
        note: 'Foldable parts of a tab, like the conversations in a Review tab.',
        entries: [
            {
                keys: [
                    ']]',
                    '[[',
                ],
                description: 'Next / previous section',
            },
            {
                keys: [
                    'za',
                    'zo',
                    'zc',
                ],
                description: 'Toggle / open / close it',
            },
            {
                keys: [
                    'zR',
                    'zM',
                ],
                description: 'Open / close all of them',
            },
            {
                keys: ['i'],
                description: "Type in the section's reply box",
            },
        ],
    },
    {
        title: 'Reading',
        entries: [
            {
                keys: [
                    'j',
                    'k',
                ],
                description: 'Scroll down / up',
            },
            {
                keys: [
                    'd',
                    'u',
                ],
                description: 'Half a page down / up',
            },
            {
                keys: [
                    'gg',
                    'G',
                ],
                description: 'Top / bottom',
            },
        ],
    },
    {
        title: 'Clicking without the mouse',
        entries: [
            {
                keys: ['f'],
                description: 'Label everything clickable; type a label to click it',
            },
            {
                keys: ['F'],
                description: 'The same, but opens its right-click menu (archive, rename, ...)',
            },
        ],
    },
    {
        title: 'Help',
        entries: [
            {
                keys: ['?'],
                description: 'This sheet. j / k move through it, <CR> opens a link, <Esc> closes it',
            },
            {
                keys: ['g?'],
                description: 'What the plugin sees, for reporting a key that does nothing',
            },
        ],
    },
];

const keyColor = '#ffc542';

function createKeyCell(keys: ReadonlyArray<string>) {
    const cell = document.createElement('td');
    Object.assign(cell.style, {
        paddingRight: '20px',
        whiteSpace: 'nowrap',
        verticalAlign: 'top',
    });
    keys.forEach((sequence, index) => {
        if (index) {
            cell.append(' ');
        }
        const key = document.createElement('kbd');
        key.textContent = sequence;
        key.title = describeKeys(sequence);
        Object.assign(key.style, {
            display: 'inline-block',
            margin: '1px 0',
            padding: '0 5px',
            font: '12px/18px ui-monospace, monospace',
            color: keyColor,
            border: '1px solid #555',
            borderRadius: '4px',
            background: '#2a2a30',
        });
        cell.append(key);
    });
    return cell;
}

function createTable(entries: ReadonlyArray<HelpEntry>) {
    const table = document.createElement('table');
    table.style.borderSpacing = '0 3px';
    entries.forEach((entry) => {
        const row = table.insertRow();
        row.append(createKeyCell(entry.keys));
        row.insertCell().textContent = entry.description;
    });
    return table;
}

function createLink(text: string, href: string) {
    const link = document.createElement('a');
    link.textContent = text;
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.style.color = keyColor;
    return link;
}

function createHeading(text: string, level: 'h2' | 'h3') {
    const heading = document.createElement(level);
    heading.textContent = text;
    Object.assign(heading.style, {
        margin: level === 'h2' ? '0 0 4px' : '16px 0 4px',
        fontSize: level === 'h2' ? '18px' : '14px',
        color: level === 'h2' ? '#fff' : '#ccc',
    });
    return heading;
}

/** The cheat sheet: common controls by task, then every key the plugin has. */
export function createHelpPanel(allKeys: ReadonlyArray<HelpEntry>): HTMLElement {
    const panel = document.createElement('div');
    panel.setAttribute('data-vim-plugin', 'help');
    Object.assign(panel.style, {
        position: 'fixed',
        inset: '6% 15%',
        zIndex: '2147483646',
        overflow: 'auto',
        padding: '16px 24px',
        font: '13px/1.5 system-ui, sans-serif',
        color: '#eee',
        background: 'rgba(20, 20, 24, 0.97)',
        border: '1px solid #555',
        borderRadius: '8px',
        boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)',
    });
    const intro = document.createElement('p');
    Object.assign(intro.style, {
        margin: '0 0 4px',
        color: '#aaa',
    });
    intro.append(
        "Keys use vim's notation: <C-h> is Ctrl+H, <C-w>h is Ctrl+W then h, <CR> is Enter, <Esc> is Escape, and a count first repeats, like 5j. Hover a key to see it spelled out. New to vim? Play ",
        createLink('Vim Adventures', 'https://vim-adventures.com'),
        ', a game where you move through a map with vim keys, try ',
        createLink("OpenVim's interactive tutorial", 'https://www.openvim.com'),
        ', or run vimtutor in a terminal.',
    );
    const columns = document.createElement('div');
    Object.assign(columns.style, {
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
        columnGap: '32px',
    });
    commonControls.forEach((section) => {
        const block = document.createElement('section');
        block.append(createHeading(section.title, 'h3'));
        if (section.note) {
            const note = document.createElement('div');
            note.textContent = section.note;
            note.style.color = '#aaa';
            block.append(note);
        }
        block.append(createTable(section.entries));
        columns.append(block);
    });
    const allKeysSection = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = `Every key (${allKeys.length}), za to open`;
    Object.assign(summary.style, {
        marginTop: '20px',
        cursor: 'pointer',
        color: '#ccc',
        fontWeight: 'bold',
    });
    allKeysSection.append(summary, createTable(allKeys));
    panel.append(createHeading('Vim keys', 'h2'), intro, columns, allKeysSection);
    return panel;
}

/** What `j` and `k` step through in the sheet: its rows, links, and the "Every key" toggle. */
function listCursorTargets(panel: HTMLElement): ReadonlyArray<HTMLElement> {
    return Array.from(panel.querySelectorAll<HTMLElement>('a, tr, summary')).filter((element) => {
        /** A closed section's rows still have boxes, but can't be seen. */
        const details = element.closest('details');
        return (
            (!details || details.open || element.localName === 'summary') &&
            element.getClientRects().length > 0
        );
    });
}

const cursorAttribute = 'data-vim-help-cursor';

/**
 * Moves the sheet's highlighted line by `offset`, or to its first or last line. Returns false when
 * the panel has no lines, like the diagnostics panel, so the caller can scroll instead.
 */
export function moveHelpCursor(panel: HTMLElement, offset: number | 'first' | 'last'): boolean {
    const targets = listCursorTargets(panel);
    if (!targets.length) {
        return false;
    }
    const current = targets.findIndex((target) => target.hasAttribute(cursorAttribute));
    const index =
        offset === 'first'
            ? 0
            : offset === 'last'
              ? targets.length - 1
              : current < 0
                ? offset > 0
                    ? 0
                    : targets.length - 1
                : Math.min(Math.max(current + offset, 0), targets.length - 1);
    placeCursor(panel, targets[index]);
    return true;
}

function placeCursor(panel: HTMLElement, target: HTMLElement | undefined) {
    panel.querySelectorAll<HTMLElement>(`[${cursorAttribute}]`).forEach((previous) => {
        previous.removeAttribute(cursorAttribute);
        previous.style.removeProperty('outline');
        previous.style.removeProperty('background');
    });
    if (target) {
        target.setAttribute(cursorAttribute, '');
        target.style.outline = `1px solid ${keyColor}`;
        target.style.background = 'rgba(255, 197, 66, 0.12)';
        target.scrollIntoView({block: 'nearest'});
    }
}

/** Follows the highlighted link, or opens or closes "Every key". */
export function activateHelpCursor(panel: HTMLElement) {
    const target = panel.querySelector<HTMLElement>(`[${cursorAttribute}]`);
    if (target instanceof HTMLAnchorElement) {
        target.click();
    } else if (target?.localName === 'summary') {
        const details = target.parentElement;
        if (details instanceof HTMLDetailsElement) {
            details.open = !details.open;
        }
    }
}

/** Opens, closes, or toggles the sheet's "Every key" section, like vim's `zo`, `zc`, and `za`. */
export function setHelpFold(panel: HTMLElement, mode: 'open' | 'close' | 'toggle') {
    const details = panel.querySelector('details');
    if (!details) {
        return;
    }
    details.open = mode === 'toggle' ? !details.open : mode === 'open';
    const cursor = panel.querySelector(`[${cursorAttribute}]`);
    if (!details.open && cursor && details.contains(cursor) && cursor.localName !== 'summary') {
        /** The cursor was inside: put it on the closed section's line, as vim does. */
        placeCursor(panel, details.querySelector('summary') || undefined);
    }
}
