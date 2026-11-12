import { useEffect, useRef, useState } from 'react';
import { items } from '@phuot/content';
import { t } from '../i18n';
import type { MessageKey } from '../i18n';
import { useGameStore } from '../state/game-store';
import { PackTotals, icons } from '../prep/Pack';
export function BackpackPanel() {
  const s = useGameStore();
  const [toast, setToast] = useState<MessageKey>();
  const dialog = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const current = useGameStore.getState();
      if (!current || current.preparing || current.menu || current.event) return;
      if (current.backpack && e.code === 'Escape') {
        e.preventDefault();
        if (!e.repeat) current.session.toggleBackpack();
      } else if (current.backpack && e.code === 'Tab') {
        e.preventDefault();
        const controls = Array.from(
          dialog.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [],
        );
        const index = controls.findIndex((control) => control === document.activeElement);
        const next =
          index < 0 ? (e.shiftKey ? controls.length - 1 : 0) : index + (e.shiftKey ? -1 : 1);
        controls[(next + controls.length) % controls.length]?.focus();
      } else if (
        e.code === 'Tab' &&
        !e.defaultPrevented &&
        !document.querySelector('[role="dialog"], dialog[open]') &&
        !(
          e.target instanceof HTMLElement &&
          (e.target.isContentEditable ||
            e.target.closest(
              'input, button, textarea, select, a[href], summary, [tabindex]:not(canvas)',
            ))
        )
      ) {
        e.preventDefault();
        if (!e.repeat) current.session.toggleBackpack();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  useEffect(() => {
    if (s?.backpack) {
      dialog.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
      const opener = button.current;
      return () => opener?.focus();
    }
  }, [s?.backpack]);
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(undefined), 3500);
      return () => clearTimeout(timer);
    }
  }, [toast]);
  if (!s || s.preparing) return null;
  return (
    <>
      <button
        ref={button}
        className="hud-panel poi-button backpack-toggle"
        disabled={Boolean(s.menu || s.event)}
        onClick={() => s.session.toggleBackpack()}
      >
        🎒 {t('prep.bag')}
      </button>
      {s.backpack && (
        <div className="poi-backdrop">
          <div
            ref={dialog}
            tabIndex={-1}
            className="hud-panel poi-menu"
            role="dialog"
            aria-modal="true"
            aria-labelledby="bag-title"
          >
            <div className="poi-heading">
              <h2 id="bag-title">🎒 {t('prep.bag')}</h2>
              <button className="poi-button" onClick={() => s.session.toggleBackpack()}>
                {t('poi.close')}
              </button>
            </div>
            <PackTotals inventory={s.inventory} />
            {!Object.keys(s.inventory).length && <p>{t('prep.empty')}</p>}
            {items
              .filter((item) => s.inventory[item.id])
              .map((item) => (
                <article className="prep-item" key={item.id} data-testid={`bag-${item.id}`}>
                  <strong>
                    {icons[item.id]} {t(`prep.${item.id}`)} ×{' '}
                    <output>{s.inventory[item.id]}</output>
                  </strong>
                  {item.consumable ? (
                    <button
                      className="poi-button"
                      onClick={() => {
                        const result = s.session.consume(item.id);
                        setToast(
                          result === 'success' || result === 'tankFull' || result === 'notFaulted'
                            ? `poi.${result}`
                            : result === 'notUsable'
                              ? 'prep.notUsable'
                              : 'prep.notInBag',
                        );
                      }}
                    >
                      {t('prep.use')}
                    </button>
                  ) : (
                    <small>{t('prep.passive')}</small>
                  )}
                </article>
              ))}
            {toast && <p role="status">{t(toast)}</p>}
          </div>
        </div>
      )}
    </>
  );
}
