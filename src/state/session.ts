import { useCallback, useState } from 'react';

/** Estado de tela que sobrevive a um recarregamento (aba aberta), como filtros e mês escolhido. */
export function useSessionState<T>(key: string, initial: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = sessionStorage.getItem(`mtm:${key}`);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  const set = useCallback(
    (v: T) => {
      setValue(v);
      try {
        sessionStorage.setItem(`mtm:${key}`, JSON.stringify(v));
      } catch {
        /* conveniência */
      }
    },
    [key],
  );
  return [value, set];
}

export function writeSession(key: string, value: unknown) {
  try {
    sessionStorage.setItem(`mtm:${key}`, JSON.stringify(value));
  } catch {
    /* conveniência */
  }
}
