"use client";

import { useActionState } from "react";
import {
  createWinterDateAction,
  deleteWinterDateAction,
  updateWinterDateAction,
  type ActionState,
} from "@/app/admin/actions";
import type { WinterDate } from "@/lib/content";
import { DEFAULT_WINTER_DESCRIPTION } from "@/lib/winter-defaults";

const initialState: ActionState = {};

export function CreateWinterDateForm() {
  const [state, action, pending] = useActionState(createWinterDateAction, initialState);
  return (
    <form className="admin-form admin-inline" action={action}>
      <label>
        Дата
        <input type="date" name="date" required />
      </label>
      <label>
        Описание
        <input name="description" defaultValue={DEFAULT_WINTER_DESCRIPTION} required />
      </label>
      <button className="button button-accent" type="submit" disabled={pending}>
        Добавить
      </button>
      {state.error ? <p className="admin-error">{state.error}</p> : null}
    </form>
  );
}

export function WinterDateRow({ item }: { item: WinterDate }) {
  const [state, action, pending] = useActionState(updateWinterDateAction, initialState);
  return (
    <li className="admin-row">
      <form className="admin-form admin-inline" action={action}>
        <input type="hidden" name="id" value={item.id} />
        <label>
          Дата
          <input type="date" name="date" defaultValue={item.date} required />
        </label>
        <label>
          Описание
          <input name="description" defaultValue={item.description} required />
        </label>
        <button className="button button-outline" type="submit" disabled={pending}>
          Сохранить
        </button>
        {state.error ? <p className="admin-error">{state.error}</p> : null}
      </form>
      <form action={deleteWinterDateAction}>
        <input type="hidden" name="id" value={item.id} />
        <button className="button admin-danger" type="submit">
          Удалить
        </button>
      </form>
    </li>
  );
}
