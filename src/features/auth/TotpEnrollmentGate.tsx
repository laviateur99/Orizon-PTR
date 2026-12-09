"use client";

import { useEffect,useState } from "react";
import { multiFactor,sendEmailVerification,TotpMultiFactorGenerator,type TotpSecret } from "firebase/auth";
import QRCode from "qrcode";
import { OrizonLogo } from "@/components/branding/OrizonLogo";
import { auth } from "@/services/firebase/client";
import { useAuth } from "./AuthProvider";

const issuer="Orizon Flight Director";

export function TotpEnrollmentGate({children}:{children:React.ReactNode}){
 const{user,logout}=useAuth(),[secret,setSecret]=useState<TotpSecret|null>(null),[qr,setQr]=useState(""),[code,setCode]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const enabled=process.env.NEXT_PUBLIC_TOTP_MFA_ENABLED==="true";
 const enrolled=Boolean(user&&multiFactor(user).enrolledFactors.some(f=>f.factorId===TotpMultiFactorGenerator.FACTOR_ID));
 useEffect(()=>{if(!secret||!user?.email)return;QRCode.toDataURL(secret.generateQrCodeUrl(user.email,issuer),{width:240,margin:1}).then(setQr).catch(()=>setMessage("Impossible de produire le code QR. Utilisez la clé manuelle ci-dessous."))},[secret,user?.email]);
 if(!enabled||enrolled)return <>{children}</>;

 async function refreshUser(){setBusy(true);setMessage("");try{await auth.currentUser?.reload();window.location.reload()}catch(error){setMessage(error instanceof Error?error.message:"Vérification impossible.")}finally{setBusy(false)}}
 async function sendVerification(){if(!user)return;setBusy(true);setMessage("");try{await sendEmailVerification(user);setMessage("Courriel de vérification envoyé. Ouvrez-le, puis revenez ici.")}catch(error){setMessage(error instanceof Error?error.message:"Envoi impossible.")}finally{setBusy(false)}}
 async function begin(){if(!user)return;setBusy(true);setMessage("");try{const session=await multiFactor(user).getSession();setSecret(await TotpMultiFactorGenerator.generateSecret(session))}catch(error){setMessage(error instanceof Error?error.message:"Impossible de préparer l’authentification.")}finally{setBusy(false)}}
 async function enroll(e:React.FormEvent){e.preventDefault();if(!user||!secret)return;setBusy(true);setMessage("");try{const assertion=TotpMultiFactorGenerator.assertionForEnrollment(secret,code.trim());await multiFactor(user).enroll(assertion,"Application d’authentification");window.location.reload()}catch(error){setMessage(error instanceof Error?error.message:"Le code est invalide ou expiré.")}finally{setBusy(false)}}

 return <main className="login-page"><section className="login-card mfa-card"><div className="login-brand"><OrizonLogo/></div><h1>Protéger votre compte</h1><p>Flight Director exige maintenant un code temporaire en plus du mot de passe pour tous les utilisateurs.</p>
  {message&&<div className={`notice ${message.includes("envoyé")?"":"error"}`}>{message}</div>}
  {!user?.emailVerified?<><div className="notice">Votre adresse courriel doit d’abord être vérifiée.</div><button className="button" disabled={busy} onClick={sendVerification}>Envoyer le courriel de vérification</button><button className="button secondary" disabled={busy} onClick={refreshUser}>J’ai vérifié mon adresse</button></>:!secret?<><ol className="mfa-steps"><li>Installez ou ouvrez Microsoft Authenticator, Google Authenticator ou 1Password.</li><li>Cliquez ci-dessous pour afficher le code QR.</li></ol><button className="button" disabled={busy} onClick={begin}>{busy?"Préparation…":"Configurer mon code TOTP"}</button></>:<><p className="mfa-instruction">Scannez ce code QR avec votre application d’authentification.</p>{qr&&<img className="mfa-qr" src={qr} alt="Code QR pour configurer le TOTP"/>}<details className="mfa-secret"><summary>Utiliser plutôt une clé manuelle</summary><code>{secret.secretKey}</code></details><form onSubmit={enroll}><label>Code à 6 chiffres<input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,"").slice(0,6))}/></label><button className="button" disabled={busy||code.length!==6}>{busy?"Validation…":"Activer la double authentification"}</button></form></>}
  <button className="text-button setup" onClick={logout}>Déconnexion</button>
 </section></main>;
}
