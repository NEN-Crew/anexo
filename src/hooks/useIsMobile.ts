import { useEffect, useState } from "react";

const MOBILE_THRESHOLD = 1024;

/**
 * Returns true when the device's screen is small enough to warrant touch
 * controls instead of mouse + keyboard.
 *
 * Re-evaluated on window resize so resizing a desktop browser to a narrow
 * window also switches into mobile mode.
 */
export const useIsMobile = (): boolean => {
  const [isMobile, setIsMobile] = useState(
    // max(width, height): so it doesn't change when the phone is rotated
    () => Math.max(window.innerWidth, window.innerHeight) < MOBILE_THRESHOLD
  );
 
  useEffect(() => {
    const onResize = () => {
      const next = Math.max(window.innerWidth, window.innerHeight) < MOBILE_THRESHOLD;
      setIsMobile(next);
    };
 
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
 
  return isMobile;
};
