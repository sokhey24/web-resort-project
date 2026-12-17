import {
  resolveApiBaseUrl,
  resolveStorageBaseUrl,
} from './resolveBackendUrl.js';

const viteEnv =
  typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};

const apiRoot = resolveApiBaseUrl(viteEnv.VITE_API_URL);

/** Never enable mock activity booking in production builds. */
export const activitiesFrontendOnly = viteEnv.PROD
  ? false
  : viteEnv.VITE_ACTIVITIES_FRONTEND_ONLY === 'true';

export const config = {
  apiUrl: `${apiRoot}/`,
  imageUrl: resolveStorageBaseUrl(viteEnv.VITE_IMAGE_URL),
  /** Demo catalog + simulated booking (no POST). Locked false when PROD. */
  activitiesFrontendOnly,
};

export default config;
