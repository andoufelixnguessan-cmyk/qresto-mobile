"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

type Plan = { id:string; name:string; monthly_price_xof:number; annual_price_xof:number; description:string|null; is_active:boolean; features:string[] };
type Restaurant = { id:string; name:string; phone:string|null; address:string|null; created_at:string; is_active:boolean };
type Subscription = { id:string; restaurant_id:string; plan_id:string; status:string; amount_xof:number; billing_cycle:string; trial_ends_at:string|null; current_period_ends_at:string|null; created_at:string };
type Payment = { id:string; restaurant_id:string|null; amount_xof:number; method:string; status:string; provider_reference:string|null; created_at:string };
type Account = { id:string; email:string; full_name:string; created_at:string; last_sign_in_at:string|null; restaurant_names:string[]; is_admin:boolean };

const money=(v:number)=>new Intl.NumberFormat("fr-FR").format(v||0)+" FCFA";
const date=(v:string|null)=>v?new Date(v).toLocaleDateString("fr-FR"):"—";

export default function Home(){
  const [supabase,setSupabase]=useState<SupabaseClient|null>(null);
  const [session,setSession]=useState<any>(null);
  const [email,setEmail]=useState(""); const [password,setPassword]=useState("");
  const [loading,setLoading]=useState(true); const [busy,setBusy]=useState(false);
  const [error,setError]=useState(""); const [notice,setNotice]=useState("");
  const [allowed,setAllowed]=useState(false); const [adminRole,setAdminRole]=useState(""); const [section,setSection]=useState("Vue générale");
  const [plans,setPlans]=useState<Plan[]>([]); const [restaurants,setRestaurants]=useState<Restaurant[]>([]);
  const [subscriptions,setSubscriptions]=useState<Subscription[]>([]); const [payments,setPayments]=useState<Payment[]>([]);
  const [accounts,setAccounts]=useState<Account[]>([]); const [deletingAccount,setDeletingAccount]=useState<string|null>(null); const [deletingRestaurant,setDeletingRestaurant]=useState<string|null>(null);
  const [search,setSearch]=useState(""); const [accountSearch,setAccountSearch]=useState("");

  useEffect(()=>{
    const url=process.env.NEXT_PUBLIC_SUPABASE_URL, key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if(!url||!key){setError("Variables Supabase manquantes dans les secrets GitHub Actions.");setLoading(false);return;}
    const client=createClient(url,key); setSupabase(client);
    client.auth.getSession().then(({data})=>{setSession(data.session);setLoading(false);});
    const {data:{subscription}}=client.auth.onAuthStateChange((_event,next)=>setSession(next));
    return ()=>subscription.unsubscribe();
  },[]);

  async function signIn(e:FormEvent){
    e.preventDefault(); if(!supabase)return; setBusy(true);setError("");
    const {error}=await supabase.auth.signInWithPassword({email,password});
    if(error)setError("Connexion impossible : vérifie ton adresse et ton mot de passe.");
    setBusy(false);
  }
  async function loadData(){
    if(!supabase||!session?.user)return;
    setBusy(true);setError("");
    const {data:admin,error:adminError}=await supabase.from("platform_admins").select("role,is_active").eq("user_id",session.user.id).maybeSingle();
    if(adminError||!admin?.is_active){setAllowed(false);setError("Ce compte n’a pas encore été autorisé comme administrateur QRESTO.");setBusy(false);return;}
    setAllowed(true);setAdminRole(admin.role);
    const [p,r,s,pay]=await Promise.all([
      supabase.from("subscription_plans").select("*").order("sort_order"),
      supabase.from("restaurants").select("id,name,phone,address,created_at,is_active").order("created_at",{ascending:false}),
      supabase.from("subscriptions").select("*").order("created_at",{ascending:false}),
      supabase.from("payments").select("*").order("created_at",{ascending:false}).limit(100)
    ]);
    let accountResult:{data:any;error:any}={data:{users:[]},error:null};
    if(admin.role==="super_admin")accountResult=await supabase.functions.invoke("qresto-admin-accounts",{body:{action:"list"}});
    if(p.error||r.error||s.error||pay.error||accountResult.error){setError("Certaines données n’ont pas pu être chargées. Vérifie les droits d’accès.");}
    setPlans(p.data||[]);setRestaurants(r.data||[]);setSubscriptions(s.data||[]);setPayments(pay.data||[]);setAccounts((accountResult.data?.users||[]) as Account[]);
    setBusy(false);
  }
  useEffect(()=>{if(session&&supabase)void loadData();else setAllowed(false);},[session,supabase]);

  async function savePlan(plan:Plan){
    if(!supabase)return;setBusy(true);setNotice("");setError("");
    const {error}=await supabase.from("subscription_plans").update({
      monthly_price_xof:plan.monthly_price_xof,annual_price_xof:plan.annual_price_xof,
      description:plan.description,is_active:plan.is_active,updated_at:new Date().toISOString()
    }).eq("id",plan.id);
    if(error)setError("Impossible d’enregistrer ce tarif.");else setNotice("Tarif "+plan.name+" mis à jour.");
    await loadData();
  }
  async function updatePayment(payment:Payment,status:"confirmed"|"rejected"){
    if(!supabase)return;setBusy(true);setError("");setNotice("");
    const {error}=await supabase.from("payments").update({status,paid_at:status==="confirmed"?new Date().toISOString():null,updated_at:new Date().toISOString()}).eq("id",payment.id);
    if(error)setError("Mise à jour du paiement impossible.");
    else {
      if(status==="confirmed"&&payment.restaurant_id){
        const sub=subscriptions.find(x=>x.restaurant_id===payment.restaurant_id);
        if(sub) await supabase.from("subscriptions").update({status:"active",amount_xof:payment.amount_xof,current_period_starts_at:new Date().toISOString(),current_period_ends_at:new Date(Date.now()+(sub?.billing_cycle==="annual"?365:30)*86400000).toISOString(),updated_at:new Date().toISOString()}).eq("id",sub.id);
      }
      setNotice(status==="confirmed"?"Paiement confirmé.":"Paiement rejeté.");
    }
    await loadData();
  }
  async function deleteAccount(account:Account){
    if(!supabase||account.is_admin)return;
    const restaurantCount=account.restaurant_names.length;
    const warning="Supprimer définitivement le compte "+(account.email||account.full_name||"sélectionné")+" ?\n\n"+
      "Cette action supprimera aussi "+restaurantCount+" établissement(s) associé(s), leurs menus, tables, photos et commandes.\n\n"+
      "Les paiements et factures seront conservés dans l’historique comptable. Cette suppression est irréversible.";
    if(!window.confirm(warning))return;
    setDeletingAccount(account.id);setError("");setNotice("");
    const {data,error}=await supabase.functions.invoke("qresto-admin-accounts",{body:{action:"delete",userId:account.id}});
    if(error||data?.error){setError(data?.error||"La suppression du compte a échoué.");}
    else{setNotice("Compte supprimé. "+(data?.deletedRestaurants||0)+" établissement(s) associé(s) supprimé(s).");}
    setDeletingAccount(null);
    await loadData();
  }
  async function deleteRestaurant(restaurant:Restaurant){
    if(!supabase)return;
    const warning="Supprimer définitivement l’établissement « "+restaurant.name+" » ?\\n\\n"+
      "Cette action supprimera ses menus, catégories, tables, photos, commandes et abonnement.\\n"+
      "Les paiements et factures seront conservés dans l’historique comptable, sans rattachement à cet établissement.\\n\\n"+
      "Ton compte utilisateur et les autres établissements ne seront pas touchés. Cette action est irréversible.";
    if(!window.confirm(warning))return;
    setDeletingRestaurant(restaurant.id);setError("");setNotice("");
    const {data,error}=await supabase.functions.invoke("qresto-admin-restaurants",{body:{action:"delete",restaurantId:restaurant.id}});
    if(error||data?.error)setError(data?.error||"La suppression de l’établissement a échoué.");
    else setNotice("Établissement « "+restaurant.name+" » supprimé. Ton compte et les autres établissements sont conservés.");
    setDeletingRestaurant(null);
    await loadData();
  }
  async function changeSubscription(sub:Subscription,status:string){
    if(!supabase)return;setBusy(true);
    const {error}=await supabase.from("subscriptions").update({status,updated_at:new Date().toISOString()}).eq("id",sub.id);
    if(error)setError("Impossible de modifier cet abonnement.");else setNotice("Abonnement mis à jour.");
    await loadData();
  }
  async function logout(){await supabase?.auth.signOut();setSession(null);setAllowed(false);}
  const revenue=payments.filter(p=>p.status==="confirmed").reduce((n,p)=>n+p.amount_xof,0);
  const active=subscriptions.filter(s=>s.status==="active").length;
  const trial=subscriptions.filter(s=>s.status==="trialing").length;
  const filteredRestaurants=restaurants.filter(r=>(r.name+" "+(r.phone||"")).toLowerCase().includes(search.toLowerCase()));
  const filteredAccounts=accounts.filter(a=>(a.email+" "+a.full_name+" "+a.restaurant_names.join(" ")).toLowerCase().includes(accountSearch.toLowerCase()));
  const restaurantName=(id:string|null)=>restaurants.find(r=>r.id===id)?.name||"Établissement";
  const nav=["Vue générale","Restaurants",...(adminRole==="super_admin"?["Comptes"]:[]),"Abonnements","Paiements","Tarifs"];
  if(loading)return <main className="center"><div className="loader"/><p>Ouverture de QRESTO Super Admin…</p></main>;
  if(!session)return <main className="login-wrap"><div className="login-card"><div className="brand"><img className="brand-logo" src="../assets/qresto-logo.svg" alt="Q-Resto"/><div><b>Q-Resto</b><small>SUPER ADMIN</small></div></div><p className="eyebrow">ESPACE DE CONTRÔLE</p><h1>Bienvenue.</h1><p className="muted">Connecte-toi pour piloter la plateforme QRESTO.</p><form onSubmit={signIn}><label>Adresse e-mail</label><input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="admin@qresto.ci"/><label>Mot de passe</label><input type="password" value={password} onChange={e=>setPassword(e.target.value)} required placeholder="••••••••"/><button className="primary" disabled={busy}>{busy?"Connexion…":"Se connecter"}</button></form>{error&&<p className="error">{error}</p>}<p className="tiny">Accès réservé aux administrateurs autorisés.</p></div></main>;
  if(!allowed)return <main className="center"><div className="restricted"><div className="brand-mark">Q</div><h1>Accès non autorisé</h1><p>{error||"Ce compte ne possède pas les droits Super Admin."}</p><button className="outline" onClick={logout}>Se déconnecter</button></div></main>;

  return <main className="shell">
    <aside className="sidebar"><div className="brand"><img className="brand-logo" src="../assets/qresto-logo.svg" alt="Q-Resto"/><div><b>Q-Resto</b><small>SUPER ADMIN</small></div></div><div className="side-label">PLATEFORME</div><nav>{nav.map(n=><button key={n} className={section===n?"nav active":"nav"} onClick={()=>setSection(n)}><span>{({ "Vue générale":"◫","Restaurants":"⌂","Comptes":"♙","Abonnements":"▤","Paiements":"↗","Tarifs":"◇"} as Record<string,string>)[n]}</span>{n}</button>)}</nav><div className="side-bottom"><div className="online-dot"/> Système connecté<button className="logout" onClick={logout}>↪ Déconnexion</button></div></aside>
    <section className="content"><header className="topbar"><div><p className="eyebrow">CENTRE DE PILOTAGE</p><h1>{section}</h1></div><div className="top-user"><span className="avatar">{(session.user.email||"A")[0].toUpperCase()}</span><div><b>Super Admin</b><small>{session.user.email}</small></div></div></header>
    {error&&<div className="alert error">{error}</div>}{notice&&<div className="alert success">{notice}</div>}
    {section==="Vue générale"&&<><div className="welcome"><div><p className="eyebrow">VOTRE ACTIVITÉ EN UN COUP D’ŒIL</p><h2>Simplifiez. Commandez. Savourez.</h2><p>La performance de votre réseau de restaurants, en temps réel.</p></div><div className="welcome-orb">Q</div></div><div className="stats"><Stat label="Restaurants" value={restaurants.length}/><Stat label="Abonnements actifs" value={active}/><Stat label="Essais gratuits" value={trial}/><Stat label="Paiements confirmés" value={money(revenue)}/></div><div className="panel"><div className="panel-head"><div><h3>Derniers établissements</h3><p>Les restaurants récemment inscrits sur QRESTO.</p></div><button className="text-btn" onClick={()=>setSection("Restaurants")}>Tout voir →</button></div><div className="table-wrap"><table><thead><tr><th>Restaurant</th><th>Téléphone</th><th>Inscription</th><th>Statut</th></tr></thead><tbody>{restaurants.slice(0,6).map(r=><tr key={r.id}><td className="strong">{r.name}</td><td>{r.phone||"—"}</td><td>{date(r.created_at)}</td><td><span className={r.is_active?"pill green":"pill gray"}>{r.is_active?"Actif":"Inactif"}</span></td></tr>)}</tbody></table>{!restaurants.length&&<Empty/>}</div></div></>}
    {section==="Restaurants"&&<div className="panel"><div className="panel-head"><div><h3>Établissements inscrits</h3><p>{restaurants.length} restaurant(s) dans la plateforme. Supprime un établissement sans supprimer le compte propriétaire.</p></div><input className="search" placeholder="Rechercher un restaurant…" value={search} onChange={e=>setSearch(e.target.value)}/></div><div className="table-wrap"><table><thead><tr><th>Nom</th><th>Téléphone</th><th>Adresse</th><th>Inscription</th><th>Statut</th><th>Action</th></tr></thead><tbody>{filteredRestaurants.map(r=><tr key={r.id}><td className="strong">{r.name}</td><td>{r.phone||"—"}</td><td>{r.address||"—"}</td><td>{date(r.created_at)}</td><td><span className={r.is_active?"pill green":"pill gray"}>{r.is_active?"Actif":"Inactif"}</span></td><td><button className="danger-button" disabled={!!deletingRestaurant} onClick={()=>deleteRestaurant(r)}>{deletingRestaurant===r.id?"Suppression…":"Supprimer"}</button></td></tr>)}</tbody></table>{!filteredRestaurants.length&&<Empty/>}</div></div>}
    {section==="Comptes"&&<div className="panel"><div className="panel-head"><div><h3>Comptes utilisateurs</h3><p>{accounts.length} compte(s) enregistré(s). Les comptes administrateurs sont protégés.</p></div><input className="search" placeholder="Rechercher par e-mail, nom ou restaurant…" value={accountSearch} onChange={e=>setAccountSearch(e.target.value)}/></div><div className="table-wrap"><table><thead><tr><th>Utilisateur</th><th>Inscription</th><th>Dernière connexion</th><th>Établissements associés</th><th>Action</th></tr></thead><tbody>{filteredAccounts.map(account=><tr key={account.id}><td><div className="account-user"><span className="account-avatar">{(account.full_name||account.email||"U")[0].toUpperCase()}</span><span><b>{account.full_name||"Utilisateur"}</b><small>{account.email||"Adresse e-mail indisponible"}</small></span></div></td><td>{date(account.created_at)}</td><td>{date(account.last_sign_in_at)}</td><td>{account.restaurant_names.length?account.restaurant_names.join(", "):"Aucun établissement"}</td><td>{account.is_admin?<span className="pill blue">Administrateur protégé</span>:<button className="danger-button" disabled={deletingAccount===account.id||!!deletingAccount} onClick={()=>deleteAccount(account)}>{deletingAccount===account.id?"Suppression…":"Supprimer le compte"}</button>}</td></tr>)}</tbody></table>{!filteredAccounts.length&&<Empty/>}</div></div>}
    {section==="Abonnements"&&<div className="panel"><div className="panel-head"><div><h3>Gestion des abonnements</h3><p>Suivi des essais, activations et suspensions.</p></div></div><div className="table-wrap"><table><thead><tr><th>Restaurant</th><th>Offre</th><th>Statut</th><th>Montant</th><th>Fin de période</th><th>Action</th></tr></thead><tbody>{subscriptions.map(s=><tr key={s.id}><td className="strong">{restaurantName(s.restaurant_id)}</td><td>{plans.find(p=>p.id===s.plan_id)?.name||s.plan_id}</td><td><span className={"pill "+(s.status==="active"?"green":s.status==="trialing"?"blue":"gray")}>{s.status}</span></td><td>{money(s.amount_xof)}</td><td>{date(s.trial_ends_at||s.current_period_ends_at)}</td><td><select value={s.status} onChange={e=>changeSubscription(s,e.target.value)}><option value="trialing">Essai</option><option value="active">Actif</option><option value="past_due">En retard</option><option value="suspended">Suspendu</option><option value="expired">Expiré</option><option value="cancelled">Annulé</option></select></td></tr>)}</tbody></table>{!subscriptions.length&&<Empty/>}</div></div>}
    {section==="Paiements"&&<div className="panel"><div className="panel-head"><div><h3>Transactions</h3><p>Validation manuelle des paiements et suivi des transactions.</p></div></div><div className="table-wrap"><table><thead><tr><th>Restaurant</th><th>Montant</th><th>Moyen</th><th>Référence</th><th>Date</th><th>Statut / action</th></tr></thead><tbody>{payments.map(p=><tr key={p.id}><td className="strong">{restaurantName(p.restaurant_id)}</td><td>{money(p.amount_xof)}</td><td>{p.method.replaceAll("_"," ")}</td><td>{p.provider_reference||"—"}</td><td>{date(p.created_at)}</td><td>{p.status==="pending"||p.status==="submitted"?<div className="actions"><button className="approve" onClick={()=>updatePayment(p,"confirmed")}>Confirmer</button><button className="reject" onClick={()=>updatePayment(p,"rejected")}>Rejeter</button></div>:<span className={"pill "+(p.status==="confirmed"?"green":"gray")}>{p.status}</span>}</td></tr>)}</tbody></table>{!payments.length&&<Empty/>}</div></div>}
    {section==="Tarifs"&&<div className="plans-grid">{plans.map(plan=><PlanEditor key={plan.id} plan={plan} onSave={savePlan}/>)}</div>}
    <footer>QRESTO Super Admin <span>•</span> Console privée de gestion</footer>
    </section>
  </main>;
}
function Stat({label,value}:{label:string;value:string|number}){return <div className="stat"><span>{label}</span><strong>{value}</strong><small>Vue globale de la plateforme</small></div>}
function Empty(){return <div className="empty">Aucune donnée à afficher pour le moment.</div>}
function PlanEditor({plan,onSave}:{plan:Plan;onSave:(p:Plan)=>void}){
 const [monthly,setMonthly]=useState(String(plan.monthly_price_xof));const [annual,setAnnual]=useState(String(plan.annual_price_xof));const [active,setActive]=useState(plan.is_active);
 useEffect(()=>{setMonthly(String(plan.monthly_price_xof));setAnnual(String(plan.annual_price_xof));setActive(plan.is_active);},[plan]);
 return <div className="plan-card"><div className="plan-top"><span className="plan-icon">◇</span><span className={active?"pill green":"pill gray"}>{active?"En vente":"Désactivé"}</span></div><h3>{plan.name}</h3><p>{plan.description}</p><label>Prix mensuel (FCFA)</label><input type="number" min="0" value={monthly} onChange={e=>setMonthly(e.target.value)}/><label>Prix annuel (FCFA)</label><input type="number" min="0" value={annual} onChange={e=>setAnnual(e.target.value)}/><label className="toggle"><input type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/> Offre disponible</label><button className="primary" onClick={()=>onSave({...plan,monthly_price_xof:Number(monthly),annual_price_xof:Number(annual),is_active:active})}>Enregistrer les tarifs</button></div>;
}