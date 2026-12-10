import {SplitEdge} from '@agent-storm/common';
import {
    findTabGroupId,
    moveTab,
    selectTab,
    splitTab,
    type AppServices,
} from '@agent-storm/core/frontend';
import {
    findActiveThreadRow,
    findActivityTabs,
    findAllChatInputs,
    findShownActivityPanel,
    findComposerOf,
    findGroupInput,
    findGroupOf,
    findGroupQuestion,
    findGroupSections,
    findTextBoxIn,
    findNewTabButton,
    findNewThreadButton,
    findGroupScroller,
    findPaneGroups,
    findSidebarItems,
    findSidebarRect,
    type SidebarItem,
    findSidebarSearch,
    findThreadRows,
    isComposerMenuOpen,
    isInSidebar,
    type PaneGroup,
} from './app.ts';
import {
    findDeepActiveElement,
    findLargestScrollable,
    findMenuItems,
    isComposedDescendant,
    findScopeRoot,
    isEditable,
    hasOwnKeys,
    isInCodeEditor,
    isInTerminal,
} from './dom.ts';
import {activateHelpCursor, createHelpPanel, moveHelpCursor, setHelpFold} from './help.ts';
import {HintAction, startHints, type HintSession} from './hints.ts';
import {defaultHintCharacters, matchKeys, toVimKey} from './keys.ts';
import {findLineBounds, findWordStartBefore} from './text.ts';

/** Where the keys are pressed, which picks the bindings that apply. */
enum KeyContext {
    /** Anywhere outside the sidebar, with no dialog or menu open. */
    Main = 'main',
    /** On a thread row in the Build sidebar. */
    Sidebar = 'sidebar',
    /** In an open dialog, like Settings. */
    Dialog = 'dialog',
    /** In an open menu, like a right-click menu. */
    Menu = 'menu',
}

type ActionParams = Readonly<{
    /** Undefined when no count was typed. */
    count: number | undefined;
    services: Readonly<AppServices>;
}>;

type Binding = Readonly<{
    keys: ReadonlyArray<string>;
    description: string;
    contexts: ReadonlyArray<KeyContext>;
    /** Returning false hands the key back to the app, as if it weren't bound. */
    run(params: ActionParams): void | boolean;
}>;

/** What the "After sending a message" setting can do once Enter sends from the chat box. */
export const afterSendOptions = {
    stay: 'stay',
    normal: 'normal',
    nextThread: 'nextThread',
} as const;

export type AfterSend = (typeof afterSendOptions)[keyof typeof afterSendOptions];

const scrollStep = 60;
/** How soon a second Escape must follow the first to leave a terminal or editor, like a double-click. */
const doubleEscapeMs = 400;
const highlightColor = '#ffc542';

const state: {
    typed: string[];
    hints: HintSession | undefined;
    help: HTMLElement | undefined;
    /** Set after `<C-\>` in a terminal, waiting for `<C-n>`. */
    isTerminalEscapePending: boolean;
    /** When Escape was last pressed in a terminal or editor, for leaving with a quick second one. */
    lastOwnKeysEscapeAt: number;
    /**
     * Whether the chat box or a terminal may hold focus. The app focuses the chat box whenever a
     * chat shows, so outside insert mode that focus is taken back.
     */
    isInsertMode: boolean;
    /** The pane group keys act on while focus isn't in one, by its layout group id. */
    currentGroupId: string | undefined;
    /** The text box left last, for `gi`. */
    lastEditable: HTMLElement | undefined;
    /** The thread row outlined while moving through the sidebar. */
    markedRow: HTMLElement | undefined;
    /** Until when the next focus of the chat box counts as insert mode, such as a new thread's. */
    insertGrantUntil: number;
    /** Set while moving from search to its results, so leaving the search box keeps the query. */
    isKeepingSearch: boolean;
    /** The chat box whose Enter may send a message, until the app shows whether it did. */
    pendingSend: Element | undefined;
} = {
    typed: [],
    hints: undefined,
    help: undefined,
    isTerminalEscapePending: false,
    lastOwnKeysEscapeAt: 0,
    isInsertMode: false,
    currentGroupId: undefined,
    lastEditable: undefined,
    markedRow: undefined,
    insertGrantUntil: 0,
    isKeepingSearch: false,
    pendingSend: undefined,
};

/** Text boxes that take focus on their own, and so only hold it in insert mode. */
function isGuarded(element: Element | undefined) {
    return hasOwnKeys(element) || !!findComposerOf(element);
}

/** Focuses a guarded text box, entering insert mode. */
function enterInsertMode(input: HTMLElement) {
    state.isInsertMode = true;
    input.focus();
    updateIndicator();
}

function leaveInsertMode(target: Element | undefined) {
    state.isInsertMode = false;
    state.isTerminalEscapePending = false;
    if (target instanceof HTMLElement) {
        state.lastEditable = target;
        const group = findGroupOf(findPaneGroups(), target);
        if (group) {
            state.currentGroupId = group.groupId;
        }
        target.blur();
    }
    updateIndicator();
}

function blurActive() {
    const active = findDeepActiveElement();
    if (active instanceof HTMLElement) {
        active.blur();
    }
}

function findCurrentGroup(groups: ReadonlyArray<PaneGroup> = findPaneGroups()) {
    return (
        findGroupOf(groups, findDeepActiveElement()) ||
        groups.find((group) => group.groupId === state.currentGroupId) ||
        groups.find((group) => !!findComposerOf(findGroupInput(group))) ||
        groups[0]
    );
}

function findScrollTarget() {
    const scope = findScopeRoot();
    if (scope !== document) {
        return findLargestScrollable(scope) || undefined;
    }
    const group = findCurrentGroup();
    return (group && findGroupScroller(group)) || findLargestScrollable(document);
}

function scroll(
    amount: (target: Element) => Readonly<{
        top?: number;
        left?: number;
    }>,
) {
    const target = findScrollTarget();
    if (target) {
        target.scrollBy({
            ...amount(target),
            behavior: 'instant',
        });
    }
}

function scrollTo(edge: 'top' | 'bottom') {
    const target = findScrollTarget();
    if (target) {
        target.scrollTo({
            top: edge === 'top' ? 0 : target.scrollHeight,
            behavior: 'instant',
        });
    }
}

/** Outlines `element` for a moment, so a focus change without a caret is visible. */
function flash(element: HTMLElement) {
    const previous = element.style.outline;
    element.style.outline = `2px solid ${highlightColor}`;
    element.style.outlineOffset = '-2px';
    setTimeout(() => {
        element.style.outline = previous;
    }, 300);
}

function markRow(row: HTMLElement | undefined) {
    if (state.markedRow && state.markedRow !== row) {
        state.markedRow.style.removeProperty('outline');
        state.markedRow.style.removeProperty('outline-offset');
    }
    state.markedRow = row;
    if (row) {
        row.style.outline = `2px solid ${highlightColor}`;
        row.style.outlineOffset = '-2px';
    }
}

function openThreadRow(row: HTMLElement) {
    /** A new thread's pane groups have their own ids. */
    state.currentGroupId = undefined;
    row.click();
    row.scrollIntoView({block: 'nearest'});
}

function switchThread(offset: number) {
    const rows = findThreadRows();
    if (!rows.length) {
        return;
    }
    const active = findActiveThreadRow();
    const current = active ? rows.indexOf(active) : -1;
    const next = Math.min(Math.max(current + offset, 0), rows.length - 1);
    const row = rows[next];
    if (row && next !== current) {
        openThreadRow(row);
    }
}

/** Selects a tab of the current group through the app's tab layout, overflowed tabs included. */
function switchTab({
    count,
    offset,
    services,
}: Readonly<{
    count: number | undefined;
    offset: number;
    services: Readonly<AppServices>;
}>) {
    const group = findCurrentGroup();
    const displayedTabId = group?.displayedTabId;
    if (!group || !displayedTabId) {
        return;
    }
    const tabLayouts = services.uiLayout.value.layout?.tabLayouts || {};
    const layoutKey = Object.keys(tabLayouts).find((key) => {
        return tabLayouts[key]?.groups[group.groupId]?.tabIds.includes(displayedTabId);
    });
    const tabIds = layoutKey && tabLayouts[layoutKey]?.groups[group.groupId]?.tabIds;
    if (!layoutKey || !tabIds?.length) {
        return;
    }
    const total = tabIds.length;
    const current = tabIds.indexOf(displayedTabId);
    const index =
        count == undefined
            ? (current + offset + total) % total
            : offset > 0
              ? Math.min(count, total) - 1
              : (((current - count) % total) + total) % total;
    const tabId = tabIds[index];
    if (!tabId || tabId === displayedTabId) {
        return;
    }
    state.currentGroupId = group.groupId;
    blurActive();
    services.uiLayout.updateTabLayout({
        folder: layoutKey,
        update: (layout) => layout && selectTab(layout, tabId),
    });
}

/** The tab layout holding `group`, by its key in the app's tab layouts. */
function findGroupLayout(group: PaneGroup, services: Readonly<AppServices>) {
    const displayedTabId = group.displayedTabId;
    const tabLayouts = services.uiLayout.value.layout?.tabLayouts || {};
    const layoutKey =
        displayedTabId &&
        Object.keys(tabLayouts).find((key) => {
            return tabLayouts[key]?.groups[group.groupId]?.tabIds.includes(displayedTabId);
        });
    const tabIds = layoutKey ? tabLayouts[layoutKey]?.groups[group.groupId]?.tabIds : undefined;
    return layoutKey && tabIds && displayedTabId
        ? {
              layoutKey,
              tabIds,
              displayedTabId,
          }
        : undefined;
}

const directionEdges: Readonly<Record<Direction, SplitEdge>> = {
    left: SplitEdge.Left,
    right: SplitEdge.Right,
    up: SplitEdge.Top,
    down: SplitEdge.Bottom,
};

/**
 * Moves the current tab into another group: the one in `direction`, like vim's `<C-w>L`, or the
 * next or previous one in order. With no group that way, splits it off on that side instead.
 */
function moveTabToGroup(
    target: Readonly<{direction: Direction} | {offset: number}>,
    services: Readonly<AppServices>,
) {
    const groups = findPaneGroups();
    const group = findCurrentGroup(groups);
    const found = group && findGroupLayout(group, services);
    if (!group || !found) {
        return;
    }
    const others = groups.filter((candidate) => candidate !== group);
    const targetGroup =
        'direction' in target
            ? pickInDirection({
                  from: group.element.getBoundingClientRect(),
                  candidates: others.map((candidate) => ({
                      rect: candidate.element.getBoundingClientRect(),
                      group: candidate,
                  })),
                  direction: target.direction,
              })?.group
            : groups.length > 1
              ? groups[(groups.indexOf(group) + target.offset + groups.length) % groups.length]
              : undefined;
    const {layoutKey, displayedTabId} = found;
    blurActive();
    if (targetGroup) {
        state.currentGroupId = targetGroup.groupId;
        services.uiLayout.updateTabLayout({
            folder: layoutKey,
            update: (layout) => {
                return (
                    layout &&
                    moveTab(layout, {
                        tabId: displayedTabId,
                        groupId: targetGroup.groupId,
                        index: layout.groups[targetGroup.groupId]?.tabIds.length ?? 0,
                    })
                );
            },
        });
    } else if ('direction' in target) {
        if (found.tabIds.length < 2) {
            showNotice("it's the group's only tab, so there's nothing to split off");
            return;
        }
        services.uiLayout.updateTabLayout({
            folder: layoutKey,
            update: (layout) => {
                if (!layout) {
                    return layout;
                }
                const split = splitTab(layout, {
                    tabId: displayedTabId,
                    groupId: group.groupId,
                    edge: directionEdges[target.direction],
                });
                state.currentGroupId = split.activeGroupId;
                return split;
            },
        });
    }
}

/** Stops waiting for a tab picked from the new-tab menu, from `<C-w>v` or `<C-w>s`. */
let stopWaitingForNewTab: (() => void) | undefined;

/**
 * Opens the new-tab menu, then moves whatever tab gets picked into a new split on `edge`, like
 * vim's `<C-w>v` and `<C-w>s`. The app's own split button only shows in some layouts.
 */
function openNewTabInSplit(edge: SplitEdge, services: Readonly<AppServices>) {
    const group = findCurrentGroup();
    const found = group && findGroupLayout(group, services);
    if (!group || !found) {
        return;
    }
    const {layoutKey} = found;
    const tabIdsBefore = new Set(Object.keys(services.uiLayout.value.layout?.tabLayouts[layoutKey]?.tabs || {}));
    stopWaitingForNewTab?.();
    const removeListener = services.uiLayout.listen(false, () => {
        const tabs = services.uiLayout.value.layout?.tabLayouts[layoutKey]?.tabs || {};
        const newTabId = Object.keys(tabs).find((tabId) => !tabIdsBefore.has(tabId));
        if (!newTabId) {
            return;
        }
        stopWaitingForNewTab?.();
        /** After the app's own update that added the tab has finished. */
        setTimeout(() => {
            services.uiLayout.updateTabLayout({
                folder: layoutKey,
                update: (layout) => {
                    if (!layout) {
                        return layout;
                    }
                    const groupId = findTabGroupId(layout, newTabId);
                    if (!groupId) {
                        return layout;
                    }
                    const split = splitTab(layout, {tabId: newTabId, groupId, edge});
                    state.currentGroupId = split.activeGroupId;
                    return split;
                },
            });
        });
    });
    /** Gives up if nothing is picked, such as when the menu is closed. */
    const timeout = setTimeout(() => stopWaitingForNewTab?.(), 60_000);
    stopWaitingForNewTab = () => {
        removeListener();
        clearTimeout(timeout);
        stopWaitingForNewTab = undefined;
    };
    openNewTabMenu('newTab');
}

/** Moves the keys' focus to `group` without focusing anything in it. */
function focusGroup(group: PaneGroup) {
    markRow(undefined);
    markSection(undefined);
    blurActive();
    state.currentGroupId = group.groupId;
    flash(group.element);
    updateIndicator();
}

function focusSidebar() {
    const items = findSidebarItems();
    const elements = items.map((item) => item.element);
    placeSidebarCursor(
        (state.markedRow && elements.includes(state.markedRow) && state.markedRow) ||
            findActiveThreadRow() ||
            elements[0],
    );
}

/** Leaves the sidebar for the pane group keys last acted on. */
function leaveSidebar() {
    const group = findCurrentGroup();
    if (group) {
        focusGroup(group);
    } else {
        markRow(undefined);
        blurActive();
    }
}

type Direction = 'left' | 'down' | 'up' | 'right';

/** The nearest of `candidates` beside `from` in `direction`, as vim picks the window for `<C-w>l`. */
function pickInDirection<Candidate extends Readonly<{rect: DOMRect}>>({
    from,
    candidates,
    direction,
}: Readonly<{
    from: DOMRect;
    candidates: ReadonlyArray<Candidate>;
    direction: Direction;
}>): Candidate | undefined {
    const fromX = from.left + from.width / 2;
    const fromY = from.top + from.height / 2;
    return candidates
        .map((candidate) => {
            const x = candidate.rect.left + candidate.rect.width / 2;
            const y = candidate.rect.top + candidate.rect.height / 2;
            const along = {
                left: fromX - x,
                right: x - fromX,
                up: fromY - y,
                down: y - fromY,
            }[direction];
            const isHorizontal = direction === 'left' || direction === 'right';
            const across = isHorizontal ? y - fromY : x - fromX;
            /** Only what's beside `from` in that direction: overlapping it across. */
            const overlap = isHorizontal
                ? Math.min(from.bottom, candidate.rect.bottom) - Math.max(from.top, candidate.rect.top)
                : Math.min(from.right, candidate.rect.right) - Math.max(from.left, candidate.rect.left);
            return {
                candidate,
                along,
                overlap,
                score: along + Math.abs(across) * 2,
            };
        })
        .filter(({along, overlap}) => along > 1 && overlap > 1)
        .toSorted((first, second) => first.score - second.score)[0]?.candidate;
}

/** Moves to the nearest split, or the sidebar, in `direction`, like vim's `<C-w>h`. */
function moveWindow(direction: Direction) {
    const groups = findPaneGroups();
    const isFromSidebar = isSidebarCursorShown() || isInSidebar(findDeepActiveElement());
    const sidebarRect = findSidebarRect(findSidebarItems().map((item) => item.element));
    const currentGroup = isFromSidebar ? undefined : findCurrentGroup(groups);
    const from = isFromSidebar ? sidebarRect : currentGroup?.element.getBoundingClientRect();
    if (!from) {
        return;
    }
    const candidates = [
        ...groups
            .filter((group) => group !== currentGroup)
            .map((group) => {
                return {
                    rect: group.element.getBoundingClientRect(),
                    focus: () => focusGroup(group),
                };
            }),
        ...(sidebarRect && !isFromSidebar
            ? [
                  {
                      rect: sidebarRect,
                      focus: focusSidebar,
                  },
              ]
            : []),
    ];
    const best = pickInDirection({from, candidates, direction});
    best?.focus();
}

/**
 * Puts the sidebar cursor on `element`. The cursor is the outline, not focus, since some sidebars'
 * rows, like Review's, can't take focus. Rows that can are focused too.
 */
function placeSidebarCursor(element: HTMLElement | undefined) {
    if (element) {
        markRow(element);
        if (element.tabIndex >= 0) {
            element.focus({preventScroll: true});
        } else {
            blurActive();
        }
        element.scrollIntoView({block: 'nearest'});
    }
    updateIndicator();
}

/** Whether keys go to the sidebar's cursor. */
function isSidebarCursorShown() {
    return !!state.markedRow && findSidebarItems().some((item) => item.element === state.markedRow);
}

/** The sidebar line the cursor is on, with every line. */
function readSidebarCursor() {
    const items = findSidebarItems();
    return {
        items,
        item: items.find((item) => item.element === state.markedRow),
    };
}

function moveSidebarCursor(offset: number | 'first' | 'last') {
    const {items, item} = readSidebarCursor();
    const current = item ? items.indexOf(item) : -1;
    const index =
        offset === 'first'
            ? 0
            : offset === 'last'
              ? items.length - 1
              : Math.min(Math.max(current + offset, 0), items.length - 1);
    placeSidebarCursor(items[index]?.element);
}

/** Opens or closes a folder by clicking its header, which the app remembers per folder. */
function setFolderOpen(item: SidebarItem, mode: 'open' | 'close' | 'toggle') {
    const shouldBeOpen = mode === 'toggle' ? item.isCollapsed : mode === 'open';
    if (item.kind === 'folder' && shouldBeOpen === item.isCollapsed) {
        item.element.click();
    }
}

/** The header line of the folder `item` is in, or `item` itself for a folder. */
function findFolderHeader(items: ReadonlyArray<SidebarItem>, item: SidebarItem) {
    return item.kind === 'folder'
        ? item
        : items.find((candidate) => candidate.kind === 'folder' && candidate.folder === item.folder);
}

/** `zo`, `zc`, `za` on the cursor's folder. On a thread, closing moves the cursor to its folder. */
function foldAtCursor(mode: 'open' | 'close' | 'toggle') {
    const {items, item} = readSidebarCursor();
    const header = item && findFolderHeader(items, item);
    if (!item || !header) {
        return;
    }
    if (item.kind === 'thread' && mode === 'open') {
        return;
    }
    setFolderOpen(header, mode);
    if (header !== item) {
        placeSidebarCursor(header.element);
    }
}

/** `zR` and `zM`: every folder open or closed. */
function foldAll(mode: 'open' | 'close') {
    const {items, item} = readSidebarCursor();
    const header = item && findFolderHeader(items, item);
    if (mode === 'close' && header && header !== item) {
        placeSidebarCursor(header.element);
    }
    items.filter((candidate) => candidate.kind === 'folder').forEach((folder) => {
        setFolderOpen(folder, mode);
    });
}

/** `<CR>` and `o`: opens a thread and goes to it, or opens or closes a folder. */
function activateSidebarCursor() {
    const {item} = readSidebarCursor();
    if (item?.kind === 'folder' && findNewThreadButton(item.folder)) {
        startThreadInCursorFolder();
    } else if (item?.kind === 'folder') {
        /** Folders with no new-thread button, like Review's "Already reviewed", just fold. */
        setFolderOpen(item, 'toggle');
    } else if (item) {
        markRow(undefined);
        item.element.blur();
        openThreadRow(item.element);
        updateIndicator();
    }
}

/** `l`, as in file tree plugins: opens a closed folder, or opens a thread. */
function expandOrOpenSidebarCursor() {
    const {item} = readSidebarCursor();
    if (item?.kind === 'folder') {
        setFolderOpen(item, 'open');
    } else {
        activateSidebarCursor();
    }
}

/** `h`, as in file tree plugins: closes a folder, or goes up to a thread's folder. */
function collapseOrParentSidebarCursor() {
    const {items, item} = readSidebarCursor();
    if (item?.kind === 'folder') {
        setFolderOpen(item, 'close');
    } else if (item) {
        placeSidebarCursor(findFolderHeader(items, item)?.element);
    }
}

/** What `i` types in: the current section's box, else the current group's own, never another group's. */
function findPaneInput() {
    const group = findCurrentGroup();
    return findSectionTextBox() || (group ? findGroupInput(group) : findAllChatInputs()[0]);
}

/** Where an insert command puts the caret, like vim's `i`, `a`, `I`, `A`, `o`, and `O`. */
type InsertPlace = 'caret' | 'afterCaret' | 'lineStart' | 'lineEnd' | 'lineBelow' | 'lineAbove';

function insertAt(place: InsertPlace) {
    const input = findPaneInput();
    if (!input) {
        showNotice('nothing to type in on this tab');
        return;
    }
    enterInsertMode(input);
    /** A terminal or an editor keeps its own cursor. */
    if (!(input instanceof HTMLTextAreaElement) || !findComposerOf(input)) {
        return;
    }
    const caret = input.selectionStart;
    const line = findLineBounds(input.value, caret);
    const moveTo = (index: number) => input.setSelectionRange(index, index);
    if (place === 'afterCaret') {
        moveTo(Math.min(caret + 1, line.end));
    } else if (place === 'lineStart') {
        moveTo(line.firstNonBlank);
    } else if (place === 'lineEnd') {
        moveTo(line.end);
    } else if (place === 'lineBelow') {
        moveTo(line.end);
        /** Typed as if by the user, so the app sees the change and Undo can take it back. */
        document.execCommand('insertText', false, '\n');
    } else if (place === 'lineAbove') {
        moveTo(line.start);
        document.execCommand('insertText', false, '\n');
        moveTo(line.start);
    }
}

function focusPaneInput() {
    insertAt('caret');
}

/** The question waiting in the current pane, else in any pane on screen, with its pane. */
function findQuestion() {
    const current = findCurrentGroup();
    return [
        ...(current ? [current] : []),
        ...findPaneGroups(),
    ]
        .map((group) => {
            const question = findGroupQuestion(group);
            return question && {...question, group};
        })
        .find((question) => !!question);
}

/** Presses Enter in the chat box for the user: with a question waiting, that answers it. */
function submitQuestion() {
    const question = findQuestion();
    const input = question && findGroupInput(question.group);
    if (!input || !findComposerOf(input)) {
        return false;
    }
    input.dispatchEvent(
        new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
            bubbles: true,
            composed: true,
            cancelable: true,
        }),
    );
    return true;
}

let sectionCursor: HTMLDetailsElement | undefined;

/** Outlines the section `]]` and `[[` are on, like a review thread. */
function markSection(section: HTMLDetailsElement | undefined) {
    sectionCursor?.style.removeProperty('outline');
    sectionCursor?.style.removeProperty('outline-offset');
    sectionCursor = section;
    if (section) {
        section.style.outline = `2px solid ${highlightColor}`;
        section.style.outlineOffset = '2px';
    }
}

/** The current group's sections, and the one the keys act on: the cursor's, else the top one shown. */
function readSections() {
    const group = findCurrentGroup();
    const sections = group ? findGroupSections(group) : [];
    const top = group?.element.getBoundingClientRect().top ?? 0;
    const cursor =
        sectionCursor && sections.includes(sectionCursor)
            ? sectionCursor
            : sections.find((section) => section.getBoundingClientRect().bottom > top + 4);
    return {
        sections,
        top,
        cursor: sectionCursor && sections.includes(sectionCursor) ? sectionCursor : undefined,
        target: cursor,
    };
}

/** `]]` and `[[`: the next or previous section, scrolled to the top. */
function jumpSection(offset: number) {
    const {sections, top, cursor} = readSections();
    const index = cursor
        ? Math.min(Math.max(sections.indexOf(cursor) + offset, 0), sections.length - 1)
        : offset > 0
          ? sections.findIndex((section) => section.getBoundingClientRect().top > top + 4)
          : sections.findLastIndex((section) => section.getBoundingClientRect().top < top - 4);
    const section = sections[index];
    if (section) {
        markSection(section);
        section.scrollIntoView({block: 'start'});
    }
}

/** `za`, `zo`, `zc` on the current section, and `zR`, `zM` on all of them. */
function foldSections(mode: 'open' | 'close' | 'toggle', isAll = false) {
    const {sections, target} = readSections();
    (isAll ? sections : target ? [target] : []).forEach((section) => {
        section.open = mode === 'toggle' ? !section.open : mode === 'open';
    });
    target?.scrollIntoView({block: 'nearest'});
}

/** The text box of the section `]]` put the cursor on, opening it so the box shows. */
function findSectionTextBox() {
    const {cursor} = readSections();
    if (!cursor) {
        return undefined;
    }
    cursor.open = true;
    return findTextBoxIn(cursor);
}

/** Opens the current group's new-tab menu, where `j`, `k`, and `l` pick what to open. */
function openNewTabMenu(kind: 'newTab' | 'split') {
    const group = findCurrentGroup();
    const button = group && findNewTabButton(group, kind);
    if (!group || !button) {
        showNotice(kind === 'split' ? 'no split button in this tab group' : 'no new-tab button here');
        return;
    }
    state.currentGroupId = group.groupId;
    button.click();
}

/** Moves from the search box to its first result, keeping the query. */
function moveFromSearchToResults() {
    const items = findSidebarItems();
    const first = items.find((item) => item.kind === 'thread') || items[0];
    if (!first) {
        return;
    }
    state.isKeepingSearch = true;
    try {
        placeSidebarCursor(first.element);
    } finally {
        state.isKeepingSearch = false;
    }
}

/** The search box clears itself when it loses focus. Hide that loss while moving to its results. */
function keepSearchOnFocusOut(event: FocusEvent) {
    if (state.isKeepingSearch) {
        event.stopImmediatePropagation();
    }
}

/** Starts a new thread in the cursor's folder, landing in insert mode in its chat box. */
function startThreadInCursorFolder() {
    const {items, item} = readSidebarCursor();
    const header = item && findFolderHeader(items, item);
    const button = findNewThreadButton(header?.folder || item?.folder);
    if (!item || !button) {
        return;
    }
    markRow(undefined);
    item.element.blur();
    state.insertGrantUntil = performance.now() + 2000;
    button.click();
    updateIndicator();
}

let noticeTimeout: ReturnType<typeof setTimeout> | undefined;

/** Shows a message in the mode indicator for a few seconds. */
function showNotice(text: string, color = '#ff8080') {
    if (!indicator) {
        return;
    }
    indicator.textContent = text;
    indicator.style.color = color;
    clearTimeout(noticeTimeout);
    noticeTimeout = setTimeout(updateIndicator, 4000);
}

function describeElement(element: Element | undefined) {
    if (!element) {
        return 'none';
    }
    const classes = element.classList.length ? `.${[...element.classList].join('.')}` : '';
    const root = element.getRootNode();
    const host = root instanceof ShadowRoot ? ` in <${root.host.localName}>` : '';
    return `<${element.localName}${classes}>${host}`;
}

/** What the plugin sees right now, for debugging keys that do nothing. */
function showDiagnostics() {
    const groups = findPaneGroups();
    const current = findCurrentGroup(groups);
    const scope = findScopeRoot();
    const lines = [
        `context: ${readContext()}`,
        `insert mode flag: ${state.isInsertMode}`,
        `focused: ${describeElement(findDeepActiveElement())}`,
        `key scope: ${scope === document ? 'page' : describeElement(scope as Element)}`,
        `shown activity panel: ${describeElement(findShownActivityPanel())}`,
        `thread rows: ${findThreadRows().length}`,
        `pane groups: ${
            groups
                .map((group) => `${group.groupId}(tab ${group.displayedTabId || 'none'})`)
                .join(', ') || 'none'
        }`,
        `current group: ${current?.groupId || 'none'} (remembered ${state.currentGroupId || 'none'})`,
        `input in current group: ${describeElement((current && findGroupInput(current)) || undefined)}`,
        `chat boxes on screen: ${findAllChatInputs().length}`,
        `url: ${location.pathname}`,
    ];
    const panel = document.createElement('div');
    panel.setAttribute('data-vim-plugin', 'diagnostics');
    Object.assign(panel.style, {
        position: 'fixed',
        left: '20%',
        right: '20%',
        top: '10%',
        zIndex: '2147483646',
        padding: '12px 16px',
        font: '12px/1.5 ui-monospace, monospace',
        whiteSpace: 'pre-wrap',
        userSelect: 'text',
        color: '#eee',
        background: 'rgba(20, 20, 24, 0.95)',
        border: '1px solid #555',
        borderRadius: '8px',
    });
    panel.textContent = `Vim plugin diagnostics (press Esc or q to close)\n\n${lines.join('\n')}`;
    document.body.append(panel);
    state.help = panel;
    console.info('[vim plugin]', lines.join('\n'));
}

/** Presses the composer's interrupt key for it, which stops its thread's agent while it runs. */
function interruptAgent() {
    if (getSelection()?.toString()) {
        /** Leaves Ctrl+C to copy the selection. */
        return false;
    }
    const group = findCurrentGroup();
    const input = group && findGroupInput(group);
    if (!input || !findComposerOf(input)) {
        return false;
    }
    input.dispatchEvent(
        new KeyboardEvent('keydown', {
            key: 'Escape',
            code: 'Escape',
            bubbles: true,
            composed: true,
            cancelable: true,
        }),
    );
    return true;
}

function startHintMode(action: HintAction) {
    state.hints = startHints({
        action,
        characters: defaultHintCharacters,
        beforeFocusInput() {
            state.isInsertMode = true;
        },
        onActivate(target) {
            showNotice(`${action}: ${describeElement(target)}`, '#8fd18f');
        },
        onEnd() {
            state.hints = undefined;
            updateIndicator();
        },
    });
    updateIndicator();
}

let menuCursor: HTMLElement | undefined;

/** Outlines and focuses the menu item `j` and `k` are on, so it shows and Enter would pick it. */
function placeMenuCursor(item: HTMLElement | undefined) {
    menuCursor?.style.removeProperty('outline');
    menuCursor?.style.removeProperty('outline-offset');
    menuCursor = item;
    if (item) {
        item.style.outline = `2px solid ${highlightColor}`;
        item.style.outlineOffset = '-2px';
        item.focus({preventScroll: true});
        item.scrollIntoView({block: 'nearest'});
    }
}

/** The open menu's items and the one the cursor is on. */
function readMenuCursor() {
    const scope = findScopeRoot();
    const items = scope instanceof Element ? findMenuItems(scope) : [];
    const active = findDeepActiveElement();
    const current = items.findIndex((item) => {
        return item === menuCursor || (!!active && isComposedDescendant(active, item));
    });
    return {
        scope,
        items,
        current,
    };
}

function moveMenuCursor(offset: number) {
    const {items, current} = readMenuCursor();
    if (!items.length) {
        return;
    }
    const index =
        current < 0
            ? offset > 0
                ? Math.min(offset, items.length) - 1
                : items.length + Math.max(offset, -items.length)
            : Math.min(Math.max(current + offset, 0), items.length - 1);
    placeMenuCursor(items[index]);
}

function pickMenuCursor() {
    const {items, current} = readMenuCursor();
    const item = items[current];
    if (item) {
        placeMenuCursor(undefined);
        item.click();
    }
}

/** Closes the open menu the way a click outside it does. */
function closeMenu() {
    const {scope} = readMenuCursor();
    placeMenuCursor(undefined);
    document.body.dispatchEvent(
        new PointerEvent('pointerdown', {
            bubbles: true,
            composed: true,
        }),
    );
    if (scope instanceof HTMLElement && scope.matches(':popover-open')) {
        scope.hidePopover();
    }
}

function times(count: number | undefined) {
    return count ?? 1;
}

const allContexts = [
    KeyContext.Main,
    KeyContext.Sidebar,
    KeyContext.Dialog,
    KeyContext.Menu,
];
const pageContexts = [
    KeyContext.Main,
    KeyContext.Dialog,
];
const appContexts = [
    KeyContext.Main,
    KeyContext.Sidebar,
];

export const bindings: ReadonlyArray<Binding> = [
    {
        keys: ['i'],
        description: 'Insert mode: type in the chat box or terminal of this pane',
        contexts: [KeyContext.Main],
        run: () => insertAt('caret'),
    },
    {
        keys: ['a'],
        description: 'Insert mode after the caret',
        contexts: [KeyContext.Main],
        run: () => insertAt('afterCaret'),
    },
    {
        keys: ['I'],
        description: 'Insert mode at the start of the line',
        contexts: [KeyContext.Main],
        run: () => insertAt('lineStart'),
    },
    {
        keys: ['A'],
        description: 'Insert mode at the end of the line',
        contexts: [KeyContext.Main],
        run: () => insertAt('lineEnd'),
    },
    {
        keys: ['o'],
        description: 'Insert mode on a new line below',
        contexts: [KeyContext.Main],
        run: () => insertAt('lineBelow'),
    },
    {
        keys: ['O'],
        description: 'Insert mode on a new line above',
        contexts: [KeyContext.Main],
        run: () => insertAt('lineAbove'),
    },
    {
        keys: ['<CR>'],
        description: "Question: submit the answer, or go to the next question",
        contexts: [KeyContext.Main],
        run: submitQuestion,
    },
    {
        keys: ['gi'],
        description: 'Insert mode in the text box you last left',
        contexts: appContexts,
        run: () => {
            if (state.lastEditable?.isConnected) {
                enterInsertMode(state.lastEditable);
            } else {
                focusPaneInput();
            }
        },
    },
    {
        keys: ['<C-c>'],
        description: "Interrupt this chat's agent (copies instead while text is selected)",
        contexts: [KeyContext.Main],
        run: interruptAgent,
    },
    {
        keys: ['j'],
        description: 'Scroll down',
        contexts: pageContexts,
        run: ({count}) => scroll(() => ({top: scrollStep * times(count)})),
    },
    {
        keys: ['k'],
        description: 'Scroll up',
        contexts: pageContexts,
        run: ({count}) => scroll(() => ({top: -scrollStep * times(count)})),
    },
    {
        keys: ['h'],
        description: 'Scroll left',
        contexts: pageContexts,
        run: ({count}) => scroll(() => ({left: -scrollStep * times(count)})),
    },
    {
        keys: ['l'],
        description: 'Scroll right',
        contexts: pageContexts,
        run: ({count}) => scroll(() => ({left: scrollStep * times(count)})),
    },
    {
        keys: [
            'd',
            '<C-d>',
        ],
        description: 'Scroll down half a page',
        contexts: pageContexts,
        run: ({count}) => scroll((target) => ({top: (target.clientHeight / 2) * times(count)})),
    },
    {
        keys: [
            'u',
            '<C-u>',
        ],
        description: 'Scroll up half a page',
        contexts: pageContexts,
        run: ({count}) => scroll((target) => ({top: (-target.clientHeight / 2) * times(count)})),
    },
    {
        keys: ['<C-f>'],
        description: 'Scroll down a page',
        contexts: pageContexts,
        run: ({count}) => scroll((target) => ({top: target.clientHeight * 0.9 * times(count)})),
    },
    {
        keys: ['<C-b>'],
        description: 'Scroll up a page',
        contexts: pageContexts,
        run: ({count}) => scroll((target) => ({top: -target.clientHeight * 0.9 * times(count)})),
    },
    {
        keys: ['gg'],
        description: 'Scroll to the top',
        contexts: pageContexts,
        run: () => scrollTo('top'),
    },
    {
        keys: ['G'],
        description: 'Scroll to the bottom',
        contexts: pageContexts,
        run: () => scrollTo('bottom'),
    },
    {
        keys: [']]'],
        description: 'Next section, like a review conversation',
        contexts: [KeyContext.Main],
        run: ({count}) => jumpSection(times(count)),
    },
    {
        keys: ['[['],
        description: 'Previous section',
        contexts: [KeyContext.Main],
        run: ({count}) => jumpSection(-times(count)),
    },
    {
        keys: ['za'],
        description: 'Open / close the current section',
        contexts: [KeyContext.Main],
        run: () => foldSections('toggle'),
    },
    {
        keys: ['zo'],
        description: 'Open the current section',
        contexts: [KeyContext.Main],
        run: () => foldSections('open'),
    },
    {
        keys: ['zc'],
        description: 'Close the current section',
        contexts: [KeyContext.Main],
        run: () => foldSections('close'),
    },
    {
        keys: ['zR'],
        description: 'Open every section in this tab',
        contexts: [KeyContext.Main],
        run: () => foldSections('open', true),
    },
    {
        keys: ['zM'],
        description: 'Close every section in this tab',
        contexts: [KeyContext.Main],
        run: () => foldSections('close', true),
    },
    {
        keys: ['gt'],
        description: 'Next tab in this pane, or tab N with a count',
        contexts: appContexts,
        run: ({count, services}) => switchTab({count, offset: 1, services}),
    },
    {
        keys: ['gT'],
        description: 'Previous tab in this pane, or N tabs back with a count',
        contexts: appContexts,
        run: ({count, services}) => switchTab({count, offset: -1, services}),
    },
    {
        keys: ['J'],
        description: 'Open the next thread in the sidebar',
        contexts: appContexts,
        run: ({count}) => switchThread(times(count)),
    },
    {
        keys: ['K'],
        description: 'Open the previous thread in the sidebar',
        contexts: appContexts,
        run: ({count}) => switchThread(-times(count)),
    },
    {
        keys: [
            '<C-w>h',
            '<C-h>',
        ],
        description: 'Go to the split, or the thread list, to the left',
        contexts: appContexts,
        run: () => moveWindow('left'),
    },
    {
        keys: [
            '<C-w>j',
            '<C-j>',
        ],
        description: 'Go to the split below',
        contexts: appContexts,
        run: () => moveWindow('down'),
    },
    {
        keys: [
            '<C-w>k',
            '<C-k>',
        ],
        description: 'Go to the split above',
        contexts: appContexts,
        run: () => moveWindow('up'),
    },
    {
        keys: [
            '<C-w>l',
            '<C-l>',
        ],
        description: 'Go to the split to the right',
        contexts: appContexts,
        run: () => moveWindow('right'),
    },
    {
        keys: ['t'],
        description: 'New tab in this tab group: opens the menu to pick a chat, shell, notes, ...',
        contexts: [KeyContext.Main],
        run: () => openNewTabMenu('newTab'),
    },
    {
        keys: ['<C-w>v'],
        description: 'New tab in a split to the right: pick it from the menu',
        contexts: appContexts,
        run: ({services}) => openNewTabInSplit(SplitEdge.Right, services),
    },
    {
        keys: ['<C-w>s'],
        description: 'New tab in a split below: pick it from the menu',
        contexts: appContexts,
        run: ({services}) => openNewTabInSplit(SplitEdge.Bottom, services),
    },
    {
        keys: ['<C-w>H'],
        description: 'Move this tab to the tab group on the left, or split it off to the left',
        contexts: appContexts,
        run: ({services}) => moveTabToGroup({direction: 'left'}, services),
    },
    {
        keys: ['<C-w>J'],
        description: 'Move this tab to the tab group below, or split it off below',
        contexts: appContexts,
        run: ({services}) => moveTabToGroup({direction: 'down'}, services),
    },
    {
        keys: ['<C-w>K'],
        description: 'Move this tab to the tab group above, or split it off above',
        contexts: appContexts,
        run: ({services}) => moveTabToGroup({direction: 'up'}, services),
    },
    {
        keys: ['<C-w>L'],
        description: 'Move this tab to the tab group on the right, or split it off to the right',
        contexts: appContexts,
        run: ({services}) => moveTabToGroup({direction: 'right'}, services),
    },
    {
        keys: ['<C-w>m'],
        description: 'Move this tab to the next tab group',
        contexts: appContexts,
        run: ({services}) => moveTabToGroup({offset: 1}, services),
    },
    {
        keys: ['<C-w>M'],
        description: 'Move this tab to the previous tab group',
        contexts: appContexts,
        run: ({services}) => moveTabToGroup({offset: -1}, services),
    },
    {
        keys: ['<C-w>W'],
        description: 'Go to the previous split',
        contexts: appContexts,
        run: () => {
            const groups = findPaneGroups();
            const current = findCurrentGroup(groups);
            const previous =
                groups[(groups.indexOf(current as PaneGroup) - 1 + groups.length) % groups.length];
            if (previous) {
                focusGroup(previous);
            }
        },
    },
    {
        keys: ['<C-w>w'],
        description: 'Go to the next split',
        contexts: appContexts,
        run: () => {
            const groups = findPaneGroups();
            const current = findCurrentGroup(groups);
            const next = groups[(groups.indexOf(current as PaneGroup) + 1) % groups.length];
            if (next) {
                focusGroup(next);
            }
        },
    },
    {
        keys: ['j'],
        description: 'Thread list: move down. A closed folder is one line',
        contexts: [KeyContext.Sidebar],
        run: ({count}) => moveSidebarCursor(times(count)),
    },
    {
        keys: ['k'],
        description: 'Thread list: move up',
        contexts: [KeyContext.Sidebar],
        run: ({count}) => moveSidebarCursor(-times(count)),
    },
    {
        keys: ['gg'],
        description: 'Thread list: first line',
        contexts: [KeyContext.Sidebar],
        run: () => moveSidebarCursor('first'),
    },
    {
        keys: ['G'],
        description: 'Thread list: last line',
        contexts: [KeyContext.Sidebar],
        run: () => moveSidebarCursor('last'),
    },
    {
        keys: [
            '<CR>',
            'o',
        ],
        description: 'Thread list: open the thread and go to it, or start a new thread in the folder',
        contexts: [KeyContext.Sidebar],
        run: activateSidebarCursor,
    },
    {
        keys: ['O'],
        description: "Thread list: start a new thread in the cursor's folder",
        contexts: [KeyContext.Sidebar],
        run: startThreadInCursorFolder,
    },
    {
        keys: ['l'],
        description: 'Thread list: open the folder, or open the thread',
        contexts: [KeyContext.Sidebar],
        run: expandOrOpenSidebarCursor,
    },
    {
        keys: ['h'],
        description: "Thread list: close the folder, or go up to the thread's folder",
        contexts: [KeyContext.Sidebar],
        run: collapseOrParentSidebarCursor,
    },
    {
        keys: ['za'],
        description: 'Thread list: open / close the folder',
        contexts: [KeyContext.Sidebar],
        run: () => foldAtCursor('toggle'),
    },
    {
        keys: ['zo'],
        description: 'Thread list: open the folder',
        contexts: [KeyContext.Sidebar],
        run: () => foldAtCursor('open'),
    },
    {
        keys: ['zc'],
        description: "Thread list: close the folder (from a thread, its folder)",
        contexts: [KeyContext.Sidebar],
        run: () => foldAtCursor('close'),
    },
    {
        keys: ['zR'],
        description: 'Thread list: open every folder',
        contexts: [KeyContext.Sidebar],
        run: () => foldAll('open'),
    },
    {
        keys: ['zM'],
        description: 'Thread list: close every folder',
        contexts: [KeyContext.Sidebar],
        run: () => foldAll('close'),
    },
    {
        keys: ['<Esc>'],
        description: 'Thread list: go back to the pane',
        contexts: [KeyContext.Sidebar],
        run: leaveSidebar,
    },
    {
        keys: ['/'],
        description: 'Search threads',
        contexts: appContexts,
        run: () => findSidebarSearch()?.focus(),
    },
    {
        keys: ['f'],
        description: 'Click something with hints',
        contexts: allContexts,
        run: () => startHintMode(HintAction.Click),
    },
    {
        keys: ['F'],
        description: 'Open the right-click menu of something with hints',
        contexts: allContexts,
        run: () => startHintMode(HintAction.ContextMenu),
    },
    {
        keys: ['gh'],
        description: 'Hover something with hints',
        contexts: allContexts,
        run: () => startHintMode(HintAction.Hover),
    },
    {
        keys: ['gs'],
        description: 'Next activity in the strip, or activity N with a count',
        contexts: appContexts,
        run: ({count}) => {
            const tabs = findActivityTabs();
            const current = tabs.findIndex((tab) => tab.classList.contains('selected'));
            const tab =
                tabs[
                    count == undefined
                        ? (current + 1) % tabs.length
                        : Math.min(count, tabs.length) - 1
                ];
            tab?.click();
        },
    },
    {
        keys: ['H'],
        description: 'Back',
        contexts: appContexts,
        run: () => history.back(),
    },
    {
        keys: ['L'],
        description: 'Forward',
        contexts: appContexts,
        run: () => history.forward(),
    },
    {
        keys: ['yy'],
        description: "Copy this page's link",
        contexts: appContexts,
        run: () => void navigator.clipboard.writeText(location.href),
    },
    {
        keys: ['j'],
        description: 'Menu: next item',
        contexts: [KeyContext.Menu],
        run: ({count}) => moveMenuCursor(times(count)),
    },
    {
        keys: ['k'],
        description: 'Menu: previous item',
        contexts: [KeyContext.Menu],
        run: ({count}) => moveMenuCursor(-times(count)),
    },
    {
        keys: [
            'l',
            '<CR>',
        ],
        description: 'Menu: pick the item',
        contexts: [KeyContext.Menu],
        run: pickMenuCursor,
    },
    {
        keys: ['h'],
        description: 'Menu: close',
        contexts: [KeyContext.Menu],
        run: closeMenu,
    },
    {
        keys: ['g?'],
        description: 'Show what the plugin sees, for reporting a key that does nothing',
        contexts: allContexts,
        run: showDiagnostics,
    },
    {
        keys: ['?'],
        description: 'Show these keys',
        contexts: allContexts,
        run: toggleHelp,
    },
];

const bindingsByContext = Object.fromEntries(
    Object.values(KeyContext).map((context) => {
        return [
            context,
            Object.fromEntries(
                bindings
                    .filter((binding) => binding.contexts.includes(context))
                    .flatMap((binding) => binding.keys.map((keys) => [keys, binding] as const)),
            ),
        ] as const;
    }),
) as Record<KeyContext, Record<string, Binding>>;

function readContext(): KeyContext {
    const scope = findScopeRoot();
    if (scope instanceof HTMLDialogElement) {
        return KeyContext.Dialog;
    }
    if (scope !== document) {
        return KeyContext.Menu;
    }
    return isSidebarCursorShown() ? KeyContext.Sidebar : KeyContext.Main;
}

function swallow(event: KeyboardEvent) {
    event.preventDefault();
    event.stopImmediatePropagation();
}

/**
 * Insert mode's `<C-w>` (delete the word before the caret), `<C-h>` (delete a character), and
 * `<C-u>` (delete to the start of the line). Returns whether `target` took the edit.
 */
function editInInsertMode(target: Element, key: string) {
    if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) {
        const start = target.selectionStart;
        const end = target.selectionEnd;
        if (start == null || end == null) {
            return false;
        }
        if (start === end) {
            const deleteFrom =
                key === '<C-h>'
                    ? start - 1
                    : key === '<C-w>'
                      ? findWordStartBefore(target.value, start)
                      : (() => {
                            const lineStart = findLineBounds(target.value, start).start;
                            /** At a line's start, joins it to the line above, as vim's backspace does. */
                            return lineStart === start ? start - 1 : lineStart;
                        })();
            if (deleteFrom < 0) {
                return true;
            }
            target.setSelectionRange(deleteFrom, start);
        }
        /** As if typed, so the app sees the change and Undo can take it back. */
        document.execCommand('delete');
        return true;
    }
    if (target instanceof HTMLElement && target.isContentEditable) {
        const selection = getSelection();
        if (selection?.isCollapsed) {
            selection.modify(
                'extend',
                'backward',
                key === '<C-h>' ? 'character' : key === '<C-w>' ? 'word' : 'lineboundary',
            );
        }
        document.execCommand('delete');
        return true;
    }
    return false;
}

/** Keys typed in a text box. Returns whether the key was handled here. */
function handleInsertKey(event: KeyboardEvent, key: string, target: Element) {
    if (hasOwnKeys(target)) {
        if (key === '<Esc>') {
            const now = performance.now();
            if (now - state.lastOwnKeysEscapeAt < doubleEscapeMs) {
                /** The first Escape went to the terminal or editor; this quick second one leaves it. */
                state.lastOwnKeysEscapeAt = 0;
                swallow(event);
                leaveInsertMode(target);
                return;
            }
            state.lastOwnKeysEscapeAt = now;
        } else {
            state.lastOwnKeysEscapeAt = 0;
        }
        if (state.isTerminalEscapePending && key === '<C-n>') {
            swallow(event);
            leaveInsertMode(target);
        } else if (key === '<C-Bslash>') {
            state.isTerminalEscapePending = true;
            swallow(event);
            updateIndicator();
        } else {
            state.isTerminalEscapePending = false;
            updateIndicator();
        }
        return;
    }
    if (key === '<C-[>') {
        swallow(event);
        leaveInsertMode(target);
        return;
    }
    if ((key === '<C-w>' || key === '<C-h>' || key === '<C-u>') && editInInsertMode(target, key)) {
        /** Vim's insert-mode deletes, which also keeps the browser's close-tab and history keys away. */
        swallow(event);
        return;
    }
    const scope = findScopeRoot();
    if (scope instanceof Element && !(scope instanceof HTMLDialogElement) && isComposedDescendant(target, scope)) {
        /** A search box in a menu, like Info's labels: reach the items without leaving the keyboard. */
        if (key === '<C-n>' || key === '<C-j>' || key === '<Down>' || key === '<Tab>') {
            swallow(event);
            moveMenuCursor(1);
            return;
        }
        if (key === '<C-p>' || key === '<C-k>' || key === '<Up>' || key === '<S-Tab>') {
            swallow(event);
            moveMenuCursor(-1);
            return;
        }
        if (key === '<CR>') {
            /** The item the cursor is on, else the first one the search left. */
            swallow(event);
            const {items, current} = readMenuCursor();
            const item = items[current < 0 ? 0 : current];
            placeMenuCursor(undefined);
            item?.click();
            return;
        }
    }
    if (key === '<CR>' && target === findSidebarSearch()) {
        /** The app's Enter opens the first result and clears the search; keep it instead. */
        swallow(event);
        moveFromSearchToResults();
        return;
    }
    const composer = findComposerOf(target);
    /** Enter with something typed and no `/` menu open sends; see `handleSendAfterApp`. */
    state.pendingSend =
        composer &&
        !isComposerMenuOpen(composer) &&
        (key === '<CR>' || key === '<A-CR>' || key === '<C-CR>' || key === '<D-CR>') &&
        target instanceof HTMLTextAreaElement &&
        target.value.trim()
            ? target
            : undefined;
    if (key === '<Esc>' && composer && !isComposerMenuOpen(composer)) {
        /** Escape would interrupt a running agent here. In vim it leaves insert mode; `<C-c>` interrupts. */
        swallow(event);
        leaveInsertMode(target);
    }
    /** Other text boxes get Escape first, see `handleEscapeAfterApp`. */
}

function handleKeyDown(event: KeyboardEvent, services: Readonly<AppServices>) {
    /** Keys this plugin sends to menus and the composer come back through here. */
    if (!event.isTrusted || event.isComposing) {
        return;
    }
    const key = toVimKey(event);
    if (!key) {
        return;
    }
    const target = event.composedPath()[0];
    const targetElement = target instanceof Element ? target : undefined;

    if (state.hints) {
        swallow(event);
        state.hints.handleKey(key);
        return;
    }
    if (state.help) {
        swallow(event);
        handleHelpKey(key);
        return;
    }
    if (targetElement && (isEditable(targetElement) || hasOwnKeys(targetElement))) {
        handleInsertKey(event, key, targetElement);
        return;
    }

    const context = readContext();
    if (context === KeyContext.Main && !state.typed.length && /^[1-9]$/.test(key)) {
        /** With a question waiting, a digit picks its option, as in the app, not a count. */
        const option = findQuestion()?.options[Number(key) - 1];
        if (option) {
            swallow(event);
            option.click();
            return;
        }
    }
    const typed = [
        ...state.typed,
        key,
    ];
    const match = matchKeys({
        typed,
        bindings: bindingsByContext[context],
    });
    if (match.kind === 'pending') {
        swallow(event);
        state.typed = typed;
    } else if (match.kind === 'match') {
        state.typed = [];
        const isHandled = match.action.run({count: match.count, services}) !== false;
        if (isHandled) {
            swallow(event);
        }
    } else {
        /** An unbound key, like Enter on a focused button, still does what it always did. */
        if (state.typed.length) {
            swallow(event);
        }
        state.typed = [];
    }
    updateIndicator();
}

/**
 * After the app handled an Enter in the chat box: when it sent the message, does what the "After
 * sending a message" setting says.
 */
function handleSendAfterApp(event: KeyboardEvent, readAfterSend: () => string) {
    const target = state.pendingSend;
    state.pendingSend = undefined;
    if (!event.isTrusted || !target || event.composedPath()[0] !== target || !event.defaultPrevented) {
        return;
    }
    const afterSend = readAfterSend();
    if (afterSend === afterSendOptions.stay) {
        return;
    }
    /** Once the app has taken the message, so leaving the box doesn't race the send. */
    setTimeout(() => {
        leaveInsertMode(target);
        if (afterSend === afterSendOptions.nextThread) {
            switchThread(1);
        }
    });
}

/** Escape in other text boxes, like search, leaves them only when the app didn't use it. */
function handleEscapeAfterApp(event: KeyboardEvent) {
    if (!event.isTrusted || event.key !== 'Escape' || event.defaultPrevented) {
        return;
    }
    const target = event.composedPath()[0];
    if (target instanceof Element && isEditable(target) && !hasOwnKeys(target)) {
        leaveInsertMode(target);
    }
}

/** A mouse press on the chat box or a terminal means typing there, so it enters insert mode. */
function handlePointerDown(event: PointerEvent) {
    if (!event.isTrusted) {
        return;
    }
    const isOnGuarded = event.composedPath().some((node) => {
        return (
            node instanceof Element &&
            (node.localName === 'vir-ai-chat-composer' ||
                node.classList.contains('xterm') ||
                node.classList.contains('cm-editor'))
        );
    });
    state.isInsertMode = isOnGuarded;
    if (!isOnGuarded && state.markedRow && !isInSidebar(event.composedPath()[0] as Element)) {
        markRow(undefined);
    }
}

function handleFocusIn(event: FocusEvent) {
    const target = event.composedPath()[0];
    if (!(target instanceof HTMLElement)) {
        return;
    }
    if (state.markedRow && target !== state.markedRow && !state.isKeepingSearch) {
        /** Focus moved on, like to search: the sidebar cursor is done. */
        markRow(undefined);
    }
    const isBlocked =
        isGuarded(target) && !state.isInsertMode && performance.now() >= state.insertGrantUntil;
    /** The app refocuses a chat box when its group shows; that isn't the user moving there. */
    const group = isBlocked ? undefined : findGroupOf(findPaneGroups(), target);
    if (group) {
        state.currentGroupId = group.groupId;
    }
    if (isGuarded(target) && performance.now() < state.insertGrantUntil) {
        state.insertGrantUntil = 0;
        state.isInsertMode = true;
    } else if (isGuarded(target) && !state.isInsertMode) {
        /** The app focused it, not the user: stay in normal mode. */
        queueMicrotask(() => {
            if (!state.isInsertMode) {
                target.blur();
                updateIndicator();
            }
        });
    }
    updateIndicator();
}

function handleFocusOut(event: FocusEvent) {
    const target = event.composedPath()[0];
    /** Focus moving on to something else, like Tab to a button, leaves insert mode. */
    if (
        target instanceof Element &&
        isGuarded(target) &&
        event.relatedTarget instanceof Element &&
        !isGuarded(event.relatedTarget)
    ) {
        state.isInsertMode = false;
    }
    setTimeout(updateIndicator);
}

let indicator: HTMLElement | undefined;

/** Shows the mode and the keys typed so far, like vim's command line. */
function updateIndicator() {
    if (!indicator) {
        return;
    }
    const active = findDeepActiveElement();
    const text = state.hints
        ? '-- HINTS --'
        : hasOwnKeys(active)
          ? `${isInCodeEditor(active) ? '-- EDITOR --' : '-- TERMINAL --'}${
                state.isTerminalEscapePending ? ' ^\\' : ''
            }`
          : isEditable(active)
            ? '-- INSERT --'
            : [
                  isSidebarCursorShown()
                      ? '-- THREADS --'
                      : '-- NORMAL --  ? help',
                  state.typed.join(''),
              ]
                  .filter(Boolean)
                  .join(' ');
    indicator.textContent = text;
    indicator.style.color = text.startsWith('-- NORMAL') ? '#aaa' : highlightColor;
}

function createIndicator() {
    const element = document.createElement('div');
    element.setAttribute('data-vim-plugin', 'indicator');
    Object.assign(element.style, {
        position: 'fixed',
        right: '8px',
        bottom: '4px',
        zIndex: '2147483646',
        pointerEvents: 'none',
        padding: '1px 6px',
        font: 'bold 11px/16px ui-monospace, monospace',
        background: 'rgba(0, 0, 0, 0.6)',
        borderRadius: '3px',
    });
    document.body.append(element);
    return element;
}

function toggleHelp() {
    if (state.help) {
        state.help.remove();
        state.help = undefined;
        return;
    }
    const help = createHelpPanel(bindings);
    const scope = findScopeRoot();
    (scope instanceof Element ? scope : document.body).append(help);
    state.help = help;
}

/** Keys while the help sheet or diagnostics show: move through it, or close it. */
function handleHelpKey(key: string) {
    const help = state.help;
    if (!help) {
        return;
    }
    if (key === '<Esc>' || key === '?' || key === 'q') {
        state.typed = [];
        toggleHelp();
        return;
    }
    const typed = [
        ...state.typed,
        key,
    ];
    const match = matchKeys({
        typed,
        bindings: helpBindings,
    });
    if (match.kind === 'pending') {
        state.typed = typed;
        return;
    }
    state.typed = [];
    if (match.kind !== 'match') {
        return;
    }
    const count = match.count ?? 1;
    const action = match.action;
    if (action === 'activate') {
        activateHelpCursor(help);
        return;
    }
    if (action === 'foldOpen' || action === 'foldClose' || action === 'foldToggle') {
        setHelpFold(help, action === 'foldOpen' ? 'open' : action === 'foldClose' ? 'close' : 'toggle');
        return;
    }
    const isMoved = moveHelpCursor(
        help,
        action === 'first' || action === 'last'
            ? action
            : action === 'down'
              ? count
              : action === 'up'
                ? -count
                : action === 'halfDown'
                  ? count * 8
                  : -count * 8,
    );
    if (!isMoved) {
        const steps: Record<typeof action, number> = {
            down: scrollStep * count,
            up: -scrollStep * count,
            halfDown: (help.clientHeight / 2) * count,
            halfUp: (-help.clientHeight / 2) * count,
            first: -help.scrollHeight,
            last: help.scrollHeight,
        };
        help.scrollBy({top: steps[action]});
    }
}

const helpBindings = {
    j: 'down',
    '<Down>': 'down',
    k: 'up',
    '<Up>': 'up',
    d: 'halfDown',
    '<C-d>': 'halfDown',
    u: 'halfUp',
    '<C-u>': 'halfUp',
    gg: 'first',
    G: 'last',
    '<CR>': 'activate',
    o: 'activate',
    l: 'activate',
    za: 'foldToggle',
    zo: 'foldOpen',
    zR: 'foldOpen',
    zc: 'foldClose',
    zM: 'foldClose',
} as const;

/** Starts listening for keys. Returns the remover. */
export function startVim({
    services,
    readAfterSend,
}: Readonly<{
    services: Readonly<AppServices>;
    readAfterSend(): string;
}>): () => void {
    indicator = createIndicator();
    /** Whatever the app focused before this started, like the chat box, isn't insert mode. */
    const active = findDeepActiveElement();
    if (active instanceof HTMLElement && isGuarded(active)) {
        active.blur();
    }
    updateIndicator();
    const onKeyDown = (event: KeyboardEvent) => handleKeyDown(event, services);
    window.addEventListener('keydown', onKeyDown, {capture: true});
    window.addEventListener('keydown', handleEscapeAfterApp);
    const onSendAfterApp = (event: KeyboardEvent) => handleSendAfterApp(event, readAfterSend);
    window.addEventListener('keydown', onSendAfterApp);
    window.addEventListener('pointerdown', handlePointerDown, {capture: true});
    window.addEventListener('focusout', keepSearchOnFocusOut, {capture: true});
    window.addEventListener('focusin', handleFocusIn, {capture: true});
    window.addEventListener('focusout', handleFocusOut, {capture: true});
    return () => {
        window.removeEventListener('keydown', onKeyDown, {capture: true});
        window.removeEventListener('keydown', handleEscapeAfterApp);
        window.removeEventListener('keydown', onSendAfterApp);
        window.removeEventListener('pointerdown', handlePointerDown, {capture: true});
        window.removeEventListener('focusin', handleFocusIn, {capture: true});
        window.removeEventListener('focusout', handleFocusOut, {capture: true});
        window.removeEventListener('focusout', keepSearchOnFocusOut, {capture: true});
        state.hints?.cancel();
        state.help?.remove();
        state.help = undefined;
        markRow(undefined);
        indicator?.remove();
        indicator = undefined;
    };
}
