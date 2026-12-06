'use server';

import { revalidatePath } from 'next/cache';
import { dict, toLang } from '@/lib/i18n';
import { openState, readAnswers, tx, type RawValues } from '@/lib/forms/logic';
import { TAG_FORM, TAG_QUESTION } from '@/lib/angels/logic';
import { linkTags } from '@/lib/angels/store';
import { addResponse, getFilled, getForm } from '@/lib/forms/store';
import type { FormState } from '@/lib/types';

/** Everything that was sent, so the form can be filled back in if there is a problem. */
function rawValues(formData: FormData): RawValues {
  const out: RawValues = {};
  for (const [k, v] of formData) {
    if (typeof v !== 'string' || k === 'website' || k.startsWith('$')) continue;
    const had = out[k];
    const value = v.slice(0, 2000);
    out[k] = had === undefined ? value : Array.isArray(had) ? [...had, value] : [had, value];
  }
  return out;
}

export async function submitForm(_prev: FormState, formData: FormData): Promise<FormState> {
  // Hidden "website" field: real people leave it empty, form-filling bots do not.
  const website = formData.get('website');
  if (typeof website === 'string' && website.trim()) return { status: 'ok' };

  const lang = toLang(formData.get('lang'));
  const err = dict(lang).errors;
  const slug = String(formData.get('form') ?? '').slice(0, 60);
  const values = rawValues(formData);

  const form = await getForm(slug);
  if (!form) return { status: 'error', message: err.closed, values };
  // A family that sends several children at once is let through even if it goes past the limit;
  // the form closes for everyone after that.
  const filled = form.config.capacity ? await getFilled(slug, form.config).catch(() => 0) : 0;
  const state = openState(form.config, undefined, filled);
  if (state === 'full') return { status: 'error', message: tx(form.config.fullMessage, lang) || err.full, values };
  if (state !== 'open') return { status: 'error', message: err.closed, values };

  const { answers, error } = readAnswers(
    form.config,
    (name) => formData.getAll(name).filter((v): v is string => typeof v === 'string'),
    lang,
    { answer: err.answer, contact: err.contact, email: err.email, number: err.number, other: err.other },
  );
  if (error) return { status: 'error', message: error, values };

  let id;
  try {
    id = await addResponse({ form_slug: slug, language: lang, status: form.config.statuses[0], answers });
  } catch (e) {
    console.error('submitForm failed', slug, e);
    return { status: 'error', message: err.saveFailed, values };
  }
  // Match the tag to its angel right away when the tag number is clear. Anything unclear is left
  // for a volunteer on the Angels page, and a problem here never stops the form from saving.
  if (slug === TAG_FORM && typeof answers[TAG_QUESTION] === 'string') {
    await linkTags(id, answers[TAG_QUESTION] as string, 'tag form').catch((e) => console.error('auto tag match failed', e));
    revalidatePath('/');
  }
  return { status: 'ok' };
}
