import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Image, KeyboardAvoidingView, Linking, Platform, Pressable, SafeAreaView, ScrollView, Share, StyleSheet, Text as NativeText, TextInput, View } from "react-native";
import { StatusBar as ExpoStatusBar } from "expo-status-bar";

function Text(props: React.ComponentProps<typeof NativeText>) {
  return <NativeText {...props} style={[{fontFamily:"DMSans_400Regular"},props.style]}/>;
}
import QRCode from "react-native-qrcode-svg";
import * as ImagePicker from "expo-image-picker";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { supabase } from "./lib/supabase";

const C = { navy:"#713b26", blue:"#a94f22", gold:"#c75b1c", cream:"#fffaf5", ink:"#292524", muted:"#71665f", white:"#ffffff", line:"#efd1b7", green:"#087b5b", red:"#c7352b" };
const WEB_URL = "https://qresto-app-filiaxroymen10-7966.vercel.app";
type Tab = "Accueil" | "Commandes" | "Menu" | "Tables & QR" | "Restaurant";
type Restaurant = { id:string; name:string; slug:string; address:string|null; phone:string|null; currency:string; };
type Order = { id:string; order_number:number; customer_name:string|null; customer_note:string|null; status:string; total_xof:number; created_at:string; table_id:string|null; table_name?:string|null; service_type?:string; customer_phone?:string|null; delivery_address?:string|null; };
type Product = { id:string; name:string; description:string|null; image_url:string|null; price_xof:number; is_available:boolean; category_id:string|null; };
type Table = { id:string; table_name:string; capacity:number|null; qr_token:string; is_active:boolean; };

function Field({label,value,onChangeText,placeholder,keyboardType="default",secureTextEntry=false,showPassword=false,onTogglePassword}:{label:string;value:string;onChangeText:(v:string)=>void;placeholder?:string;keyboardType?:any;secureTextEntry?:boolean;showPassword?:boolean;onTogglePassword?:()=>void}) {
  return <View style={{marginBottom:13}}><Text style={s.label}>{label}</Text><View style={secureTextEntry?s.passwordInputWrap:undefined}><TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#78716c" keyboardType={keyboardType} secureTextEntry={secureTextEntry&&!showPassword} autoCapitalize={keyboardType==="email-address"?"none":"sentences"} style={[s.input,secureTextEntry&&{flex:1,borderWidth:0,borderRadius:0}]}/>{secureTextEntry&&<Pressable onPress={onTogglePassword} style={s.passwordToggle}><Text style={s.passwordToggleText}>{showPassword?"Masquer":"Afficher"}</Text></Pressable>}</View></View>;
}
function Btn({title,onPress,secondary=false,danger=false,disabled=false}:{title:string;onPress:()=>void;secondary?:boolean;danger?:boolean;disabled?:boolean}) {
  return <Pressable onPress={onPress} disabled={disabled} style={[s.btn,secondary&&s.btnSecondary,danger&&s.btnDanger,disabled&&{opacity:.55}]}><Text style={[s.btnText,secondary&&{color:"#fff7ed"},danger&&{color:"#ffffff"}]}>{title}</Text></Pressable>;
}
function Pill({children,color=C.blue}:{children:React.ReactNode;color?:string}) { return <View style={[s.pill,{backgroundColor:color+"18"}]}><Text style={[s.pillText,{color}]}>{children}</Text></View>; }
const money=(n:number)=>new Intl.NumberFormat("fr-FR").format(Number(n||0))+" FCFA";
const statusNames:Record<string,string>={awaiting_payment:"À payer",paid:"Payée",accepted:"Acceptée",preparing:"En préparation",ready:"Prête",completed:"Terminée",rejected:"Refusée",cancelled:"Annulée"};
const statusLabel=(v:string)=>statusNames[v]||v;
const statusColor=(v:string)=>v==="ready"||v==="completed"?"#059669":v==="rejected"||v==="cancelled"?"#dc2626":v==="preparing"?"#c75b1c":C.blue;

export default function App() {
  const [session,setSession]=useState<any>(null);
  const [loading,setLoading]=useState(true);
  const [authMode,setAuthMode]=useState<"login"|"signup">("login");
  const [email,setEmail]=useState(""); const [password,setPassword]=useState(""); const [confirmPassword,setConfirmPassword]=useState(""); const [showPassword,setShowPassword]=useState(false); const [showConfirmPassword,setShowConfirmPassword]=useState(false); const [fullName,setFullName]=useState("");
  const [busy,setBusy]=useState(false); const [authMessage,setAuthMessage]=useState("");
  const [restaurant,setRestaurant]=useState<Restaurant|null>(null);
  const [restaurantName,setRestaurantName]=useState(""); const [restaurantAddress,setRestaurantAddress]=useState(""); const [restaurantPhone,setRestaurantPhone]=useState("");
  const [isEditingRestaurant,setIsEditingRestaurant]=useState(false);
  const [tab,setTab]=useState<Tab>("Accueil");
  const [orderFilter,setOrderFilter]=useState<"new"|"accepted"|"closed">("new");
  const [orders,setOrders]=useState<Order[]>([]); const [products,setProducts]=useState<Product[]>([]); const [tables,setTables]=useState<Table[]>([]);
  const [categories,setCategories]=useState<any[]>([]);
  const [refreshing,setRefreshing]=useState(false);
  const [newTableName,setNewTableName]=useState(""); const [newCapacity,setNewCapacity]=useState("4");
  const [profileName,setProfileName]=useState("");
  const [categoryName,setCategoryName]=useState("");
  const [productName,setProductName]=useState("");
  const [productDescription,setProductDescription]=useState("");
  const [productPrice,setProductPrice]=useState("");
  const [productCategory,setProductCategory]=useState(""); const [productImageUri,setProductImageUri]=useState<string|null>(null); const [productImageMime,setProductImageMime]=useState("image/jpeg");
  const [editingProductId,setEditingProductId]=useState<string|null>(null);
  const qrRefs=useRef<Record<string,any>>({});
  const [exportingQrId,setExportingQrId]=useState<string|null>(null);

  useEffect(()=>{
    if(!supabase){setLoading(false);return;}
    supabase.auth.getSession().then(({data,error})=>{if(error) setAuthMessage(error.message);setSession(data.session);setLoading(false);});
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>{setSession(next);if(!next){setRestaurant(null);setOrders([]);setProducts([]);setTables([]);}});
    return ()=>subscription.unsubscribe();
  },[]);

  const loadWorkspace=useCallback(async()=>{
    if(!supabase||!session?.user?.id)return;
    setRefreshing(true);
    try{
      const {data:member,error:memberError}=await supabase.from("restaurant_members").select("restaurant_id,role,restaurants(id,name,slug,address,phone,currency)").eq("user_id",session.user.id).limit(1).maybeSingle();
      if(memberError)throw memberError;
      const r=(member as any)?.restaurants;
      if(!r){setRestaurant(null);setRefreshing(false);return;}
      setRestaurant(r as Restaurant);
      setRestaurantName(r.name||""); setRestaurantAddress(r.address||""); setRestaurantPhone(r.phone||"");
      const [o,p,t,c,profile]=await Promise.all([
        supabase.from("orders").select("id,order_number,customer_name,customer_note,status,total_xof,created_at,table_id,service_type,customer_phone,delivery_address").eq("restaurant_id",r.id).order("created_at",{ascending:false}).limit(40),
        supabase.from("products").select("id,name,description,image_url,price_xof,is_available,category_id").eq("restaurant_id",r.id).order("sort_order"),
        supabase.from("restaurant_tables").select("id,table_name,capacity,qr_token,is_active").eq("restaurant_id",r.id).order("created_at"),
        supabase.from("categories").select("id,name,sort_order,is_active").eq("restaurant_id",r.id).order("sort_order"),
        supabase.from("profiles").select("full_name").eq("id",session.user.id).maybeSingle()
      ]);
      if(o.error)throw o.error;if(p.error)throw p.error;if(t.error)throw t.error;if(c.error)throw c.error;
      setOrders(((o.data||[]) as Order[]).reverse().map(order=>({...order,table_name:(t.data||[]).find((table:any)=>table.id===order.table_id)?.table_name||null})));setProducts((p.data||[]) as Product[]);setTables((t.data||[]) as Table[]);setCategories(c.data||[]);
      setProfileName(profile.data?.full_name||session.user.email||"");
    }catch(e:any){Alert.alert("Chargement impossible",e.message||"Une erreur est survenue.");}
    finally{setRefreshing(false);}
  },[session?.user?.id]);

  useEffect(()=>{if(session)loadWorkspace();},[session?.user?.id,loadWorkspace]);
  useEffect(()=>{
    if(!supabase||!restaurant?.id)return;
    const channel=supabase.channel("qresto-live-"+restaurant.id)
      .on("postgres_changes",{event:"*",schema:"public",table:"orders",filter:"restaurant_id=eq."+restaurant.id},()=>loadWorkspace())
      .on("postgres_changes",{event:"*",schema:"public",table:"products",filter:"restaurant_id=eq."+restaurant.id},()=>loadWorkspace())
      .on("postgres_changes",{event:"*",schema:"public",table:"categories",filter:"restaurant_id=eq."+restaurant.id},()=>loadWorkspace())
      .on("postgres_changes",{event:"*",schema:"public",table:"restaurant_tables",filter:"restaurant_id=eq."+restaurant.id},()=>loadWorkspace())
      .subscribe();
    return ()=>{void supabase?.removeChannel(channel);};
  },[restaurant?.id,loadWorkspace]);

  const signIn=async()=>{
    if(!supabase)return;setBusy(true);setAuthMessage("");
    const {error}=await supabase.auth.signInWithPassword({email:email.trim(),password});
    setBusy(false);if(error)setAuthMessage(error.message);
  };
  const signUp=async()=>{
    if(!supabase)return;setBusy(true);setAuthMessage("");
    if(password!==confirmPassword){setBusy(false);setAuthMessage("Les deux mots de passe ne correspondent pas.");return;}
    const {data,error}=await supabase.auth.signUp({email:email.trim(),password,options:{data:{full_name:fullName.trim()}}});
    setBusy(false);
    if(error){setAuthMessage(error.message);return;}
    if(!data.session)setAuthMessage("Compte créé. Vérifie ton e-mail pour confirmer l'inscription, puis connecte-toi.");
    else setAuthMessage("Compte créé. Termine la configuration de ton restaurant.");
  };
  const createRestaurant=async()=>{
    if(!supabase||!session?.user?.id||!restaurantName.trim())return;
    setBusy(true);
    const slug=restaurantName.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")+"-"+Math.random().toString(36).slice(2,6);
    const {data:r,error}=await supabase.from("restaurants").insert({name:restaurantName.trim(),slug,address:restaurantAddress.trim()||null,phone:restaurantPhone.trim()||null,created_by:session.user.id}).select("id").single();
    if(error){setBusy(false);Alert.alert("Création impossible",error.message);return;}
    const {error:memberError}=await supabase.from("restaurant_members").insert({restaurant_id:r.id,user_id:session.user.id,role:"owner"});
    setBusy(false);if(memberError){Alert.alert("Accès à finaliser",memberError.message);return;}loadWorkspace();
  };
  const openOrder=async(order:Order)=>{if(!supabase||!restaurant)return;const {data,error}=await supabase.from("order_items").select("product_name,unit_price_xof,quantity,note,line_total_xof").eq("order_id",order.id).eq("restaurant_id",restaurant.id).order("created_at");if(error){Alert.alert("Détails indisponibles",error.message);return;}const lines=(data||[]).map((x:any)=>`${x.quantity} × ${x.product_name} — ${money(x.line_total_xof??x.unit_price_xof*x.quantity)}${x.note?"\n  Note : "+x.note:""}`);const service=order.service_type==="delivery"?"Livraison":order.service_type==="takeaway"?"À emporter":"Sur place";const tableName=tables.find(t=>t.id===order.table_id)?.table_name;const contact=order.customer_phone?"\nTéléphone : "+order.customer_phone:"";const address=order.delivery_address?"\nAdresse : "+order.delivery_address:"";Alert.alert("Commande #"+order.order_number,`${order.customer_name||"Client"}\n${service}${tableName&&order.service_type!=="delivery"&&order.service_type!=="takeaway"?" · "+tableName:""}${contact}${address}\n${statusLabel(order.status)}\n\n${lines.length?lines.join("\n\n"):"Aucun article trouvé."}\n\nTOTAL : ${money(order.total_xof)}`);};
  const updateStatus=async(id:string,status:string)=>{
    if(!supabase||!restaurant)return;
    const {error}=await supabase.from("orders").update({status}).eq("id",id).eq("restaurant_id",restaurant.id);
    if(error)Alert.alert("Modification impossible",error.message);else loadWorkspace();
  };
  const addTable=async()=>{
    if(!supabase||!restaurant||!newTableName.trim())return;
    const {error}=await supabase.from("restaurant_tables").insert({restaurant_id:restaurant.id,table_name:newTableName.trim(),capacity:Math.max(1,Number(newCapacity)||1)});
    if(error)Alert.alert("Ajout impossible",error.message);else{setNewTableName("");loadWorkspace();}
  };
  const saveCategory=async()=>{
    if(!supabase||!restaurant||!categoryName.trim())return;
    const {error}=await supabase.from("categories").insert({restaurant_id:restaurant.id,name:categoryName.trim(),sort_order:categories.length});
    if(error)Alert.alert("Création impossible",error.message);else{setCategoryName("");loadWorkspace();}
  };
  const resetProductForm=()=>{setEditingProductId(null);setProductName("");setProductDescription("");setProductPrice("");setProductCategory("");setProductImageUri(null);setProductImageMime("image/jpeg");};
  const startEditProduct=(p:Product)=>{setEditingProductId(p.id);setProductName(p.name);setProductDescription(p.description||"");setProductPrice(String(p.price_xof));setProductCategory(p.category_id||"");setProductImageUri(p.image_url||null);setProductImageMime("image/jpeg");};
  const pickProductImage=async()=>{
    const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
    if(!permission.granted){Alert.alert("Accès aux photos refusé","Autorise Q-Resto à accéder à ta galerie pour ajouter une photo.");return;}
    const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],allowsEditing:true,aspect:[4,3],quality:0.82});
    if(!result.canceled&&result.assets[0]){const asset=result.assets[0];if(asset.fileSize&&asset.fileSize>5*1024*1024){Alert.alert("Photo trop volumineuse","Choisis une image de 5 Mo maximum.");return;}setProductImageUri(asset.uri);setProductImageMime(asset.mimeType||"image/jpeg");}
  };
  const saveProduct=async()=>{
    if(!supabase||!restaurant||!productName.trim()||!/^\d+$/.test(productPrice)||Number(productPrice)<=0){Alert.alert("Informations manquantes","Renseigne un nom et un prix valide en FCFA.");return;}
    let imageUrl=productImageUri&&editingProductId?products.find(p=>p.id===editingProductId)?.image_url||null:null;
    if(productImageUri&&productImageUri!==imageUrl){
      try{
        const response=await fetch(productImageUri);const blob=await response.blob();
        if(blob.size>5*1024*1024){Alert.alert("Photo trop volumineuse","Choisis une image de 5 Mo maximum.");return;}
        const extension=productImageMime.split("/")[1]?.replace(/[^a-z0-9]/gi,"")||"jpg";
        const path=restaurant.id+"/products/"+Date.now()+"-"+Math.random().toString(36).slice(2)+"."+extension;
        const uploaded=await supabase.storage.from("qresto-assets").upload(path,blob,{cacheControl:"3600",upsert:false,contentType:productImageMime});
        if(uploaded.error){Alert.alert("Photo non envoyée",uploaded.error.message);return;}
        imageUrl=supabase.storage.from("qresto-assets").getPublicUrl(path).data.publicUrl;
      }catch(error:any){Alert.alert("Photo non envoyée",error?.message||"Vérifie ta connexion puis réessaie.");return;}
    }
    const payload={restaurant_id:restaurant.id,name:productName.trim(),description:productDescription.trim()||null,image_url:imageUrl,price_xof:Number(productPrice),category_id:productCategory||null};
    const result=editingProductId
      ? await supabase.from("products").update(payload).eq("id",editingProductId).eq("restaurant_id",restaurant.id)
      : await supabase.from("products").insert(payload);
    if(result.error)Alert.alert("Enregistrement impossible",result.error.message);else{resetProductForm();loadWorkspace();}
  };
  const deleteProduct=(p:Product)=>Alert.alert("Supprimer cet article ?",p.name,[
    {text:"Annuler",style:"cancel"},
    {text:"Supprimer",style:"destructive",onPress:async()=>{
      const {error}=await supabase!.from("products").delete().eq("id",p.id).eq("restaurant_id",restaurant!.id);
      if(error)Alert.alert("Suppression impossible",error.message);else loadWorkspace();
    }}
  ]);
  const toggleProduct=async(p:Product)=>{
    if(!supabase||!restaurant)return;
    const {error}=await supabase.from("products").update({is_available:!p.is_available}).eq("id",p.id).eq("restaurant_id",restaurant.id);
    if(error)Alert.alert("Modification impossible",error.message);else loadWorkspace();
  };
  const updateRestaurant=async()=>{
    if(!supabase||!restaurant||!restaurantName.trim())return;
    setBusy(true);
    const changes={name:restaurantName.trim(),address:restaurantAddress.trim()||null,phone:restaurantPhone.trim()||null};
    const {error}=await supabase.from("restaurants").update(changes).eq("id",restaurant.id);
    setBusy(false);
    if(error){Alert.alert("Enregistrement impossible",error.message);return;}
    setRestaurant({...restaurant,...changes}); setIsEditingRestaurant(false);
    Alert.alert("Modifications enregistrées","Les informations de ton restaurant sont à jour.");
  };
  const logout=async()=>{await supabase?.auth.signOut();};
  const exportTableQr=async(table:Table)=>{
    const qr=qrRefs.current[table.id];
    if(!qr){Alert.alert("QR code indisponible","Réessaie dans un instant.");return;}
    setExportingQrId(table.id);
    try{
      const dataUrl=await new Promise<string>((resolve,reject)=>{
        try{qr.toDataURL((value:string)=>value?resolve(value):reject(new Error("Impossible de générer l’image du QR code.")));}catch(e){reject(e);}
      });
      const html=`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>
      *{box-sizing:border-box}body{margin:0;background:#fffaf5;color:#292524;font-family:Arial,sans-serif;text-align:center;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      .page{min-height:100vh;padding:42px 24px;display:flex;flex-direction:column;align-items:center;justify-content:center}.page:before{content:"";position:fixed;inset:18px;border:1px solid rgba(199,91,28,.38);border-radius:18px;pointer-events:none}
      .brand{font-size:15px;letter-spacing:6px;color:#c75b1c;font-weight:800;margin-bottom:10px}
      .tag{font-size:10px;letter-spacing:2px;color:#78716c;margin-bottom:44px}
      .card{background:#ffffff;border:2px solid #c75b1c;border-radius:26px;padding:34px 28px;width:100%;max-width:480px}
      h1{font-size:28px;margin:0 0 10px;color:#292524}p{color:#78716c;font-size:14px;margin:0 0 26px}
      img{width:250px;height:250px;background:#fff;padding:12px;border-radius:14px}
      .restaurant-label{font-size:10px;letter-spacing:3px;color:#c75b1c;font-weight:800;margin-bottom:10px}.scan{font-size:12px;letter-spacing:2px;color:#a94f22;font-weight:bold;margin-top:25px}
      .foot{font-size:11px;color:#78716c;margin-top:35px}
      @media print{body{background:#fffaf5;color:#292524}.page{min-height:auto}.card{background:#ffffff;border-color:#c75b1c}h1{color:#292524}p,.foot{color:#78716c}}
      </style></head><body><main class="page"><div class="brand">Q-Resto</div><div class="tag">SIMPLIFIEZ · COMMANDEZ · SAVOUREZ</div>
      <section class="card"><div class="restaurant-label">RESTAURANT</div><h1>${restaurant?.name||"Restaurant"}</h1><p>${table.table_name}</p><img src="data:image/png;base64,${dataUrl}" /><div class="scan">SCANNER POUR COMMANDER</div></section>
      <div class="foot">Scannez ce QR code avec l’appareil photo de votre téléphone.</div></main></body></html>`;
      const file=await Print.printToFileAsync({html,base64:false});
      const canShare=await Sharing.isAvailableAsync();
      if(canShare) await Sharing.shareAsync(file.uri,{mimeType:"application/pdf",dialogTitle:"Enregistrer ou imprimer le QR code"});
      else await Print.printAsync({uri:file.uri});
    }catch(e:any){Alert.alert("Export impossible",e?.message||"Le QR code n’a pas pu être exporté.");}
    finally{setExportingQrId(null);}
  };
  const recentOrders=useMemo(()=>orders.slice(-5),[orders]);
  const activeOrders=orders.filter(o=>!["completed","rejected","cancelled"].includes(o.status));
  const totalToday=orders.filter(o=>new Date(o.created_at).toDateString()===new Date().toDateString()&&!["rejected","cancelled"].includes(o.status)).reduce((a,o)=>a+Number(o.total_xof),0);

  if(loading)return <SafeAreaView style={s.safe}><ExpoStatusBar hidden/><View style={s.center}><ActivityIndicator color={C.blue}/><Text style={{color:C.muted}}>Ouverture de QRESTO…</Text></View></SafeAreaView>;
  if(!supabase)return <SafeAreaView style={s.safe}><ExpoStatusBar hidden/><View style={s.header}><Brand/></View><View style={s.form}><Text style={s.heading}>Connexion à configurer</Text><Text style={s.sub}>Les variables Supabase EXPO_PUBLIC_SUPABASE_URL et EXPO_PUBLIC_SUPABASE_ANON_KEY sont nécessaires pour connecter l'application.</Text></View></SafeAreaView>;
  if(!session)return <SafeAreaView style={s.safe}><ExpoStatusBar hidden/><View style={s.header}><Brand/></View><KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":undefined} style={{flex:1}}><ScrollView contentContainerStyle={s.form}><Pill color={C.blue}>ESPACE RESTAURATEUR</Pill><Text style={s.heading}>{authMode==="login"?"Ravi de te revoir.":"Crée ton espace QRESTO."}</Text><Text style={s.sub}>Gère ton établissement, tes commandes et tes QR codes au même endroit.</Text>{authMode==="signup"&&<Field label="Nom complet" value={fullName} onChangeText={setFullName} placeholder="Ton nom"/>}<Field label="Adresse e-mail" value={email} onChangeText={setEmail} placeholder="nom@exemple.com" keyboardType="email-address"/><Field label="Mot de passe" value={password} onChangeText={setPassword} placeholder="Au moins 6 caractères" secureTextEntry showPassword={showPassword} onTogglePassword={()=>setShowPassword(v=>!v)}/>{authMode==="signup"&&<Field label="Confirmer le mot de passe" value={confirmPassword} onChangeText={setConfirmPassword} placeholder="Saisis à nouveau le mot de passe" secureTextEntry showPassword={showConfirmPassword} onTogglePassword={()=>setShowConfirmPassword(v=>!v)}/>}<Btn title={busy?"Patiente…":authMode==="login"?"Se connecter":"Créer mon compte"} onPress={authMode==="login"?signIn:signUp} danger={authMode==="login"} disabled={busy||!email.trim()||password.length<6||(authMode==="signup"&&(!confirmPassword||password!==confirmPassword))}/>{!!authMessage&&<Text style={s.feedback}>{authMessage}</Text>}<Pressable onPress={()=>{setAuthMode(authMode==="login"?"signup":"login");setAuthMessage("");setConfirmPassword("");setShowPassword(false);setShowConfirmPassword(false);}} style={{padding:16,alignItems:"center"}}><Text style={s.link}>{authMode==="login"?"Pas encore de compte ? Créer un compte":"Déjà inscrit ? Se connecter"}</Text></Pressable><Text style={s.small}>En continuant, tu acceptes d'utiliser QRESTO pour la gestion de ton établissement.</Text></ScrollView></KeyboardAvoidingView></SafeAreaView>;
  if(!restaurant)return <SafeAreaView style={s.safe}><ExpoStatusBar hidden/><View style={s.header}><Brand/></View><ScrollView contentContainerStyle={s.form}><Pill>PREMIÈRE CONFIGURATION</Pill><Text style={s.heading}>Ajoutons ton restaurant.</Text><Text style={s.sub}>Ces informations permettront de créer ton espace de gestion.</Text><Field label="Nom du restaurant *" value={restaurantName} onChangeText={setRestaurantName} placeholder="Ex. Le Jardin d'Abidjan"/><Field label="Adresse" value={restaurantAddress} onChangeText={setRestaurantAddress} placeholder="Commune, quartier…"/><Field label="Téléphone" value={restaurantPhone} onChangeText={setRestaurantPhone} placeholder="+225 …" keyboardType="phone-pad"/><Btn title={busy?"Création…":"Créer mon restaurant"} onPress={createRestaurant} disabled={busy||!restaurantName.trim()}/><Btn title="Me déconnecter" secondary onPress={logout}/></ScrollView></SafeAreaView>;

  const renderHome=()=> <><View style={s.welcome}><Text style={s.eyebrow}>VOTRE ACTIVITÉ</Text><Text style={s.heading}>Restaurant {restaurant.name}</Text><Text style={s.sub}>Voici ce qui se passe dans ton restaurant aujourd'hui.</Text></View><View style={s.stats}><Stat label="Commandes actives" value={String(activeOrders.length)}/><Stat label="Chiffre du jour" value={money(totalToday)}/><Stat label="Articles au menu" value={String(products.length)}/></View><Section title="Commandes récentes" action="Tout voir" onAction={()=>setTab("Commandes")}/>{recentOrders.length?recentOrders.map(o=><OrderCard key={o.id} order={o} onStatus={updateStatus} onDetails={openOrder}/>):<Empty title="Aucune commande pour le moment" body="Les commandes passées depuis les QR codes apparaîtront ici."/>}<Section title="Accès rapide"/><View style={s.quickRow}>{(["Menu","Tables & QR","Restaurant"] as Tab[]).map(t=><Pressable key={t} onPress={()=>setTab(t)} style={s.quick}><Text style={s.quickText}>{t}</Text><Text style={s.quickArrow}>›</Text></Pressable>)}</View></>;
  const newOrders=orders.filter(o=>["awaiting_payment","paid"].includes(o.status));
  const acceptedOrders=orders.filter(o=>["accepted","preparing","ready"].includes(o.status));
  const closedOrders=orders.filter(o=>["completed","rejected","cancelled"].includes(o.status));
  const visibleOrders=orderFilter==="new"?newOrders:orderFilter==="accepted"?acceptedOrders:closedOrders;
  const renderOrders=()=> <>
    <Section title="Gestion des commandes"/>
    <Text style={s.sub}>Retrouve chaque commande selon son avancement. Mise à jour en direct.</Text>
    <View style={s.orderTabs}>
      {([{key:"new",label:"Nouvelles",count:newOrders.length},{key:"accepted",label:"Acceptées",count:acceptedOrders.length},{key:"closed",label:"Terminées",count:closedOrders.length}] as const).map(item=>
        <Pressable key={item.key} onPress={()=>setOrderFilter(item.key)} style={[s.orderTab,orderFilter===item.key&&s.orderTabActive]}>
          <Text numberOfLines={1} style={[s.orderTabText,orderFilter===item.key&&s.orderTabTextActive]}>{item.label}</Text>
          <View style={[s.orderCount,orderFilter===item.key&&s.orderCountActive]}><Text style={[s.orderCountText,orderFilter===item.key&&s.orderCountTextActive]}>{item.count}</Text></View>
        </Pressable>
      )}
    </View>
    {visibleOrders.length?visibleOrders.map(o=><OrderCard key={o.id} order={o} onStatus={updateStatus} onDetails={openOrder}/>):<Empty title={orderFilter==="new"?"Aucune nouvelle commande":orderFilter==="accepted"?"Aucune commande acceptée":"Aucune commande terminée"} body={orderFilter==="new"?"Les nouvelles commandes envoyées par les clients apparaîtront ici.":orderFilter==="accepted"?"Les commandes acceptées et en cours de préparation apparaîtront ici.":"Les commandes clôturées apparaîtront ici."}/>}
  </>;
  const renderMenu=()=> <>
    <Section title="Mon menu"/>
    <Text style={s.sub}>{products.length} article(s) · {categories.length} catégorie(s)</Text>
    <View style={s.panel}>
      <Text style={s.panelTitle}>Catégories</Text>
      <Field label="Nouvelle catégorie" value={categoryName} onChangeText={setCategoryName} placeholder="Ex. Plats principaux"/>
      <Btn title="Ajouter la catégorie" onPress={saveCategory} disabled={!categoryName.trim()}/>
      <View style={s.categoryRow}>{categories.map((cat:any)=><Pill key={cat.id} color={cat.is_active?C.blue:C.muted}>{cat.name}</Pill>)}</View>
    </View>
    <View style={s.panel}>
      <Text style={s.panelTitle}>{editingProductId?"Modifier l'article":"Ajouter un article"}</Text>
      <Field label="Nom du plat ou produit *" value={productName} onChangeText={setProductName} placeholder="Ex. Poulet braisé"/>
      <Field label="Description" value={productDescription} onChangeText={setProductDescription} placeholder="Description courte"/>\n      <Text style={s.label}>Photo de l’article</Text><Pressable onPress={pickProductImage} style={s.photoPicker}><Text style={s.photoPickerText}>{productImageUri?"Changer la photo":"Choisir une photo dans la galerie"}</Text></Pressable>{!!productImageUri&&<View style={s.photoPreviewWrap}><Image source={{uri:productImageUri}} style={s.photoPreview}/><Pressable onPress={()=>setProductImageUri(null)}><Text style={s.removePhoto}>Retirer la photo</Text></Pressable></View>}
      <Field label="Prix en FCFA *" value={productPrice} onChangeText={setProductPrice} placeholder="Ex. 3500" keyboardType="number-pad"/>
      <Text style={s.label}>Catégorie</Text>
      <View style={s.categoryRow}>
        <Pressable onPress={()=>setProductCategory("")}><Pill color={!productCategory?C.blue:C.muted}>Sans catégorie</Pill></Pressable>
        {categories.map((cat:any)=><Pressable key={cat.id} onPress={()=>setProductCategory(cat.id)}><Pill color={productCategory===cat.id?C.blue:C.muted}>{cat.name}</Pill></Pressable>)}
      </View>
      <Btn title={editingProductId?"Enregistrer les changements":"Créer l'article"} onPress={saveProduct} disabled={!productName.trim()||!productPrice.trim()}/>
      {editingProductId&&<Btn title="Annuler la modification" secondary onPress={resetProductForm}/>}
    </View>
    {products.length?products.map(p=><View key={p.id} style={s.itemCard}>
      <View style={{flex:1}}>
        {!!p.image_url&&<Image source={{uri:p.image_url}} style={s.productThumb}/>}<Text style={s.itemTitle}>{p.name}</Text>
        {!!p.description&&<Text style={s.itemDesc}>{p.description}</Text>}
        <Text style={s.price}>{money(p.price_xof)}</Text>
        <Pill color={p.is_available?C.green:C.red}>{p.is_available?"Disponible":"Indisponible"}</Pill>
      </View>
      <View style={{gap:8}}>
        <Pressable accessibilityRole="button" accessibilityLabel={"Modifier "+p.name} onPress={()=>startEditProduct(p)} style={s.editIconButton}><Text style={s.editIconText}>✎</Text></Pressable>
        <Pressable onPress={()=>toggleProduct(p)} style={[s.smallBtn,{backgroundColor:"#fff7ed"}]}><Text style={[s.smallBtnText,{color:"#c75b1c"}]}>{p.is_available?"Masquer":"Activer"}</Text></Pressable>
        <Pressable onPress={()=>deleteProduct(p)}><Text style={{fontSize:11,color:C.red,fontWeight:"800",textAlign:"center"}}>Supprimer</Text></Pressable>
      </View>
    </View>):<Empty title="Menu vide" body="Ajoute ton premier plat avec le formulaire ci-dessus."/>}
  </>;
  const renderTables=()=> <><Section title="Tables & QR codes"/><View style={s.panel}><Text style={s.panelTitle}>Ajouter une table</Text><Field label="Nom ou numéro" value={newTableName} onChangeText={setNewTableName} placeholder="Ex. Table 01"/><Field label="Nombre de places" value={newCapacity} onChangeText={setNewCapacity} keyboardType="number-pad"/><Btn title="Ajouter la table" onPress={addTable} disabled={!newTableName.trim()}/></View>{tables.length?tables.map(t=><View key={t.id} style={s.qrCard}><View style={{flex:1}}><Text style={s.itemTitle}>{t.table_name}</Text><Text style={s.itemDesc}>{t.capacity? t.capacity+" places":"Capacité non définie"}</Text><Pill color={t.is_active?C.green:C.red}>{t.is_active?"Active":"Désactivée"}</Pill></View><View style={s.qrBox}><QRCode value={WEB_URL+"/?qr="+t.qr_token} size={92} getRef={(node:any)=>{if(node)qrRefs.current[t.id]=node;}}/><Text style={s.qrCaption}>QR CLIENT</Text><Pressable onPress={()=>exportTableQr(t)} disabled={exportingQrId===t.id} style={[s.qrDownload,exportingQrId===t.id&&{opacity:.55}]}><Text style={s.qrDownloadText}>{exportingQrId===t.id?"Préparation…":"Télécharger / imprimer"}</Text></Pressable></View></View>):<Empty title="Aucune table créée" body="Ajoute tes tables pour générer leurs QR codes."/>}<Text style={s.hint}>Le QR code ouvre directement le menu client dans le navigateur, sans installer d'application.</Text></>;
  const renderRestaurant=()=> <><Section title="Mon restaurant"/><View style={s.panel}><View style={s.profileHead}><View style={{flex:1}}><Text style={s.panelTitle}>Informations du restaurant</Text><Text style={s.itemDesc}>Coordonnées visibles par tes clients.</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Modifier les informations du restaurant" onPress={()=>setIsEditingRestaurant(true)} style={s.editIconButton}><Text style={s.editIconText}>✎</Text></Pressable><Pill color={C.green}>Actif</Pill></View>{isEditingRestaurant?<><Field label="Nom du restaurant" value={restaurantName} onChangeText={setRestaurantName} placeholder="Nom du restaurant"/><Field label="Adresse" value={restaurantAddress} onChangeText={setRestaurantAddress} placeholder="Adresse du restaurant"/><Field label="Téléphone de contact" value={restaurantPhone} onChangeText={setRestaurantPhone} placeholder="+225 …" keyboardType="phone-pad"/><Btn title={busy?"Enregistrement…":"Enregistrer"} onPress={updateRestaurant} disabled={busy||!restaurantName.trim()}/><Btn title="Annuler" secondary onPress={()=>{setRestaurantName(restaurant.name);setRestaurantAddress(restaurant.address||"");setRestaurantPhone(restaurant.phone||"");setIsEditingRestaurant(false);}}/></>:<><View style={s.infoRow}><Text style={s.infoLabel}>Nom</Text><Text style={s.infoValue}>{restaurant.name}</Text></View><View style={s.infoRow}><Text style={s.infoLabel}>Adresse</Text><Text style={s.infoValue}>{restaurant.address||"Non renseignée"}</Text></View><View style={s.infoRow}><Text style={s.infoLabel}>Téléphone</Text><Text style={s.infoValue}>{restaurant.phone||"Non renseigné"}</Text></View></>}</View><View style={s.panel}><Text style={s.panelTitle}>Menu public</Text><Text style={s.itemDesc}>Tes clients peuvent ouvrir ce lien sans créer de compte.</Text><Text selectable style={s.infoValue}>{WEB_URL+"?restaurant="+encodeURIComponent(restaurant.slug)}</Text><Btn title="Ouvrir le menu public" onPress={()=>Linking.openURL(WEB_URL+"?restaurant="+encodeURIComponent(restaurant.slug))}/><Btn title="Partager le lien" secondary onPress={()=>Share.share({message:WEB_URL+"?restaurant="+encodeURIComponent(restaurant.slug)})}/></View><View style={s.panel}><View style={s.profileHead}><Text style={s.panelTitle}>Compte utilisateur</Text><Pill color={C.green}>● Connecté</Pill></View><Text style={s.infoValue}>{profileName||"Compte QRESTO"}</Text><Text style={s.itemDesc}>{session.user.email}</Text><Text style={s.hint}>Cette adresse e-mail est liée à ton compte et sert à la connexion.</Text></View><Text style={s.hint}>QRESTO · Simplifiez. Commandez. Savourez.</Text><View style={s.logoutWrap}><Pressable onPress={logout} style={s.logoutSmall}><Text style={s.logoutSmallText}>↪  Se déconnecter</Text></Pressable></View></>;

  return <SafeAreaView style={s.safe}><ExpoStatusBar hidden/><View style={s.top}><Brand/><Pressable onPress={loadWorkspace} style={s.refresh}><Text style={s.refreshText}>{refreshing?"…":"↻"}</Text></Pressable></View><ScrollView contentContainerStyle={s.main} key={tab}>{tab==="Accueil"?renderHome():tab==="Commandes"?renderOrders():tab==="Menu"?renderMenu():tab==="Tables & QR"?renderTables():renderRestaurant()}</ScrollView><View style={s.nav}>{(["Accueil","Commandes","Menu","Tables & QR","Restaurant"] as Tab[]).map((t,i)=><Pressable key={t} onPress={()=>setTab(t)} style={[s.navItem,tab===t&&s.navActive]}><Text style={[s.navIcon,tab===t&&{color:C.blue}]}>{["⌂","≡","▤","▦","⚙"][i]}</Text><Text numberOfLines={1} style={[s.navText,tab===t&&{color:C.blue,fontWeight:"900"}]}>{t}</Text></Pressable>)}</View></SafeAreaView>;
}

function Brand(){return <View style={s.brandRow}><Image source={require("./assets/qresto-logo.png")} style={s.logoImage} resizeMode="contain"/><View><Text style={s.brand}>Q-Resto</Text><Text style={s.tagline}>SIMPLIFIEZ · COMMANDEZ · SAVOUREZ</Text></View></View>;}
function Stat({label,value}:{label:string;value:string}){return <View style={s.stat}><Text style={s.statLabel}>{label}</Text><Text numberOfLines={1} adjustsFontSizeToFit style={s.statValue}>{value}</Text></View>;}
function Section({title,action,onAction}:{title:string;action?:string;onAction?:()=>void}){return <View style={s.section}><Text style={s.sectionTitle}>{title}</Text>{action&&<Pressable onPress={onAction}><Text style={s.link}>{action} ›</Text></Pressable>}</View>;}
function Empty({title,body}:{title:string;body:string}){return <View style={s.empty}><Text style={s.emptyTitle}>{title}</Text><Text style={s.itemDesc}>{body}</Text></View>;}
function OrderCard({order,onStatus,onDetails}:{order:Order;onStatus:(id:string,status:string)=>void;onDetails:(order:Order)=>void}){const next=order.status==="awaiting_payment"?"accepted":order.status==="paid"?"accepted":order.status==="accepted"?"preparing":order.status==="preparing"?"ready":order.status==="ready"?"completed":null;return <View style={s.order}><View style={s.orderTop}><Text style={s.orderNo}>Commande #{order.order_number}</Text><Pill color={statusColor(order.status)}>{statusLabel(order.status)}</Pill></View><Text style={s.itemTitle}>{order.customer_name||"Client"}</Text><Text style={s.itemDesc}>{new Date(order.created_at).toLocaleString("fr-FR",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"})} · {order.service_type==="delivery"?"Livraison":order.service_type==="takeaway"?"À emporter":"Sur place"}{order.table_id&&order.service_type!=="delivery"&&order.service_type!=="takeaway"?" · "+(order.table_name||"Service à table"):""}</Text>{!!order.customer_note&&<Text style={s.note}>Note : {order.customer_note}</Text>}<View style={s.orderBottom}><Text style={s.price}>{money(order.total_xof)}</Text><Pressable onPress={()=>onDetails(order)} style={[s.smallBtn,{backgroundColor:"#fff7ed"}]}><Text style={[s.smallBtnText,{color:"#c75b1c"}]}>Détails</Text></Pressable>{next&&<Pressable onPress={()=>onStatus(order.id,next)} style={s.smallBtn}><Text style={s.smallBtnText}>{next==="accepted"?"Accepter":next==="preparing"?"Préparer":next==="ready"?"Marquer prête":"Terminer"}</Text></Pressable>}</View></View>;}
const s=StyleSheet.create({
 safe:{flex:1,backgroundColor:C.cream},center:{flex:1,alignItems:"center",justifyContent:"center",gap:12},header:{backgroundColor:C.navy,padding:22},top:{backgroundColor:C.navy,paddingHorizontal:18,paddingVertical:13,flexDirection:"row",alignItems:"center",justifyContent:"space-between"},brandRow:{flexDirection:"row",alignItems:"center",gap:11},logoImage:{width:56,height:56},brand:{fontSize:25,fontFamily:"CormorantGaramond_700Bold",fontWeight:"700",letterSpacing:0.1,color:"#ffffff"},tagline:{fontSize:7,fontWeight:"800",letterSpacing:1.0,color:"#c75b1c",marginTop:4},refresh:{width:38,height:38,borderRadius:12,backgroundColor:"#ffffff14",alignItems:"center",justifyContent:"center"},refreshText:{fontSize:23,color:"#ffffff"},main:{padding:19,paddingBottom:32},welcome:{marginTop:8,marginBottom:18},eyebrow:{fontSize:10,fontWeight:"900",letterSpacing:1.6,color:C.blue},heading:{fontSize:34,lineHeight:42,fontFamily:"CormorantGaramond_700Bold",fontWeight:"700",letterSpacing:0,color:C.ink,marginTop:9},sub:{fontSize:13,lineHeight:21,color:C.muted,marginTop:8,letterSpacing:0.1},stats:{flexDirection:"row",gap:8,marginBottom:25},stat:{flex:1,minWidth:0,backgroundColor:C.white,borderRadius:17,padding:13,borderWidth:1,borderColor:C.line},statLabel:{fontSize:10,color:C.muted,fontWeight:"700"},statValue:{fontSize:18,color:C.ink,fontFamily:"CormorantGaramond_700Bold",fontWeight:"700",marginTop:8},section:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginTop:16,marginBottom:12},
 orderTabs:{flexDirection:"row",gap:6,marginTop:16,marginBottom:17,backgroundColor:"#f3e3d4",padding:5,borderRadius:14,borderWidth:1,borderColor:C.line},orderTab:{flex:1,minWidth:0,paddingVertical:10,paddingHorizontal:4,borderRadius:10,alignItems:"center",justifyContent:"center",gap:5},orderTabActive:{backgroundColor:"#ffffff",borderWidth:1,borderColor:"#c75b1c"},orderTabText:{fontSize:10,fontWeight:"800",color:C.muted},orderTabTextActive:{color:C.ink},orderCount:{minWidth:22,height:20,paddingHorizontal:6,borderRadius:10,backgroundColor:"#f3e3d4",alignItems:"center",justifyContent:"center"},orderCountActive:{backgroundColor:C.gold},orderCountText:{fontSize:10,fontWeight:"900",color:C.muted},orderCountTextActive:{color:C.navy},sectionTitle:{fontSize:21,fontFamily:"CormorantGaramond_700Bold",fontWeight:"700",letterSpacing:0,color:C.ink},link:{fontSize:12,color:C.blue,fontWeight:"800"},order:{backgroundColor:C.white,borderRadius:18,padding:16,marginBottom:11,borderWidth:1,borderColor:C.line},orderTop:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:10},orderNo:{fontSize:12,fontWeight:"900",color:"#c75b1c"},itemTitle:{fontSize:16,fontFamily:"CormorantGaramond_700Bold",fontWeight:"700",letterSpacing:0.1,color:C.ink},itemDesc:{fontSize:12,color:C.muted,marginTop:5,lineHeight:18},pill:{alignSelf:"flex-start",borderRadius:30,paddingHorizontal:9,paddingVertical:5,marginTop:7},pillText:{fontSize:10,fontWeight:"900"},orderBottom:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginTop:13},price:{fontSize:14,fontWeight:"900",color:"#c75b1c",marginTop:7},smallBtn:{backgroundColor:"#fff7ed",paddingHorizontal:13,paddingVertical:9,borderRadius:10},editIconButton:{width:34,height:34,borderRadius:17,backgroundColor:"#f3e3d4",alignItems:"center",justifyContent:"center",borderWidth:1,borderColor:"#efd1b7"},editIconText:{fontSize:19,color:"#a94f22",fontWeight:"700",lineHeight:22},smallBtnText:{fontSize:11,color:"#c75b1c",fontWeight:"900"},note:{fontSize:12,color:C.muted,marginTop:8,fontStyle:"italic"},quickRow:{gap:8},quick:{backgroundColor:C.white,padding:15,borderRadius:13,flexDirection:"row",justifyContent:"space-between",borderWidth:1,borderColor:C.line},quickText:{fontWeight:"800",color:C.ink},quickArrow:{fontSize:18,color:C.blue},empty:{padding:20,backgroundColor:C.white,borderRadius:15,borderWidth:1,borderColor:C.line,marginBottom:12},emptyTitle:{fontSize:17,fontFamily:"CormorantGaramond_700Bold",fontWeight:"700",color:C.ink,marginBottom:5},itemCard:{backgroundColor:C.white,borderRadius:15,padding:15,marginBottom:9,borderWidth:1,borderColor:C.line,flexDirection:"row",alignItems:"center",gap:10},panel:{backgroundColor:C.white,padding:18,borderRadius:19,borderWidth:1,borderColor:C.line,marginBottom:15},panelTitle:{fontSize:19,fontFamily:"CormorantGaramond_700Bold",fontWeight:"700",color:C.ink,marginBottom:12},categoryRow:{flexDirection:"row",flexWrap:"wrap",gap:7,marginTop:10},qrCard:{backgroundColor:C.white,padding:14,borderRadius:16,borderWidth:1,borderColor:C.line,marginBottom:10,flexDirection:"row",alignItems:"center",justifyContent:"space-between"},qrBox:{backgroundColor:"#ffffff",padding:8,borderRadius:10,alignItems:"center"},qrCaption:{fontSize:8,fontWeight:"900",color:C.muted,marginTop:5,letterSpacing:1},hint:{fontSize:11,color:C.muted,lineHeight:17,marginTop:8,marginBottom:12},profileHead:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:10},infoRow:{paddingVertical:12,borderBottomWidth:1,borderBottomColor:C.line},infoLabel:{fontSize:11,fontWeight:"700",color:C.muted,letterSpacing:0.4},infoValue:{fontSize:14,fontWeight:"700",color:C.ink,marginTop:5},logoutWrap:{marginTop:22,marginBottom:24,paddingTop:12,borderTopWidth:1,borderTopColor:C.line,alignItems:"flex-start"},logoutSmall:{paddingVertical:8,paddingHorizontal:12,borderRadius:10,backgroundColor:"#fff7ed"},logoutSmallText:{fontSize:12,fontWeight:"700",color:"#a94f22"},qrDownload:{marginTop:9,paddingHorizontal:10,paddingVertical:8,borderRadius:9,backgroundColor:"#fff7ed"},qrDownloadText:{fontSize:10,fontWeight:"900",color:"#c75b1c"},nav:{flexDirection:"row",backgroundColor:C.white,borderTopWidth:1,borderColor:C.line,paddingTop:8,paddingBottom:Platform.OS==="ios"?18:8},navItem:{flex:1,alignItems:"center",justifyContent:"center",paddingHorizontal:2,paddingVertical:4},navActive:{backgroundColor:"#f3e3d4",borderRadius:10},navIcon:{fontSize:18,color:C.muted},navText:{fontSize:9,color:C.muted,marginTop:3},form:{padding:22,paddingTop:30},passwordInputWrap:{flexDirection:"row",alignItems:"center",backgroundColor:"#fff7ed",borderWidth:1,borderColor:"#efd1b7",borderRadius:14,overflow:"hidden"},passwordToggle:{paddingHorizontal:13,paddingVertical:15},passwordToggleText:{fontSize:11,fontWeight:"900",color:"#a94f22"},photoPicker:{borderWidth:1,borderStyle:"dashed",borderColor:"#c75b1c",borderRadius:13,padding:15,alignItems:"center",backgroundColor:"#fffaf5"},photoPickerText:{fontSize:12,fontWeight:"800",color:"#a94f22"},photoPreviewWrap:{marginTop:10,alignItems:"flex-start",gap:8},photoPreview:{width:116,height:88,borderRadius:12,backgroundColor:"#fff7ed"},removePhoto:{fontSize:11,fontWeight:"800",color:"#dc2626"},productThumb:{width:"100%",height:120,borderRadius:10,marginBottom:10,backgroundColor:"#fff7ed"},label:{fontSize:11,fontWeight:"800",letterSpacing:0.35,color:C.ink,marginBottom:7},input:{backgroundColor:"#fff7ed",borderWidth:1,borderColor:"#efd1b7",borderRadius:14,paddingHorizontal:16,paddingVertical:15,fontSize:15,color:C.ink,letterSpacing:0.1,fontFamily:"DMSans_400Regular"},btn:{backgroundColor:C.gold,padding:16,borderRadius:14,alignItems:"center",marginTop:8,elevation:1},btnSecondary:{backgroundColor:"#a94f22",marginTop:10},btnDanger:{backgroundColor:"#dc2626",paddingVertical:12,borderRadius:10,elevation:0},btnText:{fontSize:14,fontWeight:"900",letterSpacing:0.25,color:"#ffffff"},feedback:{color:C.red,fontSize:12,lineHeight:18,marginTop:12},small:{fontSize:10,color:C.muted,textAlign:"center",lineHeight:16,marginTop:15},noteText:{fontSize:12,color:C.muted}
});
