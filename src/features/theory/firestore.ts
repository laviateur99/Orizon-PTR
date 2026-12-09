import {arrayRemove,arrayUnion,collection,deleteDoc,doc,getDocs,onSnapshot,query,serverTimestamp,setDoc,where,writeBatch,type DocumentData,type FirestoreError,type Unsubscribe} from "firebase/firestore";
import {db} from "@/services/firebase/client";
import {withSchoolOrg} from "@/features/organizations/scope";
import type{SchedulerEvent}from"@/features/scheduler/types";
import{schedulerEventPayload}from"@/features/scheduler/firestore";
import{isPilotTrainingOnlineSession,simulatorAssignmentForTheorySession,type TheoryCohort,type TheoryCohortLifecycleActor,type TheoryCohortStatus,type TheoryScheduleImportRecord,type TheorySession}from"./types";

const text=(value:unknown)=>typeof value==="string"?value:"";
const strings=(value:unknown)=>Array.isArray(value)?value.filter((item):item is string=>typeof item==="string"):[];
const attendance=(value:unknown)=>value&&typeof value==="object"?Object.fromEntries(Object.entries(value).filter(([,status])=>status==="Présent"||status==="Absent")) as Record<string,"Présent"|"Absent">:{};
const withoutUndefined=(value:Record<string,unknown>)=>Object.fromEntries(Object.entries(value).filter(([,item])=>item!==undefined));
const mapCohort=(id:string,data:DocumentData):TheoryCohort=>({id,trainingCohortId:text(data.trainingCohortId)||undefined,name:text(data.name),program:text(data.program),studentIds:strings(data.studentIds),status:(data.status==="Terminée"||data.status==="Archivée"?data.status:"Active"),endDate:text(data.endDate)||undefined,lifecycleUpdatedAt:text(data.lifecycleUpdatedAt)||undefined,lifecycleUpdatedBy:text(data.lifecycleUpdatedBy)||undefined,lifecycleReason:text(data.lifecycleReason)||undefined,...(data.theoryCourseType==="PPL"||data.theoryCourseType==="CPL"||data.theoryCourseType==="OTHER"?{theoryCourseType:data.theoryCourseType}:{})});
const mapSession=(id:string,data:DocumentData):TheorySession=>({id,courseTemplateId:text(data.courseTemplateId)||undefined,courseSessionTemplateId:text(data.courseSessionTemplateId)||undefined,courseNumber:text(data.courseNumber)||undefined,title:text(data.title),program:text(data.program),topic:text(data.topic),date:text(data.date),startTime:text(data.startTime),endTime:text(data.endTime),instructorId:text(data.instructorId),instructorName:text(data.instructorName),roomId:text(data.roomId),roomName:text(data.roomName),cohortId:text(data.cohortId),cohortName:text(data.cohortName),studentIds:strings(data.studentIds),studentNames:strings(data.studentNames),additionalStudentIds:strings(data.additionalStudentIds),additionalParticipantsVersion:typeof data.additionalParticipantsVersion==="number"?data.additionalParticipantsVersion:undefined,attendance:attendance(data.attendance),status:(text(data.status)||"Planifiée") as TheorySession["status"],notes:text(data.notes),importBatchId:text(data.importBatchId)||undefined,importRowKey:text(data.importRowKey)||undefined,planningWarnings:strings(data.planningWarnings),activityType:data.activityType==="Simulator"?"Simulator":"Theory",simulatorId:text(data.simulatorId)||undefined,simulatorName:text(data.simulatorName)||undefined,simulatorTcId:text(data.simulatorTcId)||undefined,deliveryMode:data.deliveryMode==="Online"?"Online":"InPerson",theoryCourseType:data.theoryCourseType==="PPL"||data.theoryCourseType==="CPL"||data.theoryCourseType==="OTHER"?data.theoryCourseType:undefined});
const mapImport=(id:string,data:DocumentData):TheoryScheduleImportRecord=>({id,batchId:text(data.batchId),fileName:text(data.fileName),action:(text(data.action)||"Importation") as TheoryScheduleImportRecord["action"],sessionIds:strings(data.sessionIds),createdCount:typeof data.createdCount==="number"?data.createdCount:0,updatedCount:typeof data.updatedCount==="number"?data.updatedCount:0,warningCount:typeof data.warningCount==="number"?data.warningCount:0,blockedCount:typeof data.blockedCount==="number"?data.blockedCount:0,actorId:text(data.actorId),actorName:text(data.actorName),actorRole:text(data.actorRole),createdAt:text(data.createdAt)});
export function subscribeTheoryCohorts(next:(values:TheoryCohort[])=>void,error:(value:FirestoreError)=>void):Unsubscribe{return onSnapshot(collection(db,"theoryCohorts"),snapshot=>next(snapshot.docs.map(item=>mapCohort(item.id,item.data()))),error);}
export function subscribeTheorySessions(next:(values:TheorySession[])=>void,error:(value:FirestoreError)=>void):Unsubscribe{return onSnapshot(collection(db,"theorySessions"),snapshot=>next(snapshot.docs.map(item=>mapSession(item.id,item.data()))),error);}
export function subscribeTheoryScheduleImports(next:(values:TheoryScheduleImportRecord[])=>void,error:(value:FirestoreError)=>void):Unsubscribe{return onSnapshot(collection(db,"theoryScheduleImports"),snapshot=>next(snapshot.docs.map(item=>mapImport(item.id,item.data())).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))),error);}
export function subscribeTheorySessionsForStudent(studentId:string,next:(values:TheorySession[])=>void,error:(value:FirestoreError)=>void):Unsubscribe{return onSnapshot(query(collection(db,"theorySessions"),where("studentIds","array-contains",studentId)),snapshot=>next(snapshot.docs.map(item=>mapSession(item.id,item.data()))),error);}
export async function saveTheoryCohort(value:TheoryCohort){
  const cohortRef=doc(db,"theoryCohorts",value.id);
  const [sessionsSnapshot,studentsSnapshot]=await Promise.all([getDocs(collection(db,"theorySessions")),getDocs(collection(db,"students"))]);
  const studentNames=new Map(studentsSnapshot.docs.map(item=>{const data=item.data();return[item.id,text(data.name)||`${text(data.firstName)} ${text(data.lastName)}`.trim()||item.id]}));
  const batch=writeBatch(db);
  batch.set(cohortRef,{...withoutUndefined(value as unknown as Record<string,unknown>),updatedAt:serverTimestamp()},{merge:true});
  sessionsSnapshot.docs.forEach(item=>{
    const data=item.data();
    if(text(data.cohortId)!==value.id||text(data.status)==="Complétée")return;
    const additionalStudentIds=data.additionalParticipantsVersion===2?strings(data.additionalStudentIds):[];
    const participantIds=Array.from(new Set([...value.studentIds,...additionalStudentIds]));
    const participantNames=participantIds.map(id=>studentNames.get(id)||id);
    const previousAttendance=attendance(data.attendance);
    const nextAttendance=Object.fromEntries(Object.entries(previousAttendance).filter(([id])=>participantIds.includes(id)));
    batch.update(item.ref,{cohortName:value.name,studentIds:participantIds,studentNames:participantNames,additionalStudentIds,additionalParticipantsVersion:2,attendance:nextAttendance,updatedAt:serverTimestamp()});
    batch.set(doc(db,"reservations",`theory-${item.id}`),withSchoolOrg({participantStudentIds:participantIds,participantStudentNames:participantNames,theoryAttendance:nextAttendance,updatedAt:serverTimestamp()}),{merge:true});
  });
  await batch.commit();
}
export async function deleteTheoryCohort(id:string){await deleteDoc(doc(db,"theoryCohorts",id));}
export async function updateTheoryCohortLifecycle(value:TheoryCohort,status:TheoryCohortStatus,actor:TheoryCohortLifecycleActor,reason:string,endDate?:string){
  const previousStatus=value.status||"Active",now=new Date().toISOString(),historyRef=doc(collection(db,"theoryCohortHistory"));
  const batch=writeBatch(db);
  batch.update(doc(db,"theoryCohorts",value.id),withoutUndefined({status,endDate:status==="Active"?null:endDate||value.endDate||now.slice(0,10),lifecycleUpdatedAt:now,lifecycleUpdatedBy:actor.name,lifecycleReason:reason,updatedAt:serverTimestamp()}));
  batch.set(historyRef,{cohortId:value.id,cohortName:value.name,action:status==="Active"?"Réouverture":status==="Terminée"?"Cohorte terminée":"Archivage",previousStatus,newStatus:status,endDate:status==="Active"?null:endDate||value.endDate||now.slice(0,10),actor,reason,createdAt:now,createdAtServer:serverTimestamp()});
  await batch.commit();
}
export async function assignStudentToTheoryCohort(studentId:string,cohortId:string){
  const snapshot=await getDocs(collection(db,"theoryCohorts"));
  const batch=writeBatch(db);
  snapshot.docs.forEach(item=>{
    if(item.id===cohortId)batch.update(item.ref,{studentIds:arrayUnion(studentId),updatedAt:serverTimestamp()});
    else if(strings(item.data().studentIds).includes(studentId))batch.update(item.ref,{studentIds:arrayRemove(studentId),updatedAt:serverTimestamp()});
  });
  await batch.commit();
}
const minutes=(value:string)=>{const[hour,minute]=value.split(":").map(Number);return hour*60+minute;};
const theorySessionEvent=(value:TheorySession):SchedulerEvent=>{const inferred=simulatorAssignmentForTheorySession(value),simulator=value.activityType==="Simulator"||Boolean(inferred),online=!simulator&&(value.deliveryMode==="Online"||isPilotTrainingOnlineSession(value)),simulatorId=value.simulatorId||inferred?.id,simulatorTcId=value.simulatorTcId||inferred?.tcId,hours=Math.round((minutes(value.endTime)-minutes(value.startTime))/6)/10;return{
    id:`theory-${value.id}`,theoreticalSessionId:value.id,date:value.date,resourceId:online?"ONLINE-PILOT-TRAINING":simulator?(simulatorId||"SIM-737MAX"):value.instructorId,primaryResourceId:simulator?(simulatorId||"SIM-737MAX"):undefined,
    instructorId:online?undefined:value.instructorId,roomId:simulator||online?undefined:value.roomId||undefined,participantStudentIds:value.studentIds,participantStudentNames:value.studentNames,theoryAttendance:value.attendance,
    type:simulator?"Simulateur":"Cours théorique",reservationType:simulator?"Simulator":"Ground",startMinutes:minutes(value.startTime),endMinutes:minutes(value.endTime),
    title:`${simulator?"Simulateur":"Théorie"} — ${value.title}`,notes:[value.topic,value.cohortName,value.notes].filter(Boolean).join(" · "),simulatorTcId:simulator?simulatorTcId:undefined,
    groundTimeHours:value.status==="Complétée"?hours:undefined,ftdHours:simulator&&value.status==="Complétée"?hours:undefined,
    status:value.status==="Complétée"?"Complété":value.status==="Annulée"?"Annulé":"Planifié"
};};
export async function saveTheorySessions(values:TheorySession[]){
  const batch=writeBatch(db);
  values.forEach(value=>{
    const event=theorySessionEvent(value);
    const inferred=simulatorAssignmentForTheorySession(value),simulator=value.activityType==="Simulator"||Boolean(inferred),online=!simulator&&(value.deliveryMode==="Online"||isPilotTrainingOnlineSession(value));
    batch.set(doc(db,"theorySessions",value.id),{...withoutUndefined(value as unknown as Record<string,unknown>),activityType:simulator?"Simulator":"Theory",deliveryMode:online?"Online":"InPerson",instructorId:value.instructorId,instructorName:value.instructorName||"Pilot Training",roomId:online?"":value.roomId,roomName:online?"En ligne":value.roomName,simulatorId:simulator?(value.simulatorId||inferred?.id||"SIM-737MAX"):null,simulatorName:simulator?(value.simulatorName||inferred?.name||"737MAX"):null,simulatorTcId:simulator?(value.simulatorTcId||inferred?.tcId||"ID303264"):null,additionalStudentIds:value.additionalStudentIds||[],additionalParticipantsVersion:2,updatedAt:serverTimestamp()},{merge:true});
    batch.set(doc(db,"reservations",event.id),withSchoolOrg({...schedulerEventPayload(event),roomId:event.roomId||null,updatedAt:serverTimestamp()}),{merge:true});
  });
  await batch.commit();
}
export async function saveTheorySession(value:TheorySession){
  await saveTheorySessions([value]);
}
export async function recordTheoryScheduleImport(value:TheoryScheduleImportRecord){await setDoc(doc(db,"theoryScheduleImports",value.id),{...value,createdAtServer:serverTimestamp()});}
export async function cancelTheoryImport(batchId:string,values:TheorySession[],actor:{id:string;name:string;role:string}){
  const planned=values.filter(item=>item.importBatchId===batchId&&item.status==="Planifiée");
  if(!planned.length)throw new Error("Cet import ne contient plus aucune séance planifiée à annuler.");
  const batch=writeBatch(db),now=new Date().toISOString();
  planned.forEach(value=>{
    batch.update(doc(db,"theorySessions",value.id),{status:"Annulée",planningWarnings:[],updatedAt:serverTimestamp()});
    batch.set(doc(db,"reservations",`theory-${value.id}`),withSchoolOrg({status:"Annulé",updatedAt:serverTimestamp()}),{merge:true});
  });
  const history:TheoryScheduleImportRecord={id:`theory-import-action-${Date.now()}`,batchId,fileName:"",action:"Annulation",sessionIds:planned.map(item=>item.id),createdCount:0,updatedCount:planned.length,warningCount:0,blockedCount:0,actorId:actor.id,actorName:actor.name,actorRole:actor.role,createdAt:now};
  batch.set(doc(db,"theoryScheduleImports",history.id),{...history,createdAtServer:serverTimestamp()});
  await batch.commit();
  return planned.length;
}
export async function deleteTheorySession(value:TheorySession){
  await Promise.all([deleteDoc(doc(db,"theorySessions",value.id)),deleteDoc(doc(db,"reservations",`theory-${value.id}`))]);
}
