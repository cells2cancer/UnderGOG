import { html, set, Modal } from './lib.js';
const close = () => set({ modal: null });
export function Confirm({ m }) {
  return html`<${Modal} title=${m.title} foot=${html`<button class="btn" onClick=${close}>Cancel</button>${m.alt && html`<button class="btn" onClick=${() => { close(); m.alt.fn(); }}>${m.alt.t}</button>`}<button class="btn ${m.kind}" onClick=${() => { close(); m.fn(); }}>${m.yes}</button>`}>${m.body}<//>`;
}
