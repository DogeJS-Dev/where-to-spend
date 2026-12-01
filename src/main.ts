/* Entry for site/map/map.js (an IIFE). Reads its settings from the #mp-app element's data attributes:
   data-places, data-online, data-world (file URLs) and data-tiles (street tile URL template, empty for none). */
import { MapApp } from './ui/app.js';
import { mountAdd } from './ui/add.js';

function boot(): void {
  if (/[?&]embed\b/.test(location.search)) document.documentElement.classList.add('mp-embed');
  const root = document.getElementById('mp-app');
  if (!root) return;
  const ds = root.dataset;
  let storage: Storage | null = null;
  try { storage = window.localStorage; } catch { storage = null; }
  const app = new MapApp({
    root,
    urls: { places: ds.places || 'places.json', online: ds.online || 'online.json', world: ds.world || 'world.json' },
    tilesUrl: ds.tiles || null,
    pageUrl: ds.page || location.origin + location.pathname,
    L: (window as unknown as { L?: unknown }).L,
    storage,
    geolocation: 'geolocation' in navigator ? navigator.geolocation : null,
    clipboard: navigator.clipboard ?? null,
    languages: navigator.languages?.length ? navigator.languages : [navigator.language],
    numbersEl: document.getElementById('mp-numbers'),
    embedEl: document.getElementById('mp-embed-code'),
  });
  app.start();
  const add = document.getElementById('mp-add-form');
  if (add) mountAdd(add, navigator.clipboard ?? null);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
