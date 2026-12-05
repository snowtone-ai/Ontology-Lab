import { useEffect, useId, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, Drawer, HTMLSelect, Icon, Tag } from '@blueprintjs/core';
import '@blueprintjs/core/lib/css/blueprint.css';
import './style.css';
import { DataMode, Deployment, World } from './discovery.jsx';
import { evidence } from './evidence.js';
import { Explorer } from './explorer.jsx';
import { LabHome } from './lab-home.jsx';
import { Operations } from './operations.jsx';
import { useInstall } from './pwa.js';
import { Platform } from './platform.jsx';
import { api, EvidenceBody, Loading, useApi } from './ui.jsx';

const groups = [
  ['ケースを知る', [
    ['world', 'WORLD', '導入前の現場', 'globe'],
    ['data', 'DATA', '分断されたデータ', 'database'],
  ]],
  ['仕組みをつくる', [
    ['deployment', 'DEPLOYMENT', '導入プロジェクト', 'diagram-tree'],
    ['platform', 'PLATFORM', 'Ontology と製品', 'layers'],
  ]],
  ['操作と検証', [
    ['operations', 'OPERATIONS', '入院患者の調整', 'calendar'],
    ['explorer', 'SYSTEM EXPLORER', '実行履歴と実験', 'flows'],
  ]],
];
const pages = { home:LabHome, world:World, data:DataMode, deployment:Deployment, platform:Platform, operations:Operations, explorer:Explorer };
const links = groups.flatMap(([,entries]) => entries);
const shortcuts = [
  ['home', 'ホーム', 'home', '#home'], ['platform', '構築', 'diagram-tree', '#platform/model-guide/build'],
  ['operations', '業務', 'calendar', '#operations'], ['explorer', '履歴', 'flows', '#explorer'],
];

function route() {
  const [mode, tab, target] = location.hash.slice(1).split('/');
  let decoded;
  try { decoded = target && decodeURIComponent(target); } catch { /* Invalid links open the parent page. */ }
  return { mode:Object.hasOwn(pages, mode) ? mode : 'home', tab, target: decoded };
}

function ModeLinks({ mode, close }) {
  return <nav className="nav" aria-label="学習モード">
    <a href="#home" onClick={close} aria-current={mode === 'home' ? 'page' : undefined}><Icon icon="home" size={18} /><strong>ホーム</strong></a>
    {groups.map(([group, entries]) => <div className="nav-group" key={group}>
      <div className="nav-label">{group}</div>
      {entries.map(([id,en,ja,icon]) => <a href={'#' + id} key={id} onClick={close} aria-current={mode === id ? 'page' : undefined}>
        <Icon icon={icon} size={18} /><span><strong>{ja}</strong><small>{en}</small></span>
      </a>)}
    </div>)}
  </nav>;
}

function PanelDrawer({ title, close, children, ...props }) {
  const titleId = useId();
  return <Drawer {...props} onClose={close}>
    <div role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className="bp6-drawer-header">
        <h2 className="bp6-heading" id={titleId}>{title}</h2>
        <Button className="bp6-dialog-close-button" variant="minimal" icon="cross" aria-label="閉じる" onClick={close} />
      </header>
      {children}
    </div>
  </Drawer>;
}

function App() {
  const [location, setLocation] = useState(route);
  const [version, setVersion] = useState(0);
  const [role, selectRole] = useState(() => localStorage.getItem('lab-role') ?? 'scheduler');
  const [source, setSource] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuNavigation = useRef(false);
  const install = useInstall();
  const inFlight = useRef(false);
  const main = useRef(null);
  const mode = location.mode;
  const previousMode = useRef(mode);
  const { data:summary, error } = useApi('summary', version);
  useEffect(() => {
    const read = () => setLocation(route());
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  useEffect(() => {
    if (previousMode.current === mode) return;
    previousMode.current = mode;
    main.current?.focus({ preventScroll:true });
    window.scrollTo(0, 0);
  }, [mode]);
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
  const Page = pages[mode];
  const label = links.find(([id]) => id === mode)?.[2] ?? 'ホーム';
  const currentOnBar = shortcuts.some(([id]) => id === mode);
  const closeMenuForNavigation = () => {
    menuNavigation.current = true;
    setMenuOpen(false);
  };
  const ctx = { ...location, summary, version, role, act, busy, navigate, openEvidence:setSource };
  return <div className="layout">
    <a href="#main-content" className="skip-link" onClick={event => { event.preventDefault(); main.current?.focus(); }}>本文へ移動</a>
    <aside className="sidebar">
      <a href="#home" className="brand"><img src="/icons/lab-192.png" width="38" height="38" alt="" />Ontology Lab</a>
      <ModeLinks mode={mode} />
      <div className="sidebar-foot">
        {install && <button type="button" onClick={install}><Icon icon="download" size={16} /> アプリをインストール</button>}
        <button type="button" onClick={() => setSource('index')}><Icon icon="citation" size={16} /> 根拠と出典 <Icon icon="chevron-right" size={14} /></button>
        {summary && <div><span className="pulse" /> {summary.hosted ? 'オンライン実験環境' : 'ローカル実験環境'}</div>}
      </div>
    </aside>
    <div className="workspace">
      <header className={'topbar' + (mode === 'home' ? ' home-bar' : '')}>
        <div className="crumb">
          <a href="#home">Ontology Lab</a><Icon icon="chevron-right" size={13} /><strong>{label}</strong>
        </div>
        {mode !== 'home' && summary && <div className="top-actions">
          <div className="clock" aria-label="実験日"><Icon icon="time" size={14} /><span>{summary.date}</span></div>
          <Button className="desktop-experiments" size="small" variant="minimal" icon="lab-test" onClick={() => navigate('explorer','experiments')}>実験</Button>
          <label className="role-field"><span>視点</span><HTMLSelect id="lab-role" aria-label="視点（ロール）" value={role} options={Object.entries(summary.roles).map(([value,label]) => ({value,label}))}
            onChange={e => { selectRole(e.target.value); localStorage.setItem('lab-role', e.target.value); setNotice(null); }} /></label>
        </div>}
        {mode === 'home' && install && <Button variant="minimal" icon="download" onClick={install}>インストール</Button>}
      </header>
      <main ref={main} tabIndex={-1} className="main" id="main-content">
        {mode === 'home' || summary ? <Page key={mode} ctx={ctx} /> :
          <><Loading error={error} />{error && <Button onClick={() => setVersion(current => current + 1)}>再読み込み</Button>}</>}
      </main>
      {notice && <div role={notice.error ? 'alert' : 'status'} className={'notice ' + (notice.error ? 'notice-error' : '')}>
        <Icon icon={notice.error ? 'error' : 'tick-circle'} /><span>{notice.message}</span>
        {notice.trace && <Button variant="minimal" size="small" onClick={() => navigate('explorer',notice.error ? 'failed' : 'all',notice.trace)}>Traceを開く</Button>}
        <Button variant="minimal" size="small" aria-label="通知を閉じる" icon="cross" onClick={() => setNotice(null)} />
      </div>}
    </div>
    <nav className="mobile-nav" aria-label="主要ナビゲーション">
      {shortcuts.map(([id, title, icon, href]) => <a key={id} href={href} aria-current={mode === id ? 'location' : undefined}><Icon icon={icon} size={19} />{title}</a>)}
      <button type="button" className={!currentOnBar ? 'mobile-nav-current' : undefined} aria-expanded={menuOpen}
        onClick={() => setMenuOpen(true)}><Icon icon="menu" size={19} />メニュー</button>
    </nav>
    <PanelDrawer title="メニュー" position="bottom" className="menu-drawer" size="auto" isOpen={menuOpen} close={() => setMenuOpen(false)}
      onClosed={() => {
        if (menuNavigation.current) main.current?.focus({ preventScroll:true });
        menuNavigation.current = false;
      }}>
      <ModeLinks mode={mode} close={closeMenuForNavigation} />
      <div className="menu-tools">
        <Button icon="lab-test" onClick={() => { closeMenuForNavigation(); navigate('explorer','experiments'); }}>実験を開く</Button>
        <Button icon="citation" onClick={() => { setMenuOpen(false); setSource('index'); }}>根拠と出典</Button>
        {install && <Button icon="download" onClick={() => { setMenuOpen(false); install(); }}>アプリをインストール</Button>}
      </div>
    </PanelDrawer>
    <PanelDrawer title="根拠と出典" size="min(470px, 100vw)" isOpen={Boolean(source)} close={() => setSource(null)}>
      <div className="evidence-content">{source === 'index' ?
        Object.entries(evidence).map(([id, item]) => <button type="button" className="evidence-entry" key={id} onClick={() => setSource(id)}>
          <Tag minimal>{item.type}</Tag><strong>{item.title}</strong><small>{item.scope}</small>
        </button>) : evidence[source] && <><Button icon="arrow-left" variant="minimal" size="small" onClick={() => setSource('index')}>一覧</Button>
          <EvidenceBody entry={evidence[source]} open={setSource} /></>}</div>
    </PanelDrawer>
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(error => console.error('Service worker registration failed', error));
}
