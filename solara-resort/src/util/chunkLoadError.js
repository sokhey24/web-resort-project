export const CHUNK_LOAD_ERROR_NAME = 'ChunkLoadError';

export class ChunkLoadError extends Error {
  constructor(cause) {
    super('Failed to load application page after update');
    this.name = CHUNK_LOAD_ERROR_NAME;
    this.cause = cause;
  }
}

/** Detect stale Vite/Rollup chunk failures without exposing raw network errors to guests. */
export function isChunkLoadError(error) {
  if (!error) return false;
  if (error.name === CHUNK_LOAD_ERROR_NAME) return true;

  const message = String(error.message || '');
  const patterns = [
    /Failed to fetch dynamically imported module/i,
    /error loading dynamically imported module/i,
    /Importing a module script failed/i,
    /Loading chunk [\w-]+ failed/i,
    /Loading CSS chunk [\w-]+ failed/i,
    /dynamically imported module/i,
  ];

  return patterns.some((re) => re.test(message));
}