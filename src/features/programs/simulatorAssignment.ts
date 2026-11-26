import { ATPA_PROGRAM } from "./data";

export type SimulatorAssignment={resourceId:"SIM-DCX"|"SIM-737MAX";typeLabel:"DCX MAX"|"737MAX";tcId:"3227"|"3226"|"ID303264"};

export function simulatorAssignmentForPhase(phase:number):SimulatorAssignment|undefined{
  if(phase===9||phase===10)return{resourceId:"SIM-737MAX",typeLabel:"737MAX",tcId:"ID303264"};
  if(phase===7)return{resourceId:"SIM-DCX",typeLabel:"DCX MAX",tcId:"3226"};
  if([2,4,6].includes(phase))return{resourceId:"SIM-DCX",typeLabel:"DCX MAX",tcId:"3227"};
  return undefined;
}

export function simulatorAssignmentForLesson(lessonPlanId?:string,lessonComponentId?:string):SimulatorAssignment|undefined{
  const phaseMatch=lessonPlanId?.match(/(?:^|-)P(\d+)(?:-|$)/i);
  if(phaseMatch)return simulatorAssignmentForPhase(Number(phaseMatch[1]));
  const lessonMatch=lessonPlanId?.match(/-(\d+)$/)||lessonComponentId?.match(/^(\d+)(?:-|::)/);
  const lessonNumber=lessonMatch?Number(lessonMatch[1]):undefined;
  const lesson=lessonNumber===undefined?undefined:ATPA_PROGRAM.lessons.find(item=>item.number===lessonNumber);
  return lesson?simulatorAssignmentForPhase(lesson.phase):undefined;
}

export function simulatorTypeForTcId(tcId?:string){
  return tcId==="ID303264"?"737MAX":tcId==="3226"||tcId==="3227"?"DCX MAX":"";
}
