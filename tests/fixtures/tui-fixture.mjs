import { HybridCLI, Command, MenuCommand, TUI, Menu, TerminalController } from '../../dist/index.js';

const args = process.argv.slice(2);

if (args.includes('--check-support')) {
    const terminal = new TerminalController();
    console.log(JSON.stringify({
        supported: terminal.isTUISupported(),
        reason: terminal.getUnsupportedReason(),
        level: terminal.getSupportLevel()
    }));
    process.exit(0);
}

if (args.includes('--direct-start')) {
    const tui = new TUI('direct', '1.0.0', 'Direct start test', { exitProcess: false });
    tui.setRootComponent(new Menu('m', [{ id: 'ok', label: 'OK' }]));
    try {
        await tui.start();
        tui.stop();
        console.log('STARTED');
    } catch (error) {
        console.error(`START_ERROR:${error instanceof Error ? error.message : String(error)}`);
        process.exit(1);
    }
    process.exit(0);
}

if (args.includes('--raw-menu')) {
    const tui = new TUI('fixture-tui', '1.0.0', 'Fixture TUI', {
        exitProcess: false,
        alternateScreen: false
    });
    const menu = new Menu('main-menu', [
        { id: 'alpha', label: 'Alpha Item' },
        { id: 'beta', label: 'Beta Item' },
        { id: 'gamma', label: 'Gamma Item' }
    ], {
        title: 'Fixture Menu',
        showBorder: true
    });
    let selected = null;
    menu.setOnSelect((item) => {
        selected = item.id;
        tui.stop();
    });
    menu.setOnCancel(() => tui.stop());
    tui.setRootComponent(menu);
    await tui.run();
    if (selected) {
        console.log(`SELECTED:${selected}`);
    } else {
        console.log('CANCELLED');
    }
    process.exit(0);
}

const cli = new HybridCLI('hybrid-fixture', '1.0.0', 'Hybrid E2E test fixture');
cli.addHybridCommand(
    new Command('hello', 'Print greeting', () => {
        console.log('HYBRID_HELLO');
    }),
    new MenuCommand('hello', 'Interactive greeting', [
        { id: 'hi', label: 'Say Hi' },
        { id: 'bye', label: 'Say Bye' }
    ], (item) => {
        console.log(`SELECTED:${item.id}`);
    }, 'Greeting Menu')
);

await cli.parseAsync(args);
