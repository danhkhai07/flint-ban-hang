// The menu as two bars above the page. Phones keep the drawer of the other layout.
import React, { useEffect, useRef, useState } from 'react';
import { asset, can } from './lib.js';
import { Drop, Link } from './ui.jsx';
import { Icon } from './icons.jsx';

const ORDER = ['home', 'box', 'order', 'users', 'doc'];

function Entry({ section, on, within, open, setOpen, right }) {
  const label = <><Icon name={section.icon} size={18} /><span>{section.label}</span></>;
  if (section.links.length === 1) return <li><Link to={section.links[0][0]} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined}>{label}</Link></li>;
  // Closed after the link has done its work: closing on the way down removes the link first, and the browser then loads the whole app again.
  const close = () => setOpen(''); const shown = open === section.label;
  return <li onMouseEnter={() => setOpen(section.label)} onMouseLeave={close}>
    <button type="button" className={on ? 'on' : ''} aria-expanded={shown} aria-haspopup="true" onClick={() => setOpen(section.label)}>{label}</button>
    {shown && <Drop className={'top-drop' + (right ? ' right' : '')}><ul onClick={close}>{section.links.map(([to, text]) => <li key={to}><Link to={to} aria-current={within(to) ? 'page' : undefined}>{text}</Link></li>)}</ul></Drop>}
  </li>;
}

export default function TopMenu({ config, sections, current, within, me }) {
  const [open, setOpen] = useState(''); const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!box.current?.contains(e.target)) setOpen(''); }; const esc = (e) => e.key === 'Escape' && setOpen('');
    document.addEventListener('mousedown', away); document.addEventListener('focusin', away); window.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('focusin', away); window.removeEventListener('keydown', esc); };
  }, [open]);
  const entry = (x, right) => <Entry key={x.label} section={x} on={x === current} {...{ within, open, setOpen, right }} />;
  const main = ORDER.map((icon) => sections.find((x) => x.icon === icon)).filter(Boolean); const setup = sections.find((x) => x.icon === 'gear');
  return <header className="topmenu" ref={box}>
    <div className="top-line"><Link to="/" className="top-brand" aria-label={config.brand.name}>{config.brand.logo && <img src={asset(config.brand.logo)} alt="" />}<b>{config.brand.name.replace(/^Flint /, '')}</b></Link>
      <div className="top-tools">{setup && <ul>{entry(setup, true)}</ul>}<div className="top-me">{me}</div></div></div>
    <nav className="top-bar" aria-label="Menu chính"><ul>{main.map((x) => entry(x))}</ul>
      {can('sell') && <Link to="/pos" className="top-sell"><Icon name="pos" size={18} />Bán hàng</Link>}</nav>
  </header>;
}
