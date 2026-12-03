// Identification structurée du forfait fiscal correspondant — jamais déduite du texte libre
// `program`. Absent = "À confirmer" pour le futur moteur fiscal, pas présumé PPL/CPL.
export type TheoryCourseType="PPL"|"CPL"|"OTHER";
export type TheoryCohortStatus="Active"|"Terminée"|"Archivée";

export type TheoryCohort={
  id:string;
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
};

export const isB737CrewSimulatorSession=(value:Pick<TheorySession,"title"|"topic">)=>{
  const text=`${value.title} ${value.topic}`.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  return /profil.*pilote.*ligne/.test(text)&&/(?:b737|737)/.test(text)&&/equipe.*2/.test(text);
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
