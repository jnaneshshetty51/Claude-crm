"use client";
import { startTransition, useActionState, type FormEvent } from "react";

/**
 * Like `useActionState`, but the form keeps what the person typed when the server rejects it.
 * (React 19 clears an uncontrolled <form action={…}> after every submit — including failed ones — which
 * would wipe a long form because of one validation error.) Use `<form onSubmit={onSubmit}>`.
 */
export function useFormAction<S>(action: (prev: S | undefined, fd: FormData) => Promise<S>) {
  const [state, dispatch, pending] = useActionState(action, undefined);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => dispatch(fd));
  };
  return [state, onSubmit, pending] as const;
}
