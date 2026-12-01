/** Versão do Nuwell (do `package.json`, injetada pelo Vite). Fora do build (testes), cai em `dev`. */
export const VERSAO_NUWELL: string = typeof __APP_VERSION__ === 'undefined' ? 'dev' : __APP_VERSION__;

export const URL_CHANGELOG = 'https://github.com/NoelAraujo/nuwell-frontend/blob/main/CHANGELOG.md';
export const URL_REPOSITORIO = 'https://github.com/NoelAraujo/nuwell-frontend';
export const URL_SITE = 'https://nuwell.studio';
