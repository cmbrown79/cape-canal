import {markIcon} from './icon-badge.js';
import {resolveLightState} from './cape-time.js';
import {riderPageURL} from './commercial-courses.js';
import {portraitUrl, resolveRider, roster, rosterPageURL, selectedRiderPortrait, turnRateLabel} from './roster.js';

import {canSelectRider,progressStorage,onCupProgressChanged} from './cups.js';

const slipName = index => 'Slip ' + String.fromCharCode(65 + index);

// Keep the original four together and distribute later arrivals evenly so the
// last slip is a gathering too. Moretti has a permanent post beside the racers.
function groupRacers(racers) {
  const groups = [];
  let start = 0;
  while (start < racers.length) {
    const left = racers.length - start;
    const count = Math.ceil(left / Math.ceil(left / 4));
    groups.push(racers.slice(start, start + count));
    start += count;
  }
  return groups;
}

export function makeDockLineup() {
  const racers = roster.filter(person => person.role === 'racer');
  const official = roster.find(person => person.id === 'moretti');
  const groups = groupRacers(racers);
  const buttons = new Map();
  const choices = new Map(roster.map(person => [person.id, resolveRider(person.id)]));
  const dialog = document.querySelector('#card');
  const slips = document.querySelector('#slips');
  const riders = document.querySelector('#riders');
  const variants = dialog.querySelector('#variants');
  const film = dialog.querySelector('.film');
  const ride = dialog.querySelector('.ride-as');
  const store=progressStorage();
  const params=new URLSearchParams(location.search);
  const arrival=choices.has(params.get('rider'))?resolveRider(params.get('rider'),params.get('variant')):null;
  if(arrival)choices.set(arrival.person.id,arrival);
  let activeSlip = 0;
  let updateStage;

  function visiblePeople() {
    return [...groups[activeSlip], official];
  }

  function stageLineup() {
    updateStage?.(visiblePeople().map(person => choices.get(person.id)));
  }

  function showSlip(index) {
    activeSlip = index;
    const visible = visiblePeople();
    for (const {person, button} of buttons.values()) button.hidden = !visible.includes(person);
    // Keep keyboard traversal in the same order as the visible lineup.
    const lastRacer = groups[index].at(-1);
    buttons.get(lastRacer.id).button.after(buttons.get(official.id).button);
    for (const [i, button] of Array.from(slips.children).entries()) {
      button.setAttribute('aria-pressed', String(i === activeSlip));
    }
    const description = slipName(index) + ' · ' + groups[index].map(person => person.name).join(', ');
    riders.setAttribute('aria-label', description + ' and Sheriff Moretti. Character cards');
    document.querySelector('#lineup-status').textContent = description;
    stageLineup();
  }

  function updateChoice(choice) {
    const {person, variant} = choice;
    const style = person.variants?.find(option => option.id === variant);
    const strike = dialog.querySelector('[data-stat="strike"]');
    if (strike) strike.textContent = choice.strike;
    const photo = dialog.querySelector('.card-photo');
    const portrait = selectedRiderPortrait(choice);
    photo.src = portrait.src;
    photo.alt = portrait.alt;
    markIcon(photo.parentElement, person);
    const sheet=dialog.querySelector('#sheet-card');
    const course=document.querySelector('#dock-course').value;
    sheet.href=rosterPageURL('sheet',choice,location.href,activeSlip+1,course).href;
    sheet.textContent=person===official?'Inspect uniforms ↗':'View character sheet ↗';
    const rival=dialog.querySelector('#festival-card');
    rival.hidden=person.id!=='euro';
    if(!rival.hidden){
      const url=riderPageURL('ride.html?course=eureka',location.href,resolveRider('cafecito'));
      const state=params.get('state');
      if(state && resolveLightState(state)===state)url.searchParams.set('state',state);
      url.searchParams.set('festival',variant);
      rival.href=url.href;
      rival.textContent='Race '+style.name+' on Eureka ↗';
    }
    ride.hidden = !canSelectRider(person,store);
    if (ride.hidden) {
      ride.removeAttribute('href');
      ride.textContent = '';
    } else {
      ride.href = riderPageURL(document.querySelector('a.play').href,location.href,choice);
      ride.textContent = 'Ride as ' + (style?.name ?? person.name) + ' ↗';
    }
  }

  function openCard(id, trigger) {
    const choice = choices.get(id);
    const {person} = choice;
    if (person !== official && !groups[activeSlip].includes(person)) {
      showSlip(groups.findIndex(group => group.includes(person)));
    }
    dialog.dataset.rider = id;
    const audience=dialog.querySelector('#audience-card');
    audience.hidden=id!=='king-carlos';
    if(!audience.hidden){
      const url=new URL(location.href);url.searchParams.set('rider',id);url.searchParams.set('audience','landing');url.hash='dock';audience.href=url.href;
    }
    const shop=dialog.querySelector('#shop-card');
    shop.hidden=person.id!=='haji';
    shop.href=riderPageURL('shop.html',location.href,choice);
    dialog.querySelector('h2').textContent = person.name;
    dialog.querySelector('.role').textContent = person === official ? 'Canal authority' : slipName(activeSlip) + ' / Racer';
    dialog.querySelector('.story').textContent = person.story;
    const stats = person === official
      ? [['Reset', 'Pool-screen recovery and a press conference.'], ['Posted price', 'Held item + 30% SUPER.'], ['Book', 'Odds at the Moretti Motel.']]
      : [['Ski', person.ski], ['Max turn rate', turnRateLabel(person)], ['Perk', person.perk],
        ['Signature strike', person.strike], ['Kick', person.kick]];
    if(person.id==='king-carlos' && !canSelectRider(person,store))stats.push(['Unlock','Win every cup, including the watercourt finale.']);
    const dl = dialog.querySelector('dl');
    dl.replaceChildren();
    for (const [label, value] of stats) {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = label;
      if(label==='Signature strike')dd.dataset.stat='strike';
      dd.textContent = value;
      dl.append(dt, dd);
    }
    dialog.querySelector('.variant-picker').hidden = !person.variants?.length;
    variants.replaceChildren();
    for (const option of person.variants ?? []) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      const photo = document.createElement('img');
      input.type = 'radio';
      input.name = 'dock-variant';
      input.value = option.id;
      input.checked = choice.variant === option.id;
      input.addEventListener('change', () => {
        const next = resolveRider(id, input.value);
        choices.set(id, next);
        buttons.get(id).photo.src = portraitUrl(next.modelId);
        updateChoice(next);
        stageLineup();
      });
      photo.src = portraitUrl(option.modelId);
      photo.alt = '';
      label.append(input, photo, option.name);
      variants.append(label);
    }
    film.replaceChildren();
    if (person.film) {
      const video = document.createElement('video');
      video.src = person.film;
      video.controls = true;
      video.preload = 'metadata';
      film.append(video);
    } else film.textContent = 'Character film · Reserved';
    updateChoice(choice);
    if (!dialog.open) {
      (trigger ?? buttons.get(id).button).focus({preventScroll: true});
      dialog.showModal();
      dialog.scrollTop = 0;
    }
  }

  function addButton(person) {
    const button = document.createElement('button');
    const photo = document.createElement('img');
    const label = document.createElement('span');
    button.type = 'button';
    button.className = 'roster-button';
    button.dataset.rider = person.id;
    button.style.setProperty('--color', person.color);
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', 'card');
    photo.alt = '';
    photo.loading = groups[0].includes(person) || person === official ? 'eager' : 'lazy';
    photo.src = portraitUrl(choices.get(person.id).modelId);
    label.textContent = person.name;
    if (person === official) {
      button.classList.add('official');
      label.textContent = 'Moretti';
      const role = document.createElement('small');
      role.textContent = 'Official';
      label.append(role);
      button.setAttribute('aria-label', person.name + ', canal official');
    }
    const frame = document.createElement('span');
    frame.className = 'tile-photo';
    frame.append(photo);
    markIcon(frame, person);
    button.append(frame, label);
    button.addEventListener('click', () => openCard(person.id, button));
    riders.append(button);
    buttons.set(person.id, {person, button, photo});
  }

  document.querySelector('#racer-count').textContent = racers.length + ' racers';
  groups.forEach((group, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = slipName(index);
    button.dataset.slip = String(index + 1);
    button.title = group.map(person => person.name).join(', ');
    button.setAttribute('aria-label', slipName(index) + ', ' + button.title);
    button.setAttribute('aria-controls', 'riders');
    button.addEventListener('click', () => showSlip(index));
    slips.append(button);
    group.forEach(addButton);
    if (index === 0) addButton(official);
  });
  // The sheriff greets every slip. His return link remembers which one the visitor left.
  const originSlip = Number(params.get('slip')) - 1;
  const officialReturn = arrival?.person === official && Number.isInteger(originSlip) && groups[originSlip];
  showSlip(officialReturn ? originSlip : Math.max(0, groups.findIndex(group => group.includes(arrival?.person))));
  dialog.querySelector('.close').addEventListener('click', () => dialog.close());
  onCupProgressChanged(()=>{if(dialog.open && dialog.dataset.rider==='king-carlos')openCard('king-carlos');});
  if (arrival && location.hash === '#card') openCard(arrival.person.id);
  dialog.addEventListener('close', () => {
    film.querySelector('video')?.pause();
    if (location.hash === '#card') history.replaceState(history.state, '', '#dock');
  });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });

  return {
    openCard,
    onLineupChange(listener) {
      updateStage = listener;
      stageLineup();
    }
  };
}
