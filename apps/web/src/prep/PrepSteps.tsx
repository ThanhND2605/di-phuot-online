import type { Ref } from 'react';
import { t, type MessageKey } from '../i18n';
import { Icon } from '../ui/icons';

/** Bốn cột cây số dọc đường: cột đã qua có dấu tích, cột đang đứng nằm trên thẻ kem. */
export function PrepSteps({
  ref,
  titles,
  step,
  locked,
  onStep,
}: {
  ref: Ref<HTMLElement>;
  titles: readonly MessageKey[];
  step: number;
  locked: boolean;
  onStep: (step: number) => void;
}) {
  return (
    <nav className="prep-steps" aria-label={t('prep.steps')} ref={ref}>
      {titles.map((key, index) => (
        <button
          key={key}
          type="button"
          aria-label={`${index + 1} · ${t(key)}`}
          aria-current={step === index ? 'step' : undefined}
          disabled={index > step || locked}
          onClick={() => onStep(index)}
        >
          <span className="prep-stone">
            {index < step ? <Icon name="check" size={16} /> : index + 1}
          </span>
          <span>{t(key)}</span>
        </button>
      ))}
    </nav>
  );
}
