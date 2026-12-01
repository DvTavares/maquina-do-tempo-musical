import { useEffect, useRef, useState } from 'react';
import { backupFileName, parseBackup, type ParsedBackup } from '../domain/backup';
import { daysBetween, todayISO } from '../domain/dates';
import { fmtDayNumeric, fmtDayShort, fmtInt, fmtTime, plural } from '../domain/format';
import { latestVersions } from '../domain/records';
import { useApp } from '../state/AppContext';
import { navigate, tabOf, type Route, type Tab } from '../state/router';
import { copyText, readFileText, saveTextFile } from '../storage/files';
import { BrandMark, Icon, type IconName } from './Icon';
import { Notice, Sheet } from './ui';

export function useBackupOverdue(): boolean {
  const { ns, data } = useApp();
  if (ns !== 'real' || data.versions.length < 2) return false;
  if (!data.lastBackupAt) return true;
  return daysBetween(todayISO(new Date(data.lastBackupAt)), todayISO()) > 30;
}

export function Header() {
  const app = useApp();
  const [menu, setMenu] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const overdue = useBackupOverdue();
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return (
    <>
      <header className={`app-header${scrolled ? ' scrolled' : ''}`}>
        <div className="app-header-inner">
          <div className="brand">
            <BrandMark />
            <span className="brand-name">Máquina do Tempo Musical</span>
          </div>
          <button type="button" className="icon-btn" onClick={() => setMenu(true)} aria-label={overdue ? 'Opções (faça um backup)' : 'Opções: backup e demonstração'} style={{ position: 'relative' }}>
            <Icon name="more" />
            {overdue && <span aria-hidden="true" style={{ position: 'absolute', top: 6, right: 6, width: 9, height: 9, borderRadius: '50%', background: 'var(--warn)', border: '2px solid var(--surface-2)' }} />}
          </button>
        </div>
        {app.ns === 'demo' && (
          <div className="demo-banner" role="status">
            <div className="demo-banner-inner">
              <p>Demonstração com os dados do vídeo. Suas anotações reais não são alteradas.</p>
              <button type="button" onClick={() => app.setNamespace('real')}>
                Sair
              </button>
            </div>
          </div>
        )}
      </header>
      {app.storageKind === 'memory' && (
        <div className="screen" style={{ paddingBottom: 0 }}>
          <Notice kind="danger">
            <p>Este navegador não está guardando dados (talvez seja uma janela anônima). O que você anotar some ao fechar a página. Exporte um backup antes de sair.</p>
          </Notice>
        </div>
      )}
      {menu && <MenuSheet onClose={() => setMenu(false)} />}
    </>
  );
}

function MenuItem({ icon, title, sub, onClick }: { icon: IconName; title: string; sub?: string; onClick: () => void }) {
  return (
    <button type="button" className="menu-item" onClick={onClick}>
      <Icon name={icon} />
      <span>
        <strong>{title}</strong>
        {sub && <small>{sub}</small>}
      </span>
    </button>
  );
}

function MenuSheet({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const [view, setView] = useState<'menu' | 'export' | 'import'>('menu');
  if (view === 'export') return <ExportSheet onClose={onClose} />;
  if (view === 'import') return <ImportSheet onClose={onClose} />;
  const last = app.data.lastBackupAt;
  return (
    <Sheet title="Opções" onClose={onClose}>
      <div className="menu-list">
        <MenuItem
          icon="download"
          title="Exportar backup (JSON)"
          sub={last ? `Último backup: ${fmtDayNumeric(todayISO(new Date(last)))} às ${fmtTime(last)}` : 'Você ainda não fez nenhum backup.'}
          onClick={() => setView('export')}
        />
        <MenuItem icon="upload" title="Importar backup" sub="Traz anotações de um arquivo JSON exportado pelo site." onClick={() => setView('import')} />
        {app.ns === 'real' ? (
          <MenuItem
            icon="play"
            title="Abrir demonstração"
            sub="Semana de 30/11 a 06/12 do vídeo, guardada separada das suas anotações."
            onClick={() => {
              app.setNamespace('demo');
              navigate('minha-semana');
              onClose();
            }}
          />
        ) : (
          <>
            <MenuItem
              icon="close"
              title="Sair da demonstração"
              sub="Volta para as suas anotações."
              onClick={() => {
                app.setNamespace('real');
                navigate('minha-semana');
                onClose();
              }}
            />
            <MenuItem
              icon="history"
              title="Restaurar demonstração"
              sub="Apaga o que foi testado e volta aos dados do vídeo."
              onClick={async () => {
                await app.resetDemo();
                app.toast('Demonstração restaurada.');
                navigate('minha-semana');
                onClose();
              }}
            />
          </>
        )}
      </div>
      <p className="faint small">
        {app.storageKind === 'indexeddb' || app.storageKind === 'localstorage'
          ? 'Seus dados ficam guardados só neste navegador, neste aparelho. Para trocar de aparelho ou se prevenir, exporte um backup de vez em quando.'
          : 'Este navegador não está guardando dados. Exporte um backup para não perder nada.'}
      </p>
      <button type="button" className="btn btn-outline btn-block" onClick={onClose}>
        Fechar
      </button>
    </Sheet>
  );
}

function ExportSheet({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const [json] = useState(() => JSON.stringify(app.makeBackup(), null, 2));
  const [fallback, setFallback] = useState(false);
  const weeks = latestVersions(app.data.versions).length;
  const sizeKb = Math.max(1, Math.round(new Blob([json]).size / 1024));
  const filename = backupFileName(todayISO());

  const download = async () => {
    const res = await saveTextFile(filename, json);
    if (res.ok) {
      await app.markBackupDone();
      app.toast('Backup salvo.');
      onClose();
    } else if (res.reason === 'declined') {
      app.toast('Download cancelado.');
    } else {
      setFallback(true);
    }
  };

  const copy = async () => {
    if (await copyText(json)) {
      await app.markBackupDone();
      app.toast('Backup copiado. Cole num arquivo de texto ou nas suas notas.');
    } else {
      setFallback(true);
    }
  };

  return (
    <Sheet title="Exportar backup" onClose={onClose}>
      <p className="muted">
        {plural(weeks, 'semana', 'semanas')}, {plural(app.data.versions.length, 'versão', 'versões')} e {plural(Object.keys(app.data.images).length, 'imagem', 'imagens')} · cerca de {fmtInt(sizeKb)} KB.
        {app.ns === 'demo' ? ' (dados da demonstração)' : ''}
      </p>
      <div className="sheet-actions">
        <button type="button" className="btn btn-primary btn-block" onClick={download}>
          <Icon name="download" size={18} /> Baixar {filename}
        </button>
        <button type="button" className="btn btn-block" onClick={copy}>
          <Icon name="copy" size={18} /> Copiar JSON
        </button>
      </div>
      {fallback && (
        <>
          <Notice kind="warn">
            <p>Não deu para baixar ou copiar aqui. Selecione o texto abaixo, copie e guarde num arquivo .json.</p>
          </Notice>
          <label className="visually-hidden" htmlFor="backup-json">
            Conteúdo do backup
          </label>
          <textarea id="backup-json" className="code" readOnly value={json} onFocus={(e) => e.currentTarget.select()} />
        </>
      )}
      <button type="button" className="btn btn-outline btn-block" onClick={onClose}>
        Fechar
      </button>
    </Sheet>
  );
}

function ImportSheet({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const fileRef = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<ParsedBackup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paste, setPaste] = useState('');
  const [confirmReplace, setConfirmReplace] = useState(false);

  const load = (text: string) => {
    const res = parseBackup(text);
    if (res.ok) {
      setParsed(res.backup);
      setError(null);
    } else {
      setParsed(null);
      setError(res.error);
    }
  };

  const run = async (mode: 'merge' | 'replace') => {
    if (!parsed) return;
    const res = await app.importBackup(parsed, mode);
    if (!res) return;
    app.toast(mode === 'replace' ? 'Backup restaurado.' : res.added || res.updated ? `Importado: ${res.added} novas versões, ${res.updated} atualizadas.` : 'Nada novo: seus dados já tinham tudo deste backup.');
    navigate('minha-semana');
    onClose();
  };

  const weeks = parsed ? new Set(parsed.versions.map((v) => v.weekStart)).size : 0;

  return (
    <Sheet title="Importar backup" onClose={onClose}>
      {!parsed ? (
        <>
          <p className="muted">Escolha o arquivo .json exportado pela Máquina do Tempo Musical{app.ns === 'demo' ? ' (vai para a demonstração, não para as suas anotações)' : ''}.</p>
          <input
            ref={fileRef}
            id="import-file"
            type="file"
            accept="application/json,.json,text/plain"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                load(await readFileText(f));
              } catch {
                setError('Não foi possível ler o arquivo.');
              }
            }}
          />
          <button type="button" className="btn btn-primary btn-block" onClick={() => fileRef.current?.click()}>
            <Icon name="upload" size={18} /> Escolher arquivo
          </button>
          <details className="fold">
            <summary>Ou cole o conteúdo do backup</summary>
            <label className="visually-hidden" htmlFor="import-paste">
              Conteúdo do backup
            </label>
            <textarea id="import-paste" className="code" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder='{"app": "maquina-do-tempo-musical", …}' />
            <button type="button" className="btn btn-sm" disabled={!paste.trim()} onClick={() => load(paste)} style={{ marginTop: 8 }}>
              Ler backup colado
            </button>
          </details>
          {error && (
            <Notice kind="danger">
              <p>{error}</p>
            </Notice>
          )}
        </>
      ) : (
        <>
          <p className="muted">
            Backup {parsed.exportedAt ? `de ${fmtDayShort(todayISO(new Date(parsed.exportedAt)))} ` : ''}com {plural(weeks, 'semana', 'semanas')} ({plural(parsed.versions.length, 'versão', 'versões')}) e{' '}
            {plural(Object.keys(parsed.images).length, 'imagem', 'imagens')}.
            {parsed.skipped ? ` ${plural(parsed.skipped, 'registro inválido ou repetido foi ignorado', 'registros inválidos ou repetidos foram ignorados')}.` : ''}
          </p>
          {!confirmReplace ? (
            <div className="sheet-actions">
              <button type="button" className="btn btn-primary btn-block" onClick={() => run('merge')}>
                Juntar com meus dados
              </button>
              <p className="faint small">Mantém o que você já tem e acrescenta o que falta. Se a mesma anotação existir nos dois, fica a editada por último.</p>
              <button type="button" className="btn btn-danger btn-block" onClick={() => setConfirmReplace(true)}>
                Substituir tudo pelo backup
              </button>
            </div>
          ) : (
            <>
              <Notice kind="danger">
                <p>
                  Isso apaga as {plural(app.data.versions.length, 'versão', 'versões')} guardadas neste navegador e coloca o backup no lugar. Se tiver dúvida, exporte um backup antes.
                </p>
              </Notice>
              <div className="sheet-actions">
                <button type="button" className="btn btn-danger btn-block" onClick={() => run('replace')}>
                  Sim, substituir tudo
                </button>
                <button type="button" className="btn btn-outline btn-block" onClick={() => setConfirmReplace(false)}>
                  Voltar
                </button>
              </div>
            </>
          )}
        </>
      )}
      <button type="button" className="btn btn-outline btn-block" onClick={onClose}>
        Cancelar
      </button>
    </Sheet>
  );
}

const TABS: { tab: Tab; label: string; icon: IconName }[] = [
  { tab: 'minha-semana', label: 'Minha semana', icon: 'week' },
  { tab: 'historico', label: 'Histórico', icon: 'history' },
  { tab: 'resumo-mensal', label: 'Resumo mensal', icon: 'chart' },
  { tab: 'rankings', label: 'Rankings', icon: 'trophy' },
];

export function TabBar({ route }: { route: Route }) {
  const active = tabOf(route);
  return (
    <nav className="tabbar" aria-label="Seções">
      <div className="tabbar-inner">
        {TABS.map((t) => (
          <button key={t.tab} type="button" className="tab" aria-current={active === t.tab ? 'page' : undefined} onClick={() => navigate(t.tab)}>
            <Icon name={t.icon} size={22} />
            {t.label}
          </button>
        ))}
      </div>
    </nav>
  );
}

export function Toasts() {
  const { toasts } = useApp();
  return (
    <div className="toasts" aria-live="polite" role="status">
      {toasts.map((t) => (
        <div key={t.id} className={`toast${t.kind === 'error' ? ' toast-error' : ''}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}
