import { useEffect, useState } from 'react';

const computeIsPortrait = () =>
  typeof window !== 'undefined' && window.innerHeight > window.innerWidth;

/**
 * Returns true when the viewport is taller than it is wide.
 *
 * Used together with `useIsMobile` to decide whether to force the page into
 * landscape orientation via CSS rotation. Unlike `useIsMobile`, this one
 * intentionally DOES react to rotation, since that's its whole job.
 */
export const useIsPortrait = (): boolean => {
  const [isPortrait, setIsPortrait] = useState(computeIsPortrait);

  useEffect(() => {
    const onResize = () => setIsPortrait(computeIsPortrait());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return isPortrait;
};
