import { useEffect } from 'react';
import { Header, TabBar, Toasts } from './components/Shell';
import { EntryForm } from './screens/EntryForm';
import { HistoryScreen } from './screens/HistoryScreen';
import { MonthlyScreen } from './screens/MonthlyScreen';
import { RankingsScreen } from './screens/RankingsScreen';
import { MinutesScreen, WeekScreen } from './screens/WeekScreens';
import { useApp } from './state/AppContext';
import { useRoute } from './state/router';
import { warmUpDownloads } from './storage/files';

export default function App() {
  const route = useRoute();
  const app = useApp();
  useEffect(() => {
    void warmUpDownloads();
  }, []);

  if (route === 'anotar') {
    return (
      <>
        {app.ns === 'demo' && (
          <div className="demo-banner" role="status">
            <div className="demo-banner-inner">
              <p>Demonstração com os dados do vídeo.</p>
            </div>
          </div>
        )}
        <EntryForm />
        <Toasts />
      </>
    );
  }

  return (
    <>
      <Header />
      {!app.ready ? (
        <div className="loading">Carregando suas semanas…</div>
      ) : route === 'minutos' ? (
        <MinutesScreen />
      ) : route === 'historico' ? (
        <HistoryScreen />
      ) : route === 'resumo-mensal' ? (
        <MonthlyScreen />
      ) : route === 'rankings' ? (
        <RankingsScreen />
      ) : (
        <WeekScreen />
      )}
      <TabBar route={route} />
      <Toasts />
    </>
  );
}
