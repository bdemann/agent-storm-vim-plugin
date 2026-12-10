# agent-storm-vim-plugin

Vim keys for all of Agent Storm, in the spirit of Vimium: scroll, switch threads and tabs, move between splits, and click anything with hints.

Keys use vim's notation: `<C-h>` is Ctrl+H, `<C-w>h` is Ctrl+W then h, `<CR>` is Enter. New to vim? Play [Vim Adventures](https://vim-adventures.com), a game where you move through a map with vim keys, try [OpenVim's interactive tutorial](https://www.openvim.com), or run `vimtutor` in a terminal.

## Install

Needs Agent Storm 0.11.0 or newer and Node 22 or newer.

```sh
npx agent-storm-vim-plugin
```

Then in Agent Storm, open Settings > Plugins, approve Vim, and reload the window. `npx agent-storm-vim-plugin uninstall` removes it.

To work on it from a clone:

```sh
npm install
npm run build
ln -sfn "$PWD/dist" ~/.agent-storm/plugins/vim
```

Then choose "Trust while developing" for Vim in Settings > Plugins. Rebuild after changes, then reload the window. `npm test` and `npm run typecheck` check it; the type check needs an Agent Storm checkout (see `scripts/typecheck.mjs`).

## Settings

In Settings > Plugins > Vim:

- **Off on phones and tablets** (on by default): no vim keys on a device whose main input is touch. A narrow window on a computer keeps them.
- **After sending a message**: what happens once Enter sends from the chat box. Keep typing (the default), leave insert mode, or go to the next thread, for working through threads one after another.

## Modes

- **Normal**: the default. Keys below apply. The app focuses the chat box whenever a chat shows; the plugin takes that focus back, so nothing types into it until you enter insert mode.
- **Insert**: `i` or `a` (or a mouse click on the chat box or a terminal) to type there. `<Esc>` or `<C-[>` leaves. Escape no longer interrupts a running agent from the chat box; use `<C-c>` in normal mode. Escape still closes the chat box's `/` menu first.
- **Terminal / Editor**: insert mode in a terminal or a code editor like the Notes tab (which can run its own vim keys). It gets every key, Escape included. Escape twice quickly (within 400 ms) leaves, and so does `<C-\><C-n>`, as in Neovim.
- **Threads**: `<C-h>` from the leftmost pane moves a cursor into the thread list, or Review's PR list. `j` `k` move it (a closed folder is one line), `<CR>` `o` open the thread and go back to its pane or start a new thread in a folder, `O` starts a new thread in the cursor's folder, `za` `zo` `zc` `zR` `zM` fold, `h` `l` close and open folders like a file tree, `<Esc>` or `<C-l>` go back without opening.
- **Hints**: after `f`, type a hint's letters to click it. `<Esc>` cancels.

The bottom-right corner shows the mode and any keys typed so far. Press `?` for the full list.

## Keys

| Keys | Does |
| --- | --- |
| `j` `k` `h` `l` | Scroll the focused pane |
| `d` `u`, `<C-d>` `<C-u>` | Half page down, up |
| `<C-f>` `<C-b>` | Page down, up |
| `gg` `G` | Top, bottom |
| `J` `K` | Next, previous thread in the sidebar |
| `gt` `gT`, `{n}gt` | Next, previous tab in the focused split, tab n |
| `<C-w>h/j/k/l`, `<C-h/j/k/l>` | Focus the split (or sidebar) in that direction |
| `t`, `<C-w>v`, `<C-w>s` | New tab in this tab group, in a split to the right, below (pick from the menu with `j` `k` `l`) |
| `<C-w>H/J/K/L` | Move this tab to the tab group in that direction, or split it off that way |
| `<C-w>m` `<C-w>M` | Move this tab to the next, previous tab group |
| `<C-w>w` `<C-w>W` | Focus the next, previous split (tab group) |
| `i` `a` | Insert mode in the chat box or terminal, at or after the caret |
| `I` `A` | Insert at the start, end of the line |
| `o` `O` | Insert on a new line below, above |
| `1`-`9`, `<CR>` | With a question showing: pick an option, submit |
| `<C-c>` | Interrupt the chat's agent (copies while text is selected) |
| `gi` | Back to the last text box |
| `/` | Search threads. `<CR>` keeps the search and moves to the results; `<Esc>` clears it |
| `f` `F` `gh` | Hints to click, right-click (including things that only have a right-click menu), hover |
| `]]` `[[` | Next, previous section (foldable parts of a tab, like Review conversations); `za` `zo` `zc` `zR` `zM` fold them, `i` types in the section's reply box |
| `gs`, `{n}gs` | Next activity in the strip, activity n |
| `H` `L` | Back, forward |
| `yy` | Copy the page's link |
| `?` | Show the keys |

In a menu: `j` `k` move, `l` picks, `h` closes. A count before a key repeats it: `5j`, `3J`.

## Limits

- Vimium, or another vim-keys browser extension, takes keys before the page sees them, so the plugin's keys seem to do nothing. Exclude Agent Storm's address in the extension's options (in Vimium: "Excluded URLs and keys", such as `https://localhost:41880/*`).
- Keys typed inside an iframe, such as the Viewer and Files panes, never reach the plugin. Use `<C-h/l>` before focus goes in, or click out.
- Browsers keep some keys for themselves, like `<C-w>` in a normal browser tab. The `<C-h/j/k/l>` forms work there.
- It reads the app's markup (element names and classes), so a change to that markup can break a key until `src/app.ts` follows it.
