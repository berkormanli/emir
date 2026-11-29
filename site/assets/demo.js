// The landing page's hero: a simulated shell running the hybrid task manager
// from examples/hybrid-cli-example.ts. `tasks …` behaves like a CLI, `tasks -i`
// opens the TUI. Everything is drawn into a fixed grid of character cells,
// the same way emir's ScreenBuffer works, then turned into HTML.
(() => {
    const root = document.querySelector('[data-term]');
    if (!root) return;

    const COLS = 64;
    const ROWS = 18;
    const screenEl = root.querySelector('.term__screen');
    const hintEl = root.querySelector('.term__hint');
    const liveEl = root.querySelector('[data-term-live]');
    const restartBtn = root.querySelector('.term__restart');
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

    const STATUSES = ['pending', 'in-progress', 'done'];
    const PRIORITIES = ['low', 'medium', 'high'];
    const STATUS_CLS = { pending: 'c-dim', 'in-progress': 'c-warn', done: 'c-ok' };

    // ---------------------------------------------------------------- screen

    class Screen {
        constructor(w, h) {
            this.w = w;
            this.h = h;
            this.rows = Array.from({ length: h }, () =>
                Array.from({ length: w }, () => ({ ch: ' ', cls: '', act: '' })));
        }
        put(x, y, str, cls = '', act = '') {
            if (y < 0 || y >= this.h) return;
            const chars = Array.from(String(str));
            for (let i = 0; i < chars.length; i++) {
                const cx = x + i;
                if (cx < 0 || cx >= this.w) continue;
                this.rows[y][cx] = { ch: chars[i], cls, act };
            }
        }
        fill(x, y, w, h, ch = ' ', cls = '', act = '') {
            for (let r = y; r < y + h; r++) this.put(x, r, ch.repeat(w), cls, act);
        }
        box(x, y, w, h, title = '', cls = 'c-frame') {
            this.put(x, y, '╭' + '─'.repeat(w - 2) + '╮', cls);
            for (let r = y + 1; r < y + h - 1; r++) {
                this.put(x, r, '│', cls);
                this.put(x + w - 1, r, '│', cls);
            }
            this.put(x, y + h - 1, '╰' + '─'.repeat(w - 2) + '╯', cls);
            if (title) this.put(x + 2, y, ` ${title} `, 'c-b');
        }
        shade() {
            for (const row of this.rows) for (const cell of row) { cell.cls = 'c-shade'; cell.act = ''; }
        }
        toHTML() {
            const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            return this.rows.map((row) => {
                let html = '';
                let run = '';
                let cls = row[0].cls;
                let act = row[0].act;
                const flush = () => {
                    if (!run) return;
                    if (!cls && !act) html += esc(run);
                    else {
                        const c = [cls, act ? 'c-click' : ''].filter(Boolean).join(' ');
                        html += `<span class="${c}"${act ? ` data-act="${act}"` : ''}>${esc(run)}</span>`;
                    }
                    run = '';
                };
                for (const cell of row) {
                    if (cell.cls !== cls || cell.act !== act) { flush(); cls = cell.cls; act = cell.act; }
                    run += cell.ch;
                }
                flush();
                return html;
            }).join('\n');
        }
    }

    const pad = (s, n) => {
        s = String(s);
        return s.length > n ? s.slice(0, n - 1) + '…' : s + ' '.repeat(n - s.length);
    };

    // ---------------------------------------------------------------- state

    let tasks, nextId, mode, shell, stack, flash, directView, timers;

    function reset() {
        tasks = [
            { id: 1, title: 'Set up CI', priority: 'high', status: 'done' },
            { id: 2, title: 'Ship 0.1', priority: 'medium', status: 'in-progress' }
        ];
        nextId = 3;
        mode = 'shell';
        shell = { lines: [], input: '' };
        stack = [];
        flash = '';
        directView = false;
        (timers || []).forEach(clearInterval);
        timers = [];
    }

    function announce(text) {
        if (liveEl) liveEl.textContent = text;
    }

    // ---------------------------------------------------------------- shell

    const PROMPT = [['~/tasks', 'c-acc'], [' $ ', 'c-dim']];
    const out = (text = '', cls = '') => shell.lines.push([[text, cls]]);
    const outSegs = (segs) => shell.lines.push(segs);

    function tokenize(line) {
        const args = [];
        const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
        let m;
        while ((m = re.exec(line))) args.push(m[1] ?? m[2] ?? m[3]);
        return args;
    }

    function parseFlags(args) {
        const f = { _: [] };
        const takesValue = { p: 'priority', priority: 'priority', s: 'status', status: 'status' };
        const bools = { i: 'interactive', interactive: 'interactive', h: 'help', help: 'help', v: 'version', version: 'version' };
        for (let i = 0; i < args.length; i++) {
            const a = args[i];
            const m = /^--?([a-z-]+)(?:=(.*))?$/.exec(a);
            if (!m) { f._.push(a); continue; }
            const [, name, inline] = m;
            if (takesValue[name]) f[takesValue[name]] = inline ?? args[++i];
            else if (bools[name]) f[bools[name]] = true;
            else f.unknown = a;
        }
        return f;
    }

    function runLine(line) {
        outSegs([...PROMPT, [line, '']]);
        const argv = tokenize(line.trim());
        if (!argv.length) return;
        const [cmd, ...rest] = argv;
        if (cmd === 'clear') { shell.lines = []; return; }
        if (cmd === 'help') { out('This is a simulated shell. Try: tasks --help', 'c-dim'); return; }
        if (cmd !== 'tasks') {
            out(`command not found: ${cmd}`, 'c-err');
            out('Try: tasks --help', 'c-dim');
            return;
        }
        runTasks(rest);
    }

    function printHelp() {
        out('task-manager 1.0.0', 'c-b');
        out('A task management CLI with TUI support', 'c-dim');
        out('');
        out('Usage: tasks [command] [options]');
        out('');
        out('Commands:', 'c-b');
        [['list', 'List all tasks'], ['add', 'Add a new task'], ['update', 'Update task status'],
         ['delete', 'Delete a task'], ['stats', 'Show task statistics']]
            .forEach(([c, d]) => outSegs([['  ' + pad(c, 10), 'c-acc'], [d, '']]));
        out('Options:', 'c-b');
        outSegs([['  ' + pad('-i, --interactive', 20), 'c-acc'], ['Open the interactive menu', '']]);
        outSegs([['  ' + pad('-h, --help', 20), 'c-acc'], ['Show help', '']]);
    }

    function runTasks(args) {
        const f = parseFlags(args);
        if (f.unknown) { out(`Unknown option: ${f.unknown}`, 'c-err'); return; }
        if (f.interactive) { openTUI(f._[0]); return; }
        if (f.version) { out('1.0.0'); return; }
        const [sub, ...pos] = f._;
        if (!sub || f.help) { printHelp(); return; }

        switch (sub) {
            case 'list': {
                const rows = f.status ? tasks.filter((t) => t.status === f.status) : tasks;
                if (!rows.length) { out(f.status ? `No ${f.status} tasks.` : 'No tasks yet. Add one with: tasks add "Title"', 'c-dim'); return; }
                out(pad('ID', 4) + pad('TITLE', 24) + pad('PRIORITY', 10) + 'STATUS', 'c-b');
                rows.forEach((t) => outSegs([
                    [pad(t.id, 4) + pad(t.title, 24) + pad(t.priority, 10), ''],
                    [t.status, STATUS_CLS[t.status]]
                ]));
                return;
            }
            case 'add': {
                const title = pos.join(' ').trim();
                const priority = f.priority ?? 'medium';
                if (!title) { out('error: missing task title', 'c-err'); out('usage: tasks add "Title" [-p low|medium|high]', 'c-dim'); return; }
                if (!PRIORITIES.includes(priority)) { out(`error: priority must be one of ${PRIORITIES.join(', ')}`, 'c-err'); return; }
                const t = { id: nextId++, title, priority, status: 'pending' };
                tasks.push(t);
                outSegs([['✓ ', 'c-ok'], [`Added task #${t.id}: ${t.title} (${t.priority})`, '']]);
                return;
            }
            case 'update': {
                const t = tasks.find((x) => x.id === Number(pos[0]));
                if (!t || !STATUSES.includes(pos[1])) { out('usage: tasks update <id> pending|in-progress|done', 'c-dim'); return; }
                t.status = pos[1];
                outSegs([['✓ ', 'c-ok'], [`Task #${t.id} is now ${t.status}`, '']]);
                return;
            }
            case 'delete': {
                const t = tasks.find((x) => x.id === Number(pos[0]));
                if (!t) { out('usage: tasks delete <id>', 'c-dim'); return; }
                tasks = tasks.filter((x) => x !== t);
                outSegs([['✓ ', 'c-ok'], [`Deleted task #${t.id}`, '']]);
                return;
            }
            case 'stats': {
                const n = (s) => tasks.filter((t) => t.status === s).length;
                const pct = tasks.length ? Math.round((n('done') / tasks.length) * 100) : 0;
                out(`${tasks.length} tasks, ${pct}% done`, 'c-b');
                STATUSES.forEach((s) => outSegs([['  ' + pad(s, 13), STATUS_CLS[s]], [String(n(s)), '']]));
                return;
            }
            default:
                out(`Unknown command: ${sub}`, 'c-err');
                out('Run tasks --help to see the commands.', 'c-dim');
        }
    }

    function drawShell(s) {
        const visible = shell.lines.slice(-(ROWS - 1));
        visible.forEach((segs, y) => {
            let x = 0;
            for (const [text, cls] of segs) { s.put(x, y, text, cls); x += Array.from(text).length; }
        });
        const y = visible.length;
        let x = 0;
        for (const [text, cls] of PROMPT) { s.put(x, y, text, cls); x += text.length; }
        const room = COLS - x - 1;
        const input = shell.input.length > room ? shell.input.slice(-room) : shell.input;
        s.put(x, y, input);
        s.put(x + input.length, y, ' ', 'c-cur');
    }

    // ---------------------------------------------------------------- TUI views

    const FRAME = { x: 1, y: 0, w: COLS - 2, h: ROWS - 1 };

    function drawFrame(s, crumbs) {
        s.box(FRAME.x, FRAME.y, FRAME.w, FRAME.h, ['task-manager', ...crumbs].join(' › '));
    }

    function drawStatus(s, hint) {
        s.put(1, ROWS - 1, hint, 'c-dim');
        if (flash) s.put(COLS - 1 - flash.length, ROWS - 1, flash, 'c-ok');
    }

    function setFlash(text) {
        flash = text;
        announce(text);
    }

    function back() {
        stopTimers();
        stack.pop();
        if (!stack.length) exitTUI();
    }

    function push(view) {
        stack.push(view);
    }

    function menuView(crumbs, items, onPick) {
        const selectable = (i) => items[i] && !items[i].separator;
        const v = {
            kind: 'menu',
            sel: items.findIndex((it) => !it.separator),
            draw(s) {
                drawFrame(s, crumbs);
                items.forEach((it, i) => {
                    const y = 2 + i;
                    if (it.separator) { s.put(3, y, '─'.repeat(FRAME.w - 4), 'c-frame'); return; }
                    const on = i === v.sel;
                    const line = ' ' + (on ? '› ' : '  ') + pad(it.label, 26) + (it.desc ? pad(it.desc, FRAME.w - 34) : '');
                    s.put(2, y, pad(line, FRAME.w - 2), on ? 'c-sel' : '', `menu:${i}`);
                    if (!on && it.desc) s.put(31, y, pad(it.desc, FRAME.w - 33), 'c-dim', `menu:${i}`);
                    if (it.sub && !on) s.put(FRAME.w - 2, y, '›', 'c-dim', `menu:${i}`);
                });
                drawStatus(s, '↑↓ move  enter select  esc back');
            },
            key(k) {
                if (k === 'up' || k === 'down') {
                    const d = k === 'up' ? -1 : 1;
                    let i = v.sel;
                    do { i = (i + d + items.length) % items.length; } while (!selectable(i));
                    v.sel = i;
                } else if (k === 'home') v.sel = items.findIndex((it) => !it.separator);
                else if (k === 'end') v.sel = items.length - 1 - [...items].reverse().findIndex((it) => !it.separator);
                else if (k === 'enter' || k === 'space' || k === 'right') onPick(items[v.sel]);
                else if (k === 'escape' || k === 'left' || k === 'backspace') back();
            },
            click(i) { if (selectable(i)) { v.sel = i; onPick(items[i]); } }
        };
        return v;
    }

    function tableView() {
        const v = {
            kind: 'table',
            sel: 0,
            draw(s) {
                drawFrame(s, ['list']);
                const cols = [['ID', 5], ['Title', 26], ['Priority', 11], ['Status', 12]];
                let x = 4;
                cols.forEach(([h, w]) => { s.put(x, 2, pad(h, w), 'c-b'); x += w + 1; });
                s.put(3, 3, '─'.repeat(FRAME.w - 4), 'c-frame');
                if (!tasks.length) s.put(4, 5, 'No tasks yet. Choose "add" in the menu.', 'c-dim');
                tasks.forEach((t, i) => {
                    const y = 4 + i;
                    if (y >= FRAME.h - 1) return;
                    const on = i === v.sel;
                    const cells = [t.id, t.title, t.priority, t.status];
                    if (on) s.put(3, y, ' '.repeat(FRAME.w - 4), 'c-sel');
                    let cx = 4;
                    cells.forEach((c, ci) => {
                        const cls = on ? 'c-sel' : ci === 3 ? STATUS_CLS[t.status] : (ci === 2 && t.priority === 'high' ? 'c-warn' : '');
                        s.put(cx, y, pad(c, cols[ci][1]), cls);
                        cx += cols[ci][1] + 1;
                    });
                });
                s.put(4, FRAME.h - 2, `${tasks.length} rows`, 'c-dim');
                drawStatus(s, '↑↓ move  enter select  esc back');
            },
            key(k) {
                if (k === 'up') v.sel = Math.max(0, v.sel - 1);
                else if (k === 'down') v.sel = Math.min(tasks.length - 1, v.sel + 1);
                else if (k === 'enter' && tasks[v.sel]) setFlash(`Selected task #${tasks[v.sel].id}`);
                else if (k === 'escape' || k === 'left' || k === 'backspace') back();
            }
        };
        return v;
    }

    function formView() {
        const fields = [
            { type: 'text', label: 'Title', value: '', error: '' },
            { type: 'select', label: 'Priority', options: PRIORITIES, idx: 1 },
            { type: 'button', label: 'Save' }
        ];
        const W = 30;
        const v = {
            kind: 'form',
            focus: 0,
            draw(s) {
                drawFrame(s, ['add']);
                s.put(4, 2, 'Add a new task', 'c-b');
                fields.forEach((f, i) => {
                    const y = 4 + i * 3;
                    const on = v.focus === i;
                    if (f.type === 'button') {
                        s.put(16, y, '[ Save ]', on ? 'c-sel' : 'c-acc', `field:${i}`);
                        return;
                    }
                    s.put(4, y, pad(f.label, 11), on ? 'c-acc' : '', `field:${i}`);
                    if (f.type === 'text') {
                        s.put(16, y, '[', 'c-frame');
                        const shown = on ? f.value.slice(-(W - 1)) : f.value;
                        s.put(17, y, pad(shown || (on ? '' : 'What needs doing?'), W), f.value ? 'c-b' : 'c-dim', `field:${i}`);
                        s.put(17 + W, y, ']', 'c-frame');
                        if (on) s.put(17 + shown.length, y, ' ', 'c-cur');
                        if (f.error) s.put(17, y + 1, f.error, 'c-err');
                    } else {
                        const label = f.options[f.idx];
                        s.put(16, y, on ? '‹ ' : '  ', 'c-acc');
                        s.put(18, y, pad(label, 8), on ? 'c-b' : '', `field:${i}`);
                        s.put(26, y, on ? ' ›' : '  ', 'c-acc');
                        if (on) s.put(30, y, '↑↓ change', 'c-dim');
                    }
                });
                drawStatus(s, 'tab next  enter continue  esc cancel');
            },
            validate() {
                const f = fields[0];
                f.error = f.value.trim() ? '' : 'Title is required';
                return !f.error;
            },
            submit() {
                if (!v.validate()) { v.focus = 0; return; }
                const t = { id: nextId++, title: fields[0].value.trim(), priority: PRIORITIES[fields[1].idx], status: 'pending' };
                tasks.push(t);
                setFlash(`Added task #${t.id}`);
                back();
            },
            move(d) {
                if (v.focus === 0 && d > 0) v.validate();
                v.focus = (v.focus + d + fields.length) % fields.length;
            },
            key(k, ch) {
                const f = fields[v.focus];
                if (k === 'escape') { back(); return; }
                if (k === 'tab') { v.move(1); return; }
                if (k === 'shift+tab') { v.move(-1); return; }
                if (f.type === 'text') {
                    if (ch) { if (f.value.length < 40) f.value += ch; f.error = ''; }
                    else if (k === 'backspace') f.value = f.value.slice(0, -1);
                    else if (k === 'enter' || k === 'down') v.move(1);
                    else if (k === 'up') v.move(-1);
                } else if (f.type === 'select') {
                    if (k === 'up' || k === 'left') f.idx = (f.idx + PRIORITIES.length - 1) % PRIORITIES.length;
                    else if (k === 'down' || k === 'right') f.idx = (f.idx + 1) % PRIORITIES.length;
                    else if (k === 'enter') v.move(1);
                    else if (ch && /[lmh]/i.test(ch)) f.idx = PRIORITIES.findIndex((p) => p[0] === ch.toLowerCase());
                } else {
                    if (k === 'enter' || k === 'space') v.submit();
                    else if (k === 'up') v.move(-1);
                }
            },
            click(i) { v.focus = i; if (fields[i].type === 'button') v.submit(); }
        };
        return v;
    }

    function dialogView(under, title, lines, onYes) {
        const v = {
            kind: 'dialog',
            sel: 1,
            draw(s) {
                under.draw(s);
                s.shade();
                const w = 44, h = 8 + lines.length - 1;
                const x = Math.floor((COLS - w) / 2), y = 4;
                s.fill(x, y, w, h, ' ');
                s.box(x, y, w, h, title, 'c-warn');
                lines.forEach((l, i) => s.put(x + 3, y + 2 + i, l, i ? 'c-dim' : ''));
                const by = y + h - 3;
                s.put(x + 12, by, '[ Yes ]', v.sel === 0 ? 'c-sel' : 'c-acc', 'dlg:0');
                s.put(x + 23, by, '[ No ]', v.sel === 1 ? 'c-sel' : 'c-acc', 'dlg:1');
                drawStatus(s, '←→ choose  enter confirm  esc cancel');
            },
            key(k, ch) {
                if (k === 'left' || k === 'right' || k === 'tab' || k === 'shift+tab') v.sel = 1 - v.sel;
                else if (k === 'enter' || k === 'space') v.click(v.sel);
                else if (k === 'escape' || ch === 'n') v.click(1);
                else if (ch === 'y') v.click(0);
            },
            click(i) {
                stack.pop();
                if (i === 0) onYes();
            }
        };
        return v;
    }

    function statsView() {
        return {
            kind: 'stats',
            draw(s) {
                drawFrame(s, ['stats']);
                s.put(4, 2, 'Tasks by status', 'c-b');
                const counts = STATUSES.map((st) => tasks.filter((t) => t.status === st).length);
                const max = Math.max(1, ...counts);
                STATUSES.forEach((st, i) => {
                    const y = 4 + i * 2;
                    const len = Math.round((counts[i] / max) * 30);
                    s.put(4, y, pad(st, 13), STATUS_CLS[st]);
                    s.put(17, y, '█'.repeat(len), 'c-acc');
                    s.put(18 + len, y, String(counts[i]), 'c-b');
                });
                const done = tasks.length ? counts[2] / tasks.length : 0;
                const filled = Math.round(done * 30);
                s.put(4, 11, pad('Completion', 13));
                s.put(17, 11, '█'.repeat(filled), 'c-ok');
                s.put(17 + filled, 11, '░'.repeat(30 - filled), 'c-frame');
                s.put(48, 11, `${Math.round(done * 100)}%`, 'c-b');
                drawStatus(s, 'esc back');
            },
            key(k) { if (k === 'escape' || k === 'enter' || k === 'left' || k === 'backspace') back(); }
        };
    }

    function progressView() {
        const v = {
            kind: 'progress',
            pct: 0,
            draw(s) {
                drawFrame(s, ['stats']);
                s.put(4, 5, 'Calculating statistics…', 'c-b');
                const w = 40, filled = Math.round((v.pct / 100) * w);
                s.put(4, 7, '█'.repeat(filled), 'c-acc');
                s.put(4 + filled, 7, '░'.repeat(w - filled), 'c-frame');
                s.put(46, 7, `${String(v.pct).padStart(3)}%`, 'c-b');
                s.put(4, 9, `Reading ${tasks.length} tasks from shared state`, 'c-dim');
                drawStatus(s, 'esc cancel');
            },
            key(k) { if (k === 'escape') back(); }
        };
        const finish = () => { stopTimers(); if (stack[stack.length - 1] === v) stack[stack.length - 1] = statsView(); };
        if (reduceMotion) { v.pct = 100; setTimeout(() => { finish(); render(); }, 0); }
        else {
            timers.push(setInterval(() => {
                v.pct = Math.min(100, v.pct + 4);
                if (v.pct >= 100) finish();
                render();
            }, 35));
        }
        return v;
    }

    function stopTimers() {
        timers.forEach(clearInterval);
        timers = [];
    }

    function taskItems(withSub) {
        return tasks.map((t) => ({ id: t.id, label: `[${t.id}] ${t.title}`, desc: t.status, sub: withSub, task: t }));
    }

    function mainMenu() {
        const items = [
            { id: 'list', label: 'list', desc: 'List all tasks' },
            { id: 'add', label: 'add', desc: 'Add a new task' },
            { id: 'update', label: 'update', desc: 'Update task status', sub: true },
            { id: 'delete', label: 'delete', desc: 'Delete a task', sub: true },
            { id: 'stats', label: 'stats', desc: 'Show task statistics' },
            { separator: true },
            { id: 'quit', label: 'Quit', desc: 'Back to the shell' }
        ];
        return menuView([], items, (it) => openCommand(it.id));
    }

    function openCommand(id) {
        if (id === 'quit') { exitTUI(); return; }
        if (id === 'list') push(tableView());
        else if (id === 'add') push(formView());
        else if (id === 'stats') push(progressView());
        else if (id === 'update' || id === 'delete') {
            if (!tasks.length) { setFlash(`No tasks to ${id}`); return; }
            if (id === 'update') {
                push(menuView(['update'], taskItems(true), (it) => {
                    const t = it.task;
                    const opts = STATUSES.map((st) => ({ id: st, label: st === t.status ? `${st} (current)` : st, status: st }));
                    push(menuView(['update', `[${t.id}] ${t.title}`], opts, (o) => {
                        t.status = o.status;
                        setFlash(`Task #${t.id} is now ${t.status}`);
                        stack.pop();
                        back();
                    }));
                }));
            } else {
                const list = menuView(['delete'], taskItems(false), (it) => {
                    const t = it.task;
                    push(dialogView(list, 'Delete task', [`Delete "${t.title}"?`, 'This cannot be undone.'], () => {
                        tasks = tasks.filter((x) => x !== t);
                        setFlash(`Deleted task #${t.id}`);
                        back();
                    }));
                });
                push(list);
            }
        }
    }

    function openTUI(cmd) {
        mode = 'tui';
        flash = '';
        stack = [mainMenu()];
        directView = false;
        const known = ['list', 'add', 'update', 'delete', 'stats'];
        if (cmd && known.includes(cmd)) {
            openCommand(cmd);
            if (stack.length > 1) { stack.shift(); directView = true; }
        }
        announce('Interactive mode. Use the arrow keys, Enter and Escape.');
    }

    function exitTUI() {
        stopTimers();
        mode = 'shell';
        stack = [];
        flash = '';
        announce('Back in the shell.');
    }

    // ---------------------------------------------------------------- render + input

    function render() {
        const s = new Screen(COLS, ROWS);
        if (mode === 'shell') drawShell(s);
        else stack[stack.length - 1]?.draw(s);
        screenEl.innerHTML = s.toHTML();
        renderHint();
    }

    function renderHint() {
        const k = (keys) => keys.map(([key, what]) => `<span><kbd>${key}</kbd> ${what}</span>`).join('');
        if (mode === 'shell') {
            hintEl.innerHTML = '<span>Click here and type <code>tasks --help</code>, <code>tasks list</code> or <code>tasks -i</code></span>';
        } else {
            hintEl.innerHTML = '<span>Click the terminal, then use the keys on its bottom line. The mouse works too.</span>' +
                k([['Ctrl C', 'back to the shell']]);
        }
    }

    function keyName(e) {
        const map = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'enter',
            Escape: 'escape', Backspace: 'backspace', Home: 'home', End: 'end', ' ': 'space' };
        if (e.key === 'Tab') return e.shiftKey ? 'shift+tab' : 'tab';
        return map[e.key] || '';
    }

    screenEl.addEventListener('keydown', (e) => {
        if (e.metaKey || e.altKey) return;
        if (autoplay.running) { finishAutoplay(); e.preventDefault(); return; }

        const k = keyName(e);
        const printable = e.key.length === 1 && !e.ctrlKey ? e.key : '';

        if (e.ctrlKey && (e.key === 'c' || e.key === 'C')) {
            e.preventDefault();
            if (mode === 'tui') exitTUI();
            else { outSegs([...PROMPT, [shell.input + '^C', '']]); shell.input = ''; }
            render();
            return;
        }
        if (e.ctrlKey && e.key === 'l' && mode === 'shell') { e.preventDefault(); shell.lines = []; render(); return; }
        if (e.ctrlKey) return;

        if (mode === 'shell') {
            if (k === 'tab' || k === 'shift+tab') return; // let focus leave the demo
            e.preventDefault();
            if (k === 'enter') { const line = shell.input; shell.input = ''; runLine(line); }
            else if (k === 'backspace') shell.input = shell.input.slice(0, -1);
            else if (printable) shell.input += printable;
            render();
            return;
        }

        const top = stack[stack.length - 1];
        if (!top) return;
        if ((k === 'tab' || k === 'shift+tab') && top.kind !== 'form' && top.kind !== 'dialog') return;
        e.preventDefault();
        if (flash && (k || printable)) flash = '';
        if (k === 'escape' && top.kind === 'menu' && stack.length === 1) { exitTUI(); render(); return; }
        top.key(k, printable);
        render();
    });

    screenEl.addEventListener('click', (e) => {
        screenEl.focus({ preventScroll: true });
        const target = e.target.closest('[data-act]');
        if (autoplay.running) { finishAutoplay(); return; }
        if (!target || mode !== 'tui') return;
        const [kind, idx] = target.dataset.act.split(':');
        const top = stack[stack.length - 1];
        if (top?.click && (kind === 'menu' || kind === 'field' || kind === 'dlg')) {
            flash = '';
            top.click(Number(idx));
            render();
        }
    });

    // ---------------------------------------------------------------- autoplay

    const SCRIPT = ['tasks add "Write docs" -p high', 'tasks -i'];
    let autoplay = { running: false, step: 0, token: 0 };
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    async function startAutoplay() {
        const token = ++autoplay.token;
        autoplay.running = true;
        autoplay.step = 0;
        if (reduceMotion) { finishAutoplay(); return; }
        await sleep(500);
        for (const line of SCRIPT) {
            for (const ch of line) {
                if (token !== autoplay.token) return;
                shell.input += ch;
                render();
                await sleep(38 + Math.random() * 40);
            }
            await sleep(320);
            if (token !== autoplay.token) return;
            shell.input = '';
            runLine(line);
            autoplay.step++;
            render();
            await sleep(900);
        }
        if (token === autoplay.token) autoplay.running = false;
    }

    function finishAutoplay() {
        autoplay.token++;
        shell.input = '';
        for (let i = autoplay.step; i < SCRIPT.length; i++) runLine(SCRIPT[i]);
        autoplay.step = SCRIPT.length;
        autoplay.running = false;
        render();
    }

    restartBtn?.addEventListener('click', () => {
        autoplay.token++;
        reset();
        render();
        startAutoplay();
    });

    reset();
    render();
    if ('IntersectionObserver' in window) {
        const io = new IntersectionObserver((entries) => {
            if (entries.some((en) => en.isIntersecting)) { io.disconnect(); startAutoplay(); }
        }, { threshold: 0.4 });
        io.observe(root);
    } else {
        startAutoplay();
    }
})();
