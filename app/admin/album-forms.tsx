"use client";

import { useActionState } from "react";
import {
  createAlbumAction,
  deleteAlbumAction,
  updateAlbumAction,
  type ActionState,
} from "@/app/admin/actions";
import type { PhotoAlbum } from "@/lib/content";

const initialState: ActionState = {};

export function CreateAlbumForm() {
  const [state, action, pending] = useActionState(createAlbumAction, initialState);
  return (
    <form className="admin-form admin-inline" action={action}>
      <label>
        Дата
        <input type="date" name="date" required />
      </label>
      <label>
        Альбом
        <input name="album" type="url" placeholder="https://disk.yandex.ru/d/..." required />
      </label>
      <label>
        Группа
        <input name="group" placeholder="Необязательно" />
      </label>
      <button className="button button-accent" type="submit" disabled={pending}>
        Добавить
      </button>
      {state.error ? <p className="admin-error">{state.error}</p> : null}
    </form>
  );
}

export function AlbumRow({ album }: { album: PhotoAlbum }) {
  const [state, action, pending] = useActionState(updateAlbumAction, initialState);
  return (
    <li className="admin-row">
      <form className="admin-form admin-inline" action={action}>
        <input type="hidden" name="id" value={album.id} />
        <label>
          Дата
          <input type="date" name="date" defaultValue={album.date} required />
        </label>
        <label>
          Альбом
          <input name="album" type="url" defaultValue={album.album} required />
        </label>
        <label>
          Группа
          <input name="group" defaultValue={album.group ?? ""} />
        </label>
        <button className="button button-outline" type="submit" disabled={pending}>
          Сохранить
        </button>
        {state.error ? <p className="admin-error">{state.error}</p> : null}
      </form>
      <form action={deleteAlbumAction}>
        <input type="hidden" name="id" value={album.id} />
        <button className="button admin-danger" type="submit">
          Удалить
        </button>
      </form>
    </li>
  );
}
