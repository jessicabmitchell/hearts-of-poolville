'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useState } from 'react';
import { submitPick } from '@/app/angel-tree/pick/actions';
import type { PublicAngel } from '@/lib/angels/store';
import { dict, type Lang } from '@/lib/i18n';
import type { FormState } from '@/lib/types';

const initial: FormState = { status: 'idle' };
const AGES = [
  { id: '0-4', min: 0, max: 4 },
  { id: '5-9', min: 5, max: 9 },
  { id: '10-13', min: 10, max: 13 },
  { id: '14+', min: 14, max: 99 },
];
const list = (v: unknown) => (Array.isArray(v) ? (v as string[]) : []);

export default function PickForm({ lang, angels }: { lang: Lang; angels: PublicAngel[] }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(submitPick, initial);
  const d = dict(lang);
  const t = d.pick;
  const v = state.values ?? {};
  const str = (k: string) => (typeof v[k] === 'string' ? (v[k] as string) : '');

  const [chosen, setChosen] = useState<number[]>([]);
  const [gender, setGender] = useState<'' | 'male' | 'female'>('');
  const [age, setAge] = useState('');

  // Someone else got an angel first: drop it from this list and load the latest angels.
  useEffect(() => {
    const gone = list(state.values?.gone).map(Number);
    if (gone.length) {
      setChosen((c) => c.filter((n) => !gone.includes(n)));
      router.refresh();
    }
  }, [state, router]);

  if (state.status === 'ok') {
    const codes = list(v.codes);
    const photos = list(v.photos);
    return (
      <div className="panel donate-thanks">
        <h2 className="h-sm">{t.thanksTitle}</h2>
        <p>
          {t.yourAngels}: <strong className="donate-code">{codes.join(', ')}</strong>
        </p>
        <p className="fine">{t.saveThis}</p>
        <ul className="pick-grid picked-list">
          {codes.map((code, i) => (
            <li key={code} className="pick-card">
              {photos[i] && (
                <a href={photos[i]} target="_blank" rel="noopener noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photos[i]} alt={`${t.tagPhoto} ${code}`} />
                </a>
              )}
              <p>
                <strong>{code}</strong>
              </p>
            </li>
          ))}
        </ul>
        <h3>{t.dropOff}</h3>
        <p className="prewrap">{str('dropoff') || t.dropOffLater}</p>
        <Link className="btn ghost" href={lang === 'es' ? '/?lang=es' : '/'}>
          {d.common.backHome}
        </Link>
      </div>
    );
  }

  const range = AGES.find((a) => a.id === age);
  const shown = angels.filter(
    (a) => (!gender || a.gender === gender) && (!range || (a.age !== null && a.age >= range.min && a.age <= range.max)),
  );
  const toggle = (n: number) => setChosen((c) => (c.includes(n) ? c.filter((x) => x !== n) : [...c, n]));
  const chosenCodes = angels.filter((a) => chosen.includes(a.number)).map((a) => a.code);
  const filter = <T extends string>(value: T, current: T, set: (v: T) => void, label: string) => (
    <button key={value} type="button" className="chip" aria-pressed={current === value} onClick={() => set(value)}>
      {label}
    </button>
  );

  return (
    <form action={action} className="form">
      <input type="hidden" name="lang" value={lang} />
      <div className="hp" aria-hidden="true">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      {chosen.map((n) => (
        <input key={n} type="hidden" name="angel" value={n} />
      ))}

      <div className="pick-filters" role="group" aria-label={t.filtersLabel}>
        <span className="chips">
          {filter('', gender, setGender, t.all)}
          {filter('female', gender, setGender, t.girls)}
          {filter('male', gender, setGender, t.boys)}
        </span>
        <span className="chips">
          {filter('', age, setAge, t.anyAge)}
          {AGES.map((a) => filter(a.id, age, setAge, `${t.ages} ${a.id.replace('-', '–')}`))}
        </span>
      </div>

      {shown.length === 0 ? (
        <p className="empty">{t.noneMatch}</p>
      ) : (
        <ul className="pick-grid">
          {shown.map((a) => {
            const on = chosen.includes(a.number);
            return (
              <li key={a.number} className={on ? 'pick-card on' : 'pick-card'}>
                <a href={a.photo} target="_blank" rel="noopener noreferrer" title={t.bigger}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={a.photo} alt={`${t.tagPhoto} ${a.code}`} loading="lazy" />
                </a>
                <label className="pick-toggle">
                  <input type="checkbox" checked={on} onChange={() => toggle(a.number)} />
                  <span>
                    {on ? t.picked : t.pickThis} <strong>{a.code}</strong>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}

      <div className="pick-bar" aria-live="polite">
        <span>{chosen.length ? `${t.chosen}: ${chosenCodes.join(', ')}` : t.chosenNone}</span>
        {chosen.length > 0 && (
          <a className="btn primary small" href="#pick-contact">
            {t.continue} ↓
          </a>
        )}
      </div>

      <h2 className="h-sm" id="pick-contact">
        {t.contactHeading}
      </h2>
      <div className="field">
        <label htmlFor="name">{t.name}</label>
        <input id="name" name="name" type="text" autoComplete="name" defaultValue={str('name')} required />
      </div>
      <div className="row2">
        <div className="field">
          <label htmlFor="phone">{t.phone}</label>
          <input id="phone" name="phone" type="tel" autoComplete="tel" defaultValue={str('phone')} />
        </div>
        <div className="field">
          <label htmlFor="email">{t.email}</label>
          <input id="email" name="email" type="email" autoComplete="email" defaultValue={str('email')} />
        </div>
      </div>
      <p className="fine">{d.common.oneWay}</p>

      {state.status === 'error' && (
        <p className="error" role="alert">
          {state.message}
        </p>
      )}

      <div>
        <button className="btn primary" type="submit" disabled={pending || chosen.length === 0}>
          {pending ? d.common.sending : `${t.submit}${chosen.length ? ` (${chosen.length})` : ''}`}
        </button>
      </div>
      <p className="fine">{d.common.privacy}</p>
    </form>
  );
}
