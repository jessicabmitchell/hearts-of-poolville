'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import PhotoEditor from './PhotoEditor';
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
  giftIn: boolean;
};

function Settings({ settings }: { settings: PickSettings }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(settings.open);
  const [countdown, setCountdown] = useState(settings.countdown);
  const [en, setEn] = useState(settings.dropoff.en);
  const [es, setEs] = useState(settings.dropoff.es);
  const [message, setMessage] = useState<AngelResult | null>(null);
  const changed = open !== settings.open || countdown !== settings.countdown || en !== settings.dropoff.en || es !== settings.dropoff.es;

  return (
    <section className="card pick-settings">
      <h2>Picking on the website</h2>
      <label className="show-all">
        <input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} />
        <span>
          <strong>Open.</strong> Neighbors can pick angels on the website, and the home page links to it.
        </span>
      </label>
      <label className="show-all">
        <input type="checkbox" checked={countdown} onChange={(e) => setCountdown(e.target.checked)} />
        <span>
          <strong>Show the countdown.</strong> The home page and this picking page show how many angels are left,
          counting the tree and the website together.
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
              const r = await tryAction(() => savePicking(open, countdown, en, es));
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
  const [message, setMessage] = useState<AngelResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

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

  const save = (photo: Blob) =>
    start(async () => {
      if (!angel) return;
      const data = new FormData();
      data.set('number', String(angel.number));
      data.set('photo', photo, 'tag.jpg');
      const r = await tryAction(() => uploadTagPhoto(data));
      setMessage(r);
      if (r.ok) {
        setId('');
        setFile(null);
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
              setFile(e.target.files?.[0] ?? null);
              setMessage(null);
            }}
          />
        </div>
      </div>
      {file ? (
        <PhotoEditor
          source={file}
          saveLabel="Put on the website"
          busy={pending}
          disabled={!angel || Boolean(problem)}
          onSave={save}
        />
      ) : (
        <p className="fine">Type the ID and choose a photo. You can rotate and crop it before it goes up.</p>
      )}
      {message && <p className={message.ok ? 'fine' : 'error'}>{message.message}</p>}
    </section>
  );
}

function EditPhoto({ a, onClose }: { a: OnlineAngel; onClose: () => void }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  return (
    <dialog ref={ref} className="photo-dialog" onClose={onClose} aria-label={`Edit ${a.code}'s tag photo`}>
      <h2>Edit {a.code}&apos;s photo</h2>
      <PhotoEditor
        url={`/admin/angels/photo/${a.number}`}
        saveLabel="Save photo"
        busy={pending}
        onCancel={() => ref.current?.close()}
        onSave={(photo) =>
          start(async () => {
            const data = new FormData();
            data.set('number', String(a.number));
            data.set('photo', photo, 'tag.jpg');
            data.set('edit', '1');
            const r = await tryAction(() => uploadTagPhoto(data));
            if (r.ok) {
              router.refresh();
              ref.current?.close();
            } else setError(r.message);
          })
        }
      />
      {error && <p className="error">{error}</p>}
    </dialog>
  );
}

function OnlineCard({ a }: { a: OnlineAngel }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const run = (fn: () => Promise<AngelResult>) =>
    start(async () => {
      const r = await tryAction(fn);
      setConfirm(false);
      setError(r.ok ? '' : r.message);
      router.refresh();
    });

  const status = a.takenBy
    ? { text: `${a.takenOnline ? 'Picked online' : 'Taken'}${a.giftIn ? ' · gift in' : ''}`, tone: 'tone-open' }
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
      {editing && <EditPhoto a={a} onClose={() => setEditing(false)} />}
      <div className="tools">
        {a.photo && (
          <button type="button" className="btn ghost small" onClick={() => setEditing(true)}>
            Edit photo
          </button>
        )}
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
