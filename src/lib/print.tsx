import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Prints one document on its own. The document is mounted in a separate root
 * outside the app, the app is hidden by print CSS, and the root is removed
 * after the print dialog closes.
 */
export function usePrintDocument(): [ReactNode, (doc: ReactNode, title?: string) => void] {
  const [doc, setDoc] = useState<{ node: ReactNode; title?: string } | null>(null);
  useEffect(() => {
    if (!doc) return;
    const before = document.title;
    if (doc.title) document.title = doc.title;
    document.body.classList.add('printing-doc');
    const done = () => {
      document.body.classList.remove('printing-doc');
      document.title = before;
      setDoc(null);
    };
    window.addEventListener('afterprint', done, { once: true });
    const t = requestAnimationFrame(() => window.print());
    return () => {
      cancelAnimationFrame(t);
      window.removeEventListener('afterprint', done);
      document.body.classList.remove('printing-doc');
      document.title = before;
    };
  }, [doc]);
  const el = doc ? createPortal(<div className="print-root">{doc.node}</div>, document.body) : null;
  return [el, (node, title) => setDoc({ node, title })];
}

