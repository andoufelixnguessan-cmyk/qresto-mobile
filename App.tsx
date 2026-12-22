import React, { useEffect, useState } from "react";
import { ActivityIndicator, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, View } from "react-native";
import { StatusBar as ExpoStatusBar } from "expo-status-bar";
import { supabase } from "./lib/supabase";

const C = { navy: "#101B33", blue: "#246BFD", gold: "#D6AD62", cream: "#F7F5F0", ink: "#182238", muted: "#778197", white: "#FFFFFF" };

export default function App() {
  const [session, setSession] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!supabase) { setLoading(false); return; }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => listener.subscription.unsubscribe();
  }, []);

  return (
    <SafeAreaView style={s.safe}>
      <ExpoStatusBar style="light" />
      <StatusBar barStyle="light-content" backgroundColor={C.navy} />
      <View style={s.header}>
        <View style={s.logo}><Text style={s.logoText}>Q</Text></View>
        <View><Text style={s.brand}>QRESTO</Text><Text style={s.tagline}>SIMPLIFIEZ. COMMANDEZ. SAVOUREZ.</Text></View>
      </View>
      {loading ? <View style={s.center}><ActivityIndicator color={C.blue} /><Text style={s.muted}>Chargement de votre espace…</Text></View> :
        <ScrollView contentContainerStyle={s.content}>
          <Text style={s.eyebrow}>ESPACE RESTAURATEUR</Text>
          <Text style={s.title}>{session ? "Bienvenue sur QRESTO" : "Votre restaurant, à portée de main."}</Text>
          <Text style={s.body}>{session ? "Votre session est active. Les modules de gestion arrivent progressivement." : "Gérez vos commandes, votre menu et vos tables depuis une seule application."}</Text>
          {!supabase && <View style={s.notice}><Text style={s.noticeTitle}>Configuration nécessaire</Text><Text style={s.body}>Ajoutez les variables Supabase dans le fichier .env pour connecter votre espace.</Text></View>}
          {supabase && !session && <View style={s.notice}><Text style={s.noticeTitle}>Connexion requise</Text><Text style={s.body}>La connexion sera activée dans la prochaine étape de l'intégration.</Text></View>}
          <View style={s.grid}>
            {[
              ["01","Commandes","Suivez les commandes en temps réel."],
              ["02","Menu","Gérez plats, catégories et prix."],
              ["03","Tables & QR","Créez et gérez les QR codes."],
              ["04","Restaurant","Configurez votre établissement."]
            ].map(([n,t,d]) => <View key={n} style={s.card}><Text style={s.number}>{n}</Text><Text style={s.cardTitle}>{t}</Text><Text style={s.cardBody}>{d}</Text></View>)}
          </View>
          <Text style={s.footer}>QRESTO MOBILE · VERSION DE DÉMARRAGE</Text>
        </ScrollView>
      }
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  safe:{flex:1,backgroundColor:C.cream}, header:{backgroundColor:C.navy,paddingHorizontal:22,paddingVertical:22,flexDirection:"row",alignItems:"center",gap:12},
  logo:{width:46,height:46,borderRadius:14,backgroundColor:C.gold,alignItems:"center",justifyContent:"center"},logoText:{fontSize:28,fontWeight:"900",color:C.navy},
  brand:{fontSize:21,fontWeight:"900",letterSpacing:2,color:C.white},tagline:{fontSize:8,fontWeight:"700",letterSpacing:1.2,color:C.gold,marginTop:3},
  content:{padding:22,paddingBottom:40},eyebrow:{color:C.blue,fontSize:10,fontWeight:"900",letterSpacing:1.8,marginTop:10},
  title:{fontSize:30,lineHeight:36,fontWeight:"900",color:C.ink,marginTop:12},body:{fontSize:14,lineHeight:22,color:C.muted,marginTop:10},
  grid:{gap:12,marginTop:24},card:{backgroundColor:C.white,borderRadius:18,padding:18,borderWidth:1,borderColor:"#E9E7E1"},
  number:{fontSize:11,color:C.gold,fontWeight:"900"},cardTitle:{fontSize:17,fontWeight:"800",color:C.ink,marginTop:8},cardBody:{fontSize:13,color:C.muted,marginTop:5},
  notice:{backgroundColor:"#EAF0FF",padding:16,borderRadius:16,marginTop:20},noticeTitle:{fontSize:15,fontWeight:"800",color:C.navy},
  center:{flex:1,alignItems:"center",justifyContent:"center",gap:12},muted:{color:C.muted},footer:{fontSize:9,color:C.muted,textAlign:"center",letterSpacing:1.2,marginTop:28}
});
