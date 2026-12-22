import qrcode from 'qrcode-generator';
import logo from '../assets/logo_mascot.svg';
import pip from '../assets/pip.png';
import { GATE } from './copy';
import './gate.css';

/** Built from wherever this copy of the site is actually living, so no rebuild is needed for a new domain. */
function qr(text: string): string {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return `<svg viewBox="-3 -3 ${n + 6} ${n + 6}" role="img" aria-label="QR code for ${text}" shape-rendering="crispEdges"><path fill="#C0FF71" d="M-3-3h${n + 6}v${n + 6}h-${n + 6}z"/><path fill="#381405" d="${d}"/></svg>`;
}

export function showGate(el: HTMLElement): void {
  const url = window.location.origin;
  el.innerHTML = `
    <span class="plate"><img src="${logo}" alt="On The House" width="264" height="115"></span>
    <div class="gate-main">
      <h1 class="head">${GATE.head}</h1>
      <div class="gate-qr">${qr(url)}</div>
    </div>
    <div class="gate-foot"><img class="pip" src="${pip}" alt="" width="300" height="300"><p>${GATE.line}<br><span>${url.replace(/^https?:\/\//, '')}</span></p></div>`;
}
