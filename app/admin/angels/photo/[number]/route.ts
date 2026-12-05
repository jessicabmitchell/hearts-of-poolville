import { requireAdmin } from '@/lib/auth';
import { downloadPhoto } from '@/lib/angels/store';

export const dynamic = 'force-dynamic';

/** A tag photo, served from this site so the photo editor can rotate and crop it. Admins only. */
export async function GET(_request: Request, { params }: { params: Promise<{ number: string }> }) {
  await requireAdmin();
  const number = Number((await params).number);
  if (!Number.isInteger(number) || number < 1) return new Response('Unknown angel', { status: 404 });
  try {
    const photo = await downloadPhoto(number);
    if (!photo) return new Response('No photo', { status: 404 });
    return new Response(photo, {
      headers: { 'Content-Type': photo.type || 'image/jpeg', 'Cache-Control': 'private, no-store' },
    });
  } catch (e) {
    console.error('photo download failed', e);
    return new Response('Could not load the photo', { status: 500 });
  }
}
