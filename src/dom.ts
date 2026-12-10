/**
 * Reading the app's DOM through its shadow roots, since every element-vir element keeps its
 * contents in one.
 */

/** Whether an open popover is a menu, not a tooltip, which keys shouldn't be trapped in. */
function isMenu(popover: Element) {
    for (const element of walkRendered(popover)) {
        if (element.localName === 'vira-menu' || element.matches('[role="menu"], [role="menuitem"]')) {
            return true;
        }
    }
    return false;
}

/**
 * Whether an open popover can be seen. Some stay open while hidden, like a dropdown kept ready,
 * and those mustn't take the keys.
 */
function isShownPopover(popover: Element) {
    const rect = popover.getBoundingClientRect();
    const style = getComputedStyle(popover);
    return (
        rect.width >= 1 &&
        rect.height >= 1 &&
        style.visibility !== 'hidden' &&
        style.display !== 'none' &&
        Number(style.opacity) > 0.05 &&
        findMenuItemsShown(popover)
    );
}

/** Whether any of the popover's menu items take up room on screen. */
function findMenuItemsShown(popover: Element) {
    for (const element of walkRendered(popover)) {
        if (element.matches('[role="menuitem"], [role="option"]')) {
            const rect = element.getBoundingClientRect();
            if (rect.width >= 1 && rect.height >= 1) {
                return true;
            }
        }
    }
    return false;
}

/**
 * What keys and hints act within: an open modal dialog or menu, which makes the rest of the page
 * unreachable, or else the whole document.
 */
export function findScopeRoot(): Element | Document {
    let found: Element | undefined;
    for (const element of walkDeep(document)) {
        if (
            (element instanceof HTMLDialogElement && element.matches(':modal')) ||
            (element.hasAttribute('popover') &&
                element.matches(':popover-open') &&
                isShownPopover(element) &&
                isMenu(element))
        ) {
            /** The last one is on top. */
            found = element;
        }
    }
    return found || document;
}

/**
 * Every element shown under `root`, the way it renders: a shadow host's shadow root instead of its
 * own children, and each slot's assigned elements where the slot is. Unlike {@link walkDeep}, this
 * finds the menu items a popover shows through a slot. Walks the whole page for the document.
 */
export function* walkRendered(root: ParentNode): Generator<Element> {
    if (root instanceof Document) {
        yield* walkDeep(root);
        return;
    }
    const children =
        root instanceof Element && root.shadowRoot
            ? Array.from(root.shadowRoot.children)
            : Array.from(root.children);
    for (const child of children) {
        if (child instanceof HTMLSlotElement) {
            for (const assigned of child.assignedElements({flatten: true})) {
                yield assigned;
                yield* walkRendered(assigned);
            }
        } else {
            yield child;
            yield* walkRendered(child);
        }
    }
}

/** Every element under `root`, its open shadow roots' elements included, in document order. */
export function* walkDeep(root: ParentNode): Generator<Element> {
    /** `root`'s own shadow root too, or walking from a host like an activity panel finds nothing. */
    if (root instanceof Element && root.shadowRoot) {
        yield* walkDeep(root.shadowRoot);
    }
    for (const child of Array.from(root.children)) {
        yield child;
        yield* walkDeep(child);
    }
}

/** The focused element, looking inside shadow roots instead of stopping at their hosts. */
export function findDeepActiveElement(): Element | undefined {
    let active: Element | null = document.activeElement;
    while (active?.shadowRoot?.activeElement) {
        active = active.shadowRoot.activeElement;
    }
    return active && active !== document.body ? active : undefined;
}

/** The element's parent, stepping out of a shadow root to its host. */
export function findComposedParent(element: Element): Element | undefined {
    /** Slotted content shows where its slot is, so that's where it belongs on screen. */
    if (element.assignedSlot) {
        return element.assignedSlot;
    }
    if (element.parentElement) {
        return element.parentElement;
    }
    const root = element.getRootNode();
    return root instanceof ShadowRoot ? root.host : undefined;
}

/** Whether `element` or one of its composed ancestors matches `selector`. */
export function findComposedAncestor(element: Element, selector: string): Element | undefined {
    for (
        let current: Element | undefined = element;
        current;
        current = findComposedParent(current)
    ) {
        if (current.matches(selector)) {
            return current;
        }
    }
    return undefined;
}

const textInputTypes = new Set([
    '',
    'text',
    'search',
    'email',
    'url',
    'tel',
    'password',
    'number',
    'date',
    'datetime-local',
    'month',
    'time',
    'week',
]);

/** Whether typing in `element` writes text, so vim keys must leave it alone. */
export function isEditable(element: Element | undefined): boolean {
    if (!element) {
        return false;
    }
    if (element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) {
        return true;
    }
    if (element instanceof HTMLInputElement) {
        return textInputTypes.has(element.type.toLowerCase());
    }
    return element instanceof HTMLElement && element.isContentEditable;
}

/**
 * Whether `element` is in a CodeMirror editor, like the Notes tab's, which can run its own vim keys
 * and so needs every key, Escape included.
 */
export function isInCodeEditor(element: Element | undefined): boolean {
    return !!element && !!findComposedAncestor(element, '.cm-editor');
}

/** Whether `element` handles every key itself: a terminal or a code editor. */
export function hasOwnKeys(element: Element | undefined): boolean {
    return isInTerminal(element) || isInCodeEditor(element);
}

/** Whether `element` is inside an xterm.js terminal, which needs every key including Escape. */
export function isInTerminal(element: Element | undefined): boolean {
    return !!element && !!findComposedAncestor(element, '.xterm');
}

/** Whether any of `element` shows on screen. */
export function isOnScreen(element: Element): boolean {
    const rect = element.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) {
        return false;
    }
    if (
        rect.bottom < 0 ||
        rect.right < 0 ||
        rect.top > window.innerHeight ||
        rect.left > window.innerWidth
    ) {
        return false;
    }
    const style = getComputedStyle(element);
    return style.visibility !== 'hidden' && style.display !== 'none' && style.opacity !== '0';
}

/** The topmost element at a point, looking inside shadow roots. */
export function findDeepElementAtPoint(x: number, y: number): Element | undefined {
    let found = document.elementFromPoint(x, y) || undefined;
    while (found?.shadowRoot) {
        const inner = found.shadowRoot.elementFromPoint(x, y);
        if (!inner || inner === found) {
            break;
        }
        found = inner;
    }
    return found;
}

export function isComposedDescendant(element: Element, ancestor: Element) {
    for (
        let current: Element | undefined = element;
        current;
        current = findComposedParent(current)
    ) {
        if (current === ancestor) {
            return true;
        }
    }
    return false;
}

/** Whether the element isn't covered by another, such as a modal's backdrop. */
function isUncovered(element: Element) {
    const rect = element.getBoundingClientRect();
    const points = [
        [
            rect.left + rect.width / 2,
            rect.top + rect.height / 2,
        ],
        [
            rect.left + 2,
            rect.top + 2,
        ],
        [
            rect.right - 2,
            rect.bottom - 2,
        ],
    ] as const;
    return points.some(
        ([
            x,
            y,
        ]) => {
            const hit = findDeepElementAtPoint(
                Math.min(Math.max(x, 0), window.innerWidth - 1),
                Math.min(Math.max(y, 0), window.innerHeight - 1),
            );
            return !!hit && (isComposedDescendant(hit, element) || isComposedDescendant(element, hit));
        },
    );
}

/** Real controls: what a click is meant for. Anything inside one, like a button's icon, is part of it. */
const controlSelector = [
    'a[href]',
    'button',
    'input:not([type="hidden"])',
    'textarea',
    'select',
    'summary',
    'label[for]',
    '[role="button"]',
    '[role="link"]',
    '[role="tab"]',
    '[role="menuitem"]',
    '[role="option"]',
    '[role="checkbox"]',
    '[role="switch"]',
    '[role="treeitem"]',
    '[role="radio"]',
    '[contenteditable=""]',
    '[contenteditable="true"]',
].join(',');

/**
 * Things that are only focusable or draggable, often a wrapper around real controls, like a
 * right-click menu's anchor around a link. They get a hint only when nothing inside them does.
 */
const weakSelector = [
    '[tabindex]:not([tabindex="-1"])',
    '[draggable="true"]',
].join(',');

function isPointerTarget(element: Element) {
    if (getComputedStyle(element).cursor !== 'pointer') {
        return false;
    }
    /** Only the outermost of a run of pointer elements, so a button's icon isn't its own hint. */
    const parent = findComposedParent(element);
    return !parent || getComputedStyle(parent).cursor !== 'pointer';
}

/**
 * The elements a hint can click: interactive elements plus anything styled as clickable, on screen
 * and not covered. Nested candidates keep only the outermost, like a button holding an icon.
 */
/**
 * Vira's popover anchor: a `<button>` it wraps around whatever opens a menu, such as a link with a
 * right-click menu. It's a wrapper, so what's inside it should get the hint.
 */
function isPopoverAnchor(element: Element) {
    const root = element.getRootNode();
    return (
        element.classList.contains('dropdown-wrapper') &&
        root instanceof ShadowRoot &&
        root.host.localName === 'vira-popover-trigger'
    );
}

/** A real control, not a wrapper around one. */
function isControl(element: Element) {
    return element.matches(controlSelector) && !isPopoverAnchor(element);
}

export function findClickables(root: ParentNode): ReadonlyArray<HTMLElement> {
    const candidates: HTMLElement[] = [];
    for (const element of walkRendered(root)) {
        if (!(element instanceof HTMLElement) || element.closest('[data-vim-plugin]')) {
            continue;
        }
        if (
            (element.matches(controlSelector) ||
                element.matches(weakSelector) ||
                isPointerTarget(element)) &&
            !element.matches(':disabled') &&
            element.getAttribute('aria-disabled') !== 'true'
        ) {
            candidates.push(element);
        }
    }
    const visible = candidates.filter((element) => isOnScreen(element) && isUncovered(element));
    const controls = visible.filter(isControl);
    return visible.filter((element) => {
        /** Part of a real control, like a button's icon or label. */
        if (controls.some((control) => control !== element && isComposedDescendant(element, control))) {
            return false;
        }
        /** A wrapper, like a focusable menu anchor around a link, gives way to what's inside it. */
        return (
            isControl(element) ||
            !visible.some((inner) => inner !== element && isComposedDescendant(inner, element))
        );
    });
}

function isScrollable(element: Element) {
    const style = getComputedStyle(element);
    const overflows = /(auto|scroll|overlay)/;
    return (
        (overflows.test(style.overflowY) && element.scrollHeight > element.clientHeight + 1) ||
        (overflows.test(style.overflowX) && element.scrollWidth > element.clientWidth + 1)
    );
}

/** The nearest scrollable composed ancestor of `element`, itself included. */
export function findScrollableAncestor(element: Element | undefined): Element | undefined {
    for (let current = element; current; current = findComposedParent(current)) {
        if (isScrollable(current)) {
            return current;
        }
    }
    return undefined;
}

/** The largest scrollable element on screen, which is usually the main content. */
export function findLargestScrollable(root: ParentNode): Element | undefined {
    let best: Element | undefined;
    let bestArea = 0;
    for (const element of walkRendered(root)) {
        if (!isScrollable(element) || !isOnScreen(element) || isInTerminal(element)) {
            continue;
        }
        const rect = element.getBoundingClientRect();
        const area = rect.width * rect.height;
        if (area > bestArea) {
            best = element;
            bestArea = area;
        }
    }
    return best;
}

/**
 * Clicks `element`. A plain click, not mousedown: the app's tab strips open their menu on a press
 * that misses a tab, and its dropdowns open on a click with no mouse press.
 */
export function clickElement(element: HTMLElement) {
    element.focus({preventScroll: true});
    element.click();
}

/** The items of the open menu `scope`, top to bottom, leaving out disabled ones. */
export function findMenuItems(scope: Element): ReadonlyArray<HTMLElement> {
    return Array.from(walkRendered(scope)).filter(
        (element): element is HTMLElement =>
            element instanceof HTMLElement &&
            element.matches('[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"]') &&
            element.getAttribute('aria-disabled') !== 'true' &&
            !element.hasAttribute('disabled') &&
            element.getClientRects().length > 0,
    );
}

/**
 * Everything under `root` that opens a right-click menu, as the element to send the right-click
 * to: each vira context-menu trigger's anchor. Many aren't otherwise clickable, like a card or a
 * header, so plain hints wouldn't label them.
 */
export function findContextMenuTargets(root: ParentNode): ReadonlyArray<HTMLElement> {
    return Array.from(walkRendered(root))
        .filter((element) => {
            return (
                element.localName === 'vira-popover-trigger' &&
                element.classList.contains('vira-popover-trigger-context-menu')
            );
        })
        .map((trigger) => trigger.shadowRoot?.querySelector<HTMLElement>('.dropdown-wrapper'))
        .filter((anchor): anchor is HTMLElement => !!anchor && isOnScreen(anchor) && isUncovered(anchor));
}

/** For `F`: right-click menu anchors, plus clickable things outside them. */
export function findRightClickables(root: ParentNode): ReadonlyArray<HTMLElement> {
    const anchors = findContextMenuTargets(root);
    const others = findClickables(root).filter((element) => {
        return !anchors.some((anchor) => isComposedDescendant(element, anchor));
    });
    return [
        ...anchors,
        ...others,
    ];
}
