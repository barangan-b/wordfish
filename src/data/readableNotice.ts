/** Lines at least this long were wrapped by the original's fixed width, not ended on purpose. */
const WRAPPED_FROM = 50;

/** Joins a fixed-width notice into paragraphs that fit any screen. Changes only spacing. */
export function readableNotice(notice: string): string {
  return notice
    .replaceAll('\r', '')
    .split(/\n\s*\n/)
    .map((paragraph) =>
      paragraph
        .split('\n')
        .map((line) => line.trim())
        .reduce((text, line, i, lines) => {
          if (i === 0) return line;
          return text + (lines[i - 1].length >= WRAPPED_FROM ? ' ' : '\n') + line;
        }, ''),
    )
    .join('\n\n');
}
