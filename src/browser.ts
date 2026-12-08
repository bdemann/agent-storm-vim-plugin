import {
    defineActivity,
    definePlugin,
    definePluginSettings,
    PluginSettingKind,
    resolvePluginSettings,
    type AppServices,
} from '@agent-storm/core/frontend';
import {html} from 'element-vir';
import {afterSendOptions, bindings, startVim} from './vim.ts';

export const vimPluginId = 'vim';

const vimSettings = definePluginSettings({
    isOffOnMobile: {
        kind: PluginSettingKind.Boolean,
        label: 'Off on phones and tablets',
        description:
            'Turns vim keys off on touch devices, where no keyboard is attached. A narrow window on a computer keeps them.',
        default: true,
    },
    afterSend: {
        kind: PluginSettingKind.Select,
        label: 'After sending a message',
        description:
            'What happens once Enter sends a message from the chat box, for working through threads one after another.',
        options: [
            {
                value: afterSendOptions.stay,
                label: 'Keep typing in the chat box',
            },
            {
                value: afterSendOptions.normal,
                label: 'Leave insert mode',
            },
            {
                value: afterSendOptions.nextThread,
                label: 'Go to the next thread',
            },
        ],
        default: afterSendOptions.stay,
    },
});

function readVimSettings(services: Readonly<AppServices>) {
    return resolvePluginSettings({
        plugin: {
            id: vimPluginId,
            settings: vimSettings,
        },
        settings: (services.folderData.value.live || services.folderData.value.snapshot)?.settings,
    });
}

/** A device whose main input is a finger, like a phone or tablet. */
const touchQuery = matchMedia('(hover: none) and (pointer: coarse)');

/**
 * Runs the key listener while the settings allow it here, starting and stopping it as the setting
 * or the device's input changes. Returns the remover.
 */
function startWhenAllowed(services: Readonly<AppServices>) {
    let stopVim: (() => void) | undefined;
    function sync() {
        const {isOffOnMobile} = readVimSettings(services);
        const isAllowed = !(isOffOnMobile && touchQuery.matches);
        if (isAllowed && !stopVim) {
            stopVim = startVim({
                services,
                readAfterSend: () => readVimSettings(services).afterSend,
            });
        } else if (!isAllowed && stopVim) {
            stopVim();
            stopVim = undefined;
        }
    }
    sync();
    const removeSettingsListener = services.folderData.listen(false, sync);
    touchQuery.addEventListener('change', sync);
    return () => {
        removeSettingsListener();
        touchQuery.removeEventListener('change', sync);
        stopVim?.();
    };
}

/**
 * Hosts the key listener, which `startWithApp` runs for as long as the plugin is on, whether or not
 * this activity's tab shows. The tab itself, off by default, lists the keys.
 */
const vimActivity = defineActivity({
    id: vimPluginId,
    label: 'Vim',
    isEnabledByDefault: false,
    mobileMenuTitle: undefined,
    sidebar: undefined,
    isKeptMounted: false,
    startWithApp({services}) {
        return startWhenAllowed(services);
    },
    render() {
        return html`
            <div style="padding: 16px 24px; overflow: auto; height: 100%; box-sizing: border-box">
                <h2>Vim keys</h2>
                <p>Press <code>?</code> anywhere outside a text box to see these in an overlay.</p>
                <table>
                    ${bindings.map(
                        (binding) => html`
                            <tr>
                                <td style="font-family: monospace; padding-right: 24px">
                                    ${binding.keys.join('  ')}
                                </td>
                                <td>${binding.description}</td>
                            </tr>
                        `,
                    )}
                </table>
            </div>
        `;
    },
});

export default definePlugin({
    id: vimPluginId,
    name: 'Vim',
    description:
        'Vim keys for the whole app: scroll, switch threads and tabs, move between splits, and click anything with Vimium-style hints.',
    activities: [vimActivity],
    settings: vimSettings,
});
