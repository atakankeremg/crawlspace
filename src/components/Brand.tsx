/*
 * Crawlspace identity: the "C" mark with its amber bar, and the full wordmark.
 * Colours come from --logo-ink and --logo-accent, which follow the light and dark
 * theme (see styles.css), so one component serves both.
 */

const MARK_BODY = 'M6 34a7 7 0 0 1 7-7h30L31 39H19v21h44L51 72H13a7 7 0 0 1-7-7Z';
const MARK_BAR = 'M37 39 65 11q2-2 4 0l6 6q2 2 0 4L57 39Z';

const LETTERS: [number, string][] = [
  [95, 'M46.7 14.1 39.2 19c-2.9-4.6-6.9-7-12.4-7-9 0-14.5 6.9-14.5 17.4 0 10.7 5.7 17.6 14.7 17.6 5.6 0 9.5-2.5 12.6-7.1l7.4 4.6C43 52 35.9 56.2 26.5 56.2 11.8 56.2 2 45.6 2 29.5 2 13.6 11.8 2.8 26.6 2.8c9.1 0 16 3.9 20.1 11.3Z'],
  [145, 'M3 18h8.6l.5 6.7c2.2-4.6 6.6-7.3 12.2-7.3h2.1v9.1h-3.9c-6.1 0-9.8 4.1-9.8 11.5v17H3Z'],
  [173, 'M3.5 23c4.5-3.9 9.7-5.9 16.8-5.9 10.4 0 15.9 5.1 15.9 14.8V55h-8.5l-.6-4.2c-2.6 3.5-6.5 5.3-12 5.3C7.5 56.1 2.2 52 2.2 45.2c0-7.5 5.3-11.6 14.8-12.3l10.2-.8v-1c0-4.1-2.6-6.2-7.3-6.2-4.2 0-7.8 1.5-11.2 4.2ZM27.2 38.6l-8.7.7c-4.8.4-7 2.1-7 5.3 0 2.8 2.2 4.5 5.8 4.5 5.6 0 9.9-3.9 9.9-9.2Z'],
  [213, 'M.6 18h9.7l6.5 25.6L24.7 18h7.4l7.8 25.5 6.6-25.5h9.4L44.5 55h-8.4l-7.8-24.8L20.4 55h-8.5Z'],
  [270, 'M3.8 4.8 13.2 1v54H3.8Z'],
  [288, 'M31.8 22.3 27.5 29c-3.3-2.7-6.9-4.2-10.8-4.2-3.5 0-5.4 1.3-5.4 3.4 0 2.4 2.9 3.3 8.4 4.7 8.9 2.2 12.8 5.5 12.8 11.5 0 7.2-6.2 11.7-15.7 11.7C10.1 56.1 4.1 54 .3 50.2l4.8-6.5c3.5 3.1 7.6 4.7 12 4.7 3.8 0 6.2-1.3 6.2-3.6 0-2.1-2.1-3.3-7.6-4.7C6.8 38 2.2 35.3 2.2 28.4c0-6.9 5.9-11.3 14.6-11.3 6.1 0 11 1.6 15 5.2Z'],
  [324, 'M3 18h8.6l.5 4.8c2.8-3.8 7-5.7 12.2-5.7 9.7 0 16.2 7.7 16.2 19.4s-6.7 19.6-16.4 19.6c-4.7 0-8.8-1.8-11.7-5.2v16.8H3ZM31.1 36.5c0-7.1-3.6-11.3-9.3-11.3s-9.7 4.6-9.7 11.3 4 11.5 9.7 11.5 9.3-4.4 9.3-11.5Z'],
  [367, 'M3.5 23c4.5-3.9 9.7-5.9 16.8-5.9 10.4 0 15.9 5.1 15.9 14.8V55h-8.5l-.6-4.2c-2.6 3.5-6.5 5.3-12 5.3C7.5 56.1 2.2 52 2.2 45.2c0-7.5 5.3-11.6 14.8-12.3l10.2-.8v-1c0-4.1-2.6-6.2-7.3-6.2-4.2 0-7.8 1.5-11.2 4.2ZM27.2 38.6l-8.7.7c-4.8.4-7 2.1-7 5.3 0 2.8 2.2 4.5 5.8 4.5 5.6 0 9.9-3.9 9.9-9.2Z'],
  [407, 'M35.3 25.6 28.1 30c-2-3.3-4.6-4.8-8.1-4.8-5.8 0-9.4 4.4-9.4 11.4S14.2 48 20 48c3.7 0 6.6-1.7 8.5-5l7.1 4.1c-3.1 6-8.6 9-15.8 9C8.6 56.1 1 48.3 1 36.6c0-11.6 7.7-19.5 18.8-19.5 7.2 0 12.3 2.8 15.5 8.5Z'],
  [445, 'M37.4 39.6H10.7c.9 5.6 4.6 8.8 10.1 8.8 4.3 0 7.7-1.6 10.5-4.4l5.1 5.5c-3.9 4.3-9.3 6.6-16 6.6C8.7 56.1 1.3 48.2 1.3 36.8c0-11.8 7.6-19.7 18.6-19.7 10.7 0 17.7 7.4 17.7 18.6 0 1.1 0 2.6-.2 3.9ZM10.8 33h17.6c-.7-5.4-3.7-8.4-8.6-8.4-4.8 0-8.1 3.1-9 8.4Z'],
];

/** The "C" mark on its own (square). */
export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg className={`logo-mark ${className ?? ''}`} width={size} height={size} viewBox="0 0 82 82" aria-hidden="true" focusable="false">
      <path d={MARK_BODY} fill="var(--logo-ink)" />
      <path d={MARK_BAR} fill="var(--logo-accent)" />
    </svg>
  );
}

/** The full Crawlspace wordmark. `height` sets the size; the width follows. */
export function Wordmark({ height = 28, className, label = 'Crawlspace' }: { height?: number; className?: string; label?: string }) {
  return (
    <svg className={`wordmark ${className ?? ''}`} height={height} width={(height * 490) / 84} viewBox="0 0 490 84" role="img" aria-label={label}>
      <path d={MARK_BODY} fill="var(--logo-ink)" />
      <path d={MARK_BAR} fill="var(--logo-accent)" />
      <g fill="var(--logo-ink)" fillRule="evenodd">
        {LETTERS.map(([x, d]) => (
          <path key={x} transform={`translate(${x} 10)`} d={d} />
        ))}
      </g>
    </svg>
  );
}
