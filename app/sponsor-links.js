// Only the locally loaded inventory may supply a destination. Scanned input
// identifies a slot and campaign, never the URL to send the visitor to.
export const boxingPlaceholder = 'BOXING PENDING';
const slug = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export function sponsorDestination(slot) {
  if (!slot || slot.reserved) return null;
  const raw = slot.qrTargetUrl;
  if (typeof raw !== 'string' || !/^https:\/\/[^/?#]/i.test(raw) || /[\s\\\u0000-\u001f\u007f]/u.test(raw)) return null;
  try {
    const url = new URL(raw);
    if (!url.hostname || url.username || url.password || !slug.test(slot.affiliateRelay ?? '')) return null;
    url.searchParams.set('ref', slot.affiliateRelay);
    return url;
  } catch {
    return null;
  }
}

export function sponsorPayload(id, slot, relayBase) {
  if (!slug.test(id) || !sponsorDestination(slot)) return id === 'boxing' ? boxingPlaceholder : null;
  const relay = new URL(relayBase);
  relay.search = new URLSearchParams({slot:id, ref:slot.affiliateRelay});
  relay.hash = '';
  return relay.href;
}

export function resolveSponsorRelay(search, inventory) {
  const query = new URLSearchParams(search);
  if (query.size !== 2 || query.getAll('slot').length !== 1 || query.getAll('ref').length !== 1) return null;
  const id = query.get('slot');
  if (!slug.test(id) || !Object.hasOwn(inventory?.slots ?? {}, id)) return null;
  const slot = inventory.slots[id];
  if (query.get('ref') !== slot.affiliateRelay) return null;
  return sponsorDestination(slot);
}
