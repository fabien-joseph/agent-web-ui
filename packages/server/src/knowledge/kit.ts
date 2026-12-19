import { fileURLToPath } from 'node:url';

/** The kit shipped with the server: `packages/server/kit`, next to `dist` and `src`. */
export const DEFAULT_KIT_DIR = fileURLToPath(new URL('../../kit/', import.meta.url));
