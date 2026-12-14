import { translateBatch } from './translate.mjs';

// Translate only the visible area and a short distance below it.
// Use positions rather than a FIFO queue so that a jump to the end skips unseen text.
export function followReading({ lines, rows, answers, engine, signal, onError, onChange }) {
  let busy = false;
  let failed = false;
  let frame = 0;
  const pairs = rows.map(n => n.parentElement);
  const toolbar = document.querySelector('.reading-tools');
  function needed() {
    const top = Math.max(0, toolbar.getBoundingClientRect().bottom);
    const bottom = innerHeight + Math.min(240, innerHeight * .3);
    let lo = 0, hi = pairs.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (pairs[mid].getBoundingClientRect().bottom <= top) lo = mid + 1;
      else hi = mid;
    }
    const batch = [];
    for (let i = lo; i < pairs.length; i++) {
      if (pairs[i].getBoundingClientRect().top >= bottom) break;
      if (!answers.has(i)) batch.push(i);
      if (batch.length === (engine.mode === 'azure' ? 5 : 1)) break;
    }
    return batch;
  }
  function schedule() {
    if (!busy && !failed && !frame && !signal.aborted && !document.hidden) {
      frame = requestAnimationFrame(run);
    }
  }
  async function run() {
    frame = 0;
    if (signal.aborted || busy || failed || document.hidden) return;
    const batch = needed();
    if (!batch.length) return;
    busy = true;
    for (const i of batch) rows[i].classList.add('translating');
    try {
      const out = await translateBatch(batch.map(i => lines[i]), engine, signal);
      if (signal.aborted) return;
      batch.forEach((i,k) => {
        answers.set(i, out[k]);
        rows[i].textContent = out[k];
      });
      onChange();
    } catch (error) {
      if (!signal.aborted) {
        failed = true;
        onError(error);
      }
    } finally {
      busy = false;
      if (!signal.aborted) {
        for (const i of batch) rows[i].classList.remove('translating');
        schedule();
      }
    }
  }
  const resize = new ResizeObserver(schedule);
  resize.observe(document.getElementById('pairs'));
  window.addEventListener('scroll', schedule, {passive:true, signal});
  window.addEventListener('resize', schedule, {signal});
  document.addEventListener('visibilitychange', schedule, {signal});
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    for (const row of rows) row.classList.remove('translating');
  },{once:true});
  schedule();
}
