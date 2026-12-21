"use client";

import { useActionState } from "react";
import { loginAction, type ActionState } from "@/app/admin/actions";

const initialState: ActionState = {};

export function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, initialState);

  return (
    <form className="admin-card admin-form" action={action}>
      <label>
        Логин
        <input name="user" autoComplete="username" required />
      </label>
      <label>
        Пароль
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      {state.error ? <p className="admin-error">{state.error}</p> : null}
      <button className="button button-accent" type="submit" disabled={pending}>
        Войти
      </button>
    </form>
  );
}
