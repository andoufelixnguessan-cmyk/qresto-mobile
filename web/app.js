import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import QRCode from "https://esm.sh/qrcode@1.5.4";

const CONFIG = window.QRESTO_CONFIG || {};
const SUPABASE_URL = CONFIG.supabaseUrl || "";
const SUPABASE_KEY = CONFIG.supabaseKey || "";
const CLIENT_MENU_URL = CONFIG.clientMenuUrl || "https://qresto-app-filiaxroymen10-7966.vercel.app";
const supabase = SUPABASE_URL && SUPABASE_KEY ? createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
}) : null;

const state = {
  session: null, restaurant: null, view: "dashboard", orders: [], products: [],
  categories: [], tables: [], orderFilter: "new", editingProduct: null, channel: null,
  busy: false
};
const $ = (selector, root=document) => root.querySelector(selector);
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money = value => new Intl.NumberFormat("fr-FR").format(Number(value || 0)) + " FCFA";
const dateTime = value => new Date(value).toLocaleString("fr-FR",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"});
const dateOnly = value => new Date(value).toLocaleDateString("fr-FR",{day:"2-digit",month:"long",year:"numeric"});
const statusLabels = {awaiting_payment:"À payer",paid:"Payée",accepted:"Acceptée",preparing:"En préparation",ready:"Prête",completed:"Terminée",rejected:"Refusée",cancelled:"Annulée"};
const statusClass = value => ["completed","ready"].includes(value)?"status-done":["rejected","cancelled"].includes(value)?"status-cancel":["accepted","preparing"].includes(value)?"status-progress":"status-new";
const statusLabel = value => statusLabels[value] || value;
const orderContext = order => order.service_type==="delivery"?"Livraison":order.service_type==="takeaway"?"À emporter":state.tables.find(t=>t.id===order.table_id)?.table_name||"Sur place";
const activeOrders = () => state.orders.filter(o=>!["completed","rejected","cancelled"].includes(o.status));
const newOrders = () => state.orders.filter(o=>["awaiting_payment","paid"].includes(o.status));
const acceptedOrders = () => state.orders.filter(o=>["accepted","preparing","ready"].includes(o.status));
const closedOrders = () => state.orders.filter(o=>["completed","rejected","cancelled"].includes(o.status));
let toastTimer;

function toast(message, type="success") {
  const node=$("#toast"); node.textContent=message; node.className="toast show"+(type==="error"?" error":"");
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>node.className="toast",3600);
}
function setMessage(message, success=false) {
  const node=$("#auth-message"); node.textContent=message; node.className="form-message"+(success?" success":"");
}
function showScreen(name) {
  $("#auth-screen").classList.toggle("hidden",name!=="auth");
  $("#setup-screen").classList.toggle("hidden",name!=="setup");
  $("#app-shell").classList.toggle("hidden",name!=="app");
}
function initials(value) { return (String(value||"Q").trim()[0]||"Q").toUpperCase(); }

async function boot() {
  if(!supabase) {
    showScreen("auth");
    $("#auth-title").textContent="Connexion à configurer.";
    $("#auth-description").textContent="La configuration Supabase du site web n'a pas été trouvée. Vérifiez les secrets de déploiement NEXT_PUBLIC_SUPABASE_URL et NEXT_PUBLIC_SUPABASE_ANON_KEY.";
    $("#auth-submit").disabled=true;
    return;
  }
  const {data,error}=await supabase.auth.getSession();
  if(error) toast(error.message,"error");
  state.session=data.session;
  supabase.auth.onAuthStateChange((_event,session)=>{
    state.session=session;
    if(!session){state.restaurant=null;cleanupRealtime();showScreen("auth");}
    else void openWorkspace();
  });
  if(state.session) await openWorkspace(); else showScreen("auth");
}
async function openWorkspace() {
  if(!state.session?.user) return showScreen("auth");
  showScreen("app");
  $("#user-email").textContent=state.session.user.email||"Compte QRESTO";
  $("#user-avatar").textContent=initials(state.session.user.email);
  $("#topbar-avatar").textContent=initials(state.session.user.email);
  await loadWorkspace();
}
async function loadWorkspace() {
  if(!supabase||!state.session?.user?.id) return;
  $("#workspace-content").innerHTML='<div class="loading-state"><span class="spinner"></span><p>Actualisation de votre espace…</p></div>';
  const {data:member,error:memberError}=await supabase.from("restaurant_members")
    .select("restaurant_id,role,restaurants(id,name,slug,address,phone,currency)")
    .eq("user_id",state.session.user.id).limit(1).maybeSingle();
  if(memberError){toast("Impossible de charger votre restaurant : "+memberError.message,"error");return;}
  const restaurant=member?.restaurants;
  if(!restaurant){state.restaurant=null;showScreen("setup");return;}
  state.restaurant=restaurant;
  const [orders,products,tables,categories]=await Promise.all([
    supabase.from("orders").select("id,order_number,customer_name,customer_note,status,total_xof,created_at,table_id,service_type,customer_phone,delivery_address").eq("restaurant_id",restaurant.id).order("created_at",{ascending:false}).limit(100),
    supabase.from("products").select("id,name,description,image_url,price_xof,is_available,category_id").eq("restaurant_id",restaurant.id).order("sort_order"),
    supabase.from("restaurant_tables").select("id,table_name,capacity,qr_token,is_active").eq("restaurant_id",restaurant.id).order("created_at"),
    supabase.from("categories").select("id,name,sort_order,is_active").eq("restaurant_id",restaurant.id).order("sort_order")
  ]);
  const failed=[orders,products,tables,categories].find(x=>x.error);
  if(failed){toast("Chargement incomplet : "+failed.error.message,"error");return;}
  state.orders=(orders.data||[]).reverse();state.products=products.data||[];state.tables=tables.data||[];state.categories=categories.data||[];
  $("#sidebar-restaurant-name").textContent=restaurant.name;
  $("#restaurant-avatar").textContent=initials(restaurant.name);
  updateNavCount(); subscribeRealtime(); render();
}
function updateNavCount(){
  const count=newOrders().length,node=$("#nav-orders-count");
  node.textContent=count;node.classList.toggle("hidden",!count);
}
function cleanupRealtime(){if(state.channel){supabase.removeChannel(state.channel);state.channel=null;}}
function subscribeRealtime(){
  cleanupRealtime();if(!state.restaurant)return;
  state.channel=supabase.channel("qresto-web-orders-"+state.restaurant.id)
    .on("postgres_changes",{event:"*",schema:"public",table:"orders",filter:"restaurant_id=eq."+state.restaurant.id},()=>void loadWorkspace())
    .subscribe();
}
function setView(view){
  state.view=view;
  document.querySelectorAll(".nav-link").forEach(button=>button.classList.toggle("active",button.dataset.view===view));
  const titles={dashboard:"Tableau de bord",orders:"Commandes",menu:"Menu digital",tables:"Tables & QR codes",restaurant:"Mon restaurant"};
  $("#page-title").textContent=titles[view]||"QRESTO";
  render();
}
function pageIntro(title,description,eyebrow="VOTRE ESPACE QRESTO",action=""){
  return '<div class="page-intro"><div><div class="eyebrow">'+esc(eyebrow)+'</div><h2>'+esc(title)+'</h2><p>'+esc(description)+'</p></div>'+action+'</div>';
}
function empty(title,description){
  return '<div class="empty-state"><strong>'+esc(title)+'</strong>'+esc(description)+'</div>';
}
function orderRow(order,compact=false){
  return '<div class="order-row"><div class="order-symbol">#'+esc(order.order_number)+'</div><div class="order-main"><b>'+esc(order.customer_name||"Client")+' · '+esc(orderContext(order))+'</b><small>'+esc(dateTime(order.created_at))+' · <span class="status-pill '+statusClass(order.status)+'">'+esc(statusLabel(order.status))+'</span></small></div><div class="order-side"><b>'+money(order.total_xof)+'</b><small>'+(!compact?'<button class="link-button" data-action="order-details" data-id="'+esc(order.id)+'">Voir le détail</button>':"")+'</small></div></div>';
}
function renderDashboard(){
  const today=new Date().toDateString();
  const totalToday=state.orders.filter(o=>new Date(o.created_at).toDateString()===today&&!["rejected","cancelled"].includes(o.status)).reduce((sum,o)=>sum+Number(o.total_xof||0),0);
  return '<section class="welcome-banner"><div><div class="eyebrow">VOTRE ACTIVITÉ EN UN COUP D’ŒIL</div><h2>'+esc(state.restaurant.name)+'</h2><p>Suivez votre service, vos commandes et votre menu en toute simplicité.</p></div><div class="welcome-emblem">Q</div></section>'+
  '<section class="stats-grid">'+
  statCard("Commandes actives",activeOrders().length,"≋","En cours de traitement")+
  statCard("Chiffre du jour",money(totalToday),"↗","Commandes non annulées")+
  statCard("Articles au menu",state.products.length,"▤","Produits enregistrés")+
  statCard("Tables équipées",state.tables.filter(t=>t.is_active).length,"▦","QR codes actifs")+
  '</section><section class="dashboard-grid"><div class="panel"><div class="panel-heading"><div><h3>Commandes récentes</h3><p>Les dernières commandes reçues par votre restaurant.</p></div><button class="link-button" data-action="goto" data-view="orders">Toutes les commandes →</button></div><div class="order-list">'+(state.orders.length?state.orders.slice(-6).map(o=>orderRow(o)).join(""):empty("Aucune commande pour le moment","Les commandes envoyées par vos clients apparaîtront ici."))+'</div></div>'+
  '<div><div class="panel"><div class="panel-heading"><div><h3>Accès rapides</h3><p>Les outils essentiels de votre service.</p></div></div><div class="quick-grid">'+
  quickCard("menu","▤","Menu digital","Gérer vos articles")+quickCard("tables","▦","Tables & QR codes","Créer vos QR codes")+quickCard("orders","≋","Commandes","Suivre le service")+quickCard("restaurant","⚙","Restaurant","Modifier vos infos")+
  '</div></div><div class="panel"><div class="panel-heading"><div><h3>État de votre espace</h3><p>Votre établissement est prêt à recevoir des commandes.</p></div></div><div class="connection-state"><i></i><span>Synchronisation active avec QRESTO</span></div></div></div></section>';
}
function statCard(label,value,icon,note){return '<article class="stat-card"><div class="stat-top"><span>'+esc(label)+'</span><span class="stat-icon">'+icon+'</span></div><strong class="stat-value">'+esc(value)+'</strong><span class="stat-note">'+esc(note)+'</span></article>';}
function quickCard(view,icon,title,description){return '<button class="quick-card" data-action="goto" data-view="'+view+'"><span class="quick-icon">'+icon+'</span><span><b>'+title+'</b><small>'+description+'</small></span></button>';}
function renderOrders(){
  const orders=state.orderFilter==="new"?newOrders():state.orderFilter==="accepted"?acceptedOrders():closedOrders();
  const tabs=[["new","Nouvelles",newOrders().length],["accepted","Acceptées",acceptedOrders().length],["closed","Terminées",closedOrders().length]];
  return pageIntro("Suivi des commandes","Retrouvez chaque commande selon son avancement. Les nouvelles commandes se synchronisent automatiquement.")+
  '<div class="toolbar"><div class="tabs">'+tabs.map(([key,label,count])=>'<button class="tab-button '+(state.orderFilter===key?"active":"")+'" data-action="order-filter" data-filter="'+key+'">'+label+' · '+count+'</button>').join("")+'</div><span class="live-indicator"><i></i> Actualisation en direct</span></div>'+
  '<div class="panel"><div class="order-list">'+(orders.length?orders.map(o=>'<div class="order-row"><div class="order-symbol">#'+esc(o.order_number)+'</div><div class="order-main"><b>'+esc(o.customer_name||"Client")+'</b><small>'+esc(dateTime(o.created_at))+' · '+esc(orderContext(o))+' · <span class="status-pill '+statusClass(o.status)+'">'+esc(statusLabel(o.status))+'</span></small></div><div class="order-side"><b>'+money(o.total_xof)+'</b><small><button class="link-button" data-action="order-details" data-id="'+esc(o.id)+'">Détails</button></small></div><div class="table-actions">'+nextStatusButton(o)+'</div></div>').join(""):empty("Aucune commande dans cette catégorie","Les commandes apparaîtront ici dès qu'un client aura passé commande."))+'</div></div>';
}
function nextStatusButton(order){
  const next={awaiting_payment:"accepted",paid:"accepted",accepted:"preparing",preparing:"ready",ready:"completed"}[order.status];
  if(!next)return "";
  const labels={accepted:"Accepter",preparing:"Démarrer",ready:"Marquer prête",completed:"Terminer"};
  return '<button class="small-button primary" data-action="order-status" data-id="'+esc(order.id)+'" data-status="'+next+'">'+labels[next]+'</button>';
}
function renderMenu(){
  const categories=state.categories.map(c=>'<span class="category-chip">'+esc(c.name)+'</span>').join("")||'<span class="stat-note">Aucune catégorie créée.</span>';
  const cards=state.products.map(p=>'<article class="product-card"><div class="product-thumb">'+(p.image_url?'<img src="'+esc(p.image_url)+'" alt="'+esc(p.name)+'">':"▤")+'</div><div class="product-info"><h4>'+esc(p.name)+'</h4><p>'+esc(p.description||"Aucune description")+'</p><span class="product-price">'+money(p.price_xof)+'</span><div><span class="status-pill '+(p.is_available?"status-done":"status-cancel")+'">'+(p.is_available?"Disponible":"Indisponible")+'</span></div><div class="product-actions"><button class="small-button" data-action="edit-product" data-id="'+esc(p.id)+'">Modifier</button><button class="small-button" data-action="toggle-product" data-id="'+esc(p.id)+'">'+(p.is_available?"Masquer":"Activer")+'</button><button class="small-button danger" data-action="delete-product" data-id="'+esc(p.id)+'">Supprimer</button></div></div></article>').join("");
  const p=state.editingProduct||{name:"",description:"",price_xof:"",category_id:""};
  return pageIntro("Menu digital","Créez et gérez les plats, boissons et catégories visibles par vos clients.","VOTRE CARTE")+
  '<div class="menu-layout"><div><div class="panel"><div class="panel-heading"><div><h3>Vos articles · '+state.products.length+'</h3><p>Les articles indisponibles restent dans votre espace, mais ne sont plus proposés.</p></div></div><div class="product-grid">'+(cards||empty("Votre menu est vide","Ajoutez votre premier article à l'aide du formulaire."))+'</div></div></div>'+
  '<div><div class="panel form-panel"><h3>'+(state.editingProduct?"Modifier l’article":"Ajouter un article")+'</h3><form id="product-form" class="form-stack"><label class="field">Nom de l’article<input name="name" required maxlength="100" value="'+esc(p.name)+'" placeholder="Ex. Poulet braisé"></label><label class="field">Description<textarea name="description" placeholder="Décrivez votre article">'+esc(p.description||"")+'</textarea></label><label class="field">Photo de l’article<input name="image" type="file" accept="image/*"></label>'+(p.image_url?'<div class="current-image"><img src="'+esc(p.image_url)+'" alt="Photo actuelle"><span>Photo actuelle</span></div>':"")+'<label class="field">Prix en FCFA<input name="price" type="number" min="1" step="1" required value="'+esc(p.price_xof||"")+'" placeholder="Ex. 3500"></label><label class="field">Catégorie<select name="category"><option value="">Sans catégorie</option>'+state.categories.map(c=>'<option value="'+esc(c.id)+'" '+(p.category_id===c.id?"selected":"")+'>'+esc(c.name)+'</option>').join("")+'</select></label><button class="button button-primary button-wide" type="submit">'+(state.editingProduct?"Enregistrer les changements":"Ajouter au menu")+'</button>'+(state.editingProduct?'<button class="button button-soft button-wide" type="button" data-action="cancel-edit">Annuler</button>':"")+'</form></div>'+
  '<div class="panel form-panel"><h3>Catégories</h3><div>'+categories+'</div><form id="category-form" class="form-stack" style="margin-top:12px"><label class="field">Nouvelle catégorie<input name="name" required placeholder="Ex. Boissons"></label><button class="button button-soft button-wide" type="submit">Créer la catégorie</button></form></div></div></div>';
}
function renderTables(){
  return pageIntro("Tables & QR codes","Créez une table pour générer automatiquement son QR code client. Vous pouvez imprimer chaque QR code séparément.","VOTRE SALLE")+
  '<div class="panel form-panel" style="max-width:520px"><h3>Ajouter une table</h3><form id="table-form" class="form-stack"><label class="field">Nom ou numéro de la table<input name="name" required placeholder="Ex. Table 01"></label><label class="field">Nombre de places<input name="capacity" type="number" min="1" step="1" value="4"></label><button class="button button-primary" type="submit">Créer la table et son QR code</button></form></div>'+
  '<div class="panel"><div class="panel-heading"><div><h3>Vos tables · '+state.tables.length+'</h3><p>Chaque code ouvre le menu client associé à votre restaurant.</p></div></div><div class="table-cards">'+(state.tables.map(t=>'<article class="table-card"><div><h3>'+esc(t.table_name)+'</h3><p>'+(t.capacity?esc(t.capacity)+" places":"Capacité non définie")+'</p><span class="status-pill '+(t.is_active?"status-done":"status-cancel")+'">'+(t.is_active?"Active":"Désactivée")+'</span><div class="product-actions"><button class="small-button primary" data-action="print-qr" data-id="'+esc(t.id)+'">Imprimer</button><button class="small-button danger" data-action="delete-table" data-id="'+esc(t.id)+'">Supprimer</button></div></div><div class="qr-preview" id="qr-'+esc(t.id)+'"><span class="spinner"></span></div></article>').join("")||empty("Aucune table créée","Ajoutez vos tables pour générer les QR codes."))+'</div></div>'+
  '<p class="stat-note">Le QR code ouvre le menu dans le navigateur du client. Aucune installation n’est nécessaire.</p>';
}
function renderRestaurant(){
  const r=state.restaurant;
  return pageIntro("Votre établissement","Les informations présentées ici permettent à vos clients d’identifier votre restaurant.","PROFIL RESTAURANT")+
  '<div class="restaurant-info-grid"><div class="panel form-panel"><div class="panel-heading"><div><h3>Informations du restaurant</h3><p>Modifiez les coordonnées de votre établissement.</p></div></div><form id="restaurant-form" class="form-stack"><label class="field">Nom du restaurant<input name="name" required value="'+esc(r.name)+'"></label><label class="field">Adresse<input name="address" value="'+esc(r.address||"")+'" placeholder="Commune, quartier…"></label><label class="field">Téléphone<input name="phone" type="tel" value="'+esc(r.phone||"")+'" placeholder="+225 …"></label><button class="button button-primary" type="submit">Enregistrer les modifications</button></form></div>'+
  '<div class="panel"><div class="panel-heading"><div><h3>Votre espace QRESTO</h3><p>Un aperçu de votre établissement.</p></div><span class="status-pill status-done">Actif</span></div><div class="info-line"><small>ÉTABLISSEMENT</small><b>'+esc(r.name)+'</b></div><div class="info-line"><small>ADRESSE</small><b>'+esc(r.address||"Non renseignée")+'</b></div><div class="info-line"><small>TÉLÉPHONE</small><b>'+esc(r.phone||"Non renseigné")+'</b></div><div class="info-line"><small>IDENTIFIANT PUBLIC</small><b>'+esc(r.slug||"—")+'</b></div><div class="info-line"><small>MENU PUBLIC</small><a class="link-button" href="'+CLIENT_MENU_URL+'?restaurant='+encodeURIComponent(r.slug||"")+'" target="_blank" rel="noopener">Ouvrir le menu public ↗</a></div><p class="stat-note" style="line-height:1.7;margin-top:15px">Q-Resto · Simplifiez. Commandez. Savourez.</p></div></div>';
}
function render(){
  if(!state.restaurant)return;
  updateNavCount();
  const views={dashboard:renderDashboard,orders:renderOrders,menu:renderMenu,tables:renderTables,restaurant:renderRestaurant};
  $("#workspace-content").innerHTML=(views[state.view]||renderDashboard)();
  if(state.view==="tables") void drawQrs();
}
async function drawQrs(){
  for(const table of state.tables){
    const node=$("#qr-"+CSS.escape(table.id));if(!node)continue;
    try{
      const url=CLIENT_MENU_URL+"?qr="+encodeURIComponent(table.qr_token);
      const data=await QRCode.toDataURL(url,{width:180,margin:1,errorCorrectionLevel:"H"});
      const current=$("#qr-"+CSS.escape(table.id));if(current)current.innerHTML='<img alt="QR code '+esc(table.table_name)+'" src="'+data+'">';
    }catch{const current=$("#qr-"+CSS.escape(table.id));if(current)current.textContent="QR indisponible";}
  }
}
async function signInOrUp(event){
  event.preventDefault();if(!supabase)return;
  const email=$("#auth-email").value.trim(),password=$("#auth-password").value;
  const signup=!$("#fullname-wrap").classList.contains("hidden");
  if(signup){
    const confirmation=$("#auth-confirm-password").value;
    if(password!==confirmation){setMessage("Les deux mots de passe ne correspondent pas.");$("#auth-confirm-password").focus();return;}
  }
  $("#auth-submit").disabled=true;setMessage("");
  const result=signup
    ?await supabase.auth.signUp({email,password,options:{data:{full_name:$("#auth-fullname").value.trim()}}})
    :await supabase.auth.signInWithPassword({email,password});
  $("#auth-submit").disabled=false;
  if(result.error){setMessage(result.error.message);return;}
  if(signup&&!result.data.session){setMessage("Compte créé. Vérifiez votre e-mail pour confirmer l’inscription.",true);return;}
  if(signup)toast("Votre compte QRESTO a été créé.");
}
async function createRestaurant(event){
  event.preventDefault();const name=$("#setup-name").value.trim();if(!name||!state.session?.user)return;
  const slug=name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")+"-"+Math.random().toString(36).slice(2,6);
  const {data:restaurant,error}=await supabase.from("restaurants").insert({name,slug,address:$("#setup-address").value.trim()||null,phone:$("#setup-phone").value.trim()||null,created_by:state.session.user.id}).select("id").single();
  if(error){toast(error.message,"error");return;}
  const {error:memberError}=await supabase.from("restaurant_members").insert({restaurant_id:restaurant.id,user_id:state.session.user.id,role:"owner"});
  if(memberError){toast(memberError.message,"error");return;}
  toast("Votre espace restaurant est créé.");await loadWorkspace();
}
async function handleWorkspaceSubmit(event){
  const form=event.target.closest("form");if(!form)return;
  event.preventDefault();const data=new FormData(form);
  if(form.id==="category-form"){
    const name=String(data.get("name")||"").trim();if(!name)return;
    const {error}=await supabase.from("categories").insert({restaurant_id:state.restaurant.id,name,sort_order:state.categories.length});
    if(error)toast(error.message,"error");else{toast("Catégorie ajoutée.");await loadWorkspace();}
  }
  if(form.id==="product-form"){
    const name=String(data.get("name")||"").trim(),price=Number(data.get("price"));
    if(!name||!Number.isInteger(price)||price<=0){toast("Renseignez un nom et un prix valide en FCFA.","error");return;}
    const imageFile=data.get("image");
    let imageUrl=state.editingProduct?.image_url||null;
    if(imageFile instanceof File&&imageFile.size){
      if(!imageFile.type.startsWith("image/")){toast("Choisissez un fichier image.","error");return;}
      if(imageFile.size>5*1024*1024){toast("La photo ne doit pas dépasser 5 Mo.","error");return;}
      const extension=(imageFile.name.split(".").pop()||"jpg").toLowerCase().replace(/[^a-z0-9]/g,"")||"jpg";
      const path=state.restaurant.id+"/products/"+(crypto.randomUUID?crypto.randomUUID():Date.now()+"-"+Math.random().toString(36).slice(2))+"."+extension;
      const uploaded=await supabase.storage.from("qresto-assets").upload(path,imageFile,{cacheControl:"3600",upsert:false,contentType:imageFile.type});
      if(uploaded.error){toast("Photo non envoyée : "+uploaded.error.message,"error");return;}
      imageUrl=supabase.storage.from("qresto-assets").getPublicUrl(path).data.publicUrl;
    }
    const payload={restaurant_id:state.restaurant.id,name,description:String(data.get("description")||"").trim()||null,image_url:imageUrl,price_xof:price,category_id:String(data.get("category")||"")||null};
    const result=state.editingProduct
      ?await supabase.from("products").update(payload).eq("id",state.editingProduct.id).eq("restaurant_id",state.restaurant.id)
      :await supabase.from("products").insert(payload);
    if(result.error)toast(result.error.message,"error");else{state.editingProduct=null;toast("Article enregistré.");await loadWorkspace();}
  }
  if(form.id==="table-form"){
    const name=String(data.get("name")||"").trim(),capacity=Math.max(1,Number(data.get("capacity"))||1);if(!name)return;
    if(state.tables.some(table=>table.table_name.trim().toLocaleLowerCase("fr")===name.toLocaleLowerCase("fr"))){
      toast("Une table porte déjà ce nom. Choisissez un autre nom.","error");return;
    }
    const {error}=await supabase.from("restaurant_tables").insert({restaurant_id:state.restaurant.id,table_name:name,capacity});
    if(error)toast(error.message,"error");else{toast("Table créée et QR code généré.");await loadWorkspace();}
  }
  if(form.id==="restaurant-form"){
    const changes={name:String(data.get("name")||"").trim(),address:String(data.get("address")||"").trim()||null,phone:String(data.get("phone")||"").trim()||null};
    const {error}=await supabase.from("restaurants").update(changes).eq("id",state.restaurant.id);
    if(error)toast(error.message,"error");else{toast("Informations du restaurant mises à jour.");await loadWorkspace();}
  }
}
async function showOrderDetails(id){
  const order=state.orders.find(o=>o.id===id);if(!order)return;
  const {data,error}=await supabase.from("order_items").select("product_name,unit_price_xof,quantity,note,line_total_xof").eq("order_id",id).eq("restaurant_id",state.restaurant.id).order("created_at");
  if(error){toast(error.message,"error");return;}
  const lines=(data||[]).map(item=>'<div class="order-detail-line"><span><b>'+esc(item.quantity)+' × '+esc(item.product_name)+'</b>'+(item.note?'<small>'+esc(item.note)+'</small>':"")+'</span><strong>'+money(item.line_total_xof??item.unit_price_xof*item.quantity)+'</strong></div>').join("");
  const details='<p class="stat-note">'+esc(order.customer_name||"Client")+' · '+esc(dateTime(order.created_at))+'</p><p class="stat-note"><b>'+esc(orderContext(order))+'</b>'+(order.customer_phone?' · '+esc(order.customer_phone):"")+(order.delivery_address?'<br>'+esc(order.delivery_address):"")+'</p>';
  openModal("Commande #"+order.order_number,details+'<div class="order-detail-list">'+(lines||empty("Aucun article","Le détail de cette commande n’est pas disponible."))+'</div><div class="order-total"><span>Total</span><span>'+money(order.total_xof)+'</span></div>');
}
function openModal(title,body){
  $("#modal-root").innerHTML='<div class="modal-backdrop" data-action="close-modal"><section class="modal-card" role="dialog" aria-modal="true"><div class="modal-head"><h3>'+esc(title)+'</h3><button class="modal-close" data-action="close-modal" aria-label="Fermer">×</button></div>'+body+'</section></div>';
}
async function updateOrderStatus(id,status){
  const {error}=await supabase.from("orders").update({status}).eq("id",id).eq("restaurant_id",state.restaurant.id);
  if(error)toast(error.message,"error");else{toast("Statut de la commande mis à jour.");await loadWorkspace();}
}
async function toggleProduct(id){
  const product=state.products.find(p=>p.id===id);if(!product)return;
  const {error}=await supabase.from("products").update({is_available:!product.is_available}).eq("id",id).eq("restaurant_id",state.restaurant.id);
  if(error)toast(error.message,"error");else{toast(product.is_available?"Article masqué du menu.":"Article disponible.");await loadWorkspace();}
}
async function deleteProduct(id){
  const product=state.products.find(p=>p.id===id);if(!product||!confirm("Supprimer « "+product.name+" » du menu ?"))return;
  const {error}=await supabase.from("products").delete().eq("id",id).eq("restaurant_id",state.restaurant.id);
  if(error)toast(error.message,"error");else{toast("Article supprimé.");await loadWorkspace();}
}
async function deleteTable(id){
  const table=state.tables.find(t=>t.id===id);if(!table||!confirm("Supprimer "+table.table_name+" ?"))return;
  const {error}=await supabase.from("restaurant_tables").delete().eq("id",id).eq("restaurant_id",state.restaurant.id);
  if(error)toast(error.message,"error");else{toast("Table supprimée.");await loadWorkspace();}
}
async function printQr(id){
  const table=state.tables.find(t=>t.id===id);if(!table)return;
  const popup=window.open("","_blank","width=700,height=850");
  if(!popup){toast("Autorisez les fenêtres pop-up pour imprimer le QR code.","error");return;}
  try{
    const qr=await QRCode.toDataURL(CLIENT_MENU_URL+"?qr="+encodeURIComponent(table.qr_token),{width:420,margin:2,errorCorrectionLevel:"H"});
    popup.document.write('<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>QR code '+esc(table.table_name)+'</title><style>*{box-sizing:border-box}body{margin:0;background:#171512;color:#F3EEE3;font-family:Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}.page{min-height:100vh;display:grid;place-items:center;padding:30px}.page:before{content:"";position:fixed;inset:18px;border:1px solid rgba(201,164,92,.45);border-radius:18px;pointer-events:none}.card{width:min(480px,100%);padding:38px 25px;text-align:center;border:2px solid #C9A45C;border-radius:25px;background:#211D18}.brand{font-size:15px;letter-spacing:6px;color:#C9A45C;font-weight:800;margin-bottom:8px}.tag{font-size:9px;letter-spacing:2px;color:#B4AA98;margin-bottom:34px}.restaurant-label{font-size:10px;letter-spacing:3px;color:#C9A45C;font-weight:800;margin-bottom:10px}h1{font-size:28px;margin:0 0 9px;color:#F3DFAE}p{font-size:14px;color:#B4AA98;margin:0 0 25px}.qr{width:260px;height:260px;background:#fff;padding:12px;border-radius:13px}.scan{font-size:11px;letter-spacing:2px;color:#E8D4A1;font-weight:bold;margin-top:22px}.foot{font-size:10px;color:#B4AA98;margin-top:27px}@media print{body{background:#171512;color:#F3EEE3}.card{background:#211D18;border-color:#C9A45C}h1{color:#F3DFAE}p,.foot{color:#B4AA98}}</style></head><body><main class="page"><section class="card"><div class="brand">Q-Resto</div><div class="tag">SIMPLIFIEZ · COMMANDEZ · SAVOUREZ</div><div class="restaurant-label">RESTAURANT</div><h1>'+esc(state.restaurant.name)+'</h1><p>'+esc(table.table_name)+'</p><img class="qr" src="'+qr+'" alt="QR code"><div class="scan">SCANNER POUR COMMANDER</div><div class="foot">Scannez ce QR code avec l’appareil photo de votre téléphone.</div></section></main><script>window.onload=()=>window.print()<\/script></body></html>');
    popup.document.close();
  }catch(error){toast("Impossible de générer le QR code.","error");}
}
function cleanupAndLogout(){cleanupRealtime();supabase.auth.signOut();}
function bindEvents(){
  $("#auth-form").addEventListener("submit",signInOrUp);
  $("#auth-form").addEventListener("click",event=>{
    const button=event.target.closest("[data-toggle-password]");
    if(!button)return;
    const input=$("#"+button.dataset.togglePassword);
    const visible=input.type==="password";
    input.type=visible?"text":"password";
    button.textContent=visible?"Masquer":"Afficher";
    button.setAttribute("aria-label",visible?"Masquer le mot de passe":"Afficher le mot de passe");
    button.setAttribute("aria-pressed",String(visible));
  });
  $("#auth-switch").addEventListener("click",()=>{
    const signup=$("#fullname-wrap").classList.toggle("hidden")===false;
    $("#auth-title").textContent=signup?"Créez votre espace QRESTO.":"Ravi de vous revoir.";
    $("#auth-description").textContent=signup?"Quelques informations suffisent pour commencer.":"Connectez-vous pour retrouver votre restaurant, vos commandes et votre menu digital.";
    $("#auth-password").autocomplete=signup?"new-password":"current-password";
    $("#confirm-password-wrap").classList.toggle("hidden",!signup);
    $("#auth-confirm-password").required=signup;
    $("#auth-confirm-password").value="";
    $("#auth-submit").textContent=signup?"Créer mon compte":"Se connecter";
    $("#auth-submit").classList.toggle("auth-login-button",!signup);
    $("#auth-switch").textContent=signup?"Déjà inscrit ? Se connecter":"Pas encore de compte ? Créer un compte";
    setMessage("");
  });
  $("#restaurant-create-form").addEventListener("submit",createRestaurant);
  $("#setup-logout").addEventListener("click",cleanupAndLogout);
  $("#logout-button").addEventListener("click",cleanupAndLogout);
  $("#refresh-button").addEventListener("click",()=>void loadWorkspace());
  $("#main-nav").addEventListener("click",event=>{const button=event.target.closest("[data-view]");if(button)setView(button.dataset.view);});
  $("#workspace-content").addEventListener("click",async event=>{
    const button=event.target.closest("[data-action]");if(!button)return;
    const {action,id,view,filter,status}=button.dataset;
    if(action==="goto")setView(view);
    if(action==="order-filter"){state.orderFilter=filter;render();}
    if(action==="order-details")await showOrderDetails(id);
    if(action==="order-status")await updateOrderStatus(id,status);
    if(action==="edit-product"){state.editingProduct=state.products.find(p=>p.id===id)||null;render();}
    if(action==="cancel-edit"){state.editingProduct=null;render();}
    if(action==="toggle-product")await toggleProduct(id);
    if(action==="delete-product")await deleteProduct(id);
    if(action==="delete-table")await deleteTable(id);
    if(action==="print-qr")await printQr(id);
  });
  $("#workspace-content").addEventListener("submit",handleWorkspaceSubmit);
  $("#modal-root").addEventListener("click",event=>{if(event.target.dataset.action==="close-modal"||event.target.closest('[data-action="close-modal"]'))$("#modal-root").innerHTML="";});
}
bindEvents();
void boot();
