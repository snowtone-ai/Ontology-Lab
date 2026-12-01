import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, Drawer, HTMLSelect, Icon, Tag } from '@blueprintjs/core';
import '@blueprintjs/core/lib/css/blueprint.css';
import './style.css';
import { DataMode, Deployment, World } from './discovery.jsx';
import { evidence } from './evidence.js';
import { Explorer } from './explorer.jsx';
import { Operations } from './operations.jsx';
import { Platform } from './platform.jsx';
import { api, EvidenceBody, Loading, useApi } from './ui.jsx';

const groups = [
  ['導入前', [
    ['world', 'WORLD', '導入前の現場', 'globe'],
    ['data', 'DATA', '既存システム', 'database'],
  ]],
  ['導入と運用', [
    ['deployment', 'DEPLOYMENT', '導入プロジェクト', 'diagram-tree'],
    ['platform', 'PLATFORM', '製品ワークスペース', 'layers'],
    ['operations', 'OPERATIONS', '入院患者の調整', 'calendar'],
  ]],
  ['観察と実験', [
    ['explorer', 'SYSTEM EXPLORER', '実行・状態の追跡', 'flows'],
  ]],
];
const pages = { world:World, data:DataMode, deployment:Deployment, platform:Platform, operations:Operations, explorer:Explorer };
const links = groups.flatMap(([,entries]) => entries);

function route() {
  const [mode, tab, target] = location.hash.slice(1).split('/');
  return { mode:Object.hasOwn(pages, mode) ? mode : 'operations', tab, target: target ? decodeURIComponent(target) : undefined };
}

function App() {
  const [location, setLocation] = useState(route);
  const [version, setVersion] = useState(0);
  const [role, selectRole] = useState(() => localStorage.getItem('lab-role') ?? 'scheduler');
  const [source, setSource] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const { data:summary, error } = useApi('summary', version);
  useEffect(() => {
    const read = () => setLocation(route());
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  useEffect(() => {
    if (summary?.hosted !== false) return;
    const stream = new EventSource('/api/events');
    const update = () => {
      if (!inFlight.current) setVersion(current => current + 1);
    };
    stream.addEventListener('message', update);
    stream.addEventListener('open', update);
    return () => stream.close();
  }, [summary?.hosted]);
  useEffect(() => {
    if (!summary?.hosted) return;
    const refresh = async () => {
      if (document.hidden || inFlight.current) return;
      try {
        const next = await api('summary');
        if (next.revision !== summary.revision && !inFlight.current) setVersion(current => current + 1);
      } catch { /* A temporary failure leaves the last snapshot visible. */ }
    };
    const timer = setInterval(refresh, 15000);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [summary?.hosted, summary?.revision]);
  const navigate = (mode, tab, target) => { window.location.hash = [mode, tab ?? (target ? 'sessions' : ''), target ? encodeURIComponent(target) : ''].filter(Boolean).join('/'); };
  const act = async (command, endpoint = 'command', onError) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const result = await api(endpoint, { ...command, role, revision:summary.revision });
      setNotice({ message:'操作を記録しました', trace:result.trace });
      return result;
    } catch (error) {
      setNotice({ message:error.message, trace:error.trace, error:true });
      onError?.(error);
    } finally {
      setVersion(current => current + 1);
      setBusy(false);
      inFlight.current = false;
    }
  };
  const Page = pages[location.mode];
  const label = links.find(([id]) => id === location.mode)?.[1];
  const ctx = { ...location, summary, version, role, act, busy, navigate, openEvidence:setSource };
  return <div className="layout">
    <aside className="sidebar">
      <a href="#operations" className="brand"><span className="brand-mark"><Icon icon="flows" size={22} /></span><span>Ontology Lab<small>ELECTIVE CARE SYSTEMS</small></span></a>
      <div className="case"><span>ケーススタディ</span><strong>NHS England · FDP</strong><small>Inpatients CCS</small></div>
      <nav className="nav" aria-label="学習モード">{groups.map(([group, entries]) => <div className="nav-group" key={group}>
        <div className="nav-label">{group}</div>
        {entries.map(([id,en,ja,icon]) => <a href={'#' + id} key={id} aria-current={location.mode === id ? 'page' : undefined}>
          <Icon icon={icon} size={17} /><span><strong>{en}</strong><small>{ja}</small></span>
        </a>)}
      </div>)}</nav>
      <div className="sidebar-foot"><button type="button" onClick={() => setSource('index')}><Icon icon="citation" size={16} /> 根拠と出典 <Icon icon="chevron-right" size={14} /></button>
        <div><span className="pulse" /> {summary?.hosted ? 'オンライン実験環境' : 'ローカル実験環境'}</div>
      </div>
    </aside>
    <div className="workspace">
      <div className="topbar">
        <div className="crumb"><Icon icon="folder-open" size={16} /><span>{summary?.project ?? 'Elective Care Coordination'}</span>
          <Icon icon="chevron-right" size={13} /><strong>{label}</strong></div>
        {summary && <div className="top-actions">
          <div className="clock"><Icon icon="time" size={14} /><span>{summary.date}</span></div>
          <Button size="small" variant="minimal" icon="lab-test" onClick={() => navigate('explorer','experiments')}>実験</Button>
          <HTMLSelect aria-label="視点（ロール）" value={role} options={Object.entries(summary.roles).map(([value,label]) => ({value,label}))}
            onChange={e => { selectRole(e.target.value); localStorage.setItem('lab-role', e.target.value); setNotice(null); }} />
        </div>}
      </div>
      <main className="main" id="main-content">
        {summary ? <Page key={location.mode === 'data' ? location.mode + '/' + location.tab + '/' + location.target : location.mode} ctx={ctx} /> : <Loading error={error} />}
      </main>
      {notice && <div role={notice.error ? 'alert' : 'status'} className={'notice ' + (notice.error ? 'notice-error' : '')}>
        <Icon icon={notice.error ? 'error' : 'tick-circle'} /><span>{notice.message}</span>
        {notice.trace && <Button variant="minimal" size="small" onClick={() => navigate('explorer',notice.error ? 'failed' : 'all',notice.trace)}>Traceを開く</Button>}
        <Button variant="minimal" size="small" aria-label="通知を閉じる" icon="cross" onClick={() => setNotice(null)} />
      </div>}
    </div>
    <Drawer title="根拠と出典" icon="citation" size={470} isOpen={Boolean(source)} onClose={() => setSource(null)}>
      <div className="evidence-content">{source === 'index' ?
        Object.entries(evidence).map(([id, item]) => <button type="button" className="evidence-entry" key={id} onClick={() => setSource(id)}>
          <Tag minimal>{item.type}</Tag><strong>{item.title}</strong><small>{item.scope}</small>
        </button>) : evidence[source] && <><Button icon="arrow-left" variant="minimal" size="small" onClick={() => setSource('index')}>一覧</Button>
          <EvidenceBody entry={evidence[source]} open={setSource} /></>}</div>
    </Drawer>
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
