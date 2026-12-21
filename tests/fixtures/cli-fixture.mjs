import { CLI, Command } from '../../dist/index.js';

const cli = new CLI('emir-fixture', '1.2.3', 'CLI E2E test fixture');

cli.addGlobalOption({
    short: 'c',
    long: 'config',
    description: 'Config file path',
    hasValue: true,
    defaultValue: './config.json'
});

const greet = new Command('greet', 'Greet someone', (args, options) => {
    const name = options.name || args[0] || 'World';
    const message = `Hello, ${name}!`;
    console.log(options.upper ? message.toUpperCase() : message);
    console.log(`CONFIG:${options.config}`);
});
greet.addOption({ short: 'n', long: 'name', description: 'Name to greet', hasValue: true });
greet.addOption({ short: 'u', long: 'upper', description: 'Uppercase output' });
cli.addCommand(greet);

cli.addCommand(new Command('run', 'Echo passthrough args', (args) => {
    console.log(`ARGS:${JSON.stringify(args)}`);
}));

const deploy = new Command('deploy', 'Deploy app', (_args, options) => {
    console.log(`DEPLOY:${JSON.stringify(options)}`);
});
deploy.addOption({ short: 'a', long: 'all', description: 'Deploy all' });
deploy.addOption({ short: 'f', long: 'force', description: 'Force deploy', defaultValue: true });
deploy.addOption({ short: 't', long: 'tag', description: 'Tag', hasValue: true, multiple: true });
deploy.addOption({ short: 'e', long: 'env', description: 'Environment', hasValue: true, required: true });
cli.addCommand(deploy);

cli.addCommand(new Command('slow', 'Async command', async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    console.log('SLOW_DONE');
}));

await cli.parse(process.argv.slice(2));
