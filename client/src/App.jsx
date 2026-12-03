import ReportsPanel from './ReportsPanel.jsx';
import EquipmentPanel from './EquipmentPanel.jsx';
import StorePanel from './StorePanel.jsx';
import EventsPanel from './EventsPanel.jsx';
import SportsTeamsPanel from './SportsTeamsPanel.jsx';
import RegistrationPanel from './RegistrationPanel.jsx';
import GroupBatchPanel from './GroupBatchPanel.jsx';
import MemberDirectory from './MemberDirectory.jsx';
import PaymentPanel from './PaymentPanel.jsx';
import GuardianReviewPanel from './GuardianReviewPanel.jsx';
import { useEffect, useState } from 'react';
import { visibleWorkspaces } from './workspaceNavigation.js';

const plannedModules = [
  { title: 'Membership', description: 'Registration, fee assessment and payment verification', icon: '01' },
  { title: 'Sports and teams', description: 'Patron assignments, teams and captains', icon: '02' },
  { title: 'Store and sales', description: 'Products, receipts, stock alerts', icon: '03' },
  { title: 'Events and fees', description: 'Fixtures, roster finalization and facilitation fee tracking', icon: '04' },
  { title: 'Equipment', description: 'Loan requests, captain issue, returns, incidents', icon: '05' },
  { title: 'Reports', description: 'Revenue, participation, inventory', icon: '06' },
];

export default function App() {
  const [api, setApi] = useState({ state: 'checking', message: 'Checking API…' });
  const [staff, setStaff] = useState(null);
  const [checkingLogin, setCheckingLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sports, setSports] = useState([]);
  const [organizations,setOrganizations]=useState([]);
  const [organizationState,setOrganizationState]=useState('loading');
  const [refreshMembers,setRefreshMembers]=useState(0);
  const [refreshSports,setRefreshSports]=useState(0);
  const workspaceLinks=visibleWorkspaces(staff?.roles);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/v1/ready', { signal: controller.signal })
      .then(async (response) => {
        if (response.status === 503) throw new Error('Database unavailable. Ask your administrator to check PostgreSQL.');
        if (!response.ok) throw new Error('Backend not ready. Contact your administrator.');
        return response.json();
      })
      .then((data) => { if (data.status !== 'ready') throw new Error('Unavailable'); setApi({state:'ok',message:'System available'}); })
      .catch((e) => { if(e.name!=='AbortError') setApi({state:'error',message:'System currently unavailable. Please contact an administrator.'}); });
    fetch('/api/v1/auth/me', { credentials: 'same-origin', signal: controller.signal })
      .then((r) => r.ok ? r.json() : null)
      .then((json) => { if(json?.data) setStaff(json.data); })
      .catch(() => {})
      .finally(() => { if(!controller.signal.aborted) setCheckingLogin(false); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!staff) { setSports([]); setOrganizations([]); setOrganizationState('loading'); return; }
    const controller=new AbortController();
    fetch('/api/v1/sports',{credentials:'same-origin',signal:controller.signal})
      .then(r=>r.ok?r.json():null)
      .then(result=>{ if(result?.data) setSports(result.data); })
      .catch(()=>{});
    if(staff.roles.some(r=>['REG','ADM'].includes(r))){
      setOrganizationState('loading');
      fetch('/api/v1/organizations',{credentials:'same-origin',signal:controller.signal})
        .then(r=>r.ok?r.json():null)
        .then(result=>{if(!result?.data)throw new Error('Could not load registered organizations.');setOrganizations(result.data);setOrganizationState('ready');})
        .catch(e=>{if(e.name!=='AbortError')setOrganizationState('error');});
    }
    return ()=>controller.abort();
  }, [staff?.id,refreshSports]);

  async function signIn(event) {
    event.preventDefault(); setError(''); setBusy(true);
    try {
      const response=await fetch('/api/v1/auth/login',{
        method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({email,password})
      });
      const data=await response.json();
      if(!response.ok) throw new Error(data?.error?.message||'Sign-in failed');
      setStaff(data.data); setPassword('');
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function signOut() {
    if(!staff) return;
    setError(''); setBusy(true);
    try {
      const response=await fetch('/api/v1/auth/logout',{
        method:'POST',credentials:'same-origin',headers:{'X-CSRF-Token':staff.csrfToken}
      });
      if(!response.ok) throw new Error('Could not sign out. Refresh and try again.');
      setStaff(null);
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }

  return (
    <>
    <a className="skip-link" href="#main-content">Skip to main content</a>
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark">M</div><div><strong>Maringo</strong><small>SPORTS CLUB</small></div></div>
        <div className="sidebar-section">WORKSPACE</div>
        <a className="nav-item active" href="#main-content"><span aria-hidden="true">◉</span> {staff?'Overview':'Staff sign-in'}</a>
        {staff && <>
          <div className="sidebar-section">YOUR WORK AREAS</div>
          <nav className="sidebar-nav" aria-label="Work areas">
            {workspaceLinks.length
              ? workspaceLinks.map(item=><a key={item.id} className="nav-item" href={`#${item.id}`}>{item.label}</a>)
              : <p className="sidebar-empty">No staff workspace for your assigned role. Ask an administrator.</p>}
          </nav>
        </>}
        <div className="sidebar-foot">Maringo County<br /><span>Youth sports and development</span></div>
      </aside>
      <main id="main-content" className="content" tabIndex={-1}>
        <header><span>Management workspace</span><span className="tag">STAFF WORKSPACE</span></header>
        <div className="main-body">
          <p className="eyebrow">MARINGO COUNTY · YOUTH DEVELOPMENT</p>
          <h1>Building a better way to manage sport.</h1>
          <p className="intro">A secure workspace for club registration, teams, events and fee collection, plus inventory and sales.</p>
          <div className="status-panel">
            <div className={`status-dot ${api.state}`} aria-hidden="true" />
            <div><strong>System availability</strong><p role="status" aria-live="polite">{api.state==='checking'?'Checking availability…':api.message}</p></div>
          </div>
          {!staff ? (
            <section className="auth-card" aria-label="Staff sign-in">
              <h2>Authorized staff sign-in</h2>
              <p>After PostgreSQL migrations, create your first administrator from the terminal with <code>npm run staff:create</code>.</p>
              {checkingLogin ? <p>Checking session…</p> : (
                <form onSubmit={signIn}>
                  <label htmlFor="email">Work email</label>
                  <input id="email" type="email" value={email} autoComplete="username" onChange={e=>setEmail(e.target.value)} required />
                  <label htmlFor="password">Password</label>
                  <input id="password" type="password" value={password} autoComplete="current-password" onChange={e=>setPassword(e.target.value)} required />
                  {error && <p className="auth-error" role="alert">{error}</p>}
                  <button disabled={busy}>{busy?'Signing in…':'Sign in'}</button>
                </form>
              )}
            </section>
          ) : (
            <>
              <section className="auth-card signed-in">
                <div><h2>Welcome, {staff.fullName}</h2><p>Signed in as {staff.email}. Roles: {staff.roles.join(', ') || 'No roles assigned'}.</p></div>
                <button onClick={signOut} disabled={busy}>{busy?'Signing out…':'Sign out'}</button>
              </section>
              {error && <p role="alert" className="auth-error">{error}</p>}
              <div className="section-heading"><div><h2>Operational areas</h2><p>Manage club membership, sports, events, store activity, equipment and reporting.</p></div><span className="count">6 areas</span></div>
              <div className="cards">
                {plannedModules.map(item=>(
                  <article className="module" key={item.title}>
                    <div className="module-top"><span className="module-num">{item.icon}</span></div>
                    <h3>{item.title}</h3><p>{item.description}</p>
                  </article>
                ))}
              </div>
              <div className="note"><strong>Sports catalogue</strong><p>{sports.length ? `${sports.length} verified sports available: ${sports.map(s=>s.name).join(', ')}.` : 'Unable to load the sports catalogue. Run migrations and verify your database connection.'}</p></div>
              {staff.roles.some(role=>['REG','ADM'].includes(role))&&<>
                {organizationState==='error'&&<p role="alert" className="auth-error">Registered organizations could not be loaded. Refresh the page or contact an administrator.</p>}
                <div id="workspace-registration" className="workspace-target"><RegistrationPanel staff={staff} sports={sports} organizations={organizations} organizationState={organizationState}
                  onOrganizationAdded={o=>{setOrganizations(items=>[...items,o].sort((a,b)=>a.name.localeCompare(b.name)));setOrganizationState('ready');}}
                  onCreated={()=>setRefreshMembers(n=>n+1)}/></div>
                <div id="workspace-group-intake" className="workspace-target"><GroupBatchPanel staff={staff} sports={sports} organizations={organizations} organizationState={organizationState} onCreated={()=>setRefreshMembers(n=>n+1)}/></div>
                <div id="workspace-directory" className="workspace-target"><MemberDirectory refresh={refreshMembers}/></div>
              </>}
              {staff.roles.some(role=>['ADM','MGT'].includes(role))&&<div id="workspace-guardian" className="workspace-target"><GuardianReviewPanel staff={staff} onUpdated={()=>setRefreshMembers(n=>n+1)}/></div>}
              {staff.roles.some(role=>['ADM','REG','FIN','MGT'].includes(role))&&<div id="workspace-payments" className="workspace-target"><PaymentPanel staff={staff} onUpdated={()=>setRefreshMembers(n=>n+1)}/></div>}
              {staff.roles.some(role=>['ADM','MGT','PAT'].includes(role))&&<div id="workspace-teams" className="workspace-target"><SportsTeamsPanel staff={staff} sports={sports} onPatronAssigned={()=>setRefreshSports(n=>n+1)}/></div>}
              {staff.roles.some(role=>['ADM','MGT','PAT','FIN'].includes(role))&&<div id="workspace-events" className="workspace-target"><EventsPanel staff={staff}/></div>}
              {staff.roles.some(role=>['ADM','STO','FIN','MGT'].includes(role))&&<div id="workspace-store" className="workspace-target"><StorePanel staff={staff}/></div>}
              {staff.roles.some(role=>['ADM','MGT','STO','FIN','PAT'].includes(role))&&<div id="workspace-equipment" className="workspace-target"><EquipmentPanel staff={staff}/></div>}
              {staff.roles.some(role=>['ADM','MGT','FIN','REG','STO'].includes(role))&&<div id="workspace-reports" className="workspace-target"><ReportsPanel staff={staff}/></div>}
            </>
          )}
          <footer>MSCMS</footer>
        </div>
      </main>
    </div>
    </>
  );
}
