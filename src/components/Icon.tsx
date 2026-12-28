import type { Category } from '../types';

const PATHS: Record<Category, string> = {
  fruit:
    '<path d="M12 8c-2-2-7-1.5-7 4 0 5 3.5 9 5.5 9 .8 0 1-.4 1.5-.4s.7.4 1.5.4c2 0 5.5-4 5.5-9 0-5.5-5-6-7-4z" fill="#c62f22"/><path d="M12 8c0-2 .5-4 2-5"/>',
  vegetables:
    '<path d="M9 10c2-2 5-2 6 0s-3 9-8 11c1-4 0-9 2-11z" fill="#ef7d1a"/><path d="M13 9c-1-3 0-5 1-6m0 6c1-3 3-4 5-4"/>',
  eggs: '<path d="M12 3c-3 0-6 6-6 10.500A6 6 0 0 0 12 20a6 6 0 0 0 6-6.500C18 9 15 3 12 3z" fill="#f3d9b8"/>',
  honey:
    '<path d="M7 8h10l1.5 3v8a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-8z" fill="#f2a500"/><path d="M7 4h10v4H7z" fill="#fff"/><path d="M6 13h12v4H6z" fill="#fff"/>',
  firewood:
    '<circle cx="7.5" cy="16" r="4.5" fill="#c98d56"/><circle cx="16.5" cy="16" r="4.5" fill="#c98d56"/><circle cx="12" cy="8" r="4.5" fill="#c98d56"/><path d="M12 8h.01M7.5 16h.01M16.5 16h.01" stroke-width="3"/>',
  plants:
    '<path d="M7 14h10l-1.5 7h-7z" fill="#b8562f"/><path d="M12 14V8m0 0C12 4 9 3 5 3c0 4 2 6 7 6m0 1c0-3 2-5 7-5 0 4-3 6-7 6" fill="#3f9b57"/>',
  other: '<path d="M4 10h16l-2 10H6z" fill="#d9a55b"/><path d="M7 10a5 6 0 0 1 10 0M9 13v4m3-4v4m3-4v4" fill="none"/>',
};

export function iconSvg(category: Category): string {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="#14201a" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${PATHS[category]}</svg>`;
}

/** The markup is a constant from the table above, never user input. */
export function CategoryIcon({ category }: { category: Category }) {
  return <span className="icon" dangerouslySetInnerHTML={{ __html: iconSvg(category) }} />;
}
