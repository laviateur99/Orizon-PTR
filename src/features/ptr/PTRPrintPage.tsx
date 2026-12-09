"use client";

import { useEffect, useMemo, useState } from "react";
import { subscribeStudent, subscribePreSoloChecklist, subscribeFlightTestRecommendation, subscribeDocuments } from "@/features/students/firestore";
import type { FlightTestRecommendation, LicenseStage, PreSoloChecklist, Student, StudentDocument } from "@/features/students/types";
import { PRE_SOLO_EXERCISES } from "@/features/students/preSoloExercises";
import { subscribeTheorySessionsForStudent } from "@/features/theory/firestore";
import { isPreparatoryTheorySession, theoryLicenseStage, type TheorySession } from "@/features/theory/types";
import { subscribeActivityCorrections, subscribeAircraft, subscribeEvaluations, subscribeInstructors, subscribeLessons, subscribeReservations } from "./firestore";
import type { AircraftOption, InstructorOption, PTRActivityCorrection, PTREvaluation, PTRLesson, PTRTimeSnapshot, ReservationOption } from "./types";
import { useAuth } from "@/features/auth/AuthProvider";
import { canAccessPtr } from "@/features/auth/ptrAccess";
import { ATPA_PROGRAM } from "@/features/programs/data";
import { OFFICIAL_PROGRAMS } from "@/features/programs/modularPrograms";
import { subscribeManagedPrograms, type ManagedTrainingProgram } from "@/features/programs/management";
import type { TrainingProgram } from "@/features/programs/types";
import { simulatorAssignmentForLesson, simulatorTypeForTcId } from "@/features/programs/simulatorAssignment";

const BLUE="#315f8f";
const exerciseColumns:Array<{number:number;label:string;patterns:RegExp[]}>= [
  {number:1,label:"Familiarisation",patterns:[/familiar/]},
  {number:2,label:"Préparation au vol",patterns:[/avant vol/,/prevol/,/verification avant decollage/,/preparation.*vol/]},
  {number:3,label:"Commandes auxiliaires",patterns:[/commandes auxiliaires/,/commandes de vol/]},
  {number:4,label:"Circulation au sol",patterns:[/circulation au sol/]},
  {number:5,label:"Assiettes et mouvements",patterns:[/assiettes et mouvement/]},
  {number:6,label:"Vol rectiligne en palier",patterns:[/vol rectiligne/,/vol en palier/]},
  {number:7,label:"Montée",patterns:[/\bmontee/]},
  {number:8,label:"Descente",patterns:[/\bdescente/]},
  {number:9,label:"Virages / virages serrés",patterns:[/\bvirage/]},
  {number:10,label:"Distance franchissable et autonomie max.",patterns:[/autonomie maximale/,/distance franchissable/]},
  {number:11,label:"Vol lent",patterns:[/vol lent/]},
  {number:12,label:"Décrochage",patterns:[/decroch/]},
  {number:13,label:"Vrille",patterns:[/\bvrille/]},
  {number:14,label:"Spirale",patterns:[/\bspirale/]},
  {number:15,label:"Glissade",patterns:[/\bglissade/]},
  {number:16,label:"Normal",patterns:[/^decollages?$/, /decollages?, circuits? et atterrissages/,/decollage normal/]},
  {number:16,label:"Court / course minimale",patterns:[/decollage.*(?:court|course minimale)/]},
  {number:16,label:"Mou / accidenté",patterns:[/decollage.*(?:mou|accidente)/]},
  {number:16,label:"Obstacle",patterns:[/decollage.*(?:obstacle|franchissement)/]},
  {number:16,label:"Vent de travers",patterns:[/decollage.*vent de travers/,/^vents? de travers/]},
  {number:17,label:"Circuit",patterns:[/\bcircuit/]},
  {number:18,label:"Normal",patterns:[/^atterrissages?$/, /decollages?, circuits? et atterrissages/,/atterrissage normal/,/^approche et atterrissage$/]},
  {number:18,label:"Court",patterns:[/atterrissage.*court/,/approches?.*terrain court/]},
  {number:18,label:"Mou / accidenté",patterns:[/atterrissage.*(?:mou|accidente)/]},
  {number:18,label:"Obstacle",patterns:[/atterrissage.*(?:obstacle|franchissement)/,/approches?.*franchissement/]},
  {number:18,label:"Vent de travers",patterns:[/atterrissage.*vent de travers/,/^vents? de travers/]},
  {number:18,label:"Précision 180°",patterns:[/atterrissage de precision/,/precision 180/]},
  {number:19,label:"Premier solo",patterns:[/premier vol en solo/,/premier solo/]},
  {number:20,label:"Illusions créées par la dérive",patterns:[/illusion.*derive/]},
  {number:21,label:"Atterrissage de précaution",patterns:[/atterrissage de precaution/]},
  {number:22,label:"Atterrissage forcé",patterns:[/atterrissage force/]},
  {number:23,label:"Procédure de départ",patterns:[/procedure de depart/,/depart de navigation/,/mise en cap/]},
  {number:23,label:"Procédure en route",patterns:[/procedure en route/,/communications? en route/,/progression du vol/,/navigation en vfr/]},
  {number:23,label:"Déroutement",patterns:[/\bderoutement/]},
  {number:24,label:"Panneau complet",patterns:[/panneau complet/,/instruments de vol/,/vol aux instruments/]},
  {number:24,label:"Panneau partiel",patterns:[/panneau partiel/]},
  {number:24,label:"Assiettes inhabituelles",patterns:[/assiette inhabituelle/]},
  {number:24,label:"Radionavigation",patterns:[/radionavigation/,/aides? a la navigation/]},
  {number:29,label:"Procédures d’urgence",patterns:[/procedure.*urgence/,/urgences? en vol/]},
  {number:30,label:"Communications radio",patterns:[/communications? radio/,/procedures? radio/]}
];
const exerciseGroups=[
  {label:"",span:15},{label:"Décollage",span:5},{label:"",span:1},
  {label:"Approche et atterrissage",span:6},{label:"",span:4},
  {label:"Navigation du pilote",span:3},{label:"Vol aux instruments",span:4},{label:"",span:2}
];
const minutes=(value:string)=>{const match=value.match(/^(\d{1,2}):(\d{2})$/);return match?Number(match[1])*60+Number(match[2]):0;};
const duration=(start:string,end:string)=>Math.max(0,Math.round((minutes(end)-minutes(start))/6)/10);
const hours=(value:number|undefined)=>value===undefined||value<=0?"":value.toFixed(1);
const fullName=(student:Student|null)=>student?`${student.firstName} ${student.lastName}`.trim():"";
function chunkItems<T>(items:T[],size:number){
  const chunks:T[][]=[];
  for(let index=0;index<items.length;index+=size)chunks.push(items.slice(index,index+size));
  return chunks.length?chunks:[[]];
}
function compactLessonNumbers(values:number[]){
  const numbers=[...new Set(values)].sort((a,b)=>a-b);
  const ranges:string[]=[];
  for(let index=0;index<numbers.length;index++){
    const start=numbers[index];
    let end=start;
    while(index+1<numbers.length&&numbers[index+1]===end+1){end=numbers[++index];}
    ranges.push(start===end?`PL${start}`:`PL${start}–PL${end}`);
  }
  return ranges.join(", ");
}
type FlightTotals={dayDual:number;dayPic:number;nightDual:number;nightPic:number;instrumentAircraft:number;ftd:number;xcDayDual:number;xcDayPic:number;xcNightDual:number;xcNightPic:number};
type TheorySticker={id:string;total:number;training:string;regulation:string;subjects:Array<[string,number,string?]>};
const SESSION_ONE_STICKER:TheorySticker={id:"session-1-aec",total:165,training:"pilote privé dans un cours intégré",regulation:"RAC 421.26 (3) Connaissances et RAC 426.75 Exigences — cours intégré",subjects:[["Règlement de l’aviation canadien",6],["Aérodynamique et mécanique du vol",6],["Météorologie",9],["Cellules, moteurs et systèmes",9],["Instruments de vol",6],["Théorie de la radio et de l’électronique",9],["Navigation",6],["Opérations aériennes",9],["Conditions de délivrance des licences",3],["Facteurs humains incluant la prise de décisions du pilote",6],["Connaissances générales et autres",96]]};
const ATP_STICKER:TheorySticker={id:"sessions-2-3-atpa",total:355,training:"pilote professionnel dans un cours intégré",regulation:"RAC 421.30 (3) Connaissances et RAC 426.75 Exigences — cours intégré",subjects:[["Règlement de l’aviation canadien",24],["Aérodynamique et mécanique du vol",12],["Météorologie",15],["Cellules, moteurs et systèmes",15],["Instruments de vol",13],["Théorie de la radio et de l’électronique",5],["Navigation",21],["Opérations aériennes",27],["Conditions de délivrance des licences",9],["Facteurs humains incluant la prise de décisions du pilote",12],["Connaissances générales et autres",82,"et formation ATP-MCC : 120 heures"]]};
const CPL_INTEGRATED_STICKER:TheorySticker={id:"session-2-aec",total:165,training:"pilote professionnel dans un cours intégré",regulation:"RAC 421.30 (3) Connaissances et RAC 426.75 Exigences — cours intégré",subjects:[["Règlement de l’aviation canadien",24],["Aérodynamique et mécanique du vol",12],["Météorologie",15],["Cellules, moteurs et systèmes",15],["Instruments de vol",13],["Théorie de la radio et de l’électronique",5],["Navigation",21],["Opérations aériennes",27],["Conditions de délivrance des licences",9],["Facteurs humains incluant la prise de décisions du pilote",12],["Connaissances générales et autres",12]]};
const PPL_MODULAR_STICKER:TheorySticker={id:"ppl-modular",total:60,training:"pilote privé dans un cours au format modulaire",regulation:"RAC 421.26 (3) Connaissances",subjects:[["Règlement de l’aviation canadien",6],["Aérodynamique et mécanique du vol",6],["Météorologie",9],["Cellules, moteurs et systèmes",9],["Instruments de vol",4],["Théorie de la radio et de l’électronique",2],["Navigation",6],["Opérations aériennes",9],["Conditions de délivrance des licences",3],["Facteurs humains incluant la prise de décisions du pilote",6]]};
const CPL_MODULAR_STICKER:TheorySticker={id:"cpl-modular",total:80,training:"pilote professionnel dans un cours au format modulaire",regulation:"RAC 421.30 (3) Connaissances",subjects:[["Règlement de l’aviation canadien",9],["Aérodynamique et mécanique du vol",6],["Météorologie",12],["Cellules, moteurs et systèmes",9],["Instruments de vol",5],["Théorie de la radio et de l’électronique",3],["Navigation",15],["Opérations aériennes",9],["Conditions de délivrance des licences",3],["Facteurs humains incluant la prise de décisions du pilote",9]]};
const emptyFlightTotals=():FlightTotals=>({dayDual:0,dayPic:0,nightDual:0,nightPic:0,instrumentAircraft:0,ftd:0,xcDayDual:0,xcDayPic:0,xcNightDual:0,xcNightPic:0});
const calculateFlightTotals=(items:ReservationOption[])=>items.reduce((sum,item)=>{
  const elapsed=item.hobbsStart!==undefined&&item.hobbsEnd!==undefined?Math.max(0,item.hobbsEnd-item.hobbsStart):(item.airtimeMinutes||0)/60;
  const role=item.flightCrewRole||(item.type==="Solo"?"PIC":"Double");
  const day=item.dayHours??(item.nightHours===undefined?elapsed:0),night=item.nightHours??0;
  if(item.type==="Double commande"||item.type==="Solo"){
    sum[role==="PIC"?"dayPic":"dayDual"]+=day;sum[role==="PIC"?"nightPic":"nightDual"]+=night;
    sum[role==="PIC"?"xcDayPic":"xcDayDual"]+=item.crossCountryDayHours??0;
    sum[role==="PIC"?"xcNightPic":"xcNightDual"]+=item.crossCountryNightHours??0;
    sum.instrumentAircraft+=item.instrumentAircraftHours??0;
  }
  if(item.type==="Simulateur"){
    const simulatorHours=item.ftdHours??item.groundTimeHours??duration(item.startTime,item.endTime);
    sum.ftd+=simulatorHours;
  }
  return sum;
},emptyFlightTotals());
// Deux formats possibles pour une signature enregistrée : une image dessinée à la main (héritage,
// data URI base64) ou, depuis le NIP électronique, une attestation textuelle horodatée — jamais
// une image dans ce second cas, donc à afficher comme texte plutôt que dans une balise <img>.
const signature=({src,alt}:{src:string;alt:string})=>!src?<span className="print-empty">Non signée</span>:src.startsWith("data:image")?<img className="print-signature" src={src} alt={alt}/>:<span className="print-signature-text">{src}</span>;
const normalized=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const officialLessonNumber=(lesson:PTRLesson|undefined,reservation:ReservationOption|undefined)=>{
  const stored=lesson?.lessonNumber?.trim()||"";
  const technicalSource=lesson?.lessonPlanId||reservation?.lessonPlanId||stored;
  const extracted=technicalSource.match(/-L(\d+)(?:-|$)/i)?.[1]||"";
  return extracted||stored;
};
const trainingCode=(evaluation:PTREvaluation,lesson:PTRLesson|undefined,reservation:ReservationOption|undefined)=>{
  const componentIndex=Number(evaluation.componentKey?.split("::").pop());
  const component=Number.isFinite(componentIndex)?lesson?.components?.[componentIndex]:undefined;
  const description=normalized([component?.modality,component?.category,component?.title,lesson?.title,reservation?.type].filter(Boolean).join(" "));
  if(/familiar/.test(description))return"F";
  if(/revision|reprise|review/.test(description))return"R";
  if(/solo/.test(description))return"S";
  if(evaluation.evaluationType==="ground"||/sol|ground|prepar/.test(description))return"P";
  return"D";
};
const relatedExercises=(evaluation:PTREvaluation,lesson:PTRLesson|undefined)=>{
  const componentIndex=Number(evaluation.componentKey?.split("::").pop());
  const component=Number.isFinite(componentIndex)?lesson?.components?.[componentIndex]:undefined;
  return (component?.exercises?.length?component.exercises:lesson?.exercises||[]).map(normalized);
};
const coversAllExercises=(lesson:PTRLesson|undefined,covered:string[])=>{
  const description=normalized([lesson?.title,...covered].filter(Boolean).join(" "));
  return /revision finale|elements du test en vol|test en vol de pilote prive|tous les exercices/.test(description);
};
const exerciseCovered=(index:number,covered:string[],all:boolean)=>all||covered.some(value=>exerciseColumns[index].patterns.some(pattern=>pattern.test(value)));
const officialLessonDefinition=(lesson:PTRLesson,student:Student|null,programs:TrainingProgram[])=>{
  const studentProgram=programs.find(item=>item.id===student?.trainingProgramId)||
    programs.find(item=>item.name===student?.trainingProgramName)||
    (student?.program==="ATP(A) intégré"?ATPA_PROGRAM:undefined)||
    programs.find(item=>item.name===student?.program);
  const program=programs.find(item=>item.id===lesson.programId)||studentProgram||
    (lesson.id.startsWith("atpa-")||/Manuel de formation\s*[–-]\s*ATP\(A\)/i.test(lesson.sourceManual||"")?ATPA_PROGRAM:undefined);
  const template=program?.lessons.find(item=>String(item.number)===String(lesson.lessonNumber));
  if(!template)return lesson;
  return{
    ...lesson,
    title:template.title,
    exercises:template.exercises,
    evaluationItems:template.evaluationItems,
    components:template.components.map(component=>({
      modality:component.modality,category:component.category,title:component.title,
      objective:component.objective,hours:component.hours,exercises:component.exercises,
      nextLesson:component.nextLesson,successCriteria:component.successCriteria,
      manualPage:component.manualPage,evaluationItems:component.evaluationItems
    }))
  };
};

export type PTRLicenseStage="FULL"|LicenseStage;
const stageLabels:Record<PTRLicenseStage,string>={FULL:"PTR complet",LOISIR:"Permis de pilote de loisir",PPL:"Licence de pilote privé (PPL)",CPL:"Licence de pilote professionnel (CPL)"};
const lessonNumberFor=(lesson:PTRLesson|undefined,reservation:ReservationOption|undefined)=>{
  const raw=officialLessonNumber(lesson,reservation)||reservation?.title.match(/(?:Leçon|PL)\s*(\d+)/i)?.[1]||"";
  const value=Number(raw);
  return Number.isFinite(value)&&value>0?value:undefined;
};
const includedInStage=(number:number|undefined,stage:PTRLicenseStage)=>stage==="FULL"?true:number!==undefined&&(stage==="LOISIR"?number<=29:stage==="PPL"?number<=38:number>=39);

export function PTRPrintPage({studentId,stage="FULL"}:{studentId:string;stage?:PTRLicenseStage}){
  const{profile}=useAuth(),allowed=canAccessPtr(profile,studentId);
  const[student,setStudent]=useState<Student|null>(null),[lessons,setLessons]=useState<PTRLesson[]>([]),[evaluations,setEvaluations]=useState<PTREvaluation[]>([]);
  const[reservations,setReservations]=useState<ReservationOption[]>([]),[instructors,setInstructors]=useState<InstructorOption[]>([]),[aircraft,setAircraft]=useState<AircraftOption[]>([]);
  const[managedPrograms,setManagedPrograms]=useState<ManagedTrainingProgram[]>([]);
  const[activityCorrections,setActivityCorrections]=useState<PTRActivityCorrection[]>([]);
  const[theory,setTheory]=useState<TheorySession[]>([]),[preSolo,setPreSolo]=useState<PreSoloChecklist|null>(null),[recommendation,setRecommendation]=useState<FlightTestRecommendation|null>(null);
  const[documents,setDocuments]=useState<StudentDocument[]>([]);
  const[error,setError]=useState("");
  const[pdfProgress,setPdfProgress]=useState(0);
  useEffect(()=>{
    if(!allowed)return;
    document.body.classList.add("ptr-print-mode");
    const fail=(e:Error)=>setError(e.message);
    const offs=[
      subscribeStudent(studentId,setStudent,fail),
      subscribeDocuments(studentId,{next:setDocuments,error:fail}),
      subscribeLessons(studentId,{next:setLessons,error:fail}),
      subscribeEvaluations(studentId,{next:setEvaluations,error:fail}),
      subscribeReservations(studentId,{next:setReservations,error:fail}),
      subscribeActivityCorrections(studentId,{next:setActivityCorrections,error:fail}),
      subscribeInstructors({next:setInstructors,error:fail}),
      subscribeAircraft({next:setAircraft,error:fail},profile?.role==="Étudiant"),
      subscribeManagedPrograms(setManagedPrograms,fail),
      subscribeTheorySessionsForStudent(studentId,setTheory,fail),
      subscribePreSoloChecklist(studentId,setPreSolo,fail),
      subscribeFlightTestRecommendation(studentId,setRecommendation,fail,stage==="FULL"?"PPL":stage)
    ];
    return()=>{document.body.classList.remove("ptr-print-mode");offs.forEach(off=>off());};
  },[studentId,allowed,stage]);
  const reservationLesson=useMemo(()=>new Map(reservations.map(item=>[item.id,lessons.find(value=>value.id===item.lessonPlanId||value.lessonPlanId===item.lessonPlanId||value.linkedReservationId===item.id)])),[reservations,lessons]);
  const programCatalog=useMemo<TrainingProgram[]>(()=>[...OFFICIAL_PROGRAMS,...managedPrograms.filter(item=>!OFFICIAL_PROGRAMS.some(official=>official.id===item.id))],[managedPrograms]);
  const selectedProgram=useMemo(()=>programCatalog.find(item=>item.id===student?.trainingProgramId)||programCatalog.find(item=>item.name===student?.trainingProgramName)||programCatalog.find(item=>item.name===student?.program)||(student?.program==="ATP(A) intégré"?ATPA_PROGRAM:undefined),[programCatalog,student]);
  const allCompleted=useMemo(()=>reservations.filter(item=>item.status==="Complété").sort((a,b)=>a.date.localeCompare(b.date)),[reservations]);
  const completed=useMemo(()=>allCompleted.filter(item=>includedInStage(lessonNumberFor(reservationLesson.get(item.id),item),stage)),[allCompleted,reservationLesson,stage]);
  const previousStageCompleted=useMemo(()=>stage==="CPL"?allCompleted.filter(item=>{const number=lessonNumberFor(reservationLesson.get(item.id),item);return number!==undefined&&number<=38&&["Double commande","Solo","Simulateur"].includes(item.type);}):[],[allCompleted,reservationLesson,stage]);
  const theoryRows=useMemo(()=>theory.filter(item=>item.status==="Complétée"&&(stage==="FULL"||theoryLicenseStage(item)===(stage==="CPL"?"CPL":"PPL"))).sort((a,b)=>a.date.localeCompare(b.date)),[theory,stage]);
  const preparatoryTheorySummaries=useMemo(()=>{
    const rows=theoryRows.filter(item=>item.attendance[studentId]==="Présent"&&isPreparatoryTheorySession(item)).map(item=>{
      const lessonNumbers=[...`${item.courseNumber||""} ${item.title} ${item.topic||""}`.matchAll(/\bPL\s*0*(\d+)\b/gi)].map(match=>Number(match[1])).filter(Number.isFinite);
      return{...item,lessonNumbers,hours:duration(item.startTime,item.endTime),stage:lessonNumbers.length?(lessonNumbers.some(number=>number>=39)?"CPL":"PPL"):theoryLicenseStage(item)};
    });
    return["PPL","CPL"].map(label=>{
      const items=rows.filter(item=>item.stage===label),dates=items.map(item=>item.date).filter(Boolean).sort();
      return{label,lessonNumbers:compactLessonNumbers(items.flatMap(item=>item.lessonNumbers)),sessionCount:items.length,totalHours:Math.round(items.reduce((sum,item)=>sum+item.hours,0)*10)/10,firstDate:dates[0]||"",lastDate:dates.at(-1)||""};
    }).filter(item=>item.sessionCount>0);
  },[theoryRows,studentId]);
  const preparatoryGroundRows=useMemo(()=>completed.filter(item=>item.type==="Sol"),[completed]);
  const lessonMap=useMemo(()=>new Map(lessons.map(item=>[item.id,officialLessonDefinition(item,student,programCatalog)])),[lessons,student,programCatalog]);
  const isDemoStudent=studentId.startsWith("demo-")||normalized(fullName(student)).includes("demonstration");
  const previousStageSummary=useMemo(()=>{
    if(isDemoStudent){
      return (selectedProgram||ATPA_PROGRAM).lessons.filter(item=>item.number<=38).flatMap(item=>item.components).reduce((sum,component)=>({flight:sum.flight+Number(component.hours.doubleCommande||0)+Number(component.hours.solo||0),ftd:sum.ftd+Number(component.hours.dev||0)}),{flight:0,ftd:0});
    }
    const totals=calculateFlightTotals(previousStageCompleted);
    return{flight:totals.dayDual+totals.dayPic+totals.nightDual+totals.nightPic,ftd:totals.ftd};
  },[isDemoStudent,previousStageCompleted,selectedProgram]);
  const preparatoryGroundDetails=useMemo(()=>{
    const details=preparatoryGroundRows.map(item=>{
    const lesson=lessons.find(value=>value.id===item.lessonPlanId||value.lessonPlanId===item.lessonPlanId);
    const officialLesson=lesson?officialLessonDefinition(lesson,student,programCatalog):undefined;
    const lessonNumber=officialLessonNumber(officialLesson,item);
    const reservationTitle=item.title.replace(/^Leçon\s+\d+\s*[—–-]\s*/i,"").trim();
    const title=reservationTitle||officialLesson?.title||item.title;
    const componentIndexMatch=item.lessonComponentId?.match(/::(\d+)$/);
    const indexedComponent=componentIndexMatch?officialLesson?.components?.[Number(componentIndexMatch[1])]:undefined;
    const groundComponents=officialLesson?.components?.filter(component=>Number(component.hours.sol||0)>0)||[];
    const titleMatch=groundComponents.find(component=>{
      const componentTitle=normalized(component.title);
      const itemTitle=normalized(item.title);
      return componentTitle&&itemTitle&&(itemTitle.includes(componentTitle)||componentTitle.includes(itemTitle));
    });
    const officialComponent=indexedComponent&&Number(indexedComponent.hours.sol||0)>0?indexedComponent:titleMatch||(groundComponents.length===1?groundComponents[0]:undefined);
    const officialHours=Number(officialComponent?.hours.sol||0);
    return{
      ...item,
      lessonNumber:Number(lessonNumber)||undefined,
      displayTitle:`${lessonNumber?`PL${lessonNumber} — `:""}${title}`,
      officialKey:`${lessonNumber||item.lessonPlanId}::${normalized(officialComponent?.title||title)}`,
      instructorName:instructors.find(value=>value.id===item.instructorId)?.name||"Instructeur",
      hours:isDemoStudent&&officialHours>0?officialHours:item.groundTimeHours??duration(item.startTime,item.endTime)
    };
    });
    if(!isDemoStudent)return details;
    const seen=new Set<string>();
    return details.filter(item=>{if(seen.has(item.officialKey))return false;seen.add(item.officialKey);return true;});
  },[preparatoryGroundRows,lessons,student,instructors,isDemoStudent,programCatalog]);
  const preparatoryGroundSummaries=useMemo(()=>{
    const hasAdvancedTheory=theoryRows.some(item=>theoryLicenseStage(item)==="CPL");
    const stages=[
      {label:"PPL",matches:(number:number)=>number<=38},
      {label:"CPL",matches:(number:number)=>number>=39}
    ].filter(item=>item.label!=="CPL"||stage==="CPL"||(stage==="FULL"&&hasAdvancedTheory));
    return stages.map(({label,matches})=>{
      const rows=preparatoryGroundDetails.filter(item=>item.lessonNumber!==undefined&&matches(item.lessonNumber));
      const dates=rows.map(item=>item.date).filter(Boolean).sort();
      return{
        label,
        lessonNumbers:compactLessonNumbers(rows.map(item=>item.lessonNumber as number)),
        sessionCount:rows.length,
        totalHours:Math.round(rows.reduce((sum,item)=>sum+Number(item.hours||0),0)*10)/10,
        firstDate:dates[0]||"",
        lastDate:dates.at(-1)||""
      };
    }).filter(item=>item.sessionCount>0);
  },[preparatoryGroundDetails,theoryRows,stage]);
  const flightEntries=useMemo(()=>{
    const entries=isDemoStudent?completed:completed.filter(item=>["Double commande","Solo","Simulateur"].includes(item.type));
    if(!isDemoStudent)return entries;
    const demoAircraftId=aircraft.find(item=>item.registration==="C-FFMQ")?.id||aircraft[0]?.id||"";
    const seen=new Set<string>();
    return entries.flatMap(item=>{
      const canonicalIdMatch=item.id.match(/^demo-complete-(\d{3})-(\d+)$/);
      const lessonNumberMatch=item.lessonPlanId.match(/-L?(\d+)(?:-|$)/i)||item.lessonPlanId.match(/-(\d+)$/)||item.title.match(/Leçon\s+(\d+)/i);
      const lessonNumber=canonicalIdMatch?Number(canonicalIdMatch[1]):lessonNumberMatch?Number(lessonNumberMatch[1]):undefined;
      const programLesson=lessonNumber===undefined?undefined:(selectedProgram||ATPA_PROGRAM).lessons.find(value=>value.number===lessonNumber);
      const zeroBasedMatch=item.lessonComponentId?.match(/::(\d+)$/);
      const oneBasedMatch=item.lessonComponentId?.match(/-(\d+)$/);
      let componentIndex=canonicalIdMatch?Number(canonicalIdMatch[2]):zeroBasedMatch?Number(zeroBasedMatch[1]):oneBasedMatch?Number(oneBasedMatch[1])-1:-1;
      let component=componentIndex>=0?programLesson?.components?.[componentIndex]:undefined;
      if(!component&&programLesson){
        const itemTitle=normalized(item.title);
        const candidates=programLesson.components.filter(value=>{
          const isDev=Number(value.hours.dev||0)>0;
          const isFlight=Number(value.hours.doubleCommande||0)+Number(value.hours.solo||0)>0;
          return item.type==="Simulateur"?isDev:isFlight;
        });
        component=candidates.find(value=>{const title=normalized(value.title);return title&&itemTitle&&(itemTitle.includes(title)||title.includes(itemTitle));})||(candidates.length===1?candidates[0]:undefined);
        componentIndex=component?programLesson.components.indexOf(component):-1;
      }
      if(!component)return[];
      const dev=Number(component.hours.dev||0);
      const double=Number(component.hours.doubleCommande||0);
      const solo=Number(component.hours.solo||0);
      const flight=double+solo;
      if(dev<=0&&flight<=0)return[];
      const key=`${lessonNumber||item.lessonPlanId}::${componentIndex}`;
      if(seen.has(key))return[];
      seen.add(key);
      if(dev>0)return[{...item,type:"Simulateur",flightCrewRole:"Double" as const,dayHours:0,nightHours:0,instrumentAircraftHours:0,ftdHours:dev,groundTimeHours:dev,crossCountryDayHours:0,crossCountryNightHours:0,routeFrom:"",routeTo:""}];
      const role=solo>0?"PIC" as const:"Double" as const;
      const currentDay=Number(item.dayHours||0),currentNight=Number(item.nightHours||0),currentTotal=currentDay+currentNight;
      const night=currentTotal>0?Math.round(currentNight/currentTotal*flight*10)/10:0;
      const day=Math.round((flight-night)*10)/10;
      const scale=(value:number|undefined)=>currentTotal>0?Math.round(Number(value||0)/currentTotal*flight*10)/10:0;
      return[{...item,aircraftId:item.aircraftId||demoAircraftId,type:role==="PIC"?"Solo":"Double commande",flightCrewRole:role,dayHours:day,nightHours:night,ftdHours:0,instrumentAircraftHours:scale(item.instrumentAircraftHours),crossCountryDayHours:scale(item.crossCountryDayHours),crossCountryNightHours:scale(item.crossCountryNightHours)}];
    });
  },[completed,isDemoStudent,aircraft,selectedProgram]);
  const flightPages=useMemo(()=>chunkItems(flightEntries,16),[flightEntries]);
  const theoryStickers=useMemo(()=>{
    const present=theoryRows.filter(item=>item.attendance[studentId]==="Présent"),program=normalized(`${student?.program||""} ${student?.programType||""} ${student?.trainingProgramName||""}`);
    if(!present.length)return[];
    const integrated=/integre|atp/.test(program),professional=/cpl|professionnel/.test(program),advanced=present.some(item=>theoryLicenseStage(item)==="CPL");
    if(stage==="LOISIR")return[];
    if(stage==="PPL")return[integrated?SESSION_ONE_STICKER:PPL_MODULAR_STICKER];
    if(stage==="CPL")return[integrated?(/atp/.test(program)?ATP_STICKER:CPL_INTEGRATED_STICKER):CPL_MODULAR_STICKER];
    if(integrated&&/atp/.test(program))return advanced?[SESSION_ONE_STICKER,ATP_STICKER]:[SESSION_ONE_STICKER];
    if(integrated)return advanced?[SESSION_ONE_STICKER,CPL_INTEGRATED_STICKER]:[SESSION_ONE_STICKER];
    return[professional?CPL_MODULAR_STICKER:PPL_MODULAR_STICKER];
  },[theoryRows,studentId,student,stage]);
  const sortedEvaluations=useMemo(()=>evaluations.filter(item=>{
    const reservation=reservations.find(value=>value.id===item.reservationId),lesson=lessons.find(value=>value.id===item.lessonId)||reservationLesson.get(item.reservationId);
    return includedInStage(lessonNumberFor(lesson,reservation),stage);
  }).sort((a,b)=>(a.date||a.signedAt).localeCompare(b.date||b.signedAt)),[evaluations,reservations,lessons,reservationLesson,stage]);
  // Des feuilles de taille fixe évitent à Safari de devoir paginer de très grandes
  // tables pendant plusieurs minutes avant d'afficher son aperçu PDF.
  const exercisePages=useMemo(()=>chunkItems(sortedEvaluations,8),[sortedEvaluations]);
  const commentPages=useMemo(()=>chunkItems(sortedEvaluations,7),[sortedEvaluations]);
  const latestInstructorCertification=useMemo(()=>[...sortedEvaluations].reverse().find(item=>Boolean(item.instructorSignature)),[sortedEvaluations]);
  const latestStudentCertification=useMemo(()=>[...sortedEvaluations].reverse().find(item=>Boolean(item.studentSignature)),[sortedEvaluations]);
  const groundInstructorCertification=useMemo(()=>[...sortedEvaluations].reverse().find(item=>{
    const reservation=reservations.find(value=>value.id===item.reservationId);
    return (item.evaluationType==="ground"||reservation?.type==="Sol")&&Boolean(item.instructorSignature);
  })||latestInstructorCertification,[sortedEvaluations,reservations,latestInstructorCertification]);
  const groundStudentCertification=useMemo(()=>[...sortedEvaluations].reverse().find(item=>{
    const reservation=reservations.find(value=>value.id===item.reservationId);
    return (item.evaluationType==="ground"||reservation?.type==="Sol")&&Boolean(item.studentSignature);
  })||latestStudentCertification,[sortedEvaluations,reservations,latestStudentCertification]);
  const datePrinted=new Intl.DateTimeFormat("fr-CA",{dateStyle:"long"}).format(new Date());
  const candidateLicense=useMemo(()=>{
    const latestNumber=(type:"Licence"|"Permis d’élève-pilote"|"Certificat médical")=>documents
      .filter(item=>item.type===type&&item.number.trim())
      .sort((a,b)=>(b.issueDate||b.expiryDate).localeCompare(a.issueDate||a.expiryDate))[0]?.number.trim()||"";
    const licence=latestNumber("Licence");
    if(licence)return licence;
    const studentPermit=latestNumber("Permis d’élève-pilote");
    if(studentPermit)return studentPermit;
    const medicalNumber=latestNumber("Certificat médical").replace(/\D/g,"");
    return /^\d{5,6}$/.test(medicalNumber)?medicalNumber:"";
  },[documents]);
  const flightTableRow=(item:ReservationOption,values:PTRTimeSnapshot|undefined,key:string,className?:string)=>{
    const plane=aircraft.find(value=>value.id===item.aircraftId),instructor=instructors.find(value=>value.id===item.instructorId);
    const simulatorAssignment=item.type==="Simulateur"?simulatorAssignmentForLesson(item.lessonPlanId,item.lessonComponentId,item.title):undefined;
    const simulatorId=item.simulatorTcId||simulatorAssignment?.tcId||"";
    const simulatorType=simulatorTypeForTcId(simulatorId)||simulatorAssignment?.typeLabel||"";
    const elapsed=values?.hobbsStart!==null&&values?.hobbsStart!==undefined&&values?.hobbsEnd!==null&&values?.hobbsEnd!==undefined?Math.max(0,values.hobbsEnd-values.hobbsStart):item.hobbsStart!==undefined&&item.hobbsEnd!==undefined?Math.max(0,item.hobbsEnd-item.hobbsStart):(item.airtimeMinutes||0)/60;
    const sim=item.type==="Simulateur"?(values?.groundTimeHours??item.groundTimeHours??duration(item.startTime,item.endTime)):undefined;
    const isSimulator=item.type==="Simulateur";
    const role=isSimulator?"Double":item.flightCrewRole||(item.type==="Solo"?"PIC":"Double"),day=isSimulator?(values?.ftdHours||values?.groundTimeHours||item.ftdHours||sim||0):values?values.dayHours:item.dayHours??(item.nightHours===undefined?elapsed:0),night=isSimulator?0:values?values.nightHours:item.nightHours??0;
    const instrument=isSimulator?0:values?values.instrumentAircraftHours:item.instrumentAircraftHours,ftd=isSimulator?(values?.ftdHours||values?.groundTimeHours||item.ftdHours||sim):0;
    const xcDay=isSimulator?0:values?values.crossCountryDayHours:item.crossCountryDayHours,xcNight=isSimulator?0:values?values.crossCountryNightHours:item.crossCountryNightHours;
    const pic=role==="PIC"?fullName(student):(instructor?.name||"");
    return <tr className={className} key={key}><td>{item.date}</td><td>{isSimulator?simulatorType:plane?.type||""}</td><td>{isSimulator?simulatorId:plane?.registration||""}</td><td>{pic}</td><td>{!isSimulator&&role==="Double"?hours(day):""}</td><td>{!isSimulator&&role==="PIC"?hours(day):""}</td><td>{!isSimulator&&role==="Double"?hours(night):""}</td><td>{!isSimulator&&role==="PIC"?hours(night):""}</td><td>{isSimulator?"":hours(instrument)}</td><td>{hours(ftd)}</td><td>{!isSimulator&&role==="Double"?hours(xcDay):""}</td><td>{!isSimulator&&role==="PIC"?hours(xcDay):""}</td><td>{!isSimulator&&role==="Double"?hours(xcNight):""}</td><td>{!isSimulator&&role==="PIC"?hours(xcNight):""}</td><td>{item.routeFrom||""}</td><td>{item.routeTo||""}</td></tr>;
  };
  const downloadPdf=async()=>{
    if(pdfProgress)return;
    setError("");
    try{
      const sheets=Array.from(document.querySelectorAll<HTMLElement>(".ptr-cover-sheet,.ptr-print-sheet"));
      if(!sheets.length)throw new Error("Aucune page du PTR n’est prête.");
      setPdfProgress(1);
      const[{default:html2canvas},{PDFDocument}]=await Promise.all([import("html2canvas"),import("pdf-lib")]);
      const pdf=await PDFDocument.create();
      const pageWidth=792,pageHeight=612,margin=12;
      for(let index=0;index<sheets.length;index+=1){
        const canvas=await html2canvas(sheets[index],{
          backgroundColor:"#ffffff",scale:1.35,useCORS:true,logging:false,
          windowWidth:Math.max(1120,document.documentElement.clientWidth),
          onclone:cloned=>{cloned.querySelectorAll<HTMLElement>(".ptr-print-toolbar,.feedback-widget,.page-corner-logo").forEach(element=>{element.style.display="none";});}
        });
        const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error("Impossible de convertir une page du PTR.")),"image/jpeg",.9));
        const image=await pdf.embedJpg(await blob.arrayBuffer());
        const ratio=Math.min((pageWidth-margin*2)/image.width,(pageHeight-margin*2)/image.height);
        const width=image.width*ratio,height=image.height*ratio;
        const page=pdf.addPage([pageWidth,pageHeight]);
        page.drawImage(image,{x:(pageWidth-width)/2,y:(pageHeight-height)/2,width,height});
        canvas.width=1;canvas.height=1;
        setPdfProgress(Math.round(((index+1)/sheets.length)*100));
        await new Promise<void>(resolve=>window.setTimeout(resolve,0));
      }
      const bytes=await pdf.save({useObjectStreams:true});
      const blob=new Blob([new Uint8Array(bytes).buffer as ArrayBuffer],{type:"application/pdf"});
      const url=URL.createObjectURL(blob),link=document.createElement("a");
      const safeName=`${student?.firstName||""}-${student?.lastName||""}-${stage}`.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9-]+/gi,"-").replace(/^-|-$/g,"");
      link.href=url;link.download=`PTR-${safeName||studentId}.pdf`;document.body.appendChild(link);link.click();link.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),30_000);
    }catch(cause){
      setError(cause instanceof Error?cause.message:"La création du PDF a échoué.");
    }finally{setPdfProgress(0);}
  };
  if(!allowed)return <main className="ptr-print-loading">Accès non autorisé à ce PTR.</main>;
  if(!student)return <main className="ptr-print-loading">{error||"Préparation du PTR imprimable…"}</main>;
  return <main className="ptr-print-page">
    <div className="ptr-print-toolbar">
      <a className="button secondary" href={`/ptr/${studentId}`}>Retour au PTR</a>
      <div><b>Aperçu PDF - modèle TC 26-0313</b><span>{error||"Le fichier sera créé directement, sans passer par l’impression de Safari."}</span></div>
      <button className="button print-action" onClick={downloadPdf} disabled={pdfProgress>0}>{pdfProgress?`Création du PDF… ${pdfProgress}%`:"Télécharger le PDF"}</button>
    </div>

    <section className="ptr-cover-sheet">
      <div className="ptr-cover-copy">
        <div className="ptr-cover-school">
          <span>Unité de formation au pilotage</span>
          <strong>Orizon Aviation Québec 2088</strong>
        </div>
        <div className="ptr-cover-title">
          <span>Dossier officiel de formation</span>
          <h1>Dossier d’entraînement du pilote</h1>
          <p>Pilot Training Record</p>
          <strong>{stageLabels[stage]}</strong>
        </div>
        <div className="ptr-cover-student">
          <span>Élève-pilote / Student pilot</span>
          <strong>{fullName(student)}</strong>
          <dl>
            <div><dt>Portée du dossier</dt><dd>{stageLabels[stage]}</dd></div>
            <div><dt>No de licence</dt><dd>{candidateLicense||"—"}</dd></div>
            <div><dt>Début de formation</dt><dd>{student.startDate||"—"}</dd></div>
          </dl>
        </div>
        <footer>Orizon Flight Director · Dossier confidentiel de formation</footer>
      </div>
      <div className="ptr-cover-brand">
        <img src="/branding/orizon-aviation-logo.png" alt="Logo Orizon Aviation Québec"/>
      </div>
    </section>

    <PrintSheet number="1" title={`Dossier d’entraînement - ${stageLabels[stage]}`} subtitle="Pilot Training Record" referenceDetail={`No de licence : ${candidateLicense||"—"}`}>
      <div className="print-title-band">Renseignements sur l’élève-pilote</div>
      <div className="print-fields">
        <PrintField label="Nom / Name" value={student.lastName}/><PrintField label="Prénom / Given name" value={student.firstName}/>
        <PrintField label="Adresse / Address" value={student.address} wide/><PrintField label="Téléphone / Telephone" value={student.phone}/>
        <PrintField label="Courriel / Email" value={student.email}/><PrintField label="Programme / Course" value={student.program}/>
        <PrintField label="Type / Training type" value={student.programType}/><PrintField label="Début de formation / Start date" value={student.startDate}/>
        <PrintField label="Unité de formation / Flight Training Unit" value="Orizon Aviation Québec 2088" wide/>
      </div>
      <div className="print-title-band">Recommandation de test en vol / Recommendation for Flight Test</div>
      <div className="print-recommendations">
        <Signer title="Instructeur recommandant / Recommending Instructor" name={recommendation?.recommendingInstructorName||""} licence={`${recommendation?.recommendingInstructorLicense||""}${recommendation?.recommendingInstructorClass?` - Classe ${recommendation.recommendingInstructorClass}`:""}`} date={recommendation?.recommendingDate||""} signature={recommendation?.recommendingInstructorSignature||""}/>
        <Signer title="Instructeur surveillant / Supervising Instructor" name={recommendation?.supervisingInstructorName||""} licence={`${recommendation?.supervisingInstructorLicense||""}${recommendation?.supervisingInstructorClass?` - Classe ${recommendation.supervisingInstructorClass}`:""}`} date={recommendation?.supervisingDate||""} signature={recommendation?.supervisingInstructorSignature||""}/>
      </div>
      <p className="print-note">* Obligatoire si l’instructeur recommandant est de classe 4. État du dossier : <b>{recommendation?.valid?"Recommandation valide":"Recommandation incomplète"}</b>.</p>
    </PrintSheet>

    {stage!=="CPL"&&<PrintSheet number="2" title="Liste de vérification avant le premier solo" subtitle="First Solo Check List">
      <div className="print-title-band pre-solo-section-title">Validations administratives</div>
      <table className="print-table pre-solo-admin-print"><thead><tr><th>Exigence</th><th>Responsable</th><th>No licence / résultat</th><th>Date</th><th>État</th></tr></thead><tbody>
        <tr><td>Certificat de compétence en radio</td><td>{preSolo?.radioExaminerName}</td><td></td><td>{preSolo?.radioIssueDate}</td><td>{preSolo?.radioExaminerSignature?"Signé":""}</td></tr>
        <tr><td>Examen PSTAR</td><td></td><td>{preSolo?.pstarMark}</td><td>{preSolo?.pstarDate}</td><td>{preSolo?.pstarMark?"Consigné":""}</td></tr>
        <tr><td>Permis d’élève-pilote</td><td>{preSolo?.permitAuthorizedPerson}</td><td></td><td>{preSolo?.permitIssueDate}</td><td>{preSolo?.permitSignature?"Signé":""}</td></tr>
        <tr><td>Certificat médical</td><td>{preSolo?.medicalAuthorizedPerson}</td><td></td><td>{preSolo?.medicalIssueDate}</td><td>{preSolo?.medicalSignature?"Signé":""}</td></tr>
      </tbody></table>
      <div className="print-title-band pre-solo-section-title">Exercices exigés avant le premier solo</div>
      <table className="print-table pre-solo-exercises-print"><thead><tr><th>Exercice</th><th>Instructeur</th><th>No de licence</th><th>Date de signature</th><th>Signature de l’instructeur</th><th>État</th></tr></thead><tbody>
        {PRE_SOLO_EXERCISES.map(([id,label])=>{
          const item=preSolo?.exercises?.[id];
          const signedAt=item?.signedAt||preSolo?.completedAt?.slice(0,10)||"";
          return <tr key={id}>
            <td>{label}</td><td>{item?.instructorName||""}</td><td>{item?.instructorLicense||""}</td><td>{signedAt}</td>
            <td className="pre-solo-signature-cell">{signature({src:item?.instructorSignature||"",alt:`Signature de l’instructeur — ${label}`})}</td>
            <td>{item?.completed&&item.instructorSignature&&item.studentSignature?"Complété":""}</td>
          </tr>;
        })}
      </tbody></table>
      <div className="print-recommendations pre-solo-recommendations">
        <Signer title="Autorisation de l’instructeur recommandant" name={preSolo?.recommendingInstructorName||""} licence={preSolo?.recommendingInstructorLicenseClass||""} date={preSolo?.recommendingDate||""} signature={preSolo?.recommendingInstructorSignature||""}/>
        <Signer title="Autorisation de l’instructeur surveillant" name={preSolo?.supervisingInstructorName||""} licence={preSolo?.supervisingInstructorLicenseClass||""} date={preSolo?.supervisingDate||""} signature={preSolo?.supervisingInstructorSignature||""}/>
      </div>
    </PrintSheet>}

    {stage==="CPL"&&<PrintSheet number="2" title="Expérience antérieure reconnue" subtitle="Previous PPL Training Carried Forward">
      <div className="print-title-band">Report de l’étape PPL</div>
      <p className="print-note">Les inscriptions détaillées des leçons 1 à 38 sont conservées dans le PTR PPL déjà constitué. Elles ne sont pas répétées dans le présent PTR CPL.</p>
      <table className="print-table"><thead><tr><th>Étape antérieure</th><th>Heures de vol</th><th>FTD / DEV</th><th>Portée</th></tr></thead><tbody><tr><td>Formation PPL — PL1 à PL38</td><td>{previousStageSummary.flight.toFixed(1)}</td><td>{previousStageSummary.ftd.toFixed(1)}</td><td>Report seulement — détails au PTR PPL</td></tr></tbody></table>
    </PrintSheet>}

    {theoryStickers.length?theoryStickers.map((sticker,index)=>{
      const theoryStage=sticker.id===SESSION_ONE_STICKER.id||sticker.id===PPL_MODULAR_STICKER.id?"PPL":"CPL";
      return <PrintSheet key={sticker.id} number="3" title={`Sommaire de la formation théorique — ${theoryStage}`} subtitle="Ground School Training Summary" referenceDetail={`Attestation ${index+1} de ${theoryStickers.length}`}>
        <div className="theory-sticker-sheet single">
          <TheoryStickerBlock sticker={sticker} instructorName={groundInstructorCertification?.instructorName||""} instructorLicense={recommendation?.recommendingInstructorLicense||""} instructorSignature={groundInstructorCertification?.instructorSignature||""} studentName={fullName(student)} studentLicense={candidateLicense} studentSignature={groundStudentCertification?.studentSignature||""} date={groundInstructorCertification?.date||groundInstructorCertification?.signedAt?.slice(0,10)||datePrinted}/>
        </div>
      </PrintSheet>;
    }):<PrintSheet number="3" title="Sommaire de la formation théorique" subtitle="Ground School Training Summary" referenceDetail="Aucune attestation">
      <div className="theory-sticker-sheet single"><p>{stage==="LOISIR"?"Les présences de formation théorique pertinentes sont consignées au dossier. Aucune attestation de licence PPL n’est appliquée au PTR loisir.":"Aucune formation théorique complétée."}</p></div>
    </PrintSheet>}

    {preparatoryTheorySummaries.length>0&&<PrintSheet number="3" title="Sommaire des leçons préparatoires au sol" subtitle="Preparatory Ground Instruction Summary" referenceDetail="Programme intégré">
      <p className="print-note preparatory-ground-intro">Ce sommaire regroupe les leçons préparatoires au sol suivies par l’élève dans le programme intégré. Elles sont distinctes de la formation théorique générale et des briefings donnés immédiatement avant ou après un vol.</p>
      <table className="print-table preparatory-ground-summary"><thead><tr><th>Étape</th><th>Plans de leçon</th><th>Séances complétées</th><th>Période couverte</th><th>Temps total</th></tr></thead><tbody>
        {preparatoryTheorySummaries.map(item=><tr key={item.label}><td><b>{item.label}</b></td><td>{item.lessonNumbers||"Plans consignés au registre individuel"}</td><td>{item.sessionCount}</td><td>{item.firstDate}{item.lastDate&&item.lastDate!==item.firstDate?` au ${item.lastDate}`:""}</td><td><b>{item.totalHours.toFixed(1)} h</b></td></tr>)}
      </tbody><tfoot><tr><th colSpan={4}>Total des leçons préparatoires au sol</th><th>{preparatoryTheorySummaries.reduce((sum,item)=>sum+item.totalHours,0).toFixed(1)} h</th></tr></tfoot></table>
      <div className="record-page-certifications preparatory-ground-certifications">
        <div className="ground-instruction-certification"><SummaryCertification title="Certification du sommaire — Instructeur" name={groundInstructorCertification?.instructorName||""} date={groundInstructorCertification?.date||groundInstructorCertification?.signedAt?.slice(0,10)||""} signatureSrc={groundInstructorCertification?.instructorSignature||""}/></div>
        <div className="ground-instruction-certification"><SummaryCertification title="Certification du sommaire — Élève" name={fullName(student)} date={groundStudentCertification?.date||groundStudentCertification?.signedAt?.slice(0,10)||""} signatureSrc={groundStudentCertification?.studentSignature||""}/></div>
      </div>
    </PrintSheet>}

    {preparatoryGroundSummaries.length>0&&<PrintSheet number="3" title="Sommaire des briefings avant/après vol" subtitle="Pre-flight and Post-flight Briefing Summary" referenceDetail="Briefings complétés">
      <p className="print-note preparatory-ground-intro">Les inscriptions ci-dessous résument uniquement le temps de briefing donné avant le vol ou au retour du vol et consigné à l’horaire. Elles demeurent distinctes des leçons préparatoires de la formation théorique.</p>
      <table className="print-table preparatory-ground-summary"><thead><tr><th>Étape</th><th>Plans de leçon complétés</th><th>Séances</th><th>Période couverte</th><th>Temps total</th></tr></thead><tbody>
        {preparatoryGroundSummaries.map(item=><tr key={item.label}><td><b>{item.label}</b></td><td>{item.lessonNumbers}</td><td>{item.sessionCount}</td><td>{item.firstDate}{item.lastDate&&item.lastDate!==item.firstDate?` au ${item.lastDate}`:""}</td><td><b>{item.totalHours.toFixed(1)} h</b></td></tr>)}
      </tbody><tfoot><tr><th colSpan={4}>Total des briefings avant/après vol</th><th>{preparatoryGroundSummaries.reduce((sum,item)=>sum+item.totalHours,0).toFixed(1)} h</th></tr></tfoot></table>
      <div className="record-page-certifications preparatory-ground-certifications">
        <div className="ground-instruction-certification"><SummaryCertification title="Certification du sommaire — Instructeur" name={groundInstructorCertification?.instructorName||""} date={groundInstructorCertification?.date||groundInstructorCertification?.signedAt?.slice(0,10)||""} signatureSrc={groundInstructorCertification?.instructorSignature||""}/></div>
        <div className="ground-instruction-certification"><SummaryCertification title="Certification du sommaire — Élève" name={fullName(student)} date={groundStudentCertification?.date||groundStudentCertification?.signedAt?.slice(0,10)||""} signatureSrc={groundStudentCertification?.studentSignature||""}/></div>
      </div>
    </PrintSheet>}

    {flightPages.map((page,pageIndex)=>{
      const pageTotals=calculateFlightTotals(page),lastPage=pageIndex===flightPages.length-1;
      const cumulativeTotals=calculateFlightTotals(flightPages.slice(0,pageIndex+1).flat());
      const pageReservationIds=new Set(page.map(item=>item.id));
      const pageInstructorCertification=[...sortedEvaluations].reverse().find(item=>pageReservationIds.has(item.reservationId)&&Boolean(item.instructorSignature))||latestInstructorCertification;
      const pageStudentCertification=[...sortedEvaluations].reverse().find(item=>pageReservationIds.has(item.reservationId)&&Boolean(item.studentSignature))||latestStudentCertification;
      return <PrintSheet key={`flight-page-${pageIndex}`} number="4" title="Registre de l’entraînement en vol" subtitle="Flight Training Record" referenceDetail={`Feuille ${pageIndex+1} de ${flightPages.length}`}>
        <table className="print-table print-flight-detail"><thead><tr><th rowSpan={2}>Date</th><th colSpan={2}>Avion</th><th rowSpan={2}>Commandant de bord</th><th colSpan={4}>Heures d’entraînement</th><th colSpan={2}>Instruments</th><th colSpan={4}>Vol-voyage</th><th colSpan={2}>Route du vol</th></tr><tr><th>Type</th><th>Immat.</th><th>Jour<br/>Double</th><th>Jour<br/>PIC</th><th>Nuit<br/>Double</th><th>Nuit<br/>PIC</th><th>Avion</th><th>FTD/DEV</th><th>Jour<br/>Double</th><th>Jour<br/>PIC</th><th>Nuit<br/>Double</th><th>Nuit<br/>PIC</th><th>De</th><th>À</th></tr></thead><tbody>
          {page.flatMap(item=>{
            const corrections=activityCorrections.filter(value=>value.reservationId===item.id).sort((a,b)=>a.eventAt.localeCompare(b.eventAt));
            return [...corrections.flatMap(correction=>[flightTableRow(item,correction.previousValues,`${item.id}-${correction.id}-old`,"ptr-corrected-row"),<tr className="ptr-corrected-reason" key={`${item.id}-${correction.id}-reason`}><td colSpan={16}>Correction du {correction.eventAt?new Date(correction.eventAt).toLocaleString("fr-CA",{dateStyle:"long",timeStyle:"short"}):"—"} par {correction.correctedBy.name||"Administration"} · Motif : {correction.reason||"Non précisé"}</td></tr>]),flightTableRow(item,undefined,`${item.id}-current`)];
          })}
        </tbody><tfoot>
          <FlightTotalsRow label="Sous-total des heures de vol — cette feuille" totals={pageTotals}/>
          <FlightTotalsRow label={lastPage?"Grand total des heures de vol":"Total cumulatif des heures de vol"} totals={cumulativeTotals} grand/>
        </tfoot></table>
        <div className="record-page-certifications">
          <div className="ground-instruction-certification"><SummaryCertification title={`Certification des inscriptions de la feuille ${pageIndex+1} — Instructeur`} name={pageInstructorCertification?.instructorName||""} date={pageInstructorCertification?.date||pageInstructorCertification?.signedAt?.slice(0,10)||""} signatureSrc={pageInstructorCertification?.instructorSignature||""}/></div>
          <div className="ground-instruction-certification"><SummaryCertification title={`Certification des inscriptions de la feuille ${pageIndex+1} — Élève`} name={fullName(student)} date={pageStudentCertification?.date||pageStudentCertification?.signedAt?.slice(0,10)||""} signatureSrc={pageStudentCertification?.studentSignature||""}/></div>
        </div>
      </PrintSheet>;
    })}

    {exercisePages.map((pageEvaluations,pageIndex)=><PrintSheet key={`exercise-page-${pageIndex}`} number="5" title="Sommaire des exercices en vol" subtitle="Air Exercises Summary" referenceDetail={`Feuille ${pageIndex+1} de ${exercisePages.length}`}>
      <table className="print-table exercise-summary">
        <colgroup><col className="exercise-date-column"/><col className="exercise-lesson-column"/><col className="exercise-type-column"/>{exerciseColumns.map((column,index)=><col className="exercise-data-column" key={`${column.number}-${index}`}/>)}</colgroup>
        <thead>
        <tr className="exercise-group-row"><th colSpan={3}></th>{exerciseGroups.map((group,index)=><th className={group.label?"named":"blank"} colSpan={group.span} key={`${group.label}-${index}`}>{group.label}</th>)}</tr>
        <tr className="exercise-label-row"><th><span>Date</span></th><th><span>Leçon</span></th><th><span>Type</span></th>{exerciseColumns.map((column,index)=><th key={`${column.number}-${column.label}-${index}`}><span>{column.label}</span></th>)}</tr>
        <tr className="exercise-number-row"><th></th><th></th><th></th>{exerciseColumns.map((column,index)=><th key={`${column.number}-${index}`}>{column.number}</th>)}</tr>
      </thead><tbody>
        {pageEvaluations.map(item=>{
          const lesson=lessonMap.get(item.lessonId),reservation=reservations.find(value=>value.id===item.reservationId);
          const code=trainingCode(item,lesson,reservation),covered=relatedExercises(item,lesson),all=coversAllExercises(lesson,covered);
          return <tr key={item.id}><td>{item.date}</td><td>{officialLessonNumber(lesson,reservation)}</td><td className={`training-code code-${code.toLowerCase()}`}>{code}</td>{exerciseColumns.map((column,index)=>{
            const matched=exerciseCovered(index,covered,all);
            return <td key={`${column.number}-${index}`}>{matched?code:""}</td>;
          })}</tr>;
        })}
        {Array.from({length:Math.max(0,8-pageEvaluations.length)},(_,row)=><tr className="exercise-empty-row" key={`empty-${row}`}><td></td><td></td><td></td>{exerciseColumns.map((column,index)=><td key={`${column.number}-${index}`}></td>)}</tr>)}
      </tbody></table>
      <div className="summary-code-legend"><strong>Légende</strong><span><b>F</b> Familiarisation / démonstration</span><span><b>P</b> Instruction préparatoire au sol</span><span><b>D</b> Démonstration et pratique</span><span><b>S</b> Exercice en solo</span><span><b>R</b> Révision</span></div>
    </PrintSheet>)}

    {commentPages.map((pageEvaluations,pageIndex)=><PrintSheet key={`comment-page-${pageIndex}`} number="6" title="Commentaires et signatures" subtitle="Instructor's and Student's Respective Comments - Signatures" referenceDetail={`Feuille ${pageIndex+1} de ${commentPages.length}`}>
      <table className="print-table print-comments"><thead><tr><th>Date</th><th>Leçon</th><th>Commentaires et mesures correctives</th><th>Instructeur</th><th>Élève</th></tr></thead><tbody>
        {pageEvaluations.map(item=>{const lesson=lessonMap.get(item.lessonId),reservation=reservations.find(value=>value.id===item.reservationId);return <tr key={item.id}><td>{item.date}</td><td>{lesson?`${officialLessonNumber(lesson,reservation)} - ${lesson.title}`:""}</td><td>{[item.comments,item.strengths&&`Forces : ${item.strengths}`,item.improvements&&`À améliorer : ${item.improvements}`,item.actions.length&&`Actions : ${item.actions.join(", ")}`].filter(Boolean).join(" | ")}</td><td>{signature({src:item.instructorSignature,alt:"Signature instructeur"})}</td><td>{signature({src:item.studentSignature,alt:"Signature élève"})}</td></tr>})}
      </tbody></table>
      {pageIndex===commentPages.length-1&&<footer className="print-document-footer">Document généré le {datePrinted} par Orizon Flight Director - Élève : {fullName(student)}</footer>}
    </PrintSheet>)}
  </main>;
}

function TheoryStickerBlock({sticker,instructorName,instructorLicense,instructorSignature,studentName,studentLicense,studentSignature,date}:{sticker:TheorySticker;instructorName:string;instructorLicense:string;instructorSignature:string;studentName:string;studentLicense:string;studentSignature:string;date:string}){
  return <article className="theory-sticker">
    <p>Il est certifié par le récapitulatif présent que l’élève a assisté à un cours théorique d’un total de <b>{sticker.total} heures</b> relevant d’une formation de {sticker.training} et que celle-ci respecte les exigences relatives aux connaissances nécessaires à la demande de la licence, tel qu’il est stipulé dans le <b><i>{sticker.regulation}</i></b> :</p>
    <ol type="i">{sticker.subjects.map(([label,hours,suffix])=><li key={label}>{label} : <b>{hours} heures</b>{suffix&&<> {suffix}</>}</li>)}</ol>
    <p className="theory-sticker-certification">Les inscriptions résumées sont certifiées exactes à ce jour, le <b>{date||"—"}</b>.</p>
    <div className="theory-sticker-signatures">
      <div><span>Nom - Instructeur</span><b>{instructorName||"—"}</b><span>Licence - Instructeur</span><b>{instructorLicense||"—"}</b><span>Signature - Instructeur</span>{signature({src:instructorSignature,alt:"Signature de l’instructeur"})}</div>
      <img src="/branding/orizon-aviation-logo.png" alt="Logo Orizon Aviation Québec"/>
      <div><span>Nom - élève</span><b>{studentName||"—"}</b><span>Licence - élève</span><b>{studentLicense||"—"}</b><span>Signature - élève</span>{signature({src:studentSignature,alt:"Signature de l’élève"})}</div>
    </div>
  </article>;
}
function PrintSheet({number,title,subtitle,referenceDetail,children}:{number:string;title:string;subtitle:string;referenceDetail?:string;children:React.ReactNode}){
  return <section className={`ptr-print-sheet ptr-print-sheet-${number}`}><header><div><h1>{title}</h1><p>{subtitle}</p></div><div className="print-sheet-reference"><strong>TC 26-0313 · {number}/6</strong>{referenceDetail&&<span>{referenceDetail}</span>}</div></header>{children}</section>;
}
function PrintField({label,value,wide=false}:{label:string;value:string;wide?:boolean}){return <div className={wide?"wide":""}><span>{label}</span><b>{value||"—"}</b></div>;}
function Signer({title,name,licence,date,signature:src}:{title:string;name:string;licence:string;date:string;signature:string}){return <section className="print-signer"><h3>{title}</h3><div><PrintField label="Nom / Name" value={name}/><PrintField label="No de licence - classe" value={licence}/><PrintField label="Date" value={date}/></div>{signature({src,alt:title})}</section>;}
function FlightTotalsRow({label,totals,grand=false}:{label:string;totals:FlightTotals;grand?:boolean}){
  const flightTotal=totals.dayDual+totals.dayPic+totals.nightDual+totals.nightPic;
  return <tr className={grand?"grand-total-row":""}><th colSpan={4}><span className="training-total-summary"><span>{label}</span><b>{flightTotal.toFixed(1)}</b></span></th><th>{totals.dayDual.toFixed(1)}</th><th>{totals.dayPic.toFixed(1)}</th><th>{totals.nightDual.toFixed(1)}</th><th>{totals.nightPic.toFixed(1)}</th><th>{totals.instrumentAircraft.toFixed(1)}</th><th>{totals.ftd.toFixed(1)}</th><th>{totals.xcDayDual.toFixed(1)}</th><th>{totals.xcDayPic.toFixed(1)}</th><th>{totals.xcNightDual.toFixed(1)}</th><th>{totals.xcNightPic.toFixed(1)}</th><th colSpan={2}></th></tr>;
}
function SummaryCertification({title,name,date,signatureSrc}:{title:string;name:string;date:string;signatureSrc:string}){return <section><p>{title}</p><div><span>Nom / Name<b>{name||"—"}</b></span><span>Signature{signature({src:signatureSrc,alt:title})}</span><span>Date<b>{date||"—"}</b></span></div></section>;}
