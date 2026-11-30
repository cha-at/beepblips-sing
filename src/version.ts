/** 应用版本；构建期由 vite.config.ts 注入 package.json 的 version。 */
declare const __APP_VERSION__: string;

export const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '1.1.0';
