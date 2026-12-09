// Identification structurée du forfait fiscal correspondant — jamais déduite du texte libre
// `program`. Absent = "À confirmer" pour le futur moteur fiscal, pas présumé PPL/CPL.
export type TheoryCourseType="PPL"|"CPL"|"OTHER";
export type TheoryCohortStatus="Active"|"Terminée"|"Archivée";

export type TheoryCohort={
  id:string;
  trainingCohortId?:string;
  name:string;
  program:string;
  studentIds:string[];
  theoryCourseType?:TheoryCourseType;
  status?:TheoryCohortStatus;
  endDate?:string;
  lifecycleUpdatedAt?:string;
  lifecycleUpdatedBy?:string;
  lifecycleReason?:string;
};

export type TheoryCohortLifecycleActor={id:string;name:string;role:string};

export type TheorySession={
  id:string;
  courseTemplateId?:string;
  courseSessionTemplateId?:string;
  courseNumber?:string;
  title:string;
  program:string;
  topic:string;
  date:string;
  startTime:string;
  endTime:string;
  instructorId:string;
  instructorName:string;
  roomId:string;
  roomName:string;
  cohortId:string;
  cohortName:string;
  studentIds:string[];
  studentNames:string[];
  additionalStudentIds?:string[];
  additionalParticipantsVersion?:number;
  attendance:Record<string,"Présent"|"Absent">;
  status:"Planifiée"|"Complétée"|"Annulée";
  notes:string;
  importBatchId?:string;
  importRowKey?:string;
  planningWarnings?:string[];
  activityType?:"Theory"|"Simulator";
  simulatorId?:string;
  simulatorName?:string;
  simulatorTcId?:string;
  deliveryMode?:"InPerson"|"Online";
  theoryCourseType?:TheoryCourseType;
};

export type TheorySimulatorAssignment={id:string;name:string;tcId:string};
export const simulatorAssignmentForTheorySession=(value:Pick<TheorySession,"title"|"topic">):TheorySimulatorAssignment|undefined=>{
  const text=`${value.title} ${value.topic}`.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  if(/profil.*pilote.*ligne/.test(text)&&/(?:b737|737)/.test(text)&&/equipe.*2/.test(text))return{id:"SIM-737MAX",name:"737MAX",tcId:"ID303264"};
  if(/simulateur.*be20/.test(text)&&/equipe.*2/.test(text))return{id:"SIM-DCX",name:"DCX",tcId:"3226"};
  return undefined;
};
export const isCrewSimulatorSession=(value:Pick<TheorySession,"title"|"topic">)=>Boolean(simulatorAssignmentForTheorySession(value));
export const isPilotTrainingOnlineSession=(value:Pick<TheorySession,"title"|"topic">)=>{
  const text=`${value.title} ${value.topic}`.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  if(/simulateur.*be20/.test(text))return false;
  return /preparation a la licence de pilote de ligne/.test(text)||/sommatif saron orizon 1/.test(text)||/synthese samra orizon 1/.test(text);
};
const normalizedTheoryText=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
export const isTheoryAssessment=(session:Pick<TheorySession,"title"|"topic">)=>/\bexamen\b|\bevaluation\b/.test(normalizedTheoryText(`${session.title} ${session.topic||""}`));
export const isPreparatoryTheorySession=(session:Pick<TheorySession,"title"|"topic"|"program"|"courseTemplateId">)=>!isTheoryAssessment(session)&&(session.courseTemplateId==="aec-ppl-preparatory"||normalizedTheoryText(`${session.program} ${session.title} ${session.topic||""}`).includes("lecons preparatoires"));
export const theoryLicenseStage=(session:Pick<TheorySession,"title"|"topic"|"program"|"courseTemplateId"|"courseNumber"|"theoryCourseType">):"PPL"|"CPL"=>{
  if(session.theoryCourseType==="CPL")return"CPL";
  if(session.theoryCourseType==="PPL")return"PPL";
  const text=normalizedTheoryText(`${session.courseTemplateId||""} ${session.courseNumber||""} ${session.program} ${session.title} ${session.topic||""}`);
  return /\b(cpl|atpl|cpaer|inrat)\b|pilote professionnel|multimoteur|vol aux instruments/.test(text)?"CPL":"PPL";
};

export type TheoryScheduleImportRecord={
  id:string;
  batchId:string;
  fileName:string;
  action:"Importation"|"Correction"|"Annulation";
  sessionIds:string[];
  createdCount:number;
  updatedCount:number;
  warningCount:number;
  blockedCount:number;
  actorId:string;
  actorName:string;
  actorRole:string;
  createdAt:string;
};
