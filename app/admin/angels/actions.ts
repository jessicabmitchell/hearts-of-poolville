'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { TAG_FORM } from '@/lib/angels/logic';
import { getPickSettings, linkTags, savePickSettings, setGiftReceived, setOnline, setPhoto, unlinkAngel } from '@/lib/angels/store';
import { getResponse } from '@/lib/forms/store';
import { createAdminClient } from '@/lib/supabase/admin';

export type AngelResult = { ok: true; message: string } | { ok: false; message: string };

const TRY_AGAIN = 'Could not save. Check your connection and try again.';

const refresh = () => {
  revalidatePath('/admin/angels', 'layout');
  revalidatePath('/angel-tree/pick');
  // The home page shows how many angels are left.
  revalidatePath('/');
};

/** Match a tag form to the angel IDs a volunteer typed, like "A12, A15". */
export async function matchTags(tagResponseId: string, ids: string): Promise<AngelResult> {
  const user = await requireAdmin();
  const tag = await getResponse(tagResponseId).catch(() => null);
  if (!tag || tag.form_slug !== TAG_FORM) return { ok: false, message: 'That tag form was not found. Reload the page.' };
  try {
    const r = await linkTags(tag.id, ids.slice(0, 300), user.email ?? 'unknown');
    refresh();
    const parts = [
      r.matched.length ? `Matched ${r.matched.join(', ')}.` : '',
      r.taken.length ? `${r.taken.join(', ')} ${r.taken.length === 1 ? 'is' : 'are'} already matched to someone else. Remove that match first.` : '',
      r.unknown.length ? `There is no ${r.unknown.join(' or ')}.` : '',
    ].filter(Boolean);
    if (!parts.length) return { ok: false, message: 'Type the angel IDs, like A12 or A12, A15.' };
    return { ok: r.matched.length > 0, message: parts.join(' ') };
  } catch (e) {
    console.error('matchTags failed', e);
    return { ok: false, message: TRY_AGAIN };
  }
}

/** Remove an angel's tag match. An angel that is on the website goes back on the list to pick. */
export async function removeMatch(number: number): Promise<AngelResult> {
  await requireAdmin();
  if (!Number.isInteger(number) || number < 1) return { ok: false, message: 'Unknown angel.' };
  try {
    await unlinkAngel(number);
  } catch (e) {
    console.error('removeMatch failed', e);
    return { ok: false, message: TRY_AGAIN };
  }
  refresh();
  return { ok: true, message: 'Match removed.' };
}

/** Mark an angel's gifts received from the adopter, or undo that. */
export async function giftReceived(number: number, received: boolean): Promise<AngelResult> {
  const user = await requireAdmin();
  if (!Number.isInteger(number) || number < 1) return { ok: false, message: 'Unknown angel.' };
  try {
    const ok = await setGiftReceived(number, Boolean(received), user.email ?? 'unknown');
    if (!ok) return { ok: false, message: 'This angel’s tag is not taken, so there is no gift to receive. Reload the page.' };
  } catch (e) {
    console.error('giftReceived failed', e);
    return { ok: false, message: TRY_AGAIN };
  }
  refresh();
  revalidatePath('/admin', 'layout');
  return { ok: true, message: received ? 'Gift received.' : 'Undone.' };
}

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Save a photo of an angel's tag. A new tag puts the angel on the website; with "edit" set, the
 * photo is only replaced (rotated, cropped, or retaken) and the angel stays where they are.
 */
export async function uploadTagPhoto(formData: FormData): Promise<AngelResult> {
  await requireAdmin();
  const number = Number(formData.get('number'));
  const photo = formData.get('photo');
  const edit = formData.get('edit') === '1';
  if (!Number.isInteger(number) || number < 1) return { ok: false, message: 'Choose which angel this tag is for.' };
  if (!(photo instanceof Blob) || photo.size === 0) return { ok: false, message: 'Take or choose a photo of the tag.' };
  if (!PHOTO_TYPES.includes(photo.type)) return { ok: false, message: 'That file is not a photo. Use a JPG or PNG.' };
  if (photo.size > 4 * 1024 * 1024) return { ok: false, message: 'That photo is too big. Try a smaller one.' };
  const { data: angel } = await createAdminClient()
    .from('angels')
    .select('code, tag_response_id')
    .eq('number', number)
    .maybeSingle();
  if (!angel) return { ok: false, message: 'There is no angel with that ID.' };
  if (angel.tag_response_id && !edit)
    return { ok: false, message: `${angel.code}'s tag is already taken, so they cannot go online. Remove that match first.` };
  try {
    await setPhoto(number, photo, photo.type, !edit);
  } catch (e) {
    console.error('uploadTagPhoto failed', e);
    return { ok: false, message: 'Could not save the photo. Check your connection and try again.' };
  }
  refresh();
  return { ok: true, message: edit ? `${angel.code}'s photo is saved.` : `${angel.code} is on the website.` };
}

/** Take an angel off the website, or put them back. */
export async function setAngelOnline(number: number, online: boolean): Promise<AngelResult> {
  await requireAdmin();
  if (!Number.isInteger(number) || number < 1) return { ok: false, message: 'Unknown angel.' };
  try {
    await setOnline(number, online);
  } catch (e) {
    console.error('setAngelOnline failed', e);
    return { ok: false, message: TRY_AGAIN };
  }
  refresh();
  return { ok: true, message: online ? 'Back on the website.' : 'Taken off the website.' };
}

/** Open or close online picking, and the drop-off instructions shown after someone picks. */
export async function savePicking(open: boolean, countdown: boolean, dropoffEn: string, dropoffEs: string): Promise<AngelResult> {
  const user = await requireAdmin();
  try {
    const current = await getPickSettings();
    await savePickSettings(
      { ...current, open: Boolean(open), countdown: Boolean(countdown), dropoff: { en: String(dropoffEn).slice(0, 2000), es: String(dropoffEs).slice(0, 2000) } },
      user.email ?? 'unknown',
    );
  } catch (e) {
    console.error('savePicking failed', e);
    return { ok: false, message: TRY_AGAIN };
  }
  refresh();
  return { ok: true, message: 'Saved.' };
}
