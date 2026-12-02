import { resolveSponsorRelay } from '../app/sponsor-links.js';

const status = document.getElementById('status');
try {
  const response = await fetch(new URL('../data/site.json', import.meta.url), {cache:'no-store'});
  if (!response.ok) throw new Error('Sponsor inventory unavailable');
  const {billboard} = await response.json();
  const destination = resolveSponsorRelay(location.search, billboard);
  if (destination) location.replace(destination.href);
  else status.textContent = 'Signup is unavailable for this board.';
} catch {
  status.textContent = 'Signup is unavailable. Please try again later.';
}
