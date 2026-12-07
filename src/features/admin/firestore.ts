import {
  collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, where, writeBatch,
  type DocumentReference,
} from "firebase/firestore";
import { db } from "@/services/firebase/client";
import { inviteUser } from "@/features/auth/inviteUser";
import { hashPin, randomPinSalt } from "@/features/auth/pin";
import { schoolScope, withSchoolOrg } from "@/features/organizations/scope";
import { ATPA_PROGRAM } from "@/features/programs/data";
import { simulatorAssignmentForLesson, simulatorAssignmentForPhase } from "@/features/programs/simulatorAssignment";
import { RENTAL_AGREEMENT } from "@/features/students/agreements";
import { programAgreementFor } from "@/features/students/programAgreements";
import { PRE_SOLO_EXERCISES } from "@/features/students/preSoloExercises";
import type { Student } from "@/features/students/types";

const BATCH_LIMIT = 450;

async function commitInChunks(references: DocumentReference[], action: "delete" | "resetHours") {
  for (let start = 0; start < references.length; start += BATCH_LIMIT) {
    const batch = writeBatch(db);
    references.slice(start, start + BATCH_LIMIT).forEach(reference => {
      if (action === "delete") batch.delete(reference);
      else batch.set(reference, {
        flightHours: 0, groundHours: 0, simulatorHours: 0,
        dualHours: 0, soloHours: 0, updatedAt: serverTimestamp(),
      }, { merge: true });
    });
    await batch.commit();
  }
}

async function referencesFor(collectionName: string) {
  const tagged = ["reservations", "aircraft", "snags", "notifications"].includes(collectionName);
  const snapshot = await getDocs(tagged ? query(collection(db, collectionName), ...schoolScope()) : collection(db, collectionName));
  return snapshot.docs.map(item => item.ref);
}

export async function resetStudentHours() {
  const students = await referencesFor("students");
  await commitInChunks(students, "resetHours");
  return students.length;
}

export async function resetStudentTrainingRecords() {
  const collections = ["ptrLessons", "ptrEvaluations", "studentHistory", "studentNotes", "studentDocuments"];
  let deleted = 0;
  for (const collectionName of collections) {
    const references = await referencesFor(collectionName);
    await commitInChunks(references, "delete");
    deleted += references.length;
  }
  const students = await resetStudentHours();
  return { deleted, students };
}

export async function resetTestEnvironment() {
  const collections = ["reservations", "cancellations", "ptrLessons", "ptrEvaluations", "studentHistory", "studentNotes"];
  let deleted = 0;
  for (const collectionName of collections) {
    const references = await referencesFor(collectionName);
    await commitInChunks(references, "delete");
    deleted += references.length;
  }
  const students = await resetStudentHours();
  return { deleted, students };
}

export async function createTestData() {
  const today = new Date();
  const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const students = [
    { id: "demo-jean-tremblay", firstName: "Jean", lastName: "Tremblay" },
    { id: "demo-sophie-gagnon", firstName: "Sophie", lastName: "Gagnon" },
    { id: "demo-marc-dubois", firstName: "Marc", lastName: "Dubois" },
  ];
  const batch = writeBatch(db);
  students.forEach(student => batch.set(doc(db, "students", student.id), {
    ...student, name: `${student.firstName} ${student.lastName}`,
    email: "", phone: "", address: "", emergencyContact: "", emergencyPhone: "",
    program: "ATP(A) intégré", programType: "Intégré", language: "Français",
    status: "Actif", primaryInstructorId: "", startDate: date,
    flightHours: 0, groundHours: 0, simulatorHours: 0,
    notes: "Donnée de démonstration v19", isTestData: true,
    updatedAt: serverTimestamp(),
  }, { merge: true }));
  const reservations = [
    { id: "demo-v19-1", student: students[0], resourceId: "c-gabc", type: "Double commande", startMinutes: 480, endMinutes: 570, title: "Leçon de démonstration" },
    { id: "demo-v19-2", student: students[1], resourceId: "c-gxyz", type: "Solo", startMinutes: 600, endMinutes: 660, title: "Circuits de démonstration" },
    { id: "demo-v19-3", student: students[2], resourceId: "briefing", type: "Sol", startMinutes: 780, endMinutes: 840, title: "Briefing de démonstration" },
  ];
  reservations.forEach(item => batch.set(doc(db, "reservations", item.id), withSchoolOrg({
    date, resourceId: item.resourceId, studentId: item.student.id,
    studentName: `${item.student.firstName} ${item.student.lastName}`,
    type: item.type, startMinutes: item.startMinutes, endMinutes: item.endMinutes,
    title: item.title, status: "Planifié", isTestData: true,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  })));
  await batch.commit();
  return { students: students.length, reservations: reservations.length };
}

const DEMO_COMPLETE_STUDENT_ID = "demo-atpa-complete";
const DEMO_NIGHT_STUDENT_ID = "demo-atpa-night";
const DEMO_STUDENT_IDS = new Set([DEMO_COMPLETE_STUDENT_ID, DEMO_NIGHT_STUDENT_ID]);

const dateKey = (value: Date) => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
const addDay = (value: Date) => { const result = new Date(value); result.setDate(result.getDate() + 1); return result; };
const nextWeekday = (value: Date) => { let result = addDay(value); while (result.getDay() === 0 || result.getDay() === 6) result = addDay(result); return result; };
const clockFromMinutes = (value: number) => `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;

export async function alignDemoTheoryTimeline() {
  const [sessionsSnapshot, reservationsSnapshot] = await Promise.all([
    getDocs(collection(db, "theorySessions")),
    getDocs(query(collection(db, "reservations"), ...schoolScope())),
  ]);
  const strings = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  const selected = sessionsSnapshot.docs.filter(item => {
    const data = item.data(), attendance = data.attendance && typeof data.attendance === "object" ? data.attendance as Record<string, unknown> : {};
    return data.status === "Complétée" && strings(data.studentIds).some(id => DEMO_STUDENT_IDS.has(id) && attendance[id] === "Présent");
  }).sort((a, b) => {
    const left = `${String(a.data().date || "")} ${String(a.data().startTime || "")} ${a.id}`;
    const right = `${String(b.data().date || "")} ${String(b.data().startTime || "")} ${b.id}`;
    return left.localeCompare(right);
  });
  if (!selected.length) throw new Error("Aucune séance théorique complétée n’est liée aux dossiers de démonstration.");
  const shared = selected.filter(item => strings(item.data().studentIds).some(id => !DEMO_STUDENT_IDS.has(id)));
  if (shared.length) throw new Error(`${shared.length} séance(s) comprennent aussi un étudiant non fictif; aucune date n’a été modifiée.`);

  const selectedReservationIds = new Set(selected.map(item => `theory-${item.id}`));
  const reservationIds = new Set(reservationsSnapshot.docs.map(item => item.id));
  const missingReservations = [...selectedReservationIds].filter(id => !reservationIds.has(id));
  if (missingReservations.length) throw new Error(`${missingReservations.length} séance(s) fictive(s) n’ont plus de réservation associée; aucune date n’a été modifiée.`);
  const instructorIds = new Set(selected.map(item => String(item.data().instructorId || "")).filter(Boolean));
  const blockedDates = new Set<string>();
  reservationsSnapshot.docs.forEach(item => {
    if (selectedReservationIds.has(item.id)) return;
    const data = item.data();
    if (data.status === "Annulé") return;
    const involvesDemo = DEMO_STUDENT_IDS.has(String(data.studentId || "")) || strings(data.participantStudentIds).some(id => DEMO_STUDENT_IDS.has(id));
    if (involvesDemo || instructorIds.has(String(data.instructorId || ""))) blockedDates.add(String(data.date || ""));
  });

  const assignments: Array<{sessionRef:DocumentReference;reservationRef:DocumentReference;date:string;startTime:string;endTime:string;startMinutes:number;endMinutes:number}> = [];
  let day = new Date("2026-03-02T12:00:00-05:00"), slot = 0, firstSlotEnd = 0;
  for (const item of selected) {
    const data = item.data();
    const [fromHour, fromMinute] = String(data.startTime || "09:00").split(":").map(Number);
    const [toHour, toMinute] = String(data.endTime || "12:00").split(":").map(Number);
    const duration = Math.max(30, (toHour * 60 + toMinute) - (fromHour * 60 + fromMinute));
    while (blockedDates.has(dateKey(day)) || (slot === 1 && (firstSlotEnd > 13 * 60 || 13 * 60 + duration > 18 * 60))) {
      day = nextWeekday(day); slot = 0; firstSlotEnd = 0;
    }
    const startMinutes = slot === 0 ? 9 * 60 : 13 * 60;
    const endMinutes = startMinutes + duration;
    assignments.push({sessionRef:item.ref,reservationRef:doc(db,"reservations",`theory-${item.id}`),date:dateKey(day),startTime:clockFromMinutes(startMinutes),endTime:clockFromMinutes(endMinutes),startMinutes,endMinutes});
    if (slot === 0 && endMinutes <= 13 * 60) { slot = 1; firstSlotEnd = endMinutes; }
    else { day = nextWeekday(day); slot = 0; firstSlotEnd = 0; }
  }
  if (assignments.at(-1)!.date > "2026-11-24") throw new Error("La chronologie corrigée dépasse la fin prévue du dossier de démonstration; aucune date n’a été modifiée.");

  for (let start = 0; start < assignments.length; start += Math.floor(BATCH_LIMIT / 2)) {
    const batch = writeBatch(db);
    assignments.slice(start, start + Math.floor(BATCH_LIMIT / 2)).forEach(item => {
      batch.update(item.sessionRef,{date:item.date,startTime:item.startTime,endTime:item.endTime,demoTimelineAligned:true,updatedAt:serverTimestamp()});
      batch.update(item.reservationRef,{date:item.date,startMinutes:item.startMinutes,endMinutes:item.endMinutes,demoTimelineAligned:true,updatedAt:serverTimestamp()});
    });
    await batch.commit();
  }
  return {sessions:assignments.length,firstDate:assignments[0].date,lastDate:assignments.at(-1)!.date};
}

const isoDateBetween = (position: number, total: number) => {
  const start = new Date("2025-03-03T12:00:00-05:00");
  const end = new Date("2026-11-24T12:00:00-05:00");
  const value = new Date(start.getTime() + ((end.getTime() - start.getTime()) * position) / Math.max(1, total - 1));
  if (value.getDay() === 0) value.setDate(value.getDate() + 1);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
};

const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

async function normalizeCompletedDemoFlightHours() {
  let snapshot = await getDocs(query(
    collection(db, "reservations"),
    where("studentId", "==", DEMO_COMPLETE_STUDENT_ID),
    ...schoolScope(),
  ));
  const legacyDemoReservations=snapshot.docs.filter(item=>{
    const data=item.data();
    return data.status!=="Annulé"&&!/^demo-complete-\d{3}-\d+$/.test(item.id);
  });
  for(let start=0;start<legacyDemoReservations.length;start+=BATCH_LIMIT){
    const batch=writeBatch(db);
    legacyDemoReservations.slice(start,start+BATCH_LIMIT).forEach(item=>batch.set(item.ref,{
      status:"Annulé",
      cancellationReason:"Ancienne réservation de démonstration remplacée par le parcours PL1 à PL102.",
      updatedAt:serverTimestamp(),
    },{merge:true}));
    await batch.commit();
  }
  if(legacyDemoReservations.length){
    snapshot=await getDocs(query(collection(db,"reservations"),where("studentId","==",DEMO_COMPLETE_STUDENT_ID),...schoolScope()));
  }
  const demoReservationComponent=(item:(typeof snapshot.docs)[number])=>{
    const data=item.data();
    const idMatch=item.id.match(/^demo-complete-(\d{3})-(\d+)$/);
    const lessonMatch=String(data.lessonPlanId||"").match(/-(\d+)$/)||String(data.title||"").match(/Leçon\s+(\d+)/i);
    const lessonNumber=idMatch?Number(idMatch[1]):lessonMatch?Number(lessonMatch[1]):undefined;
    const lesson=ATPA_PROGRAM.lessons.find(value=>value.number===lessonNumber);
    if(!lesson)return undefined;
    const componentText=String(data.lessonComponentId||"");
    const zeroBased=componentText.match(/::(\d+)$/);
    const oneBased=componentText.match(/-(\d+)$/);
    const componentIndex=idMatch?Number(idMatch[2]):zeroBased?Number(zeroBased[1]):oneBased?Number(oneBased[1])-1:lesson.components.length===1?0:undefined;
    const component=componentIndex===undefined?undefined:lesson.components[componentIndex];
    return component?{lesson,component}:undefined;
  };
  const demoReservations=snapshot.docs.filter(item=>Boolean(demoReservationComponent(item)));
  for(let start=0;start<demoReservations.length;start+=BATCH_LIMIT){
    const batch=writeBatch(db);
    demoReservations.slice(start,start+BATCH_LIMIT).forEach(item=>{
      const resolved=demoReservationComponent(item);
      if(!resolved)return;
      const {lesson,component}=resolved;
      const modality=String(component.modality||"");
      const isGround=/\bsol\b|théorie/i.test(modality);
      const isSimulator=/simulateur|dev|ftd/i.test(modality)||Number(component.hours.dev||0)>0;
      const isSolo=/solo/i.test(modality);
      const assignment=isSimulator?simulatorAssignmentForLesson(`P${lesson.phase}-L${lesson.number}`,String(component.number||""),`Leçon ${lesson.number}`):undefined;
      const instructorId=String(item.data().instructorId||"");
      batch.set(item.ref,{
        type:isGround?"Sol":isSimulator?"Simulateur":isSolo?"Solo":"Double commande",
        reservationType:isGround?"Ground":isSimulator?"Simulator":"Flight",
        resourceId:isGround?instructorId:isSimulator?assignment?.resourceId:"C-FFMQ",
        primaryResourceId:isGround?instructorId:isSimulator?assignment?.resourceId:"C-FFMQ",
        roomId:isSimulator?assignment?.resourceId:"",
        aircraftId:isGround||isSimulator?"":"C-FFMQ",
        simulatorTcId:isSimulator?assignment?.tcId:"",
        updatedAt:serverTimestamp(),
      },{merge:true});
    });
    await batch.commit();
  }
  if(demoReservations.length){
    snapshot=await getDocs(query(collection(db,"reservations"),where("studentId","==",DEMO_COMPLETE_STUDENT_ID),...schoolScope()));
  }
  const flights = snapshot.docs.filter(item => {
    const data = item.data();
    return data.status === "Complété" && (data.type === "Double commande" || data.type === "Solo");
  });
  const targetTenths = Math.round(ATPA_PROGRAM.lessons.flatMap(lesson => lesson.components)
    .reduce((total, component) => total + Number(component.hours.doubleCommande || 0) + Number(component.hours.solo || 0), 0) * 10);
  const sourceHours = flights.map(item => {
    const data = item.data();
    const start = Number(data.hobbsStart);
    const end = Number(data.hobbsEnd);
    const elapsed = Number.isFinite(start) && Number.isFinite(end) && end >= start
      ? end - start
      : Number(data.hobbsElapsed || 0) || Number(data.airtimeMinutes || 0) / 60;
    return Math.max(0, elapsed);
  });
  const sourceTotal = sourceHours.reduce((sum, value) => sum + value, 0);
  if (!flights.length || sourceTotal <= 0) return 0;

  const exactTenths = sourceHours.map(value => value / sourceTotal * targetTenths);
  const assignedTenths = exactTenths.map(value => Math.floor(value));
  let remaining = targetTenths - assignedTenths.reduce((sum, value) => sum + value, 0);
  exactTenths.map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction)
    .forEach(item => { if (remaining > 0) { assignedTenths[item.index] += 1; remaining -= 1; } });

  const writes = flights.map((item, index) => {
    const data = item.data();
    const credited = assignedTenths[index] / 10;
    const previous = sourceHours[index];
    const start = Number.isFinite(Number(data.hobbsStart)) ? Number(data.hobbsStart) : 3000 + index * 3;
    const day = Number(data.dayHours || 0);
    const night = Number(data.nightHours || 0);
    const dayNightTotal = day + night;
    const scaled = (value: unknown) => previous > 0 ? Math.round(Number(value || 0) / previous * credited * 10) / 10 : 0;
    return (batch: ReturnType<typeof writeBatch>) => batch.set(item.ref, {
      hobbsStart: start,
      hobbsEnd: Math.round((start + credited) * 10) / 10,
      hobbsElapsed: credited,
      actualDurationHours: credited,
      airtimeMinutes: Math.round(credited * 60),
      dayHours: dayNightTotal > 0 ? Math.round(day / dayNightTotal * credited * 10) / 10 : credited,
      nightHours: dayNightTotal > 0 ? Math.round(night / dayNightTotal * credited * 10) / 10 : 0,
      instrumentAircraftHours: scaled(data.instrumentAircraftHours),
      crossCountryDayHours: scaled(data.crossCountryDayHours),
      crossCountryNightHours: scaled(data.crossCountryNightHours),
      updatedAt: serverTimestamp(),
    }, { merge: true });
  });
  for (let start = 0; start < writes.length; start += BATCH_LIMIT) {
    const batch = writeBatch(db);
    writes.slice(start, start + BATCH_LIMIT).forEach(write => write(batch));
    await batch.commit();
  }

  const grounds = snapshot.docs.filter(item => {
    const data = item.data();
    return data.status === "Complété" && data.type === "Sol" && data.attendanceStatus !== "Présent";
  });
  const targetGroundTenths = Math.round(ATPA_PROGRAM.lessons.flatMap(lesson => lesson.components)
    .reduce((total, component) => total + Number(component.hours.sol || 0), 0) * 10);
  if (grounds.length) {
    for (let start = 0; start < grounds.length; start += BATCH_LIMIT) {
      const batch = writeBatch(db);
      grounds.slice(start, start + BATCH_LIMIT).forEach(item => {
        const data=item.data();
        const resolved=demoReservationComponent(item);
        const officialHours=Number(resolved?.component.hours.sol||0);
        const stored=Number(data.groundTimeHours);
        const scheduled=Math.max(0,(Number(data.endMinutes||0)-Number(data.startMinutes||0))/60);
        const credited=officialHours>0?officialHours:Number.isFinite(stored)&&stored>0?stored:scheduled;
        batch.set(item.ref, { groundTimeHours: credited, actualDurationHours: credited, updatedAt: serverTimestamp() }, { merge: true });
      });
      await batch.commit();
    }
  }
  const simulators=snapshot.docs.filter(item=>{
    const data=item.data();
    const actualSimulator=data.type==="Simulateur"||data.reservationType==="Simulator"||Number(data.ftdHours||0)>0;
    return data.status==="Complété"&&actualSimulator&&Boolean(simulatorAssignmentForLesson(String(data.lessonPlanId||""),String(data.lessonComponentId||""),String(data.title||"")));
  });
  for(let start=0;start<simulators.length;start+=BATCH_LIMIT){
    const batch=writeBatch(db);
    simulators.slice(start,start+BATCH_LIMIT).forEach(item=>{
      const data=item.data(),assignment=simulatorAssignmentForLesson(String(data.lessonPlanId||""),String(data.lessonComponentId||""),String(data.title||""));
      const simulatorHours=Number(data.ftdHours||data.groundTimeHours)||Math.max(0,(Number(data.endMinutes||0)-Number(data.startMinutes||0))/60);
      if(assignment)batch.set(item.ref,{type:"Simulateur",reservationType:"Simulator",resourceId:assignment.resourceId,primaryResourceId:assignment.resourceId,roomId:assignment.resourceId,aircraftId:"",simulatorTcId:assignment.tcId,groundTimeHours:simulatorHours,ftdHours:simulatorHours,flightCrewRole:"Double",dayHours:simulatorHours,nightHours:0,instrumentAircraftHours:0,crossCountryDayHours:0,crossCountryNightHours:0,routeFrom:"",routeTo:"",updatedAt:serverTimestamp()},{merge:true});
    });
    await batch.commit();
  }
  await setDoc(doc(db, "students", DEMO_COMPLETE_STUDENT_ID), {
    flightHours: targetTenths / 10,
    groundHours: targetGroundTenths / 10,
    updatedAt: serverTimestamp(),
  }, { merge: true });
  return targetTenths / 10;
}

/**
 * Complète le dossier réglementaire fictif utilisé pendant les démonstrations.
 * L'opération est idempotente : les identifiants des activités et évaluations sont
 * déterministes et les composantes déjà appuyées par une évaluation signée sont conservées.
 */
export async function completeFinishedTrainingDemo(instructor: { id: string; name: string; uid: string }) {
  if (!instructor.id) throw new Error("Votre compte doit être lié à votre fiche instructeur avant de compléter la démonstration.");

  const [aircraftSnapshot, instructorSnapshot, studentSnapshot, lessonSnapshot, reservationSnapshot, evaluationSnapshot] = await Promise.all([
    getDocs(query(collection(db, "aircraft"), ...schoolScope())),
    getDocs(collection(db, "instructors")),
    getDocs(query(collection(db, "students"), where("name", "==", "Élève démonstration Formation terminée"))),
    getDocs(query(collection(db, "ptrLessons"), where("studentId", "==", DEMO_COMPLETE_STUDENT_ID))),
    getDocs(query(collection(db, "reservations"), where("studentId", "==", DEMO_COMPLETE_STUDENT_ID), ...schoolScope())),
    getDocs(query(collection(db, "ptrEvaluations"), where("studentId", "==", DEMO_COMPLETE_STUDENT_ID))),
  ]);

  const studentDoc = studentSnapshot.docs.find(item => item.id === DEMO_COMPLETE_STUDENT_ID) || studentSnapshot.docs[0];
  if (!studentDoc) throw new Error("Le dossier Élève démonstration Formation terminée est introuvable.");
  const studentData = studentDoc.data();
  const instructorData = instructorSnapshot.docs.find(item => item.id === instructor.id)?.data() || {};
  const instructorLicense = String(instructorData.licenseNumber || "DEMO-RS-001");
  const instructorClass = String(instructorData.classLevel || "Classe 1").replace(/^Classe\s*/i, "") || "1";
  const instructorLicenseClass = `${instructorLicense} — Classe ${instructorClass}`;
  const studentName = "Élève démonstration Formation terminée";
  const studentLicense = String(studentData.licenseNumber || studentData.licenceNumber || "DEMO-CANDIDAT-001");
  const studentEmail = String(studentData.email || "demo.formation.terminee@orizon.demo");
  const studentAddress = String(studentData.address || "Adresse de démonstration — Québec");
  const electronicInstructorSignature = `Signé électroniquement par ${instructor.name} — démonstration`;
  const electronicStudentSignature = `Signé électroniquement par ${studentName} — démonstration`;

  const aircraft = aircraftSnapshot.docs
    .map(item => ({ id: item.id, ...item.data() } as { id: string; registration?: string; status?: string; active?: boolean }))
    .filter(item => item.active !== false && item.status !== "Retiré")
    .sort((a, b) => (a.registration === "C-FFMQ" ? -1 : b.registration === "C-FFMQ" ? 1 : String(a.registration).localeCompare(String(b.registration))))[0];
  if (!aircraft) throw new Error("Aucun avion actif n'est disponible pour les réservations de démonstration.");

  const lessonsByNumber = new Map(lessonSnapshot.docs.map(item => [String(item.data().lessonNumber || ""), item]));
  const activeReservationIds = new Set(reservationSnapshot.docs.filter(item => item.data().status !== "Annulé").map(item => item.id));
  const completedComponents = new Set(evaluationSnapshot.docs.flatMap(item => {
    const data = item.data();
    return data.lessonStatus === "Réussi" && data.instructorSignature && data.studentSignature && activeReservationIds.has(String(data.reservationId || ""))
      ? [String(data.componentKey || `${data.lessonId}::0`)] : [];
  }));
  const componentTotal = ATPA_PROGRAM.lessons.reduce((sum, lesson) => sum + Math.max(1, lesson.components.length), 0);
  const writes: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  let componentPosition = 0;
  let reservationsCreated = 0;
  let evaluationsCreated = 0;
  let lessonsCompleted = 0;

  for (const template of ATPA_PROGRAM.lessons) {
    const lessonId = `atpa-${DEMO_COMPLETE_STUDENT_ID}-${template.number}`;
    const lessonDoc = lessonsByNumber.get(String(template.number));
    const components = template.components.length ? template.components : [{
      modality: "Double commande", category: "Formation", title: template.title,
      objective: template.objectives.join("\n\n"), hours: { sol: 0, dev: 0, doubleCommande: 1, solo: 0 },
      exercises: template.exercises, nextLesson: "", successCriteria: template.successCriteria.join(" "), manualPage: 0,
    }];
    const componentStatuses: Record<string, "Réussi"> = {};
    const createdReservationIds: string[] = [];
    let lastEvaluationId = "";

    components.forEach((component, index) => {
      const componentKey = `${lessonId}::${index}`;
      componentStatuses[String(index)] = "Réussi";
      const reservationId = `demo-complete-${String(template.number).padStart(3, "0")}-${index}`;
      const evaluationId = `demo-complete-eval-${String(template.number).padStart(3, "0")}-${index}`;
      createdReservationIds.push(reservationId);
      lastEvaluationId = evaluationId;
      const date = isoDateBetween(componentPosition++, componentTotal);
      const modality = String(component.modality || "Double commande");
      const isGround = /\bsol\b|théorie/i.test(modality);
      const isSimulator = /simulateur|dev|ftd/i.test(modality) || Number(component.hours.dev || 0) > 0;
      const isSolo = /solo/i.test(modality);
      const duration = Math.max(0.5, Number(component.hours.sol || component.hours.dev || component.hours.doubleCommande || component.hours.solo || 1));
      const startMinutes = isGround ? 480 : isSimulator ? 600 : 780;
      const endMinutes = startMinutes + Math.round(duration * 60);
      const night = /nuit/i.test(`${template.title} ${component.title} ${component.category}`);
      const instrument = /instrument/i.test(`${component.title} ${component.category}`);
      const navigation = /navigation|vol-voyage/i.test(`${component.title} ${component.category}`);
      const flightHours = isGround || isSimulator ? 0 : duration;
      const simulatorAssignment=isSimulator?simulatorAssignmentForPhase(template.phase):undefined;

      if (!completedComponents.has(componentKey)) {
        writes.push(batch => batch.set(doc(db, "reservations", reservationId), withSchoolOrg({
          date, studentId: DEMO_COMPLETE_STUDENT_ID, studentName,
          instructorId: instructor.id, aircraftId: isGround||isSimulator?"":aircraft.id,
          resourceId: isGround?instructor.id:isSimulator?simulatorAssignment?.resourceId:aircraft.id,
          primaryResourceId: isGround?instructor.id:isSimulator?simulatorAssignment?.resourceId:aircraft.id,
          roomId:isSimulator?simulatorAssignment?.resourceId:undefined,simulatorTcId:isSimulator?simulatorAssignment?.tcId:undefined,
          type: isGround ? "Sol" : isSimulator ? "Simulateur" : isSolo ? "Solo" : "Double commande",
          reservationType: isGround ? "Ground" : isSimulator ? "Simulator" : "Flight",
          startMinutes, endMinutes, startTime: clock(startMinutes), endTime: clock(endMinutes),
          title: `Leçon ${template.number} — ${component.title || template.title}`,
          lesson: template.title, lessonPlanId: lessonId, lessonComponentId: componentKey,
          status: "Complété", flightCrewRole: isSolo ? "PIC" : "Double",
          hobbsStart: flightHours ? 3000 + componentPosition * 3 : null,
          hobbsEnd: flightHours ? 3000 + componentPosition * 3 + flightHours : null,
          hobbsElapsed: flightHours || 0, actualDurationHours: duration,
          takeoffTime: isGround || isSimulator ? "" : clock(startMinutes + 10),
          landingTime: isGround || isSimulator ? "" : clock(endMinutes - 5),
          airtimeMinutes: Math.round(flightHours * 60), groundTimeHours: isGround ? duration : 0,
          dayHours: isSimulator ? duration : flightHours && !night ? flightHours : 0, nightHours: flightHours && night ? flightHours : 0,
          instrumentAircraftHours: flightHours && instrument ? Math.min(flightHours, 1) : 0,
          ftdHours: isSimulator ? duration : 0,
          crossCountryDayHours: flightHours && navigation && !night ? flightHours : 0,
          crossCountryNightHours: flightHours && navigation && night ? flightHours : 0,
          routeFrom: flightHours ? "CYQB" : "", routeTo: flightHours && navigation ? "CYSG / CYQB" : flightHours ? "CYQB" : "",
          checkedInAt: `${date}T${clock(startMinutes)}:00`, checkedOutAt: `${date}T${clock(endMinutes)}:00`,
          checkedInBy: instructor.name, checkedOutBy: instructor.name,
          notes: "Activité fictive complétée pour la démonstration réglementaire du PTR.",
          isTestData: true, demoCompleteTraining: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
        }), { merge: true }));
        reservationsCreated += 1;

        writes.push(batch => batch.set(doc(db, "ptrEvaluations", evaluationId), {
          studentId: DEMO_COMPLETE_STUDENT_ID, lessonId, reservationId,
          instructorId: instructor.id, instructorName: instructor.name, date,
          pilotage: 3, technical: 3, situationalAwareness: 3, flightManagement: 3, safetyMargins: 3, finalScore: 3,
          strengths: "Objectifs du plan de leçon atteints.", improvements: "Maintenir les standards démontrés.",
          comments: `Plan de leçon ${template.number} complété dans le cadre de la démonstration.`,
          actions: ["Poursuivre la progression conformément au programme"], lessonStatus: "Réussi",
          instructorSignature: electronicInstructorSignature,
          studentSignature: electronicStudentSignature,
          signedAt: `${date}T${clock(endMinutes)}:00`,
          evaluationType: isGround ? "ground" : "flight", groundResult: isGround ? "Réussi" : null,
          componentKey, componentModality: modality, isTestData: true, createdAt: serverTimestamp(),
        }, { merge: true }));
        evaluationsCreated += 1;
      }
    });

    const componentSummary = components.map(component => ({
      modality: component.modality, category: component.category, title: component.title,
      objective: component.objective, hours: component.hours, exercises: component.exercises,
      nextLesson: component.nextLesson, successCriteria: component.successCriteria, manualPage: component.manualPage,
    }));
    writes.push(batch => batch.set(doc(db, "ptrLessons", lessonDoc?.id || lessonId), {
      studentId: DEMO_COMPLETE_STUDENT_ID, programId: ATPA_PROGRAM.id,
      programName: ATPA_PROGRAM.name, programRevision: ATPA_PROGRAM.revision,
      programEffectiveDate: ATPA_PROGRAM.effectiveDate, sourceManual: ATPA_PROGRAM.source,
      phase: `Phase ${template.phase} — ${template.phaseName}`, phaseNumber: template.phase,
      lessonNumber: String(template.number), title: template.title,
      objective: template.objectives.join("\n\n"), exercises: template.exercises,
      successCriteria: template.successCriteria, components: componentSummary,
      status: "Réussi", componentStatuses,
      linkedReservationId: createdReservationIds[0] || String(lessonDoc?.data().linkedReservationId || ""),
      lastEvaluationId: lastEvaluationId || String(lessonDoc?.data().lastEvaluationId || ""),
      lastFinalScore: 3, updatedAt: new Date().toISOString(),
      ...(!lessonDoc ? { createdAt: serverTimestamp() } : {}),
    }, { merge: true }));
    lessonsCompleted += 1;
  }

  const rentalSignedAt = "2025-03-03T09:00:00-05:00";
  const rentalAgreementRef = doc(db, "studentAgreements", DEMO_COMPLETE_STUDENT_ID);
  if (!(await getDoc(rentalAgreementRef)).exists()) writes.push(batch => batch.set(rentalAgreementRef, {
    studentId: DEMO_COMPLETE_STUDENT_ID, documentId: RENTAL_AGREEMENT.id,
    documentTitle: RENTAL_AGREEMENT.title, documentVersion: RENTAL_AGREEMENT.version,
    documentSha256: RENTAL_AGREEMENT.sha256, signerName: studentName, signerAddress: studentAddress,
    initials: "ÉDFT", accepted: true, privacyAccepted: true,
    studentSignature: electronicStudentSignature, privacySignature: electronicStudentSignature,
    under18: false, guardianName: "", guardianAddress: "", guardianCapacity: "", guardianSignature: "",
    signedAt: rentalSignedAt, signedByUid: DEMO_COMPLETE_STUDENT_ID, signedByEmail: studentEmail,
    isTestData: true, createdAtServer: serverTimestamp(),
  }, { merge: true }));

  const programDefinition = programAgreementFor({
    id: DEMO_COMPLETE_STUDENT_ID, firstName: "Élève démonstration", lastName: "Formation terminée",
    email: studentEmail, phone: String(studentData.phone || ""), address: studentAddress,
    emergencyContact: "", emergencyPhone: "", program: "ATP(A) intégré", programType: "Intégré",
    trainingProgramId: ATPA_PROGRAM.id, trainingProgramName: ATPA_PROGRAM.name,
    language: "Français", status: "Diplômé", primaryInstructorId: instructor.id, theoryCohortId: "",
    startDate: "2025-03-03", flightHours: 0, groundHours: 0, notes: "Dossier fictif de démonstration",
  } satisfies Student, "");
  const programAgreementRef = doc(db, "students", DEMO_COMPLETE_STUDENT_ID, "programAgreements", programDefinition.key);
  if (!(await getDoc(programAgreementRef)).exists()) writes.push(batch => batch.set(programAgreementRef, {
    studentId: DEMO_COMPLETE_STUDENT_ID, studentProgram: "ATP(A) intégré",
    programTrack: programDefinition.track, documentKey: programDefinition.key,
    documentTitle: programDefinition.title, documentVersion: programDefinition.version,
    documentSha256: programDefinition.sha256, candidateName: studentName, candidateLicense: studentLicense,
    accepted: true, candidateSignature: electronicStudentSignature,
    signedAt: rentalSignedAt, signedByUid: DEMO_COMPLETE_STUDENT_ID, signedByEmail: studentEmail,
    isTestData: true, createdAtServer: serverTimestamp(),
  }, { merge: true }));

  const preSoloDate = "2025-04-21";
  const preSoloSignedAt = `${preSoloDate}T15:00:00-04:00`;
  const preSoloExercises = Object.fromEntries(PRE_SOLO_EXERCISES.map(([id]) => [id, {
    completed: true, instructorId: instructor.id, instructorName: instructor.name,
    instructorLicense, instructorSignature: electronicInstructorSignature,
    studentSignature: electronicStudentSignature, signedAt: preSoloDate,
  }]));
  writes.push(batch => batch.set(doc(db, "preSoloChecklists", DEMO_COMPLETE_STUDENT_ID), {
    studentId: DEMO_COMPLETE_STUDENT_ID,
    radioExaminerId: instructor.id, radioExaminerName: instructor.name,
    radioExaminerSignature: electronicInstructorSignature, radioIssueDate: "2025-03-20",
    pstarMark: "92 %", pstarDate: "2025-03-24",
    permitAuthorizedPersonId: instructor.id, permitAuthorizedPerson: instructor.name,
    permitSignature: electronicInstructorSignature, permitIssueDate: "2025-03-25", permitExpiryDate: "2030-03-25",
    medicalAuthorizedPersonId: instructor.id, medicalAuthorizedPerson: instructor.name,
    medicalSignature: electronicInstructorSignature, medicalIssueDate: "2025-02-15", medicalExpiryDate: "2026-02-15",
    exercises: preSoloExercises,
    recommendingInstructorId: instructor.id, recommendingInstructorName: instructor.name,
    recommendingInstructorLicenseClass: instructorLicenseClass,
    recommendingInstructorSignature: electronicInstructorSignature, recommendingDate: preSoloDate,
    recommendingInstructorIsClass4: instructorClass === "4",
    supervisingInstructorId: instructorClass === "4" ? instructor.id : "",
    supervisingInstructorName: instructorClass === "4" ? instructor.name : "",
    supervisingInstructorLicenseClass: instructorClass === "4" ? instructorLicenseClass : "",
    supervisingInstructorSignature: instructorClass === "4" ? electronicInstructorSignature : "",
    supervisingDate: instructorClass === "4" ? preSoloDate : "",
    authorized: true, completedAt: preSoloSignedAt, isTestData: true, updatedAt: serverTimestamp(),
  }, { merge: true }));

  const recommendationDate = "2026-10-15";
  const recommendationCompletedAt = `${recommendationDate}T16:00:00-04:00`;
  writes.push(batch => batch.set(doc(db, "flightTestRecommendations", DEMO_COMPLETE_STUDENT_ID), {
    studentId: DEMO_COMPLETE_STUDENT_ID,
    recommendingInstructorName: instructor.name, recommendingInstructorLicense: instructorLicense,
    recommendingInstructorClass: instructorClass, recommendingInstructorSignature: electronicInstructorSignature,
    recommendingDate: recommendationDate, recommendingInstructorIsClass4: instructorClass === "4",
    supervisingInstructorName: instructorClass === "4" ? instructor.name : "",
    supervisingInstructorLicense: instructorClass === "4" ? instructorLicense : "",
    supervisingInstructorClass: instructorClass === "4" ? "1" : "",
    supervisingInstructorSignature: instructorClass === "4" ? electronicInstructorSignature : "",
    supervisingDate: instructorClass === "4" ? recommendationDate : "",
    valid: true, completedAt: recommendationCompletedAt, isTestData: true, updatedAt: serverTimestamp(),
  }, { merge: true }));

  writes.push(batch => batch.set(doc(db, "students", DEMO_COMPLETE_STUDENT_ID), {
    primaryInstructorId: instructor.id, startDate: "2025-03-03", completionDate: "2026-11-24",
    status: "Diplômé", rentalAgreementSigned: true, rentalAgreementSignedAt: rentalSignedAt,
    rentalAgreementVersion: RENTAL_AGREEMENT.version,
    trainingProgramAgreementSigned: true, trainingProgramAgreementSignedAt: rentalSignedAt,
    trainingProgramAgreementVersion: programDefinition.version,
    trainingProgramAgreementProgram: "ATP(A) intégré", trainingProgramAgreementKey: programDefinition.key,
    preSoloAuthorized: true, preSoloAuthorizedAt: preSoloSignedAt,
    flightTestRecommended: true, flightTestRecommendedAt: recommendationCompletedAt,
    updatedAt: serverTimestamp(),
  }, { merge: true }));

  for (let start = 0; start < writes.length; start += BATCH_LIMIT) {
    const batch = writeBatch(db);
    writes.slice(start, start + BATCH_LIMIT).forEach(write => write(batch));
    await batch.commit();
  }

  const normalizedFlightHours = await normalizeCompletedDemoFlightHours();

  return { lessonsCompleted, reservationsCreated, evaluationsCreated, aircraft: aircraft.registration || aircraft.id, complianceRecords: 4, normalizedFlightHours };
}

const localDateDaysAgo=(days:number)=>{
  const value=new Date();
  value.setHours(12,0,0,0);
  value.setDate(value.getDate()-days);
  return `${value.getFullYear()}-${String(value.getMonth()+1).padStart(2,"0")}-${String(value.getDate()).padStart(2,"0")}`;
};

export async function createPayrollTestData(){
  const instructors=[
    {id:"demo-payroll-instructor-a",firstName:"Alex",lastName:"Lavoie",email:"alex.lavoie.test@orizon.demo",employeeNumber:"TEST-PAIE-01",classLevel:"Classe 2"},
    {id:"demo-payroll-instructor-b",firstName:"Camille",lastName:"Bérubé",email:"camille.berube.test@orizon.demo",employeeNumber:"TEST-PAIE-02",classLevel:"Classe 3"}
  ];
  const students=[
    {id:"demo-payroll-student-1",firstName:"Émile",lastName:"Roy"},
    {id:"demo-payroll-student-2",firstName:"Léa",lastName:"Fortin"},
    {id:"demo-payroll-student-3",firstName:"Noah",lastName:"Gagnon"},
    {id:"demo-payroll-student-4",firstName:"Chloé",lastName:"Pelletier"}
  ];
  const batch=writeBatch(db);
  instructors.forEach(item=>batch.set(doc(db,"instructors",item.id),{
    ...item,name:`${item.firstName} ${item.lastName}`,phone:"",status:"Actif",active:true,
    hiredDate:localDateDaysAgo(90),notes:"Instructeur fictif — vérification des feuilles de temps",isTestData:true,updatedAt:serverTimestamp()
  },{merge:true}));
  students.forEach(item=>batch.set(doc(db,"students",item.id),{
    ...item,name:`${item.firstName} ${item.lastName}`,email:"",phone:"",address:"",emergencyContact:"",emergencyPhone:"",
    program:"ATP(A) modulaire — démonstration",programType:"Modulaire",language:"Français",status:"Actif",
    primaryInstructorId:instructors[Number(item.id.slice(-1))%2].id,startDate:localDateDaysAgo(30),flightHours:0,groundHours:0,simulatorHours:0,
    notes:"Étudiant fictif — essais de paie",isTestData:true,updatedAt:serverTimestamp()
  },{merge:true}));
  const completed=(id:string,instructorIndex:number,studentIndex:number,daysAgo:number,type:string,hours:number,title:string,extra:Record<string,unknown>={})=>{
    const instructor=instructors[instructorIndex],student=students[studentIndex],startMinutes=540;
    batch.set(doc(db,"reservations",id),withSchoolOrg({
      date:localDateDaysAgo(daysAgo),resourceId:instructor.id,instructorId:instructor.id,studentId:student.id,
      studentName:`${student.firstName} ${student.lastName}`,type,startMinutes,endMinutes:startMinutes+Math.round(hours*60),title,
      status:"Complété",checkedInBy:"Données de démonstration",checkedOutBy:"Données de démonstration",
      checkedInAt:`${localDateDaysAgo(daysAgo)}T09:00:00`,checkedOutAt:`${localDateDaysAgo(daysAgo)}T12:00:00`,
      isTestData:true,payrollTestData:true,...extra,updatedAt:serverTimestamp(),createdAt:serverTimestamp()
    }),{merge:true});
  };
  completed("demo-payroll-a-flight-1",0,0,13,"Double commande",1.2,"Vol — exercices en altitude",{dayHours:1.2,flightCrewRole:"Double"});
  completed("demo-payroll-a-ground",0,0,12,"Sol",1,"Sol préparatoire — exercices en altitude",{groundTimeHours:1});
  completed("demo-payroll-a-flight-2",0,1,10,"Double commande",1.5,"Vol — circuits",{dayHours:1.5,flightCrewRole:"Double"});
  completed("demo-payroll-a-theory",0,0,8,"Sol",2,"Théorie — météorologie",{groundTimeHours:2,theoreticalSessionId:"demo-payroll-theory-a"});
  completed("demo-payroll-a-flight-3",0,0,6,"Double commande",0.9,"Vol de nuit — circuits",{nightHours:0.9,flightCrewRole:"Double"});
  completed("demo-payroll-a-sim",0,1,4,"Simulateur",1.5,"Simulateur — procédures IFR",{groundTimeHours:1.5,ftdHours:1.5});
  completed("demo-payroll-a-flight-4",0,1,2,"Double commande",1.4,"Vol — navigation",{dayHours:1.4,crossCountryDayHours:1.4,flightCrewRole:"Double"});
  completed("demo-payroll-b-flight-1",1,2,12,"Double commande",1,"Vol — maniabilité",{dayHours:1,flightCrewRole:"Double"});
  completed("demo-payroll-b-theory",1,2,11,"Sol",3,"Théorie — navigation",{groundTimeHours:3,theoreticalSessionId:"demo-payroll-theory-b"});
  completed("demo-payroll-b-flight-2",1,3,9,"Double commande",1.1,"Vol — décrochages",{dayHours:1.1,flightCrewRole:"Double"});
  completed("demo-payroll-b-ground",1,3,7,"Sol",0.7,"Sol préparatoire — décrochages",{groundTimeHours:0.7});
  completed("demo-payroll-b-sim",1,2,5,"Simulateur",2,"Simulateur — approches",{groundTimeHours:2,ftdHours:2});
  completed("demo-payroll-b-flight-3",1,3,1,"Double commande",1.3,"Vol de nuit — navigation",{nightHours:1.3,crossCountryNightHours:1.3,flightCrewRole:"Double"});
  batch.set(doc(db,"employeeLeaves","demo-payroll-camille-pending-vacation"),{
    employeeId:instructors[1].id,employeeName:`${instructors[1].firstName} ${instructors[1].lastName}`,employeeRole:"Instructeur",
    type:"Vacances",startDate:localDateDaysAgo(-3),endDate:localDateDaysAgo(-3),hoursPerDay:8,status:"En attente",
    notes:"Exemple — demande de vacances à approuver",requestedBy:instructors[1].id,requestedAt:new Date().toISOString(),
    isTestData:true,updatedAt:serverTimestamp(),createdAtServer:serverTimestamp()
  },{merge:true});
  await batch.commit();
  return{instructors:instructors.length,students:students.length,reservations:13,leaveRequests:1};
}

export async function createStudentAccountsAndPins() {
  const [studentsSnap, usersSnap] = await Promise.all([
    getDocs(collection(db, "students")),
    getDocs(collection(db, "users")),
  ]);
  const existingUsers = usersSnap.docs.map(item => ({ uid: item.id, email: String(item.data().email || "") }));
  const linkedStudentIds = new Set(usersSnap.docs.map(item => String(item.data().linkedStudentId || "")).filter(Boolean));
  let accountsCreated = 0, accountsSkippedNoEmail = 0, pinsSet = 0;
  for (const studentDoc of studentsSnap.docs) {
    const student = studentDoc.data() as { firstName?: string; lastName?: string; email?: string };
    const studentId = studentDoc.id;
    if (!linkedStudentIds.has(studentId)) {
      const email = String(student.email || "").trim();
      if (!email) {
        accountsSkippedNoEmail += 1;
      } else {
        await inviteUser({
          name: `${student.firstName || ""} ${student.lastName || ""}`.trim() || email,
          email, role: "Étudiant", linkedStudentId: studentId, existingUsers,
        });
        accountsCreated += 1;
      }
    }
    const salt = randomPinSalt();
    const hash = await hashPin("0000", salt);
    await setDoc(doc(db, "studentPins", studentId), {
      hash, salt, failedAttempts: 0, lockedUntil: new Date().toISOString(), updatedAt: serverTimestamp(),
    });
    pinsSet += 1;
  }
  return { totalStudents: studentsSnap.docs.length, accountsCreated, accountsSkippedNoEmail, pinsSet };
}
