import type { Metadata } from 'next';
import LangToggle from '@/components/LangToggle';
import AngelCountdown from '@/components/angels/AngelCountdown';
import PickForm from '@/components/angels/PickForm';
import { getAngelCount, getPickSettings, getPickable } from '@/lib/angels/store';
import { dict, toLang } from '@/lib/i18n';

export const metadata: Metadata = { title: 'Pick an angel' };
export const dynamic = 'force-dynamic';

/** Public page where neighbors pick Angel Tree tags online. Shows tag photos only, never family details. */
export default async function PickPage({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const lang = toLang((await searchParams).lang);
  const t = dict(lang).pick;

  let body;
  let countdown = null;
  try {
    const settings = await getPickSettings();
    const angels = settings.open ? await getPickable() : [];
    const count = settings.countdown ? await getAngelCount() : null;
    if (count && count.total > 0) countdown = <AngelCountdown total={count.total} left={count.left} lang={lang} />;
    body = !settings.open ? (
      <div className="panel">
        <p>{t.closed}</p>
      </div>
    ) : angels.length === 0 ? (
      <div className="panel">
        <p>{t.none}</p>
      </div>
    ) : (
      <PickForm lang={lang} angels={angels} />
    );
  } catch (e) {
    console.error('pick page failed', e);
    body = (
      <div className="panel">
        <p>{t.closed}</p>
      </div>
    );
  }

  return (
    <main className="wide-form" lang={lang}>
      <LangToggle path="/angel-tree/pick" lang={lang} />
      <p className="eyebrow">{t.eyebrow}</p>
      <h1 className="h-page">{t.title}</h1>
      <p className="lede small">{t.lede}</p>
      {countdown}
      {body}
    </main>
  );
}
