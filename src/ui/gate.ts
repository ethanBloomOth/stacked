import qrcode from 'qrcode-generator';
import logo from '../assets/logo_mascot.svg';
import pip from '../assets/pip.png';
import { GATE } from './copy';
import { hang, level } from './type';
import './gate.css';

/** Built from wherever this copy of the site is actually living, so no rebuild is needed for a new domain. */
function qr(text: string): string {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return `<svg viewBox="-4 -4 ${n + 8} ${n + 8}" role="img" aria-label="QR code for ${text}" shape-rendering="crispEdges"><path fill="#C0FF71" d="M-4-4h${n + 8}v${n + 8}h-${n + 8}z"/><path fill="#381405" d="${d}"/></svg>`;
}

export function showGate(el: HTMLElement): void {
  const url = window.location.origin;
  void document.fonts.load("16px 'Helvetica Roman'").then(level, () => {});
  el.style.setProperty('--native', `${300 / (window.devicePixelRatio || 1)}px`);
  el.innerHTML = `
    <span class="plate"><img src="${logo}" alt="On The House" width="264" height="115"></span>
    <h1 class="head">${hang(GATE.head)}</h1>
    <div class="gate-code">
      <img class="gate-pip" src="${pip}" alt="" width="300" height="300">
      <p class="gate-line">${GATE.line}</p>
      <div class="gate-qr">${qr(url)}</div>
      <p class="gate-url">${url.replace(/^https?:\/\//, '')}</p>
    </div>`;
}
