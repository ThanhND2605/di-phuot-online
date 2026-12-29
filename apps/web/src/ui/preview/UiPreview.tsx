import { useState, type ReactNode } from 'react';
import { CHARACTER_COLORS, SEASON_IDS } from '@phuot/shared';
import { t } from '../../i18n';
import { setLocale, useLocale } from '../../i18n/locale-store';
import { Stamp } from '../../passport/stamps/Stamp';
import { stampDrawings } from '../../passport/stamps/stamp-drawings';
import { SeasonIcon } from '../../title/season-icons';
import { BrocadeStrip } from '../BrocadeStrip';
import { Button } from '../Button';
import { Card } from '../Card';
import { ChoiceButton, ChoiceInput, Swatch } from '../Choice';
import { TEXT_PAIRS } from '../color-pairs';
import { ICON_NAMES } from '../icon-shapes';
import { Icon } from '../icons';
import { KmStone } from '../KmStone';
import { Meter } from '../Meter';
import { Slider } from '../Slider';
import { TextField } from '../TextField';
import './ui-preview.css';

const colorGroups = [
  [
    'uiPreview.colorsIndigo',
    ['indigo', 'indigo-light', 'indigo-shade', 'indigo-off', 'indigo-off-shade', 'muted-on-indigo'],
  ],
  ['uiPreview.colorsCream', ['cream', 'paper', 'cream-deep', 'cream-shade', 'muted-on-cream']],
  ['uiPreview.colorsSaffron', ['saffron', 'saffron-shade']],
  ['uiPreview.colorsPink', ['pink', 'pink-text', 'pink-shade', 'pink-soft', 'plum']],
  ['uiPreview.colorsTeal', ['teal', 'teal-deep', 'teal-shade']],
  ['uiPreview.colorsRed', ['red', 'red-text']],
  ['uiPreview.colorsInk', ['ink-blue', 'ink-clay', 'ink-moss']],
] as const;

// Nút chàm chìm mất trên nền chàm nên chỉ bày trên cảnh và trên kem, đúng như bản vẽ dùng nó.
const buttonRows = [
  { look: { variant: 'primary' }, label: 'uiPreview.button.primary', on: ['sky'] },
  { look: { variant: 'solid' }, label: 'uiPreview.button.solid', on: ['sky', 'cream'] },
  { look: { variant: 'thick' }, label: 'uiPreview.button.thick', on: ['sky', 'cream'] },
  {
    look: { variant: 'primary', shape: 'compact' },
    label: 'uiPreview.button.compact',
    on: ['indigo', 'cream'],
  },
  { look: { variant: 'outline' }, label: 'uiPreview.button.outline', on: ['indigo', 'cream'] },
  { look: { variant: 'pink' }, label: 'uiPreview.button.pink', on: ['indigo', 'cream'] },
  { look: { variant: 'teal' }, label: 'uiPreview.button.teal', on: ['indigo', 'cream'] },
] as const;
const backdrops = [
  { id: 'sky', title: 'uiPreview.onScene', className: 'ui-preview-scene' },
  { id: 'indigo', title: 'uiPreview.onIndigo', className: 'ui-on-indigo' },
  { id: 'cream', title: 'uiPreview.onCream', className: 'ui-on-cream' },
] as const;
const looks = ['hover', 'pressed', 'focus'] as const;
const surfaces = ['indigo', 'cream'] as const;

const hourText = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Sample({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <div className="ui-preview-sample">
      {children}
      <small>{caption}</small>
    </div>
  );
}

function Colors() {
  // Đọc từ CSS chứ không chép lại mã màu: trang này luôn nói đúng màu đang chạy.
  const [values] = useState(() => getComputedStyle(document.documentElement));
  return (
    <Section title={t('uiPreview.colors')}>
      {colorGroups.map(([group, names]) => (
        <div key={group}>
          <h3>{t(group)}</h3>
          <ul className="ui-preview-colors">
            {names.map((name) => (
              <li key={name}>
                <span style={{ background: `var(--ui-${name})` }} />
                <b>{name}</b>
                <small>{values.getPropertyValue(`--ui-${name}`)}</small>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <h3>{t('uiPreview.pairs')}</h3>
      <ul className="ui-preview-pairs">
        {TEXT_PAIRS.map(([text, background]) => (
          <li
            key={`${text}/${background}`}
            style={{ color: `var(--ui-${text})`, background: `var(--ui-${background})` }}
          >
            {t('uiPreview.pairSample')}
            <small>
              {text} / {background}
            </small>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Lettering() {
  return (
    <Section title={t('uiPreview.type')}>
      <div className="ui-preview-surfaces">
        {surfaces.map((surface) => (
          <div key={surface} className={`ui-preview-panel ui-on-${surface}`}>
            <small>{t('uiPreview.typeDisplay')} · Baloo 2</small>
            <p className="ui-preview-display">{t('uiPreview.typeSample')}</p>
            <small>{t('uiPreview.typeBody')} · Nunito</small>
            <p className="ui-preview-lead">{t('uiPreview.typeSample')}</p>
            <p>{t('uiPreview.typeLong')}</p>
            <small>{t('uiPreview.typeHand')} · Patrick Hand</small>
            <p className="ui-preview-hand">{t('uiPreview.typeSample')}</p>
          </div>
        ))}
      </div>
    </Section>
  );
}

function Buttons() {
  return (
    <Section title={t('uiPreview.buttons')}>
      <div className="ui-preview-stack">
        {backdrops.map(({ id, title, className }) => (
          <div key={id} className={`ui-preview-panel ${className}`}>
            <h3>{t(title)}</h3>
            {buttonRows
              .filter(({ on }) => on.some((backdrop) => backdrop === id))
              .map(({ look, label }) => (
                <div key={label} className="ui-preview-row" data-row={label}>
                  <Sample caption={t('uiPreview.state.normal')}>
                    <Button {...look}>{t(label)}</Button>
                  </Sample>
                  {/* Ảnh tĩnh của từng trạng thái: không cho bàn phím và trình đọc màn hình vào. */}
                  <div className="ui-preview-still" inert>
                    {looks.map((state) => (
                      <Sample key={state} caption={t(`uiPreview.state.${state}`)}>
                        <Button {...look} className={`look-${state}`}>
                          {t(label)}
                        </Button>
                      </Sample>
                    ))}
                    <Sample caption={t('uiPreview.state.disabled')}>
                      <Button {...look} disabled>
                        {t(label)}
                      </Button>
                    </Sample>
                  </div>
                </div>
              ))}
            <h3>{t('uiPreview.buttonsWithIcon')}</h3>
            {id === 'sky' ? (
              <div className="ui-preview-row">
                <Button>
                  <Icon name="flag" size={20} />
                  {t('uiPreview.button.finish')}
                </Button>
                <Button shape="icon" aria-label={t('uiPreview.button.teal')}>
                  <Icon name="camera" size={28} />
                </Button>
                <Button shape="round" aria-label={t('uiPreview.button.wave')}>
                  <Icon name="wave" size={32} />
                </Button>
              </div>
            ) : (
              <>
                <div className="ui-preview-row">
                  <Button variant="outline">
                    <Icon name="replay" size={20} />
                    {t('uiPreview.button.replay')}
                  </Button>
                  <Button variant="outline" shape="icon" aria-label={t('uiPreview.button.close')}>
                    <Icon name="close" size={22} />
                  </Button>
                </div>
                <Tiles />
              </>
            )}
            <h3>{t('uiPreview.buttonsLong')}</h3>
            <div className="ui-preview-narrow">
              <Button variant="primary">{t('uiPreview.button.long')}</Button>
              <Button variant={id === 'sky' ? 'solid' : 'outline'}>
                {t('uiPreview.button.long')}
              </Button>
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

function Tiles() {
  return (
    <div className="ui-preview-tiles">
      <Button variant="pink" shape="tile">
        <Icon name="heart" size={38} />
        {t('uiPreview.button.pink')}
      </Button>
      <Button variant="primary" shape="tile">
        <Icon name="turn-right" size={38} />
        {t('uiPreview.button.guide')}
      </Button>
      <Button variant="teal" shape="tile">
        <Icon name="camera" size={38} />
        {t('uiPreview.button.teal')}
      </Button>
    </div>
  );
}

function Cards() {
  return (
    <Section title={t('uiPreview.cards')}>
      <div className="ui-preview-scene ui-preview-cards">
        <Card>
          <h3>{t('uiPreview.card.indigoTitle')}</h3>
          <p>{t('uiPreview.card.indigoText')}</p>
        </Card>
        <Card tone="cream">
          <h3>{t('uiPreview.card.creamTitle')}</h3>
          <p>{t('uiPreview.card.creamText')}</p>
          <p className="ui-preview-hand">{t('uiPreview.card.handNote')}</p>
        </Card>
      </div>
    </Section>
  );
}

function Fields() {
  const [name, setName] = useState('');
  return (
    <Section title={t('uiPreview.fields')}>
      <div className="ui-preview-surfaces">
        {surfaces.map((surface) => (
          <div key={surface} className={`ui-preview-panel ui-on-${surface}`}>
            <TextField
              label={t('uiPreview.field.name')}
              placeholder={t('uiPreview.field.placeholder')}
              hint={t('uiPreview.field.hint')}
              maxLength={14}
              autoComplete="off"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <TextField
              label={`${t('uiPreview.field.name')} · ${t('uiPreview.state.error')}`}
              autoComplete="off"
              hint={t('uiPreview.field.hint')}
              error={t('uiPreview.field.error')}
            />
            <div inert>
              <TextField
                className="look-focus"
                label={`${t('uiPreview.field.name')} · ${t('uiPreview.state.focus')}`}
                defaultValue="Mỵ"
              />
            </div>
            <TextField
              label={`${t('uiPreview.field.room')} · ${t('uiPreview.state.disabled')}`}
              defaultValue="ABC234"
              disabled
            />
          </div>
        ))}
      </div>
    </Section>
  );
}

const cards = [
  ['relaxed', 'flower'],
  ['phuot', 'tent'],
  ['real', 'mountain'],
] as const;

/** Thẻ để chọn chỉ có trên nền chàm: thẻ đang chọn là giấy kem nên đặt trên kem thì chìm mất. */
function Choices() {
  const [card, setCard] = useState<string>('phuot');
  const [chip, setChip] = useState<string>('female');
  const [color, setColor] = useState<string>(CHARACTER_COLORS[0].id);
  const [chain, setChain] = useState(true);
  return (
    <Section title={t('uiPreview.choices')}>
      <div className="ui-preview-panel ui-on-indigo">
        <div className="ui-preview-choices">
          {cards.map(([id, icon]) => (
            <ChoiceButton key={id} selected={card === id} onClick={() => setCard(id)}>
              <Icon name={icon} size={32} />
              {t(`prep.${id}`)}
            </ChoiceButton>
          ))}
          {/* Hai ô radio chung một nhóm chỉ có một chỗ dừng của phím Tab; ở đây chỉ để nhìn. */}
          <div className="ui-preview-still" inert>
            {(['lua-chin', 'hoa-cai'] as const).map((id) => (
              <ChoiceInput
                key={id}
                type="radio"
                name="ui-preview-season"
                checked={id === 'lua-chin'}
                readOnly
              >
                {t(`season.${id}.name`)}
              </ChoiceInput>
            ))}
          </div>
          <ChoiceInput
            type="checkbox"
            checked={chain}
            onChange={(event) => setChain(event.target.checked)}
          >
            {t('prep.chain')}
          </ChoiceInput>
          <ChoiceInput type="checkbox" disabled>
            {t('uiPreview.state.disabled')}
          </ChoiceInput>
          <ChoiceButton selected disabled>
            {t('uiPreview.state.selected')} · {t('uiPreview.state.disabled')}
          </ChoiceButton>
        </div>
        <div className="ui-preview-row">
          {(['female', 'male'] as const).map((id) => (
            <ChoiceButton key={id} shape="chip" selected={chip === id} onClick={() => setChip(id)}>
              {t(`character.${id}`)}
            </ChoiceButton>
          ))}
          {CHARACTER_COLORS.map(({ id, hex }) => (
            <Swatch
              key={id}
              label={t(`character.color.${id}`)}
              color={hex}
              selected={color === id}
              onClick={() => setColor(id)}
            />
          ))}
        </div>
      </div>
      <h3>{t('uiPreview.meter')}</h3>
      <div className="ui-preview-surfaces">
        {surfaces.map((surface) => (
          <div key={surface} className={`ui-preview-panel ui-on-${surface}`}>
            <p>{t('prep.weight')} · 60%</p>
            <Meter max={100} value={60} aria-label={t('prep.weight')} />
          </div>
        ))}
      </div>
    </Section>
  );
}

function Sliders() {
  const [hour, setHour] = useState(372);
  const [volume, setVolume] = useState(60);
  return (
    <Section title={t('uiPreview.sliders')}>
      <div className="ui-preview-surfaces">
        {surfaces.map((surface) => (
          <div key={surface} className={`ui-preview-panel ui-on-${surface}`}>
            <Slider
              label={t('uiPreview.slider.hour')}
              track="day"
              min={300}
              max={1260}
              step={6}
              value={hour}
              valueText={hourText(hour)}
              onChange={(event) => setHour(Number(event.target.value))}
            />
            <Slider
              label={t('uiPreview.slider.volume')}
              min={0}
              max={100}
              value={volume}
              valueText={`${volume}%`}
              onChange={(event) => setVolume(Number(event.target.value))}
            />
            <div inert>
              <Slider
                className="look-focus"
                label={t('uiPreview.state.focus')}
                min={0}
                max={100}
                value={35}
                readOnly
              />
            </div>
            <Slider
              label={t('uiPreview.state.disabled')}
              min={0}
              max={100}
              value={35}
              disabled
              readOnly
            />
          </div>
        ))}
      </div>
    </Section>
  );
}

function Icons() {
  return (
    <Section title={t('uiPreview.icons')}>
      <p>{t('uiPreview.iconsNote')}</p>
      {surfaces.map((surface) => (
        <ul key={surface} className={`ui-preview-panel ui-preview-icons ui-on-${surface}`}>
          {ICON_NAMES.map((name) => (
            <li key={name}>
              <span>
                <Icon name={name} size={32} label={name} />
                <Icon name={name} size={20} />
              </span>
              <small>{name}</small>
            </li>
          ))}
        </ul>
      ))}
      <h3>{t('uiPreview.seasons')}</h3>
      <div className="ui-preview-surfaces">
        {surfaces.map((surface) => (
          <ul key={surface} className={`ui-preview-panel ui-preview-icons ui-on-${surface}`}>
            {SEASON_IDS.map((id) => (
              <li key={id}>
                <SeasonIcon id={id} />
                <small>{id}</small>
              </li>
            ))}
          </ul>
        ))}
      </div>
    </Section>
  );
}

function SampleCard() {
  const [hour, setHour] = useState(1062);
  return (
    <Section title={t('uiPreview.sample')}>
      <div className="ui-preview-scene ui-preview-cards">
        <Card className="ui-preview-trip">
          <BrocadeStrip />
          <div className="ui-preview-trip-head">
            <KmStone road="QL4C" place={t('uiPreview.place.meoVac')} km={166} width={76} />
            <div>
              <h3>{t('uiPreview.sample.title')}</h3>
              <p>{t('uiPreview.sample.text')}</p>
            </div>
          </div>
          <TextField
            label={t('uiPreview.field.name')}
            placeholder={t('uiPreview.field.placeholder')}
            maxLength={14}
            autoComplete="off"
          />
          <Slider
            label={t('uiPreview.slider.hour')}
            track="day"
            min={300}
            max={1260}
            step={6}
            value={hour}
            valueText={hourText(hour)}
            onChange={(event) => setHour(Number(event.target.value))}
          />
          <Tiles />
          <Button variant="primary">{t('uiPreview.sample.join')}</Button>
          <p className="ui-preview-note">{t('uiPreview.sample.note')}</p>
        </Card>
      </div>
    </Section>
  );
}

// Cỡ to để ngắm, cỡ nhỏ nhất còn phải đọc được, rồi ô trống khi chưa tới nơi.
const stampLooks = [
  { size: 160, earned: true },
  { size: 72, earned: true },
  { size: 110, earned: false },
] as const;

function Stamps() {
  return (
    <Section title={t('uiPreview.stamps')}>
      <p>{t('uiPreview.stampsNote')}</p>
      <div className="ui-preview-panel ui-preview-paper ui-on-cream">
        {stampLooks.map((look) => (
          <div key={look.size} className="ui-preview-stamps">
            {Object.keys(stampDrawings).map((id) => (
              <Stamp key={id} id={id} {...look} />
            ))}
          </div>
        ))}
      </div>
    </Section>
  );
}

/** Trang ?ui=1: bày mọi món của giao diện mới để duyệt trước khi thay vào các màn chơi. */
export function UiPreview() {
  const locale = useLocale();
  return (
    <main className="ui-preview">
      <header className="ui-on-indigo">
        <div>
          <h1>{t('uiPreview.title')}</h1>
          <p>{t('uiPreview.intro')}</p>
          <div className="ui-preview-row" role="group" aria-label={t('locale.label')}>
            {(['vi', 'en'] as const).map((value) => (
              <Button
                key={value}
                variant="outline"
                aria-label={t(`locale.${value}Label`)}
                aria-pressed={locale === value}
                onClick={() => setLocale(value)}
              >
                {t(`locale.${value}`)}
              </Button>
            ))}
          </div>
        </div>
      </header>
      <BrocadeStrip />
      <div className="ui-preview-body">
        <Colors />
        <Lettering />
        <Buttons />
        <Cards />
        <Fields />
        <Choices />
        <Sliders />
        <Section title={t('uiPreview.strip')}>
          <BrocadeStrip />
        </Section>
        <Section title={t('uiPreview.stone')}>
          <div className="ui-preview-scene ui-preview-cards ui-preview-stones">
            <KmStone road="QL4C" place={t('uiPreview.place.meoVac')} km={166} />
            <KmStone road="QL4C" place={t('uiPreview.place.thamMa')} km={109} width={68} />
            <KmStone road="QL4C" place={t('uiPreview.place.haGiang')} km={0} />
          </div>
        </Section>
        <Stamps />
        <Icons />
        <SampleCard />
      </div>
    </main>
  );
}
