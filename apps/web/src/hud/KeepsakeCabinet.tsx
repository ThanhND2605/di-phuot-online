import { useEffect, useRef } from 'react';
import {
  HERD_KEEPSAKE_ID,
  keepsakes,
  KHEN_KEEPSAKE_ID,
  miniGameKeepsakes,
  THROW_CON_KEEPSAKE_ID,
  WEAVE_KEEPSAKE_ID,
} from '@phuot/content';
import { t, type MessageKey } from '../i18n';
import { useLocale } from '../i18n/locale-store';
import { useKeepsakeStore } from '../state/keepsake-store';
import { useCharacterStore } from '../state/character-store';
import { CharacterPreview } from '../prep/CharacterPreview';
import { cabinetGroups } from './keepsake-cabinet';
import './keepsake-cabinet.css';

// Each mini game reward carries its own name and source text; new items need an entry here.
const miniGameLabels: Record<string, { name: MessageKey; source: MessageKey }> = {
  [WEAVE_KEEPSAKE_ID]: { name: 'minigame.weave.scarf', source: 'minigame.weave.source' },
  [THROW_CON_KEEPSAKE_ID]: {
    name: 'minigame.throwCon.keepsake',
    source: 'minigame.throwCon.source',
  },
  [KHEN_KEEPSAKE_ID]: { name: 'minigame.khen.keepsake', source: 'minigame.khen.source' },
  [HERD_KEEPSAKE_ID]: { name: 'minigame.herd.keepsake', source: 'minigame.herd.source' },
};

function Illustration({ id }: { id: string }) {
  return (
    <svg viewBox="0 0 120 90" aria-hidden="true" focusable="false">
      <ellipse cx="60" cy="78" rx="40" ry="5" fill="#d9ccb8" />
      <g stroke="#795d50" strokeWidth="2.5" strokeLinejoin="round">
        {id === 'sticker-km-0' ? (
          <>
            <path d="M38 73V27Q38 10 60 10T82 27V73Z" fill="#fff5df" />
            <path d="M38 29V27Q38 10 60 10T82 27V29Z" fill="#ed796c" />
            <path d="M50 51h20" stroke="#667c83" strokeWidth="5" />
          </>
        ) : id === 'sticker-cot-co' ? (
          <>
            <rect x="29" y="9" width="62" height="66" rx="5" fill="#d96d65" />
            <path d="M53 64V20h24v16H53M42 65h36" fill="#ffe3a0" stroke="#ffe3a0" strokeWidth="5" />
          </>
        ) : id.startsWith('khung') ? (
          <>
            <rect
              x="20"
              y="10"
              width="80"
              height="65"
              rx="3"
              fill={id === 'khung-anh-cu' ? '#eee0b9' : '#ffd6b8'}
            />
            <rect x="29" y="19" width="62" height="39" fill="#e6b8a4" />
            <circle cx="70" cy="31" r="9" fill="#ffe8b3" />
            <path d="m30 57 20-20 16 14 12-8 13 14" fill="#b0bfb0" />
          </>
        ) : id === 'non-la' ? (
          <>
            <path d="M15 59 60 15 105 59Q60 83 15 59Z" fill="#ead3a0" />
            <path d="m60 15-25 50m25-50 25 50M35 67q25 30 50 0" fill="none" />
          </>
        ) : id === 'khan-tho-cam' || id === WEAVE_KEEPSAKE_ID ? (
          <>
            <path
              d="m30 15 30 8 30-8-8 53-22-8-22 8Z"
              fill={id === WEAVE_KEEPSAKE_ID ? '#34477f' : '#bc9bcc'}
            />
            <path
              d="m34 34 13 8 13-8 13 8 13-8M38 53l9 5 13-8 13 8 9-5"
              fill="none"
              stroke={id === WEAVE_KEEPSAKE_ID ? '#dce9ff' : '#ffe3a0'}
            />
          </>
        ) : id === 'vong-tay-chi-mau' ? (
          <>
            <ellipse cx="60" cy="45" rx="30" ry="23" fill="none" stroke="#e48d9b" strokeWidth="9" />
            <ellipse cx="60" cy="45" rx="25" ry="18" fill="none" stroke="#ffe3a0" />
            <ellipse cx="60" cy="45" rx="34" ry="27" fill="none" stroke="#87c9bf" />
          </>
        ) : id === 'hoa-cai-mu' ? (
          <>
            {[0, 72, 144, 216, 288].map((angle) => (
              <ellipse
                key={angle}
                cx="60"
                cy="28"
                rx="10"
                ry="17"
                transform={`rotate(${angle} 60 44)`}
                fill="#ffe6ad"
              />
            ))}
            <circle cx="60" cy="44" r="9" fill="#e69b79" />
          </>
        ) : id === KHEN_KEEPSAKE_ID ? (
          <>
            <circle cx="60" cy="12" r="7" fill="none" stroke="#d8c58f" />
            <path d="M50 66V26M58 66V20M66 66V24M74 66V30" stroke="#d9b679" strokeWidth="6" />
            <path d="M48 40h28" stroke="#c97f6b" strokeWidth="4" />
            <path d="M44 62 22 74" strokeWidth="5" strokeLinecap="round" />
            <rect x="40" y="52" width="42" height="20" rx="10" fill="#a8703c" />
          </>
        ) : id === HERD_KEEPSAKE_ID ? (
          <>
            <circle cx="60" cy="13" r="7" fill="none" stroke="#a75a24" />
            <path d="M60 20v8" stroke="#a75a24" strokeWidth="4" />
            <path d="M46 44q0-17 14-17t14 17l6 22H40Z" fill="#e3a857" />
            <path d="M38 66h44" stroke="#b97b2f" strokeWidth="5" strokeLinecap="round" />
            <circle cx="60" cy="73" r="5" fill="#6b4522" />
          </>
        ) : id === THROW_CON_KEEPSAKE_ID ? (
          <>
            <circle cx="60" cy="18" r="10" fill="none" stroke="#d8c58f" />
            <path d="M60 28v9" stroke="#d8c58f" />
            <path d="m60 35 22 20-22 20-22-20Z" fill="#c97f6b" />
            <path d="M50 73v11" stroke="#7fa89b" />
            <path d="M60 73v11" stroke="#d8c58f" />
            <path d="M70 73v11" stroke="#9c86a6" />
          </>
        ) : (
          <>
            <circle cx="60" cy="18" r="10" fill="none" />
            <path d="M60 28v9" />
            <path d="m60 35 22 20-22 20-22-20Z" fill="#e48d9b" />
            <path d="M50 73v11" stroke="#87c9bf" />
            <path d="M60 73v11" stroke="#ffe3a0" />
            <path d="M70 73v11" stroke="#be9bca" />
          </>
        )}
      </g>
    </svg>
  );
}

export function KeepsakeCabinet({ preview = false }: { preview?: boolean }) {
  useLocale();
  const { owned, worn, wear, takeOff, refresh } = useKeepsakeStore();
  const look = useCharacterStore((state) => state.look);
  useEffect(() => refresh(), [refresh]);
  const groups = cabinetGroups(owned, worn);
  const count = groups.flatMap((group) => group.items).filter((item) => item.owned).length;
  const miniGameItems = miniGameKeepsakes.filter((item) => owned.includes(item.id));
  return (
    <section
      className="keepsake-cabinet"
      data-testid="keepsake-cabinet"
      aria-label={t('cabinet.title')}
    >
      <p className="cabinet-count" aria-live="polite">
        {t('cabinet.count')
          .replace('{count}', String(count))
          .replace('{total}', String(keepsakes.length))}
      </p>
      {!count && !miniGameItems.length && <p className="cabinet-empty">{t('cabinet.empty')}</p>}
      <div className={preview ? 'cabinet-layout' : ''}>
        {preview && (
          <aside className="cabinet-preview" aria-label={t('character.preview')}>
            <CharacterPreview look={look} keepsakes={worn} />
            <p>{t('cabinet.preview')}</p>
          </aside>
        )}
        <div className="cabinet-shelves">
          {groups.map((group) => (
            <section key={group.kind}>
              <h3>{t(`cabinet.${group.kind}`)}</h3>
              <div className="cabinet-grid">
                {group.items.map((item) => (
                  <article
                    key={item.id}
                    className={`cabinet-item${item.owned ? '' : ' cabinet-locked'}`}
                    data-testid={`cabinet-${item.id}`}
                  >
                    <div className="cabinet-art">
                      <Illustration id={item.id} />
                    </div>
                    <div>
                      <h4>{t(`keepsake.${item.id}` as MessageKey)}</h4>
                      <p>
                        {item.owned
                          ? t(`cabinet.story.${item.id}` as MessageKey)
                          : t('cabinet.unlock').replace(
                              '{quest}',
                              t(`quest.${item.questId}.title` as MessageKey),
                            )}
                      </p>
                      {item.owned &&
                        (item.kind === 'photo-frame' ? (
                          <small>{t('cabinet.photo')}</small>
                        ) : (
                          <button
                            className="poi-button"
                            aria-label={`${t(item.kind === 'bike-sticker' ? (item.worn ? 'cabinet.unstick' : 'cabinet.stick') : item.worn ? 'cabinet.takeOff' : 'cabinet.wear')} ${t(`keepsake.${item.id}` as MessageKey)}`}
                            onClick={() => (item.worn ? takeOff(item.id) : wear(item.id))}
                          >
                            {t(
                              item.kind === 'bike-sticker'
                                ? item.worn
                                  ? 'cabinet.unstick'
                                  : 'cabinet.stick'
                                : item.worn
                                  ? 'cabinet.takeOff'
                                  : 'cabinet.wear',
                            )}
                          </button>
                        ))}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
          {miniGameItems.length > 0 && (
            <section data-testid="cabinet-mini-games">
              <h3>{t('cabinet.miniGames')}</h3>
              <div className="cabinet-grid">
                {miniGameItems.flatMap((item) => {
                  const label = miniGameLabels[item.id];
                  if (!label) return [];
                  const isWorn = worn.includes(item.id);
                  const name = t(label.name);
                  const action = t(isWorn ? 'cabinet.takeOff' : 'cabinet.wear');
                  return (
                    <article
                      key={item.id}
                      className="cabinet-item"
                      data-testid={`cabinet-${item.id}`}
                    >
                      <div className="cabinet-art">
                        <Illustration id={item.id} />
                      </div>
                      <div>
                        <h4>{name}</h4>
                        <p>{t(label.source)}</p>
                        <button
                          className="poi-button"
                          aria-label={`${action} ${name}`}
                          onClick={() => (isWorn ? takeOff(item.id) : wear(item.id))}
                        >
                          {action}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    </section>
  );
}

export function KeepsakeCabinetDialog({ close }: { close(): void }) {
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    dialog.current?.focus();
  }, []);
  return (
    <div className="cabinet-backdrop">
      <div
        ref={dialog}
        tabIndex={-1}
        className="hud-panel cabinet-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cabinet-title"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            close();
          }
          if (event.key === 'Tab') {
            event.preventDefault();
            const buttons = Array.from(
              dialog.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [],
            );
            const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
            buttons[
              index < 0
                ? event.shiftKey
                  ? buttons.length - 1
                  : 0
                : (index + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length
            ]?.focus();
          }
        }}
      >
        <header className="poi-heading">
          <h2 id="cabinet-title">{t('cabinet.title')}</h2>
          <button className="poi-button" onClick={close}>
            {t('questUi.close')}
          </button>
        </header>
        <KeepsakeCabinet preview />
      </div>
    </div>
  );
}
