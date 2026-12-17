import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { queryClient } from './lib/queryClient.js';
import { websiteContentQueryOptions } from './hooks/useWebsiteContent.js';
import {
  markReactRootMounted,
  startBootstrapSplashSafetyTimer,
} from './app/bootstrapSplashLifecycle.js';
import './styles/index.css';

// Start the shared CMS request while route chunks download instead of after the shell mounts.
queryClient.prefetchQuery(websiteContentQueryOptions);

const rootEl = document.getElementById('root');
createRoot(rootEl).render(<App />);
markReactRootMounted();
startBootstrapSplashSafetyTimer();
