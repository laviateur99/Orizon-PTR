"use client";
import{useMemo,useState}from"react";
import type{SchedulerEvent,SchedulerResource}from"@/features/scheduler/types";
import type{StudentOption}from"@/features/scheduler/firestore";
import{checkScheduleCompliance}from"@/features/duty/compliance";
import{saveTheorySessions}from"./firestore";
import type{TheoryCohort,TheorySession}from"./types";
import{readTheorySchedule,theoryScheduleTemplate,type TheoryExcelRow}from"./excelSchedule";

type Preview={row:TheoryExcelRow;session?:TheorySession;errors:string[];warnings:string[];updatesExisting:boolean};
const normalize=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const minutes=(value:string)=>{const match=value.match(/^(\d{2}):(\d{2})$/);return match?Number(match[1])*60+Number(match[2]):-1};
const participants=(event:SchedulerEvent)=>[event.studentId,...(event.participantStudentIds||[])].filter((id):id is string=>Boolean(id));
const hash=(value:string)=>{let result=2166136261;for(const char of value){result^=char.charCodeAt(0);result=Math.imul(result,16777619)}return(result>>>0).toString(36)};
const matchResource=(value:string,items:SchedulerResource[])=>{const key=normalize(value);return items.find(item=>item.id===value||normalize(item.name)===key||normalize(item.detail)===key)};
const matchCohort=(value:string,items:TheoryCohort[])=>{const key=normalize(value);return items.find(item=>item.id===value||normalize(item.name)===key)};

export function TheoryScheduleImport({sessions,events,instructors,rooms,cohorts,students,onSaved}:{sessions:TheorySession[];events:SchedulerEvent[];instructors:SchedulerResource[];rooms:SchedulerResource[];cohorts:TheoryCohort[];students:StudentOption[];onSaved:(message:string)=>void}){
  const[rows,setRows]=useState<TheoryExcelRow[]>([]),[fileName,setFileName]=useState(""),[fileKey,setFileKey]=useState(""),[error,setError]=useState(""),[loading,setLoading]=useState(false),[saving,setSaving]=useState(false);
  const preview=useMemo<Preview[]>(()=>{
    const importedEvents:SchedulerEvent[]=[];
    return rows.map(row=>{
      const errors:string[]=[],warnings:string[]=[],start=minutes(row.startTime),end=minutes(row.endTime),instructor=matchResource(row.instructor,instructors),room=matchResource(row.room,rooms),cohort=matchCohort(row.cohort,cohorts),rowKey=`${fileKey}:${row.rowNumber}`,sameImport=sessions.find(item=>item.importRowKey===rowKey),sameSchedule=sessions.find(item=>normalize(item.title)===normalize(row.title)&&item.date===row.date&&item.startTime===row.startTime&&item.cohortId===cohort?.id),prior=sameImport||sameSchedule;
      if(!row.title)errors.push("Titre manquant");
      if(!/^\d{4}-\d{2}-\d{2}$/.test(row.date))errors.push("Date invalide");
      if(start<0||end<=start)errors.push("Heures invalides");
      if(!instructor)errors.push(`Instructeur introuvable : ${row.instructor||"non indiqué"}`);
      if(!room)errors.push(`Local introuvable : ${row.room||"non indiqué"}`);
      if(!cohort)errors.push(`Cohorte introuvable : ${row.cohort||"non indiquée"}`);
      if(cohort&&!cohort.studentIds.length)errors.push("La cohorte ne contient aucun étudiant");
      if(prior?.status==="Complétée")errors.push("Cette séance est déjà complétée et ne peut pas être remplacée");
      if(errors.length)return{row,errors,warnings,updatesExisting:Boolean(prior)};
      const studentIds=[...(cohort?.studentIds||[])],studentNames=studentIds.map(id=>students.find(item=>item.id===id)?.name||id),id=prior?.id||`session-import-${hash(rowKey)}`,candidate:SchedulerEvent={id:`theory-${id}`,theoreticalSessionId:id,date:row.date,resourceId:instructor!.id,instructorId:instructor!.id,roomId:room!.id,participantStudentIds:studentIds,participantStudentNames:studentNames,type:"Cours théorique",reservationType:"Ground",startMinutes:start,endMinutes:end,title:`Théorie — ${row.title}`,status:"Planifié"};
      const availableEvents=[...events.filter(event=>event.id!==candidate.id),...importedEvents];
      availableEvents.filter(event=>event.status!=="Annulé"&&event.date===candidate.date&&event.startMinutes<candidate.endMinutes&&candidate.startMinutes<event.endMinutes&&(event.instructorId===candidate.instructorId||event.roomId===candidate.roomId||studentIds.some(id=>participants(event).includes(id)))).forEach(event=>warnings.push(`Conflit d’horaire avec « ${event.title} »`));
      checkScheduleCompliance(candidate,availableEvents,students.map(item=>({id:item.id,name:item.name})),instructors.map(item=>({id:item.id,name:item.name}))).forEach(issue=>warnings.push(`${issue.personName} : ${issue.message}`));
      importedEvents.push(candidate);
      const uniqueWarnings=[...new Set(warnings)],session:TheorySession={id,courseNumber:row.courseNumber||undefined,title:row.title,program:cohort?.program||"Formation théorique",topic:row.courseNumber?`${row.courseNumber} — ${row.title}`:row.title,date:row.date,startTime:row.startTime,endTime:row.endTime,instructorId:instructor!.id,instructorName:instructor!.name,roomId:room!.id,roomName:room!.name,cohortId:cohort!.id,cohortName:cohort!.name,studentIds,studentNames,additionalStudentIds:[],additionalParticipantsVersion:2,attendance:prior?.attendance||{},status:prior?.status||"Planifiée",notes:row.notes,importBatchId:fileKey,importRowKey:rowKey,planningWarnings:uniqueWarnings};
      return{row,session,errors,warnings:uniqueWarnings,updatesExisting:Boolean(prior)};
    });
  },[cohorts,events,fileKey,instructors,rooms,rows,sessions,students]);
  const ready=preview.filter(item=>item.session),blocked=preview.filter(item=>item.errors.length),warningCount=preview.filter(item=>item.warnings.length).length;
  async function load(file:File|undefined){if(!file)return;setLoading(true);setError("");try{const values=await readTheorySchedule(file);if(!values.length)throw new Error("Aucune séance n’a été trouvée dans le fichier.");setRows(values);setFileName(file.name);setFileKey(normalize(file.name.replace(/\.(xlsx|csv)$/i,""))||"planification-theorique")}catch(value){setRows([]);setError(value instanceof Error?value.message:"Lecture du fichier impossible.")}finally{setLoading(false)}}
  function downloadTemplate(){const url=URL.createObjectURL(theoryScheduleTemplate()),link=document.createElement("a");link.href=url;link.download="Modele-planification-theorique.xlsx";link.click();URL.revokeObjectURL(url)}
  async function save(){if(!ready.length)return;setSaving(true);setError("");try{await saveTheorySessions(ready.flatMap(item=>item.session?[item.session]:[]));onSaved(`${ready.length} séance(s) importée(s) dans l’horaire${warningCount?` · ${warningCount} avec conflit à résoudre`:""}.`);setRows([]);setFileName("")}catch(value){setError(value instanceof Error?value.message:"Importation impossible.")}finally{setSaving(false)}}
  return <section className="card theory-import-card"><header><div><span>PLANIFICATION PAR EXCEL</span><h2>Importer l’horaire théorique</h2><p>Une ligne correspond à une séance. Les conflits sont importés et signalés afin d’être corrigés dans l’horaire.</p></div><button className="button secondary" type="button" onClick={downloadTemplate}>Télécharger le modèle Excel</button></header><div className="theory-import-drop"><label className="button">{loading?"Lecture…":"Choisir un fichier Excel"}<input type="file" accept=".xlsx,.csv" disabled={loading} onChange={event=>load(event.target.files?.[0])}/></label><div><strong>{fileName||"Aucun fichier sélectionné"}</strong><small>Formats acceptés : .xlsx et .csv · maximum 5 Mo</small></div></div>{error&&<div className="notice error">{error}</div>}{preview.length>0&&<><div className="theory-import-metrics"><article><strong>{preview.length}</strong><span>Lignes lues</span></article><article className="ok"><strong>{ready.length}</strong><span>Importables</span></article><article className="warn"><strong>{warningCount}</strong><span>Conflits à résoudre</span></article><article className="danger"><strong>{blocked.length}</strong><span>Lignes bloquées</span></article></div><div className="theory-import-preview"><table><thead><tr><th>Ligne</th><th>Séance</th><th>Date et heure</th><th>Ressources</th><th>État</th></tr></thead><tbody>{preview.map(item=><tr key={item.row.rowNumber} className={item.errors.length?"blocked":item.warnings.length?"warning":"ready"}><td>{item.row.rowNumber}</td><td><strong>{item.row.courseNumber&&`${item.row.courseNumber} — `}{item.row.title||"Titre manquant"}</strong><small>{item.row.cohort||"Aucune cohorte"}</small></td><td>{item.row.date}<small>{item.row.startTime}–{item.row.endTime}</small></td><td>{item.row.instructor||"—"}<small>{item.row.room||"—"}</small></td><td>{item.errors.length?<><b>Importation impossible</b>{item.errors.map(value=><small key={value}>{value}</small>)}</>:item.warnings.length?<><b>Importable avec conflit</b>{item.warnings.map(value=><small key={value}>{value}</small>)}</>:<><b>{item.updatesExisting?"Mise à jour prête":"Prête à importer"}</b></>}</td></tr>)}</tbody></table></div><footer><span>{blocked.length?`${blocked.length} ligne(s) seront ignorées. `:""}{warningCount?"Les conflits resteront visibles après l’importation.":"Aucun conflit détecté."}</span><button className="button" type="button" disabled={saving||!ready.length} onClick={save}>{saving?"Importation…":`Importer ${ready.length} séance(s)`}</button></footer></>}</section>;
}
