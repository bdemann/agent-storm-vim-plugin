import {
    clickElement,
    findClickables,
    findRightClickables,
    findScopeRoot,
    isEditable,
} from './dom.ts';
import {createHintLabels} from './keys.ts';

/** What a picked hint does to its element. */
export enum HintAction {
    /** Clicks it, or focuses it when it takes text. */
    Click = 'click',
    /** Opens its right-click menu. */
    ContextMenu = 'contextMenu',
    /** Hovers it, for tooltips and hover-only buttons. */
    Hover = 'hover',
}

export type HintSession = Readonly<{
    /** Handles one key typed while hints show. Returns false once the session is over. */
    handleKey(key: string): boolean;
    cancel(): void;
}>;

/** Starts showing hints. Ends on its own, calling `onEnd`, once a hint is picked or none match. */
export function startHints({
    action,
    characters,
    beforeFocusInput,
    onEnd,
}: Readonly<{
    action: HintAction;
    characters: string;
    /** Runs before a picked text box takes focus, so typing in it counts as insert mode. */
    beforeFocusInput(): void;
    onEnd(): void;
}>): HintSession | undefined {
    const scope = findScopeRoot();
    const targets =
        action === HintAction.ContextMenu ? findRightClickables(scope) : findClickables(scope);
    if (!targets.length) {
        return undefined;
    }
    const labels = createHintLabels(targets.length, characters);
    const overlay = document.createElement('div');
    overlay.setAttribute('data-vim-plugin', 'hints');
    Object.assign(overlay.style, {
        position: 'fixed',
        inset: '0',
        pointerEvents: 'none',
        zIndex: '2147483647',
    });
    const markers = targets.map((target, index) => {
        const rect = target.getBoundingClientRect();
        const marker = document.createElement('span');
        const label = labels[index] || '';
        marker.textContent = label;
        Object.assign(marker.style, {
            position: 'fixed',
            left: `${Math.max(rect.left, 0)}px`,
            top: `${Math.max(rect.top, 0)}px`,
            padding: '0 3px',
            font: 'bold 11px/16px ui-monospace, monospace',
            textTransform: 'uppercase',
            color: '#302505',
            background: 'linear-gradient(#fff785, #ffc542)',
            border: '1px solid #c38a22',
            borderRadius: '3px',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.3)',
        });
        overlay.append(marker);
        return {
            label,
            target,
            marker,
        };
    });
    /** Inside an open dialog or menu, so it shows above it in the top layer. */
    (scope instanceof Element ? scope : document.body).append(overlay);

    let typed = '';
    function end() {
        overlay.remove();
        onEnd();
    }

    function activate(target: HTMLElement) {
        if (action === HintAction.Hover) {
            target.dispatchEvent(new PointerEvent('pointerover', {bubbles: true, composed: true}));
            target.dispatchEvent(new MouseEvent('mouseover', {bubbles: true, composed: true}));
            target.dispatchEvent(new MouseEvent('mouseenter', {composed: true}));
        } else if (action === HintAction.ContextMenu) {
            const rect = target.getBoundingClientRect();
            target.dispatchEvent(
                new MouseEvent('contextmenu', {
                    bubbles: true,
                    composed: true,
                    cancelable: true,
                    button: 2,
                    clientX: rect.left + rect.width / 2,
                    clientY: rect.top + rect.height / 2,
                }),
            );
        } else if (isEditable(target)) {
            beforeFocusInput();
            target.focus();
        } else {
            clickElement(target);
        }
    }

    return {
        handleKey(key) {
            if (key === '<Esc>') {
                end();
                return false;
            }
            if (key === '<BS>') {
                typed = typed.slice(0, -1);
            } else if (key.length === 1) {
                typed += key.toLowerCase();
            } else {
                return true;
            }
            const matching = markers.filter((marker) => marker.label.startsWith(typed));
            const exact = matching.find((marker) => marker.label === typed);
            if (exact) {
                end();
                activate(exact.target);
                return false;
            }
            if (!matching.length) {
                end();
                return false;
            }
            markers.forEach((marker) => {
                const isMatch = marker.label.startsWith(typed);
                marker.marker.style.display = isMatch ? '' : 'none';
                if (isMatch) {
                    marker.marker.innerHTML = '';
                    const done = document.createElement('span');
                    done.textContent = typed;
                    done.style.opacity = '0.4';
                    marker.marker.append(done, marker.label.slice(typed.length));
                }
            });
            return true;
        },
        cancel: end,
    };
}
