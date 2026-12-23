// HTML screens drawn over the 3D view. They pause driving while open.
import { sound } from '../audio/sound';
import { t, getLang } from '../i18n';
import type { Grade } from '../game/progress';
import { makeProblem, choices, formatAnswer } from '../game/mathProblems';

type Child = Node | string | null | false | undefined;
export function h(tag: string, attrs: Record<string, string> = {}, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  for (const c of children) if (c) el.append(c);
  return el;
}
export function button(label: string, onClick: () => void, cls = ''): HTMLButtonElement {
  const b = h('button', { type: 'button', class: cls }, label) as HTMLButtonElement;
  b.addEventListener('click', onClick);
  return b;
}

const root = document.getElementById('screens')!;
let openCount = 0;
/** True while any screen is open (the car should not drive). */
export const isOpen = () => openCount > 0;

const cards: HTMLElement[] = [];
/** Shows a modal card and returns a function that closes it. A button with class "esc" is what Escape does. */
export function modal(...content: Child[]): () => void {
  openCount++;
  sound.pop();
  const card = h('div', { class: 'card', role: 'dialog', 'aria-modal': 'true', tabindex: '-1' }, ...content);
  const back = h('div', { class: 'backdrop' }, card);
  root.append(back);
  cards.push(card);
  card.focus?.({ preventScroll: true }); // so Tab goes on from here; no button is chosen by itself
  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    openCount--;
    cards.splice(cards.indexOf(card), 1);
    back.remove();
    cards.at(-1)?.focus({ preventScroll: true });
  };
}

window.addEventListener('keydown', (e) => {
  const card = cards.at(-1);
  if (!card || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape' && !e.repeat) {
    const esc = card.querySelector<HTMLButtonElement>('button.esc');
    if (!esc) return;
    e.stopImmediatePropagation(); // or the same press would open the menu
    esc.click();
  } else if (e.key === 'Tab' || e.key.startsWith('Arrow')) {
    // Walk through the buttons, and stay on this screen.
    if ((e.target as HTMLElement)?.tagName === 'INPUT' && e.key !== 'Tab') return;
    const list = [...card.querySelectorAll<HTMLElement>('button:not(:disabled), input, canvas[tabindex]')].filter((b) => b.offsetParent);
    if (!list.length) return;
    const at = list.indexOf(document.activeElement as HTMLElement), back = e.key === 'Tab' ? e.shiftKey : e.key === 'ArrowLeft' || e.key === 'ArrowUp';
    list[at < 0 ? (back ? list.length - 1 : 0) : (at + (back ? -1 : 1) + list.length) % list.length].focus();
    e.preventDefault();
  }
});
// Every button clicks.
document.addEventListener?.('click', (e) => (e.target as HTMLElement).closest?.('button') && sound.tick());

const calm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
/** A burst of paper snippets, for something won or unlocked. */
export function confetti() {
  if (calm()) return;
  const box = h('div', { class: 'confetti', 'aria-hidden': 'true' });
  const colors = ['#ff4f6d', '#ffc92e', '#22c98b', '#2f9bff', '#a463f2', '#ff8a2b'];
  for (let i = 0; i < 44; i++) {
    const bit = h('i'), a = Math.random() * Math.PI * 2, r = 22 + Math.random() * 40;
    bit.style.background = colors[i % colors.length];
    bit.style.setProperty('--x', `${Math.cos(a) * r}vmin`);
    bit.style.setProperty('--y', `${Math.sin(a) * r - 12}vmin`);
    bit.style.setProperty('--r', `${Math.random() * 900 - 450}deg`);
    bit.style.animationDelay = `${Math.random() * 0.12}s`;
    box.append(bit);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 1900);
}

/** A message with buttons; resolves with the chosen button's value. */
export function dialog<T>(title: string, body: string, buttons: { label: string; value: T; primary?: boolean; disabled?: boolean }[]): Promise<T> {
  return new Promise((resolve) => {
    const row = h('div', { class: 'row' });
    const close = modal(h('h2', {}, title), body ? h('p', {}, body) : null, row);
    // Escape is the harmless way out, when there is one.
    const out = buttons.length === 1 ? (buttons[0].primary && typeof buttons[0].value !== 'string' ? buttons[0] : null) : buttons.find((b) => b.value === false || b.value === null);
    for (const b of buttons) {
      const el = button(b.label, () => {
        close();
        resolve(b.value);
      }, `${b.primary ? 'primary' : ''}${b === out ? ' esc' : ''}`);
      el.disabled = !!b.disabled;
      row.append(el);
    }
  });
}

/**
 * The math gate: solve `count` problems to continue. A wrong answer gives a new problem
 * of the same kind; after 2 wrong in a row the hint is shown. Resolves false if cancelled.
 */
export function mathGate(
  count: number,
  grade: Grade,
  title = t('solveN', { n: count }),
  /** Endless mode: called on every right answer (with the streak), returns the status text to show. */
  onRight?: (streak: number) => string,
): Promise<boolean> {
  return new Promise((resolve) => {
    let solved = 0, wrongStreak = 0, streak = 0;
    let problem = makeProblem(grade, getLang());
    const progress = h('div', { class: 'dots' });
    const question = h('div', { class: 'question' });
    const answers = h('div', { class: 'answers' });
    const feedback = h('div', { class: 'feedback' });
    const hint = h('div', { class: 'hint' });
    let locked = false;
    const close = modal(h('h2', {}, title), progress, question, answers, feedback, hint,
      h('div', { class: 'row' }, button(t('cancel'), () => finish(!!onRight))));

    const onKey = (e: KeyboardEvent) => {
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= 4) (answers.children[n - 1] as HTMLButtonElement | undefined)?.click();
      if (e.key === 'Escape') finish(!!onRight);
    };
    window.addEventListener('keydown', onKey);
    function finish(ok: boolean) {
      window.removeEventListener('keydown', onKey);
      close();
      resolve(ok);
    }

    function render() {
      if (onRight) {
        if (!progress.textContent) progress.textContent = onRight(-1);
      } else progress.replaceChildren(...Array.from({ length: count }, (_, i) => h('span', { class: i < solved ? 'dot on' : 'dot' })));
      question.textContent = problem.q;
      hint.textContent = wrongStreak >= 2 ? `${t('hint')}: ${problem.hint}` : '';
      answers.replaceChildren(...choices(problem).map((v) => button(formatAnswer(v, problem, getLang()), () => answer(v))));
    }
    function answer(v: number) {
      if (locked) return;
      locked = true;
      const right = Math.abs(v - problem.answer) < 1e-6;
      feedback.textContent = right ? t('correct') : t('wrong');
      if (right) sound.correct();
      else sound.wrong();
      feedback.className = right ? 'feedback good' : 'feedback bad';
      setTimeout(() => {
        locked = false;
        feedback.textContent = '';
        if (right) {
          solved++;
          streak++;
          wrongStreak = 0;
          if (onRight) progress.textContent = onRight(streak);
          else if (solved >= count) return finish(true);
          problem = makeProblem(grade, getLang());
        } else {
          wrongStreak++;
          streak = 0;
          problem = makeProblem(grade, getLang(), problem.type);
        }
        render();
      }, right ? 500 : 900);
    }
    render();
  });
}

/** Short message in the middle of the screen. */
let toastTimer = 0;
export function toast(text: string, seconds = 2.5) {
  const el = document.getElementById('toast')!;
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  if (seconds > 0) toastTimer = window.setTimeout(() => el.classList.remove('show'), seconds * 1000);
}
