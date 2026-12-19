import {renderDockSocials} from './dock-socials.js';
import site from '../data/site.json' with {type:'json'};
import {localClock,resolveLightState} from './cape-time.js';
import {riderPageURL} from './commercial-courses.js';
import {makeDockLineup} from './dock-lineup.js';

function openDesk() {
  const socials = document.querySelector('.dock-socials');
  renderDockSocials(socials, site.socialLinks);
  const play = riderPageURL(site.play, location.href);
  const requested = new URL(location.href).searchParams.get('state');
  if (play.origin === location.origin && play.pathname.endsWith('/ride.html')) {
    play.searchParams.set('build',document.documentElement.dataset.build);
    if (requested && resolveLightState(requested) === requested && !play.searchParams.has('state')) {
      play.searchParams.set('state', requested);
    }
    const cc=document.querySelector('#dock-class').value;
    if(cc)play.searchParams.set('cc',cc);
    const course = document.querySelector('#dock-course').value;
    if (course) play.searchParams.set('course', course);
  }
  document.querySelector('a.play').href = play.href;
  for (const link of document.querySelectorAll('[data-dock-destination]')) {
    link.href = riderPageURL(link.href, location.href);
  }
  (document.querySelector('#clock-value') || document.querySelector('#clock')).textContent = localClock().clock;
  const stops = document.querySelector('#stops'), layer = document.querySelector('#layer');
  for (const [label,title,body] of site.strata) {
    const button = document.createElement('button');
    button.textContent = label;
    button.onclick = () => {
      for (const stop of stops.children) stop.setAttribute('aria-pressed', String(stop === button));
      const heading = document.createElement('h3'), copy = document.createElement('p');
      heading.textContent = title;
      copy.textContent = body;
      layer.replaceChildren(heading,copy);
    };
    stops.append(button);
  }
  stops.firstElementChild?.click();
  const lineup = makeDockLineup();
  performance.mark('dock:roster-ready');
  return lineup;
}

async function openScene(lineup) {
  const dockReady = import('./dock.js').then(module => {
    performance.mark('dock:module-ready');
    return module;
  });
  const surfaceReady = import('./common.js').then(async ({readData,view,query,resolveLightState}) => {
    const canvas = document.querySelector('#vista');
    performance.mark('dock:data-read-start');
    const [course,surface] = await Promise.all([
      readData('gator').then(course => {
        performance.mark('dock:data-ready');
        return course;
      }),
      Promise.resolve().then(() => {
        performance.mark('dock:context-start');
        const result = view(canvas);
        performance.mark('dock:context-end');
        return result;
      })
    ]);
    return {canvas,course,surface,query,resolveLightState};
  });
  const worldReady = Promise.all([surfaceReady,import('./world.js')]).then(([inputs,{createWorld}]) => {
    const {surface,course,query,resolveLightState} = inputs;
    const requestedState = query.get('state');
    const state = resolveLightState(requestedState);
    const board = query.get('board') || site.billboard;
    const buildDockWorld = phase => createWorld(surface.scene,course,{
      state:phase,billboard:board,decodePanoramasFromBlob:true
    });
    performance.mark('dock:world-start');
    const world = buildDockWorld(state);
    performance.mark('dock:world-end');
    return {canvas:inputs.canvas,course,surface,state,pinnedState:state===requestedState,world,buildDockWorld};
  });
  const [{openDock},prepared] = await Promise.all([dockReady,worldReady]).catch(error => {
    // The world can finish independently even if a later dock dependency fails.
    worldReady.then(({world}) => world.dispose?.(), () => {});
    throw error;
  });
  await openDock(prepared,lineup);
}

openScene(openDesk()).catch(error => {
  console.error(error);
  document.querySelector('#render-status').textContent =
    'The 3D waterfront could not open. You can still explore the roster and course map.';
});
