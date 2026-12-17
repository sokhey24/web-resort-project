import { lazy } from 'react';
import { ChunkLoadError, isChunkLoadError } from './chunkLoadError.js';

const RETRY_KEY = 'chunk_retry';

/**
 * React.lazy with one automatic recovery from stale-chunk failures.
 *
 * After a deploy, an open tab still references old hashed chunk files that no longer exist,
 * so `import()` rejects. We reload the page once to pick up the new build. The session flag
 * prevents a reload loop: if the retry also fails, the error is surfaced to the error boundary.
 */
export function lazyRetry(componentImport) {
  return lazy(async () => {
    try {
      const module = await componentImport();
      // Loaded fine — re-arm the one-shot recovery for the next deployment.
      sessionStorage.removeItem(RETRY_KEY);
      return module;
    } catch (error) {
      if (!sessionStorage.getItem(RETRY_KEY)) {
        sessionStorage.setItem(RETRY_KEY, 'true');
        window.location.reload();
        // Keep Suspense on its fallback while the page reloads (never resolves).
        return new Promise(() => {});
      }
      sessionStorage.removeItem(RETRY_KEY);
      if (isChunkLoadError(error)) {
        throw new ChunkLoadError(error);
      }
      throw error;
    }
  });
}

export default lazyRetry;
