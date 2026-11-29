import { useState } from 'react';

/**
 * Save handling for a form: when anything is invalid, every error is shown and
 * the first invalid field gets focus, instead of a silent disabled button.
 */
export function useSubmit(): { showErrors: boolean; submit: (errors: string[], root: HTMLElement | null, save: () => void) => void } {
  const [showErrors, setShowErrors] = useState(false);
  return {
    showErrors,
    submit(errors, root, save) {
      if (errors.some(Boolean)) {
        setShowErrors(true);
        requestAnimationFrame(() => root?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
        return;
      }
      save();
    },
  };
}
