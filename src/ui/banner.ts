export interface Banner {
  show(text: string, action?: { label: string; run: () => void }): void;
  hide(): void;
}

/** One small notice bar at the bottom of the screen (offline, update ready, etc.). */
export function createBanner(doc: Document): Banner {
  const el = doc.createElement('div');
  el.className = 'banner';
  el.setAttribute('data-banner', '');
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.hidden = true;
  doc.body.append(el);

  return {
    show(text, action) {
      el.replaceChildren();
      const span = doc.createElement('span');
      span.textContent = text;
      el.append(span);
      if (action) {
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.className = 'small';
        btn.textContent = action.label;
        btn.addEventListener('click', action.run);
        el.append(btn);
      }
      el.hidden = false;
    },
    hide() {
      el.hidden = true;
    },
  };
}
