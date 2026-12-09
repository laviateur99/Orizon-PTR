"use client";

import { useEffect, useState } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { UserManagementPanel } from "@/features/auth/UserManagementPanel";
import { ResourceManagement } from "@/features/fleet/ResourceManagement";
import { subscribeAircraft } from "@/features/fleet/firestore";
import type { Aircraft } from "@/features/fleet/types";
import { useAuth } from "@/features/auth/AuthProvider";
import { canManageAdministration } from "@/features/auth/types";
import { OrganizationsAdminPanel } from "@/features/organizations/OrganizationsAdminPanel";

export function AdminPage() {
  const {profile}=useAuth();
  const [error,setError]=useState("");
  const [aircraft,setAircraft]=useState<Aircraft[]>([]);
  useEffect(()=>subscribeAircraft({next:setAircraft,error:value=>setError(value.message)}),[]);
  return <><PageHeader title="Administration" subtitle="Utilisateurs, organisations et ressources"/>
    <UserManagementPanel/>
    {profile?.role==="Administrateur"&&<OrganizationsAdminPanel/>}
    <ResourceManagement aircraft={aircraft}/>
    {error&&<div className="notice error">{error}</div>}
    <section className="card admin-settings-link"><div><h2>Réglages de l’horaire</h2><p>Modifier la plage horaire, la précision des réservations et l’ordre des ressources.</p></div><a className="button secondary" href="/admin/schedule">Ouvrir les réglages</a></section>
    {process.env.NEXT_PUBLIC_APP_ENV==="test"&&canManageAdministration(profile)&&<section className="card admin-settings-link"><div><h2>Commentaires de test</h2><p>Consulter les observations envoyées par les employés pendant la période d’essai.</p></div><a className="button secondary" href="/admin/test-feedback">Voir les commentaires</a></section>}
  </>;
}
