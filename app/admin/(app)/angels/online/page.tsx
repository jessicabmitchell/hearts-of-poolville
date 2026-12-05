import Link from 'next/link';
import AutoRefresh from '@/components/AutoRefresh';
import OnlinePicking from '@/components/admin/angels/OnlinePicking';
import { requireAdmin } from '@/lib/auth';
import { getAngelBoard, getPickSettings, photoLinks } from '@/lib/angels/store';

export default async function OnlineAngelsPage() {
  await requireAdmin();
  let board, settings, links;
  try {
    [board, settings] = await Promise.all([getAngelBoard(), getPickSettings()]);
    links = await photoLinks(board.angels.flatMap((a) => (a.photoPath ? [a.photoPath] : [])), 60 * 60);
  } catch (e) {
    console.error('online angels load failed', e);
    return (
      <p className="error">
        Could not load online picking. If this is the first time, run the latest supabase/schema.sql in Supabase.
      </p>
    );
  }
  const withPhoto = board.angels.filter((a) => a.photoPath);
  const available = withPhoto.filter((a) => a.online && !a.tag).length;
  const picked = board.angels.filter((a) => a.takenOnline).length;

  return (
    <>
      <p>
        <Link className="textlink" href="/admin/angels">
          ← Angels &amp; tags
        </Link>
      </p>
      <div className="admin-title">
        <div>
          <h1>Online picking</h1>
          <p className="fine">
            Pull a tag off the tree, then add a photo of it here. That angel shows up on{' '}
            <a className="textlink" href="/angel-tree/pick" target="_blank" rel="noopener noreferrer">
              /angel-tree/pick ↗
            </a>{' '}
            for neighbors to pick. (Spanish: <a href="/angel-tree/pick?lang=es">/angel-tree/pick?lang=es</a>)
          </p>
        </div>
        <AutoRefresh />
      </div>

      <div className="stats">
        <div className="stat-box">
          <p className="stat-number">{available}</p>
          <p className="stat-label">Waiting to be picked</p>
        </div>
        <div className="stat-box">
          <p className="stat-number">{picked}</p>
          <p className="stat-label">Picked online</p>
        </div>
      </div>

      <OnlinePicking
        settings={settings}
        angels={board.angels.map((a) => ({
          number: a.number,
          code: a.code,
          child: a.child,
          age: a.age,
          gender: a.gender,
          family: a.family,
          responseId: a.responseId,
          online: a.online,
          photo: a.photoPath ? (links[a.photoPath] ?? null) : null,
          takenBy: a.tag ? a.tag.name || 'Someone' : null,
          takenOnline: a.takenOnline,
          takenContact: a.tag ? [a.tag.phone, a.tag.email].filter(Boolean).join(' · ') : '',
          giftIn: Boolean(a.giftReceivedAt),
        }))}
      />
    </>
  );
}
