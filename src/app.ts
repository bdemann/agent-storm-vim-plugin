/**
 * Finding Agent Storm's own parts in its DOM: threads, pane groups and their tabs, the composer.
 * These lean on the app's element names and classes, so a change to the app's markup lands here.
 */
import {
    findComposedAncestor,
    findComposedParent,
    findLargestScrollable,
    isComposedDescendant,
    walkDeep,
} from './dom.ts';

function isRendered(element: Element) {
    return element.getClientRects().length > 0;
}

/** The activity on screen, such as Build. Hidden ones stay mounted with a hidden class. */
export function findShownActivityPanel(): Element | undefined {
    const app = document.querySelector('vir-app');
    return Array.from(app?.shadowRoot?.querySelectorAll('vir-activity-panel') || []).find(
        (panel) => !panel.classList.contains('vir-activity-panel-hidden') && isRendered(panel),
    );
}

/** A line of the Build sidebar the cursor can stop on: a folder's header, or a thread. */
export type SidebarItem = Readonly<{
    kind: 'folder' | 'thread';
    /** What takes focus: the folder header's button, or the thread's row. */
    element: HTMLElement;
    /** The folder the item heads, or the one the thread is in. */
    folder: Element | undefined;
    /** For a folder, whether it's closed. */
    isCollapsed: boolean;
}>;

function isFolderCollapsed(folder: Element) {
    return !!folder.shadowRoot?.querySelector('.collapsing-element.collapsed');
}

function isInClosedFolder(element: Element) {
    for (
        let current = findComposedParent(element);
        current;
        current = findComposedParent(current)
    ) {
        if (current.localName === 'vira-collapsible-wrapper' && isFolderCollapsed(current)) {
            return true;
        }
    }
    return false;
}

/**
 * The Build sidebar's lines, top to bottom, the way vim shows folds: a closed folder is one line,
 * its threads left out.
 */
export function findSidebarItems(): ReadonlyArray<SidebarItem> {
    const panel = findShownActivityPanel();
    const sidebar =
        panel && Array.from(walkDeep(panel)).find((element) => element.localName === 'vir-build-sidebar');
    if (!sidebar) {
        return [];
    }
    const items: SidebarItem[] = [];
    for (const element of walkDeep(sidebar)) {
        if (element.localName === 'vira-collapsible-wrapper') {
            const header = element.shadowRoot?.querySelector<HTMLElement>('button.header-wrapper');
            if (header && isRendered(header) && !isInClosedFolder(element)) {
                items.push({
                    kind: 'folder',
                    element: header,
                    folder: element,
                    isCollapsed: isFolderCollapsed(element),
                });
            }
        } else if (element.localName === 'vir-build-thread-row') {
            const row = element.shadowRoot?.querySelector<HTMLElement>('div.row');
            if (row && isRendered(row) && !isInClosedFolder(element)) {
                items.push({
                    kind: 'thread',
                    element: row,
                    folder: findComposedAncestor(element, 'vira-collapsible-wrapper'),
                    isCollapsed: false,
                });
            }
        }
    }
    return items;
}

/** The Build sidebar's thread rows on screen, top to bottom. Closed folders' rows are left out. */
export function findThreadRows(): ReadonlyArray<HTMLElement> {
    return findSidebarItems()
        .filter((item) => item.kind === 'thread')
        .map((item) => item.element);
}

/** The thread row of the thread on screen. */
export function findActiveThreadRow(rows: ReadonlyArray<HTMLElement> = findThreadRows()) {
    return rows.find((row) => row.classList.contains('active'));
}

/** The area the thread rows cover, for moving between it and the panes by direction. */
export function findSidebarRect(rows: ReadonlyArray<HTMLElement>): DOMRect | undefined {
    const rects = rows.map((row) => row.getBoundingClientRect());
    if (!rects.length) {
        return undefined;
    }
    const left = Math.min(...rects.map((rect) => rect.left));
    const right = Math.max(...rects.map((rect) => rect.right));
    const sidebar = rows[0] && findComposedAncestor(rows[0], 'vir-build-sidebar');
    const sidebarRect = sidebar?.getBoundingClientRect();
    return sidebarRect?.height
        ? new DOMRect(left, sidebarRect.top, right - left, sidebarRect.height)
        : new DOMRect(left, 0, right - left, window.innerHeight);
}

/** One split of a pane group: a strip of tabs and the body showing the selected one. */
export type PaneGroup = Readonly<{
    element: HTMLElement;
    /** The group's id in its tab layout. */
    groupId: string;
    /** The tab the group shows. Undefined for a group with no tabs. */
    displayedTabId: string | undefined;
}>;

/** Every pane group split on screen, in layout order. */
export function findPaneGroups(): ReadonlyArray<PaneGroup> {
    const panel = findShownActivityPanel();
    if (!panel) {
        return [];
    }
    return Array.from(walkDeep(panel))
        .filter((element) => element.localName === 'vir-tab-host' && isRendered(element))
        .flatMap((host) => {
            return Array.from(
                host.shadowRoot?.querySelectorAll<HTMLElement>('[data-group-id]') || [],
            );
        })
        .filter(isRendered)
        .map((element) => {
            const slotName = element.querySelector('div.body slot')?.getAttribute('name');
            return {
                element,
                groupId: element.getAttribute('data-group-id') || '',
                displayedTabId: slotName?.startsWith('tab-') ? slotName.slice(4) : undefined,
            };
        });
}

/** The pane group holding `element`, following slotted tab content to the group showing it. */
export function findGroupOf(
    groups: ReadonlyArray<PaneGroup>,
    element: Element | undefined,
): PaneGroup | undefined {
    return element
        ? groups.find((group) => isComposedDescendant(element, group.element))
        : undefined;
}

/** Whether `element` is in the Build sidebar. */
export function isInSidebar(element: Element | undefined) {
    return !!element && !!findComposedAncestor(element, 'vir-build-sidebar');
}

/** What the group's selected tab shows: the light DOM content assigned to its body's slot. */
function findGroupContent(group: PaneGroup): ReadonlyArray<Element> {
    return Array.from(group.element.querySelectorAll('div.body slot')).flatMap((slot) => {
        return slot instanceof HTMLSlotElement ? slot.assignedElements({flatten: true}) : [];
    });
}

/** The part of the group's selected tab that scrolls, such as a chat's message list. */
export function findGroupScroller(group: PaneGroup): Element | undefined {
    return findGroupContent(group)
        .map((content) => findLargestScrollable(content))
        .find((scroller) => !!scroller);
}

/** The text box to type in for the group's tab: a chat's message box, a terminal, or an editor. */
export function findGroupInput(group: PaneGroup): HTMLElement | undefined {
    for (const content of findGroupContent(group)) {
        for (const element of walkDeep(content)) {
            if (element.localName === 'vir-ai-chat-composer') {
                const textarea = element.shadowRoot?.querySelector('textarea');
                if (textarea && isRendered(textarea)) {
                    return textarea;
                }
            }
            if (element.matches('textarea.xterm-helper-textarea, .cm-content') && element instanceof HTMLElement) {
                return element;
            }
        }
    }
    return undefined;
}

/** Every chat message box on screen, anywhere in the page. */
export function findAllChatInputs(): ReadonlyArray<HTMLTextAreaElement> {
    return Array.from(walkDeep(document))
        .filter((element) => element.localName === 'vir-ai-chat-composer')
        .map((composer) => composer.shadowRoot?.querySelector('textarea'))
        .filter((textarea): textarea is HTMLTextAreaElement => !!textarea && isRendered(textarea));
}

/** The chat message box `element` is, if it is one. */
export function findComposerOf(element: Element | undefined): Element | undefined {
    const root = element?.getRootNode();
    return root instanceof ShadowRoot && root.host.localName === 'vir-ai-chat-composer'
        ? root.host
        : undefined;
}

/** Whether the composer's slash-command or file menu is open, which uses Escape to close. */
export function isComposerMenuOpen(composer: Element) {
    return !!composer.shadowRoot?.querySelector('.command-menu-popover');
}

/** The Build sidebar's search box. */
export function findSidebarSearch(): HTMLInputElement | undefined {
    const panel = findShownActivityPanel();
    if (!panel) {
        return undefined;
    }
    for (const element of walkDeep(panel)) {
        if (element.localName === 'vir-sidebar-search') {
            for (const inner of walkDeep(element)) {
                if (inner instanceof HTMLInputElement && isRendered(inner)) {
                    return inner;
                }
            }
        }
    }
    return undefined;
}

/** The activity strip's tabs, top to bottom, without `vira-tabs`'s hidden measuring copies. */
export function findActivityTabs(): ReadonlyArray<HTMLElement> {
    const strip = document.querySelector('vir-app')?.shadowRoot?.querySelector('vir-main-tabs');
    if (!strip) {
        return [];
    }
    return Array.from(walkDeep(strip)).filter(
        (element): element is HTMLElement =>
            element instanceof HTMLElement &&
            element.matches('div.tab-item') &&
            !element.matches('[class*="measure"] div.tab-item, .measure-selected') &&
            getComputedStyle(element).visibility !== 'hidden' &&
            isRendered(element),
    );
}

/** The agent's question waiting in `group`'s chat, with its option buttons in order. */
export function findGroupQuestion(group: PaneGroup):
    | Readonly<{
          card: Element;
          options: ReadonlyArray<HTMLElement>;
      }>
    | undefined {
    for (const content of findGroupContent(group)) {
        for (const element of walkDeep(content)) {
            if (element.localName === 'vir-ai-chat-question' && isRendered(element)) {
                return {
                    card: element,
                    options: Array.from(
                        element.shadowRoot?.querySelectorAll<HTMLElement>('button.option') || [],
                    ),
                };
            }
        }
    }
    return undefined;
}

/** The "New thread in ..." button of the folder whose collapsible is `folder`. */
export function findNewThreadButton(folder: Element | undefined): HTMLElement | undefined {
    return folder?.parentElement?.querySelector<HTMLElement>('button.new-thread') || undefined;
}

/**
 * The group's strip buttons that open the new-tab menu: `newTab` is the "+" button, `split` the
 * "New tab in right split" one beside it.
 */
export function findNewTabButton(group: PaneGroup, kind: 'newTab' | 'split'): HTMLElement | undefined {
    const triggers = Array.from(
        group.element.querySelectorAll(':scope div.strip-actions > vira-menu-trigger'),
    );
    const trigger = triggers[kind === 'newTab' ? 0 : 1];
    const button = trigger?.querySelector<HTMLElement>('[slot="vira-menu-trigger-trigger"]');
    return button?.shadowRoot?.querySelector<HTMLElement>('button') || button || undefined;
}
