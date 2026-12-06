// Emoji share-grid generator + one-click clipboard copy.
export const SITE_URL = 'https://ringgrid.github.io/';

// outcome: { grid: string[], summary: string, tier: string }; extra: lines such as RingPoints / RingRating.
export function buildShare({ modeTitle, label, puzzleTitle, outcome, extra = [] }) {
  const lines = [`🤼 RingGrid · ${modeTitle} · ${label}`];
  if (puzzleTitle) lines.push(puzzleTitle);
  lines.push(...outcome.grid);
  lines.push(`${outcome.summary} · ${outcome.tier}`);
  lines.push(...extra);
  lines.push(SITE_URL);
  return lines.join('\n');
}

export async function copyText(text) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && globalThis.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

export function wireShareButton(btn, getText) {
  const label = btn.textContent;
  btn.addEventListener('click', async () => {
    const ok = await copyText(getText());
    btn.textContent = ok ? '✅ Copied!' : '⚠️ Copy failed — select the text above';
    btn.classList.toggle('copied', ok);
    setTimeout(() => { btn.textContent = label; btn.classList.remove('copied'); }, 2000);
  });
}
