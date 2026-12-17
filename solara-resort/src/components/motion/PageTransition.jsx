import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useLocation } from 'react-router-dom';
import { useMotionPresets } from '../../motion/useMotionPresets.js';
import { PAGE_ROUTE_SHELL_CLASS } from '../../util/layoutMetrics.js';
import { routeTransitionKey } from '../../util/routeTransitionKey.js';

/**
 * Fade between resolved routes (lazy chunks already loaded). Route-level Suspense in MainLayout
 * sits outside this wrapper so chunk loads show RoutePageFallback without waiting on exit here.
 */
export function PageTransition({ children }) {
  const location = useLocation();
  const { page, transition, duration } = useMotionPresets();
  const routeKey = routeTransitionKey(location.pathname, location.search);

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={routeKey}
        {...page()}
        transition={transition(duration.page)}
        className={PAGE_ROUTE_SHELL_CLASS}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
