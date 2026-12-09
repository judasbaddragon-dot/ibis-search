// Configuração do web-ext (lint/build/run). Lista o que NÃO entra no pacote .zip.
export default {
  ignoreFiles: [
    'node_modules',
    'web-ext-artifacts',
    'pacotes',
    'site',
    'scripts',
    'tests',
    'docs',
    '.github',
    'README.md',
    'PRIVACY.md',
    'package.json',
    'package-lock.json',
    'web-ext-config.mjs',
    '.gitignore',
    'icons/ibis.svg.license'
  ],
  build: { overwriteDest: true }
};
