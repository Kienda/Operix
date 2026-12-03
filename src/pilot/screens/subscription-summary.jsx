import React,{useState} from 'react';
import {gt} from '../guinea-i18n.js';
import {getLanguage} from '../i18n.js';
import {api} from '../api.js';
import {StateView,useResource} from '../ui.jsx';
import {InquiryForm} from '../commercial-acquisition.jsx';
export default function SubscriptionSummary({data,session}){
 const [upgrade,setUpgrade]=useState(false),notices=useResource(()=>api('/billing/notifications'),[]),[error,setError]=useState('');
 const agreement=data.subscription?.agreement;
 const format=(n)=>new Intl.NumberFormat(getLanguage()==='fr'?'fr-GN':'en-GN',{maximumFractionDigits:data.subscription?.currency==='GNF'?0:2}).format(n);
 return <><section className="px-card lx-card"><h2>{gt('agreement')}</h2><p>{agreement?.planName??data.subscription?.plan.name}</p>{agreement&&<p>{format(agreement.amount)} {agreement.currency} / {agreement.periodMonths} {getLanguage()==='fr'?'mois':'months'}</p>}<p>{gt('outstanding')}: {format(data.outstanding)} {data.subscription?.currency}</p><p>{gt('renewal')}: {data.subscription?.endsAt?.slice(0,10)??'—'}</p><h3>{gt('usage')}</h3><p>{data.usage.users} / {data.entitlements?.maxUsers??'∞'} {gt('users')}</p><p>{data.usage.establishments} / {data.entitlements?.maxBranches??'∞'} {gt('branches')}</p><h3>{gt('enabledModules')}</h3><p>{data.entitlements?.features.join(', ')??'—'}</p><p>{gt('agreementNote')}</p>{data.supportEmail?<a href={`mailto:${data.supportEmail}`}>{gt('contactTeam')}</a>:<p>{gt('noSupport')}</p>}
  {session.permissions.includes('billing.submit')&&<button className="px-btn px-btn-secondary" onClick={()=>setUpgrade(v=>!v)}>{gt('upgrade')}</button>}
  {upgrade&&<InquiryForm selection={{kind:'UPGRADE',plan:'professional'}} upgrade companyName={session.organization?.name??''}/>}
  <h3>{gt('history')}</h3><ul>{data.history.map((h,i)=><li key={i}>{h.createdAt.slice(0,10)} · {h.action} · {h.toStatus}</li>)}</ul></section>
  <section className="px-card lx-card"><h2>{gt('notifications')}</h2>{error&&<p role="alert">{error}</p>}<StateView resource={notices}>{result=><><label><input type="checkbox" checked={result.emailEnabled} onChange={async e=>{try{await api('/billing/notifications/preferences',{method:'PUT',body:{emailEnabled:e.target.checked}});notices.reload();}catch(err){setError(err.message);}}}/>{gt('emailPreference')}</label><ul>{result.notifications.map(n=><li key={n.id}>{n.createdAt.slice(0,10)} · {n.name}</li>)}</ul></>}</StateView></section>
 </>;
}
