import { defineConfig } from '@hey-api/openapi-ts';

export default defineConfig({
  input: './openapi.json',
  output: { path: './src/generated', module: { extension: '.js' } },
  plugins: [
    { name: '@hey-api/client-fetch', throwOnError: true },
    '@hey-api/typescript',
    {
      name: '@hey-api/sdk',
      paramsStructure: 'flat',
      responseStyle: 'data',
      operations: { strategy: 'single', containerName: 'MailoraApi', nesting: 'operationId' },
    },
  ],
});
