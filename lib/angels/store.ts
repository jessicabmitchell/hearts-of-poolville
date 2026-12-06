import 'server-only';
import { answerText, otherName } from '@/lib/forms/logic';
import { firstRepeat } from '@/lib/forms/results';
import { getForm, getResponses } from '@/lib/forms/store';
import type { Answer, FormConfig, ResponseRow } from '@/lib/forms/types';
import { createAdminClient } from '@/lib/supabase/admin';
import { ANGEL_FORM, ANGEL_PREFIX, TAG_FORM, TAG_QUESTION, angelCode, parseAngelNumbers } from './logic';

type AngelRow = {
  response_id: string;
  idx: number;
  number: number;
  code: string;
  tag_response_id: string | null;
  tagged_at: string | null;
  tagged_by: string | null;
  photo_path: string | null;
  online_at: string | null;
  gift_received_at: string | null;
};

export type TagForm = {
  id: string;
  createdAt: string;
  name: string;
  phone: string;
  email: string;
  text: string;
  /** Picked on the website, not filled out after taking a tag from the tree. */
  online: boolean;
  /** IDs of the angels matched to this tag form. */
  codes: string[];
};

export type Angel = {
  number: number;
  code: string;
  responseId: string;
  child: string;
  age: string;
  gender: string;
  /** The gender answer as saved ('male', 'female', or ''), for the public filters. */
  genderId: string;
  family: string;
  tag: TagForm | null;
  /** How the tag was taken: picked on the website, or from the tree (tag form or a volunteer). */
  takenOnline: boolean;
  photoPath: string | null;
  online: boolean;
  /** When the adopter brought back the gifts, or null. */
  giftReceivedAt: string | null;
};

const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** Give every child on the Angel Tree form an ID if they do not have one yet. */
async function assignCodes(config: FormConfig): Promise<void> {
  const { error } = await createAdminClient().rpc('assign_angel_codes', {
    p_slug: ANGEL_FORM,
    p_section: firstRepeat(config)?.id ?? 'children',
    p_prefix: ANGEL_PREFIX,
  });
  if (error) throw error;
}

async function angelRows(responseIds?: string[]): Promise<AngelRow[]> {
  let query = createAdminClient()
    .from('angels')
    .select('response_id, idx, number, code, tag_response_id, tagged_at, tagged_by, photo_path, online_at, gift_received_at')
    .order('number')
    .limit(10000);
  if (responseIds) query = query.in('response_id', responseIds);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as AngelRow[];
}

/**
 * The angel IDs for some Angel Tree sign-ups, as response id → child's place on the form → ID.
 * Used for the response page and the spreadsheet download.
 */
export async function getAngelCodes(config: FormConfig, responseIds?: string[]): Promise<Record<string, Record<number, string>>> {
  await assignCodes(config);
  const out: Record<string, Record<number, string>> = {};
  for (const a of await angelRows(responseIds)) (out[a.response_id] ??= {})[a.idx] = a.code;
  return out;
}

const tagForm = (r: ResponseRow, codes: string[]): TagForm => {
  const a = r.answers ?? {};
  return {
    id: r.id,
    createdAt: r.created_at,
    name: str(a.name),
    phone: str(a.phone),
    email: str(a.email),
    text: str(a[TAG_QUESTION]),
    online: a.source === 'online',
    codes,
  };
};

/** Every angel with their tag, and every tag form with the angels matched to it. */
export async function getAngelBoard(): Promise<{ angels: Angel[]; tagForms: TagForm[] }> {
  const form = await getForm(ANGEL_FORM);
  if (!form) return { angels: [], tagForms: [] };
  await assignCodes(form.config);
  const [rows, signUps, tags] = await Promise.all([angelRows(), getResponses(ANGEL_FORM), getResponses(TAG_FORM)]);

  const codesByTag = new Map<string, string[]>();
  for (const a of rows) if (a.tag_response_id) codesByTag.set(a.tag_response_id, [...(codesByTag.get(a.tag_response_id) ?? []), a.code]);
  const tagForms = tags.map((r) => tagForm(r, codesByTag.get(r.id) ?? []));
  const tagById = new Map(tagForms.map((t) => [t.id, t]));

  const repeat = firstRepeat(form.config);
  const question = (id: string) => repeat?.questions.find((q) => q.id === id);
  const show = (child: Record<string, Answer>, id: string) => {
    const q = question(id);
    return q ? answerText(q, child[id], child[otherName(id)]) : str(child[id]);
  };
  const byId = new Map(signUps.map((r) => [r.id, r]));

  const angels = rows.flatMap((a): Angel[] => {
    const r = byId.get(a.response_id);
    if (!r) return [];
    const answers = r.answers ?? {};
    const list = repeat && Array.isArray(answers[repeat.id]) ? (answers[repeat.id] as Record<string, Answer>[]) : [];
    const child = list[a.idx] ?? {};
    return [
      {
        number: a.number,
        code: a.code,
        responseId: a.response_id,
        child: show(child, 'child_name'),
        age: show(child, 'age'),
        gender: show(child, 'gender'),
        genderId: str(child.gender),
        family: str(answers.parent_name) || str(answers.name),
        tag: a.tag_response_id ? (tagById.get(a.tag_response_id) ?? null) : null,
        takenOnline: a.tagged_by === 'online',
        photoPath: a.photo_path,
        online: a.online_at !== null,
        giftReceivedAt: a.gift_received_at,
      },
    ];
  });
  return { angels, tagForms };
}

export type LinkResult = { matched: string[]; taken: string[]; unknown: string[] };

/**
 * Match a tag form to the angels whose numbers are in `text`. An angel already matched to a
 * different tag form is left alone and reported as taken.
 */
export async function linkTags(tagResponseId: string, text: string, by: string): Promise<LinkResult> {
  const numbers = parseAngelNumbers(text);
  if (numbers.length === 0) return { matched: [], taken: [], unknown: [] };
  const form = await getForm(ANGEL_FORM);
  if (form) await assignCodes(form.config);
  const db = createAdminClient();
  const { data, error } = await db
    .from('angels')
    .update({ tag_response_id: tagResponseId, tagged_at: new Date().toISOString(), tagged_by: by })
    .in('number', numbers)
    .or(`tag_response_id.is.null,tag_response_id.eq.${tagResponseId}`)
    .select('number');
  if (error) throw error;
  const matched = new Set((data ?? []).map((d) => d.number as number));
  const { data: existing, error: existsError } = await db.from('angels').select('number').in('number', numbers);
  if (existsError) throw existsError;
  const exists = new Set((existing ?? []).map((d) => d.number as number));
  return {
    matched: numbers.filter((n) => matched.has(n)).map(angelCode),
    taken: numbers.filter((n) => exists.has(n) && !matched.has(n)).map(angelCode),
    unknown: numbers.filter((n) => !exists.has(n)).map(angelCode),
  };
}

/** Take an angel's tag match off, so their tag counts as not taken. */
export async function unlinkAngel(number: number): Promise<void> {
  const { error } = await createAdminClient()
    .from('angels')
    .update({ tag_response_id: null, tagged_at: null, tagged_by: null, gift_received_at: null, gift_received_by: null })
    .eq('number', number);
  if (error) throw error;
}

/**
 * Mark an angel's gifts received from the adopter, or undo that. Only an angel whose tag was taken
 * can have gifts. When every angel on an adopter's tag form is in, the tag form's status moves to
 * its second status ("Gift returned"), and back if one is undone.
 */
export async function setGiftReceived(number: number, received: boolean, by: string): Promise<boolean> {
  const db = createAdminClient();
  const { data, error } = await db
    .from('angels')
    .update(received ? { gift_received_at: new Date().toISOString(), gift_received_by: by } : { gift_received_at: null, gift_received_by: null })
    .eq('number', number)
    .not('tag_response_id', 'is', null)
    .select('tag_response_id');
  if (error) throw error;
  const tagId = data?.[0]?.tag_response_id as string | undefined;
  if (!tagId) return false;

  const form = await getForm(TAG_FORM);
  const [first, done] = form?.config.statuses ?? [];
  if (!first || !done) return true;
  const { data: all, error: allError } = await db.from('angels').select('gift_received_at').eq('tag_response_id', tagId);
  if (allError) throw allError;
  const allIn = (all ?? []).length > 0 && (all ?? []).every((a) => a.gift_received_at);
  const { error: statusError } = await db
    .from('responses')
    .update({ status: allIn ? done : first })
    .eq('id', tagId)
    .in('status', allIn ? [first] : [done]);
  if (statusError) console.error('tag form status update failed', statusError);
  return true;
}

// ---------- Online picking ----------

export const PHOTO_BUCKET = 'angel-tags';

export type PickSettings = {
  open: boolean;
  /** Show how many angels are left on the home page and the picking page. */
  countdown: boolean;
  dropoff: { en: string; es: string };
};
const PICK_KEY = 'angel_picking';
export const defaultPick: PickSettings = { open: false, countdown: false, dropoff: { en: '', es: '' } };

export async function getPickSettings(): Promise<PickSettings> {
  const { data, error } = await createAdminClient().from('settings').select('value').eq('key', PICK_KEY).maybeSingle();
  if (error) throw error;
  const v = (data?.value ?? {}) as Partial<PickSettings>;
  return {
    open: v.open === true,
    countdown: v.countdown === true,
    dropoff: { en: str(v.dropoff?.en), es: str(v.dropoff?.es) },
  };
}

export async function savePickSettings(value: PickSettings, by: string): Promise<void> {
  const { error } = await createAdminClient()
    .from('settings')
    .upsert({ key: PICK_KEY, value, updated_at: new Date().toISOString(), updated_by: by }, { onConflict: 'key' });
  if (error) throw error;
}

/** How many angels have an ID, and how many of those no one has taken yet (tree or website). */
export async function getAngelCount(): Promise<{ total: number; left: number }> {
  const db = createAdminClient();
  const [all, open] = await Promise.all([
    db.from('angels').select('number', { count: 'exact', head: true }),
    db.from('angels').select('number', { count: 'exact', head: true }).is('tag_response_id', null),
  ]);
  if (all.error) throw all.error;
  if (open.error) throw open.error;
  return { total: all.count ?? 0, left: open.count ?? 0 };
}

/** Links to tag photos that work for `seconds`, by storage path. */
export async function photoLinks(paths: string[], seconds: number): Promise<Record<string, string>> {
  const unique = Array.from(new Set(paths.filter(Boolean)));
  if (unique.length === 0) return {};
  const { data, error } = await createAdminClient().storage.from(PHOTO_BUCKET).createSignedUrls(unique, seconds);
  if (error) throw error;
  const out: Record<string, string> = {};
  for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
  return out;
}

/** What the public page shows for an angel: the tag photo and enough to filter by. Never family details. */
export type PublicAngel = { number: number; code: string; photo: string; age: number | null; gender: string };

/** Angels on the website whose tag has not been taken, oldest ID first. */
export async function getPickable(): Promise<PublicAngel[]> {
  const { angels } = await getAngelBoard();
  const open = angels.filter((a) => a.online && !a.tag && a.photoPath);
  const links = await photoLinks(open.map((a) => a.photoPath!), 60 * 60 * 2);
  return open
    .filter((a) => links[a.photoPath!])
    .map((a) => {
      const age = Number.parseInt(a.age, 10);
      return {
        number: a.number,
        code: a.code,
        photo: links[a.photoPath!],
        age: Number.isFinite(age) ? age : null,
        gender: a.genderId === 'male' || a.genderId === 'female' ? a.genderId : '',
      };
    });
}

/**
 * Save an angel's tag photo. A new tag also goes on the website; an edited photo leaves the angel
 * where they were. The old photo, if any, is removed.
 */
export async function setPhoto(number: number, photo: Blob, contentType: string, goOnline: boolean): Promise<void> {
  const db = createAdminClient();
  const { data: angel, error } = await db.from('angels').select('photo_path').eq('number', number).maybeSingle();
  if (error) throw error;
  if (!angel) throw new Error('missing angel');
  const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg';
  const path = `${angelCode(number)}-${crypto.randomUUID()}.${ext}`;
  const { error: upError } = await db.storage.from(PHOTO_BUCKET).upload(path, photo, { contentType, upsert: false });
  if (upError) throw upError;
  const { error: saveError } = await db
    .from('angels')
    .update(goOnline ? { photo_path: path, online_at: new Date().toISOString() } : { photo_path: path })
    .eq('number', number);
  if (saveError) throw saveError;
  if (angel.photo_path) await db.storage.from(PHOTO_BUCKET).remove([angel.photo_path as string]);
}

/** Put an angel with a photo on the website, or take them off. */
export async function setOnline(number: number, online: boolean): Promise<void> {
  const { error } = await createAdminClient()
    .from('angels')
    .update({ online_at: online ? new Date().toISOString() : null })
    .eq('number', number)
    .not('photo_path', 'is', null);
  if (error) throw error;
}

/** The tag photo itself, for the admin photo editor. */
export async function downloadPhoto(number: number): Promise<Blob | null> {
  const db = createAdminClient();
  const { data: angel } = await db.from('angels').select('photo_path').eq('number', number).maybeSingle();
  if (!angel?.photo_path) return null;
  const { data, error } = await db.storage.from(PHOTO_BUCKET).download(angel.photo_path as string);
  if (error) throw error;
  return data;
}
