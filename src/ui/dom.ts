export type Child = Node | string | number | null | undefined | false;

export interface ElProps {
  className?: string;
  id?: string;
  text?: string;
  html?: string;
  title?: string;
  style?: Partial<CSSStyleDeclaration> | Record<string, string>;
  dataset?: Record<string, string>;
  attrs?: Record<string, string | number | boolean | null | undefined>;
  onclick?: (ev: MouseEvent) => void;
  ondblclick?: (ev: MouseEvent) => void;
  oninput?: (ev: Event) => void;
  onchange?: (ev: Event) => void;
  onpointerdown?: (ev: PointerEvent) => void;
  onkeydown?: (ev: KeyboardEvent) => void;
  disabled?: boolean;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: ElProps = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props.className) node.className = props.className;
  if (props.id) node.id = props.id;
  if (props.text !== undefined) node.textContent = props.text;
  if (props.html !== undefined) node.innerHTML = props.html;
  if (props.title) node.title = props.title;
  if (props.disabled) {
    (node as HTMLButtonElement).disabled = true;
    if (tag === 'button') node.hidden = true;
  }
  if (props.style) {
    for (const [k, v] of Object.entries(props.style)) {
      if (v === undefined || v === null) continue;
      if (k.startsWith('--')) node.style.setProperty(k, String(v));
      else (node.style as unknown as Record<string, string>)[k] = String(v);
    }
  }
  if (props.dataset) {
    for (const [k, v] of Object.entries(props.dataset)) node.dataset[k] = v;
  }
  if (props.attrs) {
    for (const [k, v] of Object.entries(props.attrs)) {
      if (v === null || v === undefined || v === false) continue;
      node.setAttribute(k, String(v));
    }
  }
  if (props.onclick) node.addEventListener('click', props.onclick as EventListener);
  if (props.ondblclick) node.addEventListener('dblclick', props.ondblclick as EventListener);
  if (props.oninput) node.addEventListener('input', props.oninput);
  if (props.onchange) node.addEventListener('change', props.onchange);
  if (props.onpointerdown) node.addEventListener('pointerdown', props.onpointerdown as EventListener);
  if (props.onkeydown) node.addEventListener('keydown', props.onkeydown as EventListener);
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function clear(node: HTMLElement): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export function icon(text: string, className = 'ico'): HTMLSpanElement {
  return el('span', { className, text });
}

export function div(className?: string, ...children: Child[]): HTMLDivElement {
  return el('div', { className }, ...children);
}

export function span(className?: string, ...children: Child[]): HTMLSpanElement {
  return el('span', { className }, ...children);
}

export function button(label: Child, className = 'btn', onclick?: (ev: MouseEvent) => void, opts: Partial<ElProps> = {}): HTMLButtonElement {
  return el('button', { className, onclick, ...opts }, label);
}

export function fmt(n: number, digits = 0): string {
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return digits > 0 ? n.toFixed(digits) : String(Math.round(n));
}

export function signed(n: number, digits = 1): string {
  const v = digits > 0 ? n.toFixed(digits) : String(Math.round(n));
  return n >= 0 ? `+${v}` : v;
}

export function pct(n: number): string {
  return `${Math.round(n)}%`;
}

export function yieldChip(key: string, value: number, iconText: string, color: string, title?: string): HTMLElement {
  return el('span', {
    className: 'yield-chip',
    title: title ?? key,
    style: { '--yc': color },
  }, el('span', { className: 'yc-icon', text: iconText }), el('span', { className: 'yc-val', text: fmt(value, 1) }));
}

export function bar(value: number, max: number, className = 'bar', color?: string): HTMLElement {
  const pctVal = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const fill = el('div', { className: 'bar-fill', style: { width: `${pctVal}%`, background: color } });
  return el('div', { className }, fill);
}

let toastHost: HTMLElement | null = null;

export function toast(message: string, type = 'info', timeout = 3600): void {
  if (!toastHost) {
    toastHost = el('div', { className: 'toast-host' });
    document.body.append(toastHost);
  }
  const node = el('div', { className: `toast toast-${type}` }, message);
  toastHost.append(node);
  requestAnimationFrame(() => node.classList.add('show'));
  window.setTimeout(() => {
    node.classList.remove('show');
    window.setTimeout(() => node.remove(), 250);
  }, timeout);
}

export interface ModalHandle {
  root: HTMLElement;
  body: HTMLElement;
  close: () => void;
  setTitle: (title: string) => void;
}

let openModal: ModalHandle | null = null;

export function modal(title: string, opts: { wide?: boolean; className?: string; onClose?: () => void } = {}): ModalHandle {
  closeModal();
  const titleNode = el('h2', { className: 'modal-title', text: title });
  const body = el('div', { className: 'modal-body' });
  const closeBtn = el('button', { className: 'icon-btn modal-close', text: '✕', title: 'Close', onclick: () => closeModal() });
  const panel = el('div', { className: `modal-panel ${opts.wide ? 'modal-wide' : ''} ${opts.className ?? ''}` },
    el('div', { className: 'modal-head' }, titleNode, closeBtn),
    body,
  );
  const backdrop = el('div', { className: 'modal-backdrop' }, panel);
  backdrop.addEventListener('pointerdown', (ev) => {
    if (ev.target === backdrop) closeModal();
  });
  document.body.append(backdrop);
  const handle: ModalHandle = {
    root: backdrop,
    body,
    close: () => closeModal(),
    setTitle: (t: string) => { titleNode.textContent = t; },
  };
  openModal = handle;
  // Close on Escape.
  const key = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') {
      closeModal();
      window.removeEventListener('keydown', key);
    }
  };
  window.addEventListener('keydown', key);
  return handle;
}

export function closeModal(): void {
  if (!openModal) return;
  const node = openModal.root;
  openModal = null;
  node.classList.add('closing');
  window.setTimeout(() => node.remove(), 140);
}

export function isModalOpen(): boolean {
  return !!openModal;
}

export function confirmDialog(message: string, onYes: () => void, yesLabel = 'Confirm'): void {
  const handle = modal('Are you sure?', { className: 'modal-small' });
  handle.body.append(
    el('p', { className: 'muted', text: message }),
    el('div', { className: 'modal-actions' },
      button('Cancel', 'btn btn-ghost', () => handle.close()),
      button(yesLabel, 'btn btn-danger', () => { handle.close(); onYes(); }),
    ),
  );
}

export function section(title: string, ...children: Child[]): HTMLElement {
  return el('section', { className: 'section' },
    el('h3', { className: 'section-title', text: title }),
    ...children,
  );
}

export function progressLine(value: number, max: number, label?: string, color?: string): HTMLElement {
  return el('div', { className: 'progress-line' },
    bar(value, max, 'bar progress-bar', color),
    el('span', { className: 'progress-label', text: label ?? `${fmt(value)} / ${fmt(max)}` }),
  );
}
