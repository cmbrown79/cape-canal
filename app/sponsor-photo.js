// Keep the ordinary Pit modal and paused chase camera alive in photo mode.
// The same focused button works with keyboard, touch and Pit pad navigation.
export function installRidePhotoMode(pit) {
  if (!pit?.showModal || pit.querySelector('#photo-mode')) return;
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL('./sponsor-photo.css', import.meta.url).href;
  document.head.append(style);
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.id = 'photo-mode';
  pit.querySelector('.dialog-menu').prepend(toggle);
  function setPhoto(active) {
    document.body.classList.toggle('ride-photograph', active);
    toggle.setAttribute('aria-pressed', String(active));
    toggle.textContent = active ? 'Back to Pit' : 'Photo mode';
  }
  setPhoto(false);
  toggle.onclick = () => setPhoto(toggle.getAttribute('aria-pressed') !== 'true');
  pit.addEventListener('cancel', event => {
    if (toggle.getAttribute('aria-pressed') === 'true') {
      event.preventDefault();
      event.stopImmediatePropagation();
      setPhoto(false);
    }
  }, true);
  pit.addEventListener('close', () => setPhoto(false));
}
