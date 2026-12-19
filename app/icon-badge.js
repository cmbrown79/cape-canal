// A rounded glass casting over moving foil. The same paths cut the moving
// layer and the stationary polished edge, even on the tiny dock tiles.
const body = 'M26 73 Q24 60 17 40 Q16 34 22 37 C44 49 42 51 56 23 Q60 15 64 23 C78 51 76 49 98 37 Q104 34 103 40 Q96 60 94 73 Q94 77 89 77 H31 Q26 77 26 73Z';
const band = 'M31 83 H89 Q93 83 93 87 V92 Q93 96 89 96 H31 Q27 96 27 92 V87 Q27 83 31 83Z';
const figure = body+' '+band;
const svg = content => 'url("data:image/svg+xml,'+encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">'+content+'</svg>'
)+'")';
const mask = svg(`<path d="${figure}"/>`);
const glass = svg(`
  <defs>
    <linearGradient id="lip" x2=".8" y2="1">
      <stop stop-color="#fafaff"/><stop offset=".19" stop-color="#888bff"/>
      <stop offset=".4" stop-color="#311584"/><stop offset=".61" stop-color="#eccbff"/>
      <stop offset=".83" stop-color="#4e2eee"/><stop offset="1" stop-color="#61ffff"/>
    </linearGradient>
    <linearGradient id="depth" x2="0" y2="1">
      <stop stop-color="#9ecbff"/><stop offset=".3" stop-color="#4534fc" stop-opacity=".25"/>
      <stop offset=".56" stop-color="#f7dfff" stop-opacity=".05"/>
      <stop offset=".83" stop-color="#21168c" stop-opacity=".38"/>
      <stop offset="1" stop-color="#aeaaff" stop-opacity=".75"/>
    </linearGradient>
    <radialGradient id="gem" cx=".33" cy=".24" r=".79">
      <stop stop-color="#fff"/><stop offset=".18" stop-color="#cdfcff"/>
      <stop offset=".42" stop-color="#84acff"/><stop offset=".68" stop-color="#8f49fc"/>
      <stop offset=".9" stop-color="#34229a"/><stop offset="1" stop-color="#f391ff"/>
    </radialGradient>
  </defs>
  <path d="${figure}" fill="none" stroke="url(#lip)" stroke-width="4.3" opacity=".8" transform="translate(-2 1.5)"/>
  <path d="${figure}" fill="none" stroke="#1c0b65" stroke-width="2.2" transform="translate(1 -1)" opacity=".78"/>
  <path d="${body}" fill="url(#depth)" stroke="url(#lip)" stroke-width="1.8"/>
  <path d="${band}" fill="url(#depth)" stroke="url(#lip)" stroke-width="1.8"/>
  <path d="M19 39 Q25 53 28 70 M30 85 H69 M47 44 Q53 38 59 23"
    stroke="#e8fbff" stroke-linecap="round" stroke-width="1.5" opacity=".8" fill="none"/>
  <path d="M21 43 Q27 51 48 50 C81 47 66 64 94 54 C69 77 67 49 27 63Z" fill="#dccaff" opacity=".16"/>
  <path d="M24 39 Q19 34 18 39 L26 72 Q26 77 33 76 Q29 75 29 69Z M28 87 Q27 97 35 95 Q30 94 31 84Z" fill="#cdc9ff" opacity=".54"/>
  <g fill="url(#gem)" stroke="url(#lip)" stroke-width="1.2">
    <circle cx="13" cy="26" r="7.3"/><circle cx="60" cy="8" r="7.3"/><circle cx="107" cy="26" r="7.3"/>
  </g>`);

export function markIcon(frame, person) {
  const current = frame.querySelector('.icon-crown');
  if (!person.icon) {
    current?.remove();
    return;
  }
  if (current) return;
  const stamp = document.createElement('span');
  stamp.className = 'icon-crown';
  stamp.setAttribute('role','img');
  stamp.setAttribute('aria-label','Cape Icon');
  stamp.style.setProperty('--glass',glass);
  stamp.style.setProperty('--cut',mask);
  stamp.append(document.createElement('i'));
  frame.append(stamp);
}
