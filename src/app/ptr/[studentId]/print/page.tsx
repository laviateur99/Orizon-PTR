import { PTRPrintPage } from "@/features/ptr/PTRPrintPage";
import type { PTRLicenseStage } from "@/features/ptr/PTRPrintPage";
export default async function Page({params,searchParams}:{params:Promise<{studentId:string}>;searchParams:Promise<{stage?:string}>}){
  const {studentId}=await params,{stage}=await searchParams;
  const printStage:PTRLicenseStage=stage==="LOISIR"||stage==="PPL"||stage==="CPL"?stage:"FULL";
  return <PTRPrintPage studentId={studentId} stage={printStage}/>;
}
