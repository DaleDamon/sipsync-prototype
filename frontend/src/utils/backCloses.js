import { useEffect, useRef } from 'react';

// Makes the phone's Back button close what is open (sign-in, the quiz, Show
// the Server, a table) instead of leaving the page underneath.
//
// Opening adds one history entry at the same address. Back removes that entry
// and closes the top screen here. When a screen is closed another way, its
// entry is left over, and tidy() steps back past it.
const open = []; // { id, path, close }, the last one is on top
let tidying = false;

const layerOf = () => window.history.state?.layer;
const isOpen = (id) => open.some((layer) => layer.id === id);
const newId = () => `${Date.now()}-${Math.random()}`;

// True when the current history entry belongs to a screen that has closed, so
// the next address can take its place.
export const onLeftoverEntry = () => !!layerOf() && !isOpen(layerOf());

function tidy() {
  if (tidying || !onLeftoverEntry()) return;
  tidying = true;
  window.history.back();
}

// Set up when this file loads, so it hears Back before the app does.
if (typeof window !== 'undefined') {
  // After a reload nothing is open, so the entry is an ordinary one.
  if (layerOf()) window.history.replaceState({}, '');
  window.addEventListener('popstate', (event) => {
    if (tidying) {
      tidying = false;
      event.stopImmediatePropagation();
      tidy();
      return;
    }
    const top = open[open.length - 1];
    if (top && layerOf() !== top.id) {
      if (window.location.pathname !== top.path) return; // jumped further back: the app follows the address
      event.stopImmediatePropagation();
      if (top.close() === false) {
        // It wants to ask first, so it stays open and keeps its entry.
        window.history.pushState({ layer: top.id }, '');
      } else {
        open.pop();
        tidy();
      }
      return;
    }
    if (onLeftoverEntry()) {
      event.stopImmediatePropagation();
      tidy();
    }
  }, true);
}

// close() runs on Back. Returning false keeps the screen open.
export function useBackCloses(isShown, close) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!isShown) return undefined;
    const layer = { id: newId(), path: window.location.pathname, close: () => latest.current() };
    window.history.pushState({ layer: layer.id }, '');
    open.push(layer);
    return () => {
      const at = open.indexOf(layer);
      if (at >= 0) open.splice(at, 1);
      // Wait for any screen or address that opens in the same step.
      setTimeout(tidy, 0);
    };
  }, [isShown]);
}
