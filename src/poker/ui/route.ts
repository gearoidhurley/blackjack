// Which screen is showing, kept in the address after the # so Back works.
import { useEffect, useState } from 'react';
import { SKILLS, type SkillId } from '../content/skills';

export type Route =
  | { page: 'home' }
  | { page: 'lesson' | 'drill'; skill: SkillId }
  | { page: 'charts'; chart: string }
  | { page: 'review'; handAt: string }
  | { page: 'progress' | 'play' };

const isSkill = (id: string | undefined): id is SkillId => SKILLS.some((skill) => skill.id !== undefined && skill.id === id);

export function routeFromHash(hash: string): Route {
  const [page, detail] = hash.replace(/^#\/?/, '').split('/');
  if ((page === 'lesson' || page === 'drill') && isSkill(detail)) return { page, skill: detail };
  if (page === 'charts') return { page, chart: detail ?? '' };
  if (page === 'review') return { page, handAt: detail ?? '' };
  if (page === 'progress' || page === 'play') return { page };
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
