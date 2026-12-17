import { useEffect, useState } from 'react';
import { ensurePricingSettings, getReviewPolicy } from '../store/pricingSettings.js';

export function useReviewPolicy() {
  const [policy, setPolicy] = useState(() => getReviewPolicy());

  useEffect(() => {
    let cancelled = false;
    ensurePricingSettings().then(() => {
      if (!cancelled) {
        setPolicy(getReviewPolicy());
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return {
    roomMode: policy.room,
    dishMode: policy.dish,
    isRoomAutoPublish: policy.room === 'auto_publish',
    isDishAutoPublish: policy.dish === 'auto_publish',
  };
}