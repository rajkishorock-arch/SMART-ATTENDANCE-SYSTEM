import { useEffect, useState } from 'react';

const DESKTOP_SPLIT_QUERY = '(min-width: 961px)';

export function useDesktopSplit() {
  const [isDesktopSplit, setIsDesktopSplit] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(DESKTOP_SPLIT_QUERY).matches : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mq = window.matchMedia(DESKTOP_SPLIT_QUERY);
    const onChange = (e) => setIsDesktopSplit(e.matches);
    setIsDesktopSplit(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isDesktopSplit;
}
