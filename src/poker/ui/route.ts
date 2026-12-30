// Which screen is showing, kept in the address after the # so Back works.
import { useEffect, useState } from 'react';
import type { SkillId } from '../content/skills';

export type Route =
  { page: 'home' } | { page: 'lesson' | 'drill'; skill: SkillId } | { page: 'charts'; chart: string } | { page: 'progress' };

export function routeFromHash(hash: string): Route {
  const [page, detail] = hash.replace(/^#\/?/, '').split('/');
  if ((page === 'lesson' || page === 'drill') && (detail === 'open' || detail === 'facing')) return { page, skill: detail };
  if (page === 'charts') return { page, chart: detail ?? '' };
  if (page === 'progress') return { page };
  return { page: 'home' };
}

export function useRoute(): Route {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onHash = () => {
      setHash(window.location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return routeFromHash(hash);
}
