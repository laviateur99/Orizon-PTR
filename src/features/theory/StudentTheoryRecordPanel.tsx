"use client";
import{useEffect,useMemo,useState}from"react";
import{subscribeTheorySessions,subscribeTheorySessionsForStudent}from"./firestore";
import type{TheorySession}from"./types";

const minutes=(value:string)=>{const match=value.match(/^(\d{1,2}):(\d{2})$/);return match?Number(match[1])*60+Number(match[2]):0;};
const duration=(session:TheorySession)=>Math.max(0,Math.round((minutes(session.endTime)-minutes(session.startTime))/6)/10);
const normalized=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const isAssessment=(session:TheorySession)=>/\bexamen\b|\bevaluation\b/.test(normalized(`${session.title} ${session.topic||""}`));
const isPreparatory=(session:TheorySession)=>!isAssessment(session)&&(session.courseTemplateId==="aec-ppl-preparatory"||normalized(session.program).includes("lecons preparatoires"));
export function StudentTheoryRecordPanel({studentId,selfService}:{studentId:string;selfService?:boolean}){
  const[sessions,setSessions]=useState<TheorySession[]>([]),[error,setError]=useState("");
  useEffect(()=>selfService
    ?subscribeTheorySessionsForStudent(studentId,setSessions,value=>setError(value.message))
    :subscribeTheorySessions(values=>setSessions(values.filter(item=>item.studentIds.includes(studentId))),value=>setError(value.message))
  ,[studentId,selfService]);
  const ordered=useMemo(()=>sessions.slice().sort((a,b)=>`${b.date}${b.startTime}`.localeCompare(`${a.date}${a.startTime}`)),[sessions]);
  const renderRecord=(title:string,items:TheorySession[])=>{
    const completed=items.filter(item=>item.status==="Complétée"),present=completed.filter(item=>item.attendance[studentId]==="Présent"),absent=completed.filter(item=>item.attendance[studentId]==="Absent");
    const hours=present.reduce((total,item)=>total+duration(item),0);
    return <details className="card student-theory-record collapsible-record" open>
      <summary><div><span>Registre individuel</span><h3>{title}</h3></div><div className="theory-record-metrics"><strong>{hours.toFixed(1)} h</strong><small>{present.length} présence(s) · {absent.length} absence(s)</small></div><b className="record-toggle" aria-hidden="true">⌄</b></summary>
      <div className="student-theory-list">{items.map(item=>{const status=item.status==="Complétée"?(item.attendance[studentId]||"Non consignée"):item.status;return <article className={status==="Présent"?"present":status==="Absent"?"absent":""} key={item.id}><div><strong>{item.date} · {item.startTime}–{item.endTime} — {item.title}</strong><span>{item.instructorName} · {item.roomName||"Local non précisé"}{item.topic?` · ${item.topic}`:""}</span></div><div><b>{status}</b><small>{status==="Présent"?`${duration(item).toFixed(1)} h créditée(s)`:status==="Absent"?"0 h créditée":"—"}</small></div></article>})}{!items.length&&<p>Aucune inscription dans ce registre.</p>}</div>
    </details>;
  };
  const preparatory=ordered.filter(isPreparatory),theory=ordered.filter(item=>!isPreparatory(item));
  return <>{error&&<div className="notice error">{error}</div>}{renderRecord("Formation théorique",theory)}{renderRecord("Programme intégré — Leçons préparatoires",preparatory)}</>;
}
