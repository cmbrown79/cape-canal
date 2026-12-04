export function renderDockSocials(socials, links) {
  socials.replaceChildren();
  for (const [platform, url] of Object.entries(links ?? {})) {
    if (!url || !URL.canParse(url) || new URL(url).protocol !== 'https:') continue;
    const link = document.createElement('a');
    link.href = url;
    const symbol = document.getElementById('social-' + platform.toLowerCase());
    if (!symbol) continue;
    link.setAttribute('aria-label', platform);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('viewBox', '0 0 24 24');
    const use = document.createElementNS(svg.namespaceURI, 'use');
    use.setAttribute('href', '#' + symbol.id);
    svg.append(use);
    link.append(svg);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    socials.append(link);
  }
  socials.hidden = socials.childElementCount === 0;
}
