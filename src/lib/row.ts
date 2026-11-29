import type { MouseEvent } from 'react';

/**
 * Makes a whole table row open its record. Clicks on links, buttons and
 * form controls inside the row keep their own behaviour; keyboard users use
 * the explicit "Open" control in the last cell.
 */
export function rowOpen(open: () => void) {
  return {
    className: 'row-click',
    onClick: (e: MouseEvent<HTMLElement>) => {
      if ((e.target as HTMLElement).closest('a, button, input, select, textarea, label')) return;
      if (window.getSelection()?.toString()) return;
      open();
    },
  };
}
