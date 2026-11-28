import { defineConfig } from '@vscode/test-cli';

// Built-in extensions the tests never use (git, GitHub, chat, debuggers, emmet). Turning them
// off keeps the test instance lean; the extension under test loads through extensionDevelopmentPath.
const launchArgs = [
  '--disable-extension=TypeScriptTeam.jsts-chat-features',
  '--disable-extension=ms-vscode.js-debug',
  '--disable-extension=ms-vscode.js-debug-companion',
  '--disable-extension=ms-vscode.vscode-js-profile-table',
  '--disable-extension=vscode.debug-auto-launch',
  '--disable-extension=vscode.debug-server-ready',
  '--disable-extension=vscode.git',
  '--disable-extension=vscode.git-base',
  '--disable-extension=vscode.github',
  '--disable-extension=vscode.github-authentication',
  '--disable-extension=vscode.merge-conflict',
  '--disable-extension=vscode.emmet',
  '--disable-extension=vscode.mermaid-markdown-features',
];

export default defineConfig([
  {
    label: 'integrationTests',
    launchArgs,
    files: 'out/tests/integration/*.test.js',
    workspaceFolder: './tests/fixtures/workspace',
    mocha: { timeout: 30000 },
  },
  {
    label: 'e2eTests',
    launchArgs,
    files: 'out/tests/e2e/*.test.js',
    workspaceFolder: './tests/fixtures/workspace',
    mocha: { timeout: 40000 },
  },
  {
    label: 'integrationConvention',
    launchArgs,
    files: 'out/tests/integration/multi-schema/convention.test.js',
    workspaceFolder: './tests/fixtures/workspace-convention',
    mocha: { timeout: 30000 },
  },
  {
    label: 'integrationRootConfig',
    launchArgs,
    files: 'out/tests/integration/multi-schema/root-config.test.js',
    workspaceFolder: './tests/fixtures/workspace-root-config',
    mocha: { timeout: 30000 },
  },
  {
    label: 'integrationFolderConfig',
    launchArgs,
    files: 'out/tests/integration/multi-schema/folder-config.test.js',
    workspaceFolder: './tests/fixtures/workspace-folder-config',
    mocha: { timeout: 30000 },
  },
  {
    label: 'integrationRootFolderOverride',
    launchArgs,
    files: 'out/tests/integration/multi-schema/root-folder-override.test.js',
    workspaceFolder: './tests/fixtures/workspace-root-folder-override',
    mocha: { timeout: 30000 },
  },
  {
    label: 'integrationCerialignore',
    launchArgs,
    files: 'out/tests/integration/multi-schema/cerialignore.test.js',
    workspaceFolder: './tests/fixtures/workspace-cerialignore',
    mocha: { timeout: 30000 },
  },
  {
    label: 'integrationPathFiltering',
    launchArgs,
    files: 'out/tests/integration/multi-schema/path-filtering.test.js',
    workspaceFolder: './tests/fixtures/workspace-path-filtering',
    mocha: { timeout: 30000 },
  },
  {
    label: 'integrationMixed',
    launchArgs,
    files: 'out/tests/integration/multi-schema/mixed.test.js',
    workspaceFolder: './tests/fixtures/workspace-mixed',
    mocha: { timeout: 30000 },
  },
  {
    label: 'e2eWorkflows',
    launchArgs,
    files: 'out/tests/e2e/workflows/*.test.js',
    workspaceFolder: './tests/fixtures/workspace-e2e-workflows',
    mocha: { timeout: 15000 },
  },
]);
