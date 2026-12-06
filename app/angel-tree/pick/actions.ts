'use server';

import { revalidatePath } from 'next/cache';
import { TAG_FORM, angelCode } from '@/lib/angels/logic';
import { getPickSettings, photoLinks } from '@/lib/angels/store';
import { getForm } from '@/lib/forms/store';
import { dict, toLang } from '@/lib/i18n';
import { createAdminClient } from '@/lib/supabase/admin';
import type { FormState } from '@/lib/types';

const clean = (v: FormDataEntryValue | null, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** A neighbor picks angels on the website. Saved as a tag form response, like a tag taken from the tree. */
export async function submitPick(_prev: FormState, formData: FormData): Promise<FormState> {
  // Hidden "website" field: real people leave it empty, form-filling bots do not.
  if (clean(formData.get('website'), 200)) return { status: 'ok' };

  const lang = toLang(formData.get('lang'));
  const d = dict(lang);
  const t = d.pick;
  const numbers = Array.from(
    new Set(formData.getAll('angel').map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0)),
  ).slice(0, 200);
  const name = clean(formData.get('name'), 100);
  const phone = clean(formData.get('phone'), 40);
  const email = clean(formData.get('email'), 120);
  const values: Record<string, string | string[]> = { name, phone, email, angels: numbers.map(String) };
  const fail = (message: string, gone: number[] = []): FormState => ({
    status: 'error',
    message,
    values: { ...values, gone: gone.map(String) },
  });

  let settings;
  try {
    settings = await getPickSettings();
  } catch (e) {
    console.error('submitPick settings failed', e);
    return fail(d.errors.saveFailed);
  }
  if (!settings.open) return fail(t.closed);
  if (numbers.length === 0) return fail(t.errors.none);
  if (!name) return fail(t.errors.name);
  if (!phone && !email) return fail(d.errors.contact);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(`${t.email}: ${d.errors.email}`);

  const codes = numbers.sort((a, b) => a - b).map(angelCode);
  const form = await getForm(TAG_FORM);
  const db = createAdminClient();
  const { data, error } = await db.rpc('pick_angels', {
    p_numbers: numbers,
    p_answers: { name, phone, email, tags: codes.join(', '), notes: '', source: 'online' },
    p_lang: lang,
    p_status: form?.config.statuses[0] ?? 'Tag taken',
  });
  if (error) {
    console.error('submitPick failed', error);
    return fail(d.errors.saveFailed);
  }
  const result = data as { id?: string; error?: string; numbers?: number[] };
  if (result.error === 'taken') {
    const gone = result.numbers ?? [];
    return fail(t.errors.taken.replace('{ids}', gone.map(angelCode).join(', ')), gone);
  }
  if (!result.id) return fail(d.errors.saveFailed);

  revalidatePath('/admin', 'layout');
  revalidatePath('/angel-tree/pick');
  revalidatePath('/');

  // Photos of the picked tags, so they can shop from this page. The links last 30 days.
  let photos: string[] = [];
  try {
    const { data: rows } = await db.from('angels').select('number, photo_path').in('number', numbers).order('number');
    const links = await photoLinks((rows ?? []).map((r) => r.photo_path as string).filter(Boolean), 60 * 60 * 24 * 30);
    photos = (rows ?? []).map((r) => links[r.photo_path as string] ?? '');
  } catch (e) {
    console.error('submitPick photos failed', e);
  }
  const dropoff = (lang === 'es' && settings.dropoff.es) || settings.dropoff.en;
  return { status: 'ok', values: { codes, photos, dropoff } };
}
