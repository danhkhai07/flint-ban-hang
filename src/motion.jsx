// Movement of the interface. Every piece explains something: where a picked item went, which choice is on, what left the screen.
// People who ask their system for less motion keep the colour and fade changes only.
import React, { useLayoutEffect, useRef, useState } from 'react';

export const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const OUT = 'cubic-bezier(.16, 1, .3, 1)';
const HELD = 'data-held'; const GHOST = 'data-ghost'; // copies that only play a last movement; they take no clicks and are gone after it

function ghostOf(el, parent) {
  const copy = el.cloneNode(true); const inputs = copy.querySelectorAll('input, select, textarea');
  el.querySelectorAll('input, select, textarea').forEach((x, i) => { inputs[i].value = x.value; });
  [copy, ...copy.querySelectorAll('[id], [name]')].forEach((x) => { x.removeAttribute('id'); x.removeAttribute('name'); });
  copy.setAttribute(GHOST, ''); copy.setAttribute('aria-hidden', 'true'); copy.inert = true; parent.append(copy);
  const from = el.querySelector('.modal-body'); if (from) copy.querySelector('.modal-body').scrollTop = from.scrollTop;
  return copy;
}

// A page replaces the one before it in a single step. While its first rows are on their way the old page stays in view, for a quarter of a second at most.
const WAITS = '[data-wait]'; const opened = new Set(); let leaving = null;
export function Page({ path, children }) {
  const ref = useRef(null); const [seen] = useState(() => opened.has(path));
  useLayoutEffect(() => {
    const el = ref.current; const old = leaving; let timer; let watch; opened.add(path); leaving = null;
    const show = () => { clearTimeout(timer); watch?.disconnect(); if (old) old.remove(); el.hidden = false; };
    if (old && el.querySelector(WAITS)) {
      old.inert = true; old.setAttribute('aria-hidden', 'true'); old.setAttribute(HELD, ''); el.before(old); el.hidden = true;
      watch = new MutationObserver(() => { if (!el.querySelector(WAITS)) show(); }); watch.observe(el, { childList: true, subtree: true }); timer = setTimeout(show, 250);
    }
    return () => { const shown = el.hidden ? old : el; show(); leaving = shown; queueMicrotask(() => { if (leaving === shown) leaving = null; }); };
  }, []);
  return <div className="page" ref={ref} data-seen={seen || undefined}>{children}</div>;
}

// Menus, dialogs and messages fade out instead of vanishing. The real element is gone at once, so nothing has to wait.
export function useExit(ref, ms = 150) {
  useLayoutEffect(() => { const el = ref.current; return () => {
    if (!el?.isConnected || document.hidden) return;
    const copy = ghostOf(el, el.parentElement); setTimeout(() => copy.remove(), ms);
  }; }, []);
}

// The mark behind the chosen button of a group slides to the next choice. Put it inside the group, which needs position: relative.
export function Thumb({ of = '[aria-pressed="true"], [aria-selected="true"]' }) {
  const ref = useRef(null); const move = useRef(null); const last = useRef(null);
  move.current = () => {
    const mark = ref.current; const on = mark?.parentElement.querySelector(of); if (!mark) return;
    if (!on) { mark.style.opacity = 0; return; } if (!on.offsetWidth) return; // not on screen yet
    const place = [on.offsetLeft, on.offsetTop, on.offsetWidth, on.offsetHeight].join(); if (last.current === on && mark.dataset.place === place && mark.style.opacity === '1') return; mark.dataset.place = place;
    const first = !mark.style.width || last.current === on; last.current = on; /* it slides to another choice, and only follows when the same one changes size */ if (first) mark.style.transition = 'none';
    Object.assign(mark.style, { opacity: 1, width: on.offsetWidth + 'px', height: on.offsetHeight + 'px', transform: `translate(${on.offsetLeft}px, ${on.offsetTop}px)` });
    if (first) { mark.getBoundingClientRect(); mark.style.transition = ''; }
  };
  useLayoutEffect(() => move.current());
  useLayoutEffect(() => { // fonts and window size change the widths
    const watch = new ResizeObserver(() => move.current()); const group = ref.current.parentElement; watch.observe(group); [...group.children].forEach((x) => x !== ref.current && watch.observe(x)); return () => watch.disconnect();
  }, []);
  return <span className="thumb" ref={ref} aria-hidden="true" />;
}

function Digit({ char, move }) { const [cls] = useState(move); return <span className={'digit ' + cls}>{char}</span>; }
// An amount whose changed digits roll in, upwards when it grows. The text is the final one from the first frame.
export function Rolling({ value, format }) {
  const before = useRef(value); const move = value > before.current ? 'up' : value < before.current ? 'down' : '';
  useLayoutEffect(() => { before.current = value; });
  const text = format(value);
  return [...text].map((c, i) => <Digit key={text.length - i + c} char={c} move={move} />);
}

// Rows with data-key slide when others come or go. New rows unfold, removed ones fade where they were.
export function useRows() {
  const ref = useRef(null); const seen = useRef(null);
  useLayoutEffect(() => {
    const box = ref.current; if (!box) { seen.current = null; return; }
    const now = new Map([...box.children].filter((el) => el.dataset.key && !el.hasAttribute(GHOST)).map((el) => [el.dataset.key, { el, top: el.offsetTop, height: el.offsetHeight }]));
    const old = seen.current; seen.current = now; if (!old || calm()) return;
    for (const [key, { el, top }] of now) {
      const was = old.get(key);
      if (!was) el.animate([{ opacity: 0, transform: 'translateY(-10px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: OUT });
      else if (was.top !== top) el.animate([{ transform: `translateY(${was.top - top}px)` }, { transform: 'none' }], { duration: 280, easing: OUT });
    }
    for (const [key, { el, top, height }] of old) if (!now.has(key)) {
      const copy = ghostOf(el, box); Object.assign(copy.style, { position: 'absolute', insetInline: 0, top: top + 'px', height: height + 'px', margin: 0 });
      delete copy.dataset.key; setTimeout(() => copy.remove(), 180);
    }
  });
  return ref;
}

// The picture of a picked item flies from its card to its row in the bill.
let flying = 0;
export function fly(from, to, src) {
  if (!to || !from?.width || calm() || flying > 5) return;
  const end = to.getBoundingClientRect(); if (!end.width) return;
  const img = Object.assign(new Image(), { src, alt: '' }); img.className = 'flying'; img.setAttribute('aria-hidden', 'true');
  Object.assign(img.style, { left: from.left + 'px', top: from.top + 'px', width: from.width + 'px', height: from.height + 'px' }); document.body.append(img); flying += 1;
  const size = Math.max(end.height, 34) / from.height; const x = end.left + end.width / 2 - from.left - from.width / 2; const y = end.top + end.height / 2 - from.top - from.height / 2;
  const run = img.animate([{ transform: 'none', opacity: .95 }, { transform: `translate(${x * .55}px, ${y * .8}px) scale(${(1 + size) / 2.2})`, opacity: .95, offset: .55 }, { transform: `translate(${x}px, ${y}px) scale(${size})`, opacity: .2 }], { duration: 420, easing: 'cubic-bezier(.3, .7, .2, 1)' });
  run.onfinish = run.oncancel = () => { img.remove(); flying -= 1; };
}
