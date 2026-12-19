/** The site's icon as the document gives it (`link[rel~="icon"]`): read once, on mount. The title bar and the desktop's icon and item draw it. */
import { useEffect, useState } from 'react';

export function useFavicon(): string | null {
  const [href, setHref] = useState<string | null>(null);
  useEffect(() => {
    setHref(document.querySelector<HTMLLinkElement>('link[rel~="icon"]')?.getAttribute('href') ?? null);
  }, []);
  return href;
}
