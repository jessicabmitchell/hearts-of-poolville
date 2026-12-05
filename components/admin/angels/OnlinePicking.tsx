'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { removeMatch, savePicking, setAngelOnline, uploadTagPhoto, type AngelResult } from '@/app/admin/angels/actions';
import { parseAngelNumbers } from '@/lib/angels/logic';
import type { PickSettings } from '@/lib/angels/store';
import { tryAction } from '../meals/tryAction';

export type OnlineAngel = {
  number: number;
  code: string;
  child: string;
  age: string;
  gender: string;
  family: string;
  responseId: string;
  online: boolean;
  photo: string | null;
  takenBy: string | null;
  takenOnline: boolean;
  takenContact: string;
};

/**
 * Shrink a phone photo before sending it: smaller and faster to upload, turned the right way up,
 * and without the hidden location data phones put in photos.
 */
async function shrink(file: File): Promise<Blob> {
  const max = 1600;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
    if (blob) return blob;
  } catch {
    // This browser cannot read the photo; send it as it is.
  }
  return file;
}

function Settings({ settings }: { settings: PickSettings }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(settings.open);
  const [en, setEn] = useState(settings.dropoff.en);
  const [es, setEs] = useState(settings.dropoff.es);
  const [message, setMessage] = useState<AngelResult | null>(null);
  const changed = open !== settings.open || en !== settings.dropoff.en || es !== settings.dropoff.es;

  return (
    <section className="card pick-settings">
      <h2>Picking on the website</h2>
      <label className="show-all">
        <input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} />
        <span>
          <strong>Open.</strong> Neighbors can pick angels on the website, and the home page links to it.
        </span>
      </label>
      <div className="field">
        <label htmlFor="dropoff-en">
          Drop-off instructions <span className="hint">(shown after someone picks: when, where, wrapped or not)</span>
        </label>
        <textarea
          id="dropoff-en"
          value={en}
          onChange={(e) => setEn(e.target.value)}
          placeholder="Please bring your unwrapped gifts to First Baptist Church by December 14, 9am to noon. Tape the tag to the bag."
        />
      </div>
      <div className="field">
        <label htmlFor="dropoff-es">
          In Spanish <span className="hint">(optional; the English shows if this is empty)</span>
        </label>
        <textarea id="dropoff-es" value={es} onChange={(e) => setEs(e.target.value)} />
      </div>
      <div className="tools">
        <button
          type="button"
          className="btn primary small"
          disabled={pending || !changed}
          onClick={() =>
            start(async () => {
              const r = await tryAction(() => savePicking(open, en, es));
              setMessage(r);
              if (r.ok) router.refresh();
            })
          }
        >
          {pending ? 'Saving…' : 'Save'}
        </button>
        {message && <span className={message.ok ? 'fine' : 'error'}>{message.message}</span>}
      </div>
    </section>
  );
}

function AddTag({ angels }: { angels: OnlineAngel[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [id, setId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [message, setMessage] = useState<AngelResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const numbers = parseAngelNumbers(id);
  const angel = numbers.length === 1 ? angels.find((a) => a.number === numbers[0]) : undefined;
  const problem = !id.trim()
    ? ''
    : numbers.length !== 1
      ? 'Type one ID, like A12.'
      : !angel
        ? 'There is no angel with that ID.'
        : angel.takenBy
          ? `Already taken by ${angel.takenBy}, so this angel cannot go online.`
          : '';

  const save = () =>
    start(async () => {
      if (!angel || !file) return;
      const data = new FormData();
      data.set('number', String(angel.number));
      data.set('photo', await shrink(file), 'tag.jpg');
      const r = await tryAction(() => uploadTagPhoto(data));
      setMessage(r);
      if (r.ok) {
        setId('');
        setFile(null);
        setPreview('');
        if (fileRef.current) fileRef.current.value = '';
        router.refresh();
      }
    });

  return (
    <section className="card add-tag">
      <h2>Add a tag</h2>
      <div className="add-tag-grid">
        <div className="field">
          <label htmlFor="tag-id">Angel ID on the tag</label>
          <input id="tag-id" value={id} onChange={(e) => setId(e.target.value)} placeholder="A12" autoComplete="off" />
          {angel && !problem && (
            <p className="fine">
              <strong>{angel.code}</strong>: {[angel.child, angel.age && `age ${angel.age}`, angel.gender].filter(Boolean).join(', ')}
              {angel.family && ` · ${angel.family} family`}
              {angel.photo && ' · has a photo already; this replaces it'}
            </p>
          )}
          {problem && <p className="error">{problem}</p>}
        </div>
        <div className="field">
          <label htmlFor="tag-photo">Photo of the tag</label>
          <input
            ref={fileRef}
            id="tag-photo"
            type="file"
            accept="image/*"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setFile(f);
              setPreview(f ? URL.createObjectURL(f) : '');
              setMessage(null);
            }}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {preview && <img className="tag-preview" src={preview} alt="The tag photo you chose" />}
        </div>
      </div>
      <div className="tools">
        <button type="button" className="btn primary" disabled={pending || !angel || Boolean(problem) || !file} onClick={save}>
          {pending ? 'Uploading…' : 'Put on the website'}
        </button>
        {message && <span className={message.ok ? 'fine' : 'error'}>{message.message}</span>}
      </div>
    </section>
  );
}

function OnlineCard({ a }: { a: OnlineAngel }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  const run = (fn: () => Promise<AngelResult>) =>
    start(async () => {
      const r = await tryAction(fn);
      setConfirm(false);
      setError(r.ok ? '' : r.message);
      router.refresh();
    });

  const status = a.takenBy
    ? { text: a.takenOnline ? 'Picked online' : 'Taken', tone: 'tone-open' }
    : a.online
      ? { text: 'On the website', tone: 'tone-soon' }
      : { text: 'Off the website', tone: '' };

  return (
    <li className="online-card">
      {a.photo ? (
        <a href={a.photo} target="_blank" rel="noopener noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={a.photo} alt={`Tag for ${a.code}`} loading="lazy" />
        </a>
      ) : (
        <div className="no-photo">No photo</div>
      )}
      <p>
        <strong>{a.code}</strong> <span className={`pill ${status.tone}`}>{status.text}</span>
      </p>
      {a.takenBy && (
        <p className="fine">
          {a.takenBy}
          {a.takenContact && ` · ${a.takenContact}`}
        </p>
      )}
      {error && <p className="error">{error}</p>}
      <div className="tools">
        {!a.takenBy && a.online && (
          <button type="button" className="btn ghost small" disabled={pending} onClick={() => run(() => setAngelOnline(a.number, false))}>
            Take off website
          </button>
        )}
        {!a.takenBy && !a.online && (
          <button type="button" className="btn ghost small" disabled={pending} onClick={() => run(() => setAngelOnline(a.number, true))}>
            Put back on website
          </button>
        )}
        {a.takenBy &&
          (confirm ? (
            <>
              <button type="button" className="btn danger small" disabled={pending} onClick={() => run(() => removeMatch(a.number))}>
                {a.online ? 'Yes, put back on website' : 'Yes, mark not taken'}
              </button>
              <button type="button" className="btn ghost small" onClick={() => setConfirm(false)}>
                Keep
              </button>
            </>
          ) : (
            <button type="button" className="btn ghost small" onClick={() => setConfirm(true)}>
              They backed out
            </button>
          ))}
      </div>
    </li>
  );
}

export default function OnlinePicking({ settings, angels }: { settings: PickSettings; angels: OnlineAngel[] }) {
  const [show, setShow] = useState<'waiting' | 'picked' | 'all'>('all');
  const withPhoto = angels.filter((a) => a.photo);
  const shown = withPhoto.filter((a) =>
    show === 'all' ? true : show === 'picked' ? Boolean(a.takenBy) : !a.takenBy && a.online,
  );
  return (
    <>
      <Settings settings={settings} />
      <AddTag angels={angels} />
      <h2 className="editor-h">Tags with photos</h2>
      <div className="filters">
        <select value={show} onChange={(e) => setShow(e.target.value as typeof show)} aria-label="Which tags to show">
          <option value="all">All ({withPhoto.length})</option>
          <option value="waiting">Waiting to be picked</option>
          <option value="picked">Taken</option>
        </select>
      </div>
      {shown.length === 0 ? (
        <p className="empty">{withPhoto.length === 0 ? 'No tag photos yet. Add one above.' : 'None here.'}</p>
      ) : (
        <ul className="online-grid">
          {shown.map((a) => (
            <OnlineCard key={`${a.number}-${a.online}-${a.takenBy ?? ''}`} a={a} />
          ))}
        </ul>
      )}
    </>
  );
}
