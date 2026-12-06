import { dict, type Lang } from '@/lib/i18n';

/** "27 angels still need someone to shop for them", with a bar that fills as angels are picked. */
export default function AngelCountdown({ total, left, lang = 'en' }: { total: number; left: number; lang?: Lang }) {
  const t = dict(lang).pick;
  const taken = total - left;
  const fill = (n: string) => n.replace('{taken}', String(taken)).replace('{total}', String(total));
  return (
    <div className="countdown" lang={lang}>
      {left > 0 ? (
        <p className="countdown-big">
          <strong>{left}</strong> {left === 1 ? t.countOneLeft : t.countLeft}
        </p>
      ) : (
        <p className="countdown-big">{fill(t.countDone)}</p>
      )}
      <div
        className="countdown-bar"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={taken}
        aria-label={fill(t.countTaken)}
      >
        <span style={{ width: `${total ? (taken / total) * 100 : 0}%` }} />
      </div>
      {left > 0 && <p className="fine">{fill(t.countTaken)}</p>}
    </div>
  );
}
