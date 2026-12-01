import { useEffect, useState } from 'react';

// Rotas simples em #nome (funcionam em qualquer hospedagem e no botão "voltar" do celular).
export const ROUTES = ['minha-semana', 'minutos', 'anotar', 'historico', 'resumo-mensal', 'rankings'] as const;
export type Route = (typeof ROUTES)[number];
export type Tab = 'minha-semana' | 'historico' | 'resumo-mensal' | 'rankings';

export function parseRoute(hash: string): Route {
  const name = hash.replace(/^#/, '');
  return (ROUTES as readonly string[]).includes(name) ? (name as Route) : 'minha-semana';
}

export function tabOf(route: Route): Tab | null {
  if (route === 'historico' || route === 'resumo-mensal' || route === 'rankings') return route;
  if (route === 'anotar') return null;
  return 'minha-semana';
}

let depth = 0;
let expected: string | null = null;
let replacing: string | null = null;

export function navigate(route: Route, opts: { replace?: boolean } = {}) {
  const target = `#${route}`;
  if (location.hash === target) return;
  if (opts.replace) {
    replacing = target;
    location.replace(target);
    return;
  }
  expected = target;
  location.hash = target;
}

/** Volta para a tela anterior do site; se a tela foi aberta direto (recarregada), vai para `fallback`. */
export function goBack(fallback: Route) {
  if (depth > 0) history.back();
  else navigate(fallback, { replace: true });
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseRoute(location.hash));
  useEffect(() => {
    const onChange = () => {
      if (replacing && location.hash === replacing) {
        /* troca sem novo item no histórico */
      } else if (expected && location.hash === expected) depth += 1;
      else depth = Math.max(0, depth - 1);
      expected = null;
      replacing = null;
      setRoute(parseRoute(location.hash));
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
