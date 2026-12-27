// Site-wide confirm dialog and undo toast (docs/guidelines/ux.md, "Undo or confirm").
// Plain DOM so any Svelte island can call it without mounting a host component.
//
//   if (!(await confirmDialog('Delete "Unit 1"?', { confirmLabel: 'Delete unit', danger: true }))) return;
//   showUndo('Question deleted.', () => questions.splice(i, 0, q));

export interface ConfirmOptions {
  /** Button that goes ahead. Say what it does ("Delete class"), not "OK". */
  confirmLabel?: string;
  cancelLabel?: string;
  /** Destructive: the go-ahead button is red and sits apart from Cancel; focus starts on Cancel. */
  danger?: boolean;
}

const BTN =
  'cursor-pointer rounded-sm border px-4 py-1.5 text-sm font-bold border-[var(--line)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent)]';
const BTN_DANGER =
  'cursor-pointer rounded-sm border px-4 py-1.5 text-sm font-bold border-[var(--bad)] bg-[var(--bad-bg)] text-[var(--bad)] hover:brightness-110';

export function confirmDialog(message: string, opts: ConfirmOptions = {}): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className =
      'm-auto w-[min(92vw,28rem)] rounded-md border border-[var(--line)] bg-[var(--bg-surface)] p-5 text-[var(--text-primary)] shadow-2xl backdrop:bg-black/50';
    dialog.setAttribute('aria-label', 'Confirm');

    const text = document.createElement('p');
    text.className = 'whitespace-pre-line text-sm leading-relaxed';
    text.textContent = message; // textContent: names and titles are never parsed as HTML

    const row = document.createElement('div');
    // Cancel and the go-ahead button sit far apart so a hurried tap cannot hit the wrong one.
    row.className = 'mt-5 flex items-center justify-between gap-8';

    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = BTN;
    cancel.textContent = opts.cancelLabel ?? 'Cancel';

    const ok = document.createElement('button');
    ok.type = 'button';
    ok.className = opts.danger ? BTN_DANGER : BTN;
    ok.textContent = opts.confirmLabel ?? 'Yes';

    let answer = false;
    cancel.onclick = () => dialog.close();
    ok.onclick = () => {
      answer = true;
      dialog.close();
    };
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(answer);
    });

    row.append(cancel, ok);
    dialog.append(text, row);
    document.body.append(dialog);
    dialog.showModal(); // Esc cancels; keyboard focus stays inside
    (opts.danger ? cancel : ok).focus();
  });
}

let toast: HTMLElement | null = null;
let toastTimer: ReturnType<typeof setTimeout> | undefined;

/** A bottom toast with an Undo button for a reversible action that has already happened. */
export function showUndo(message: string, onUndo: () => void | Promise<void>, ms = 8000) {
  toast?.remove();
  clearTimeout(toastTimer);

  const el = document.createElement('div');
  el.setAttribute('role', 'status');
  el.className =
    'undo-toast fixed bottom-4 left-1/2 z-50 flex max-w-[92vw] -translate-x-1/2 items-center gap-4 rounded-md border border-[var(--line)] bg-[var(--bg-surface)] px-4 py-2 text-sm text-[var(--text-primary)]';

  const text = document.createElement('span');
  text.textContent = message;

  const undo = document.createElement('button');
  undo.type = 'button';
  undo.className = 'cursor-pointer font-bold text-[var(--accent)] underline';
  undo.textContent = 'Undo';
  undo.onclick = async () => {
    clearTimeout(toastTimer);
    el.remove();
    toast = null;
    await onUndo();
  };

  el.append(text, undo);
  document.body.append(el);
  toast = el;
  toastTimer = setTimeout(() => {
    el.remove();
    if (toast === el) toast = null;
  }, ms);
}

/** A short ring around a control that just did its job (save, submit). Reduced-motion users get none. */
export function pulseOk(el: HTMLElement | null | undefined) {
  if (!el) return;
  el.classList.remove('pulse-ok');
  void el.offsetWidth; // restart the animation if it is already running
  el.classList.add('pulse-ok');
  setTimeout(() => el.classList.remove('pulse-ok'), 700);
}

let notice: HTMLElement | null = null;
let noticeTimer: ReturnType<typeof setTimeout> | undefined;

/** One shared message toast, bottom center: errors stay longer than successes. */
export function notify(message: string, kind: 'ok' | 'bad' | 'info' = 'ok') {
  notice?.remove();
  clearTimeout(noticeTimer);
  const el = document.createElement('div');
  el.setAttribute('role', kind === 'bad' ? 'alert' : 'status');
  el.className = `undo-toast fixed bottom-4 left-1/2 z-50 max-w-[92vw] -translate-x-1/2 rounded-md border bg-[var(--bg-surface)] px-4 py-2 text-sm ${
    kind === 'bad' ? 'border-[var(--bad)] text-[var(--bad)]' : kind === 'info' ? 'border-[var(--line)] text-[var(--text-primary)]' : 'border-[var(--ok)] text-[var(--ok)]'
  }`;
  el.textContent = (kind === 'bad' ? '✕ ' : kind === 'info' ? '• ' : '✓ ') + message; // a symbol as well as a color
  document.body.append(el);
  notice = el;
  noticeTimer = setTimeout(() => {
    el.remove();
    if (notice === el) notice = null;
  }, kind === 'bad' ? 8000 : 3000);
}

/** Pulse whichever button was just pressed, once its action has worked. */
export function pulseActive() {
  const el = document.activeElement;
  if (el instanceof HTMLButtonElement) pulseOk(el);
}

/** A button that can't act yet explains itself only when pressed (never as standing text). */
export function whyNot(reason: string) {
  notify(reason, 'info');
}
