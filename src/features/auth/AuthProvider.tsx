"use client";
import { createContext,useContext,useEffect,useMemo,useState } from "react";
import { onAuthStateChanged,signOut,type User } from "firebase/auth";
import { collection,doc,getDoc,getDocs,limit,onSnapshot,query,serverTimestamp,setDoc,updateDoc,type Unsubscribe } from "firebase/firestore";
import { auth,authPersistenceReady,db } from "@/services/firebase/client";
import { hasModuleAccess,rolePermissions,type AppModule,type UserProfile } from "./types";
import { setOrgContext } from "@/features/organizations/orgContext";

type AuthValue={user:User|null;profile:UserProfile|null;loading:boolean;can:(module:AppModule)=>boolean;logout:()=>Promise<void>};
const Context=createContext<AuthValue|null>(null);
const asProfile=(uid:string,data:Record<string,unknown>):UserProfile=>{const role=(data.role as UserProfile["role"])||"Étudiant";return{uid,name:String(data.name||""),email:String(data.email||""),role,permissions:Array.isArray(data.permissions)?data.permissions as AppModule[]:rolePermissions[role],active:data.active!==false,mustSetPassword:data.mustSetPassword===true,linkedStudentId:String(data.linkedStudentId||""),linkedInstructorId:String(data.linkedInstructorId||""),createdAt:String(data.createdAt||""),lastLoginAt:String(data.lastLoginAt||""),orgIds:Array.isArray(data.orgIds)?data.orgIds.filter((item:unknown):item is string=>typeof item==="string"):[],schoolOrgId:typeof data.schoolOrgId==="string"&&data.schoolOrgId?data.schoolOrgId:undefined,mroOrgId:typeof data.mroOrgId==="string"&&data.mroOrgId?data.mroOrgId:undefined}};
const applyOrgContext=(profile:UserProfile|null)=>setOrgContext({orgIds:profile?.orgIds||[],schoolOrgId:profile?.schoolOrgId,mroOrgId:profile?.mroOrgId});
const IDLE_LIMIT_MS=30*60*1000;
const LAST_ACTIVITY_KEY="orizon:last-authenticated-activity";

export function AuthProvider({children}:{children:React.ReactNode}){
 const[user,setUser]=useState<User|null>(null),[profile,setProfile]=useState<UserProfile|null>(null),[loading,setLoading]=useState(true);
 useEffect(()=>{
  let offProfile:Unsubscribe|undefined;
  let offAuth:Unsubscribe|undefined;
  // Safari peut refuser ponctuellement l'accès à son stockage de session après
  // un déploiement ou une sortie de veille. L'authentification doit tout de
  // même démarrer; sinon l'application reste indéfiniment sur « Chargement ».
  void authPersistenceReady.catch(()=>undefined).then(()=>{offAuth=onAuthStateChanged(auth,async current=>{
   offProfile?.();offProfile=undefined;setLoading(true);setUser(current);applyOrgContext(null);setProfile(null);
   if(!current){setLoading(false);return;}
   const ref=doc(db,"users",current.uid);
   offProfile=onSnapshot(ref,value=>{
    const next=value.exists()?asProfile(current.uid,value.data()):null;
    applyOrgContext(next);
    setProfile(next);
    setLoading(false);
   },()=>{setProfile(null);setLoading(false)});
   try{
    let snap=await getDoc(ref);
    if(!snap.exists()){
     const email=(current.email||"").trim().toLowerCase(),invitation=email?await getDoc(doc(db,"pendingInvitations",email)):null;
     if(invitation?.exists()){
      const data=invitation.data();
      const inviteOrg=typeof data.orgId==="string"&&data.orgId?{orgId:data.orgId,orgType:data.orgType==="mro"?"mro":"school",orgRole:typeof data.orgRole==="string"?data.orgRole:"staff"}:null;
      await setDoc(ref,{name:data.name||email,email,role:data.role,permissions:data.permissions,active:true,mustSetPassword:true,linkedStudentId:data.linkedStudentId||"",linkedInstructorId:data.linkedInstructorId||"",invitedAt:data.invitedAt||"",acceptedAt:new Date().toISOString(),createdAtServer:serverTimestamp(),...(inviteOrg?{orgIds:[inviteOrg.orgId],...(inviteOrg.orgType==="mro"?{mroOrgId:inviteOrg.orgId}:{schoolOrgId:inviteOrg.orgId})}:{})});
      if(inviteOrg)await setDoc(doc(db,"organizations",inviteOrg.orgId,"members",current.uid),{userId:current.uid,orgId:inviteOrg.orgId,role:inviteOrg.orgRole,active:true,displayName:String(data.name||email),updatedAt:serverTimestamp()});
      snap=await getDoc(ref);
     }else{
      const any=await getDocs(query(collection(db,"users"),limit(1)));
      if(any.empty){
       await setDoc(ref,{name:current.displayName||current.email?.split("@")[0]||"Administrateur",email:current.email||"",role:"Administrateur",permissions:rolePermissions.Administrateur,active:true,mustSetPassword:false,linkedStudentId:"",createdAt:new Date().toISOString(),createdAtServer:serverTimestamp()});
       snap=await getDoc(ref);
      }
     }
    }
    if(snap.exists()){
     const created=asProfile(current.uid,snap.data());applyOrgContext(created);setProfile(created);setLoading(false);
     void updateDoc(ref,{lastLoginAt:new Date().toISOString(),lastLoginAtServer:serverTimestamp()}).catch(()=>undefined);
    }
   }catch{
    setLoading(false);
   }
  })});
  return()=>{offProfile?.();offAuth?.()};
 },[]);
 useEffect(()=>{
  if(!user||typeof window==="undefined")return;
  let signingOut=false;
  const now=()=>Date.now();
  const stored=Number(window.sessionStorage.getItem(LAST_ACTIVITY_KEY)||0);
  const expire=()=>{if(signingOut)return;signingOut=true;window.sessionStorage.removeItem(LAST_ACTIVITY_KEY);void signOut(auth)};
  const isExpired=()=>{const last=Number(window.sessionStorage.getItem(LAST_ACTIVITY_KEY)||0);return Boolean(last&&now()-last>=IDLE_LIMIT_MS)};
  const activity=()=>{if(isExpired()){expire();return}window.sessionStorage.setItem(LAST_ACTIVITY_KEY,String(now()))};
  const visibility=()=>{if(document.visibilityState==="visible")activity()};
  if(stored&&now()-stored>=IDLE_LIMIT_MS){expire();return}
  window.sessionStorage.setItem(LAST_ACTIVITY_KEY,String(stored||now()));
  const events:[keyof WindowEventMap,AddEventListenerOptions][]=[["pointerdown",{passive:true}],["keydown",{}],["touchstart",{passive:true}],["focus",{}]];
  events.forEach(([name,options])=>window.addEventListener(name,activity,options));
  document.addEventListener("visibilitychange",visibility);
  const timer=window.setInterval(()=>{if(isExpired())expire()},60_000);
  return()=>{events.forEach(([name,options])=>window.removeEventListener(name,activity,options));document.removeEventListener("visibilitychange",visibility);window.clearInterval(timer)};
 },[user]);
 const value=useMemo<AuthValue>(()=>({user,profile,loading,can:module=>hasModuleAccess(profile,module),logout:()=>signOut(auth)}),[user,profile,loading]);
 return <Context.Provider value={value}>{children}</Context.Provider>;
}
export const useAuth=()=>{const value=useContext(Context);if(!value)throw new Error("AuthProvider manquant");return value};
