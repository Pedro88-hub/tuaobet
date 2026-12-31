/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_TRUCO_SOCKET_URL?: string;
  readonly VITE_TRUCO_HTTP_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module '*.wav' {
  const src: string;
  export default src;
}
