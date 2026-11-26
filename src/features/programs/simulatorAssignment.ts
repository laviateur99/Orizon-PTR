import { ATPA_PROGRAM } from "./data";

export type SimulatorAssignment={resourceId:"SIM-DCX"|"SIM-737MAX";typeLabel:"DCX MAX"|"737MAX";tcId:"3227"|"3226"|"ID303264"};

export function simulatorAssignmentForPhase(phase:number):SimulatorAssignment|undefined{
  if(phase===9||phase===10)return{resourceId:"SIM-737MAX",typeLabel:"737MAX",tcId:"ID303264"};
  if(phase===7)return{resourceId:"SIM-DCX",typeLabel:"DCX MAX",tcId:"3226"};
  if([2,4,6].includes(phase))return{resourceId:"SIM-DCX",typeLabel:"DCX MAX",tcId:"3227"};
  return undefined;
}

export function simulatorAssignmentForLesson(lessonPlanId?:string,lessonComponentId?:string,title?:string):SimulatorAssignment|undefined{
  const lessonMatch=lessonPlanId?.match(/-L?(\d+)(?:-|$)/i)||lessonComponentId?.match(/(?:^|-)(\d+)(?:-|::)/)||title?.match(/Leçon\s+(\d+)/i);
  const lessonNumber=lessonMatch?Number(lessonMatch[1]):undefined;
  if(lessonNumber!==undefined&&lessonNumber>=96&&lessonNumber<=102)return simulatorAssignmentForPhase(9);
  const lesson=lessonNumber===undefined?undefined:ATPA_PROGRAM.lessons.find(item=>item.number===lessonNumber);
  if(lesson)return simulatorAssignmentForPhase(lesson.phase);
  const phaseMatch=lessonPlanId?.match(/(?:^|-)P(\d+)(?:-|$)/i);
  return phaseMatch?simulatorAssignmentForPhase(Number(phaseMatch[1])):undefined;
}

export function simulatorTypeForTcId(tcId?:string){
  return tcId==="ID303264"?"737MAX":tcId==="3226"||tcId==="3227"?"DCX MAX":"";
}
