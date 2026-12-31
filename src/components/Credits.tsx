import { readableNotice } from '../data/readableNotice.ts';
import scowlNotice from '../data/scowl-notice.txt?raw';

export function Credits() {
  return (
    <details>
      <summary className="cursor-pointer py-2 text-xl">Credits</summary>
      <div className="flex flex-col gap-3 pt-1 leading-snug text-muted">
        <p>Wordfish is built on two free word lists. Thank you to their authors.</p>
        <div>
          <h3 className="text-xl text-ink">ENABLE</h3>
          <p>The words you can guess. By M. Cooper and Alan Beale. Public domain.</p>
        </div>
        <div>
          <h3 className="text-xl text-ink">SCOWL</h3>
          <p>
            The common words that secret words come from. By Kevin Atkinson, with help from Alan
            Beale and others. Copyright 2000-2016 Kevin Atkinson.
          </p>
        </div>
        <details>
          <summary className="cursor-pointer py-2 text-ink">Full SCOWL license</summary>
          <p className="max-h-64 overflow-y-auto border-2 border-line p-3 font-[system-ui] text-sm font-normal whitespace-pre-line">
            {readableNotice(scowlNotice)}
          </p>
        </details>
        <p>Duels use Cloudflare Turnstile to keep bots out.</p>
      </div>
    </details>
  );
}
