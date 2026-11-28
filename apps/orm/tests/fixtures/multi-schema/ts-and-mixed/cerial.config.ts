import { defineConfig } from '../../../../src/index';

const connection = (database: string) => ({
  url: 'http://127.0.0.1:8000',
  namespace: 'main',
  database,
  auth: { username: 'root', password: 'root' },
});

// One entry holds only TypeScript sources, the other holds both forms side by side
export default defineConfig({
  schemas: {
    tsonly: { path: './schemas/tsonly', output: './generated/tsonly', connection: connection('ms_tm_tsonly') },
    mixed: { path: './schemas/mixed', output: './generated/mixed', connection: connection('ms_tm_mixed') },
  },
});
