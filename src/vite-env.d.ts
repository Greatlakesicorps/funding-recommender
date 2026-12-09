/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Origin of the deployed chat Worker, e.g. https://funding-explorer.example.workers.dev */
  readonly VITE_API_URL?: string;
  /** Neon Auth URL required for Google sign-in. */
  readonly VITE_NEON_AUTH_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
