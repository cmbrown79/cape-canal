import entries from '../data/roster.json' with { type: 'json' };
import portraitHashes from './portrait-hashes.js';

export const roster = entries;

// The roster stores maximum turn rate relative to Cafecito's 1.0.
export function turnRateLabel(person) {
  const percent = Math.round((person.turnRateMultiplier - 1) * 100);
  if (percent === 0) return '100% (Cafecito baseline)';
  return Math.abs(percent) + '% ' + (percent > 0 ? 'faster' : 'slower') + ' than Cafecito';
}

// A variant selects a figure within one roster slot. Its race identity and perk
// still belong to the slot. Asset URLs use modelId so both portraits can coexist.
export function resolveRider(id, variant) {
  const person = roster.find(entry => entry.id === id) ?? roster[0];
  const style = person.variants?.find(option => option.id === variant) ?? person.variants?.[0];
  return { person, variant: style?.id ?? null, modelId: style?.modelId ?? person.id, strike: style?.strike ?? person.strike };
}

function stampedPortrait(path) {
  const hash = portraitHashes[path];
  if (!hash) throw Error('Missing portrait stamp for ' + path);
  return path + '?v=' + hash;
}

export const portraitUrl = modelId => stampedPortrait('data/portraits/' + modelId + '.jpg');

export function selectedRiderPortrait({person, variant, modelId}) {
  const style = person.variants?.find(option => option.id === variant);
  const selected = style?.selectedPortrait ?? person.selectedPortrait;
  if (selected) return {...selected, src: stampedPortrait(selected.src)};
  return {
    src: portraitUrl(modelId),
    alt: (style?.name ?? person.name) + ' character portrait'
  };
}

// Sheet navigation remembers the dock picker, including changes made after arrival.
export function rosterPageURL(page, choice, base, slip, selectedCourse) {
  const dock = page === 'dock';
  const url = new URL(dock ? 'index.html#card' : 'sheets.html', base);
  url.searchParams.set(dock ? 'rider' : 'id', choice.person.id);
  if (choice.variant) url.searchParams.set('variant', choice.variant);
  const context = new URL(base).searchParams;
  const course = selectedCourse ?? context.get('course');
  if (course) url.searchParams.set('course', course);
  const originSlip = Number(slip ?? context.get('slip'));
  if ((!dock || choice.person.role !== 'racer') && Number.isSafeInteger(originSlip) && originSlip > 0) {
    url.searchParams.set('slip', String(originSlip));
  }
  if (context.has('state')) url.searchParams.set('state', context.get('state'));
  if (context.get('mix') === 'quiet') url.searchParams.set('mix', 'quiet');
  return url;
}

// An invitational selects a guest from the existing Euro berth.
const euro = roster.find(person => person.id === 'euro');
export function festivalGuest(variant){
  return euro.variants.find(guest => guest.id === variant);
}
