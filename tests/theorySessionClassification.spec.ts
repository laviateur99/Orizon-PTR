import{describe,expect,it}from"vitest";
import{isCrewSimulatorSession,simulatorAssignmentForTheorySession}from"../src/features/theory/types";

describe("classification des séances B737 en équipage",()=>{
  it("classe le laboratoire B737 en simulateur",()=>expect(simulatorAssignmentForTheorySession({title:"Profil du pilote de ligne - simulateur B737 en équipe de 2 (laboratoire)",topic:""})).toEqual({id:"SIM-737MAX",name:"737MAX",tcId:"ID303264"}));
  it("classe aussi les séances B737 marquées théorie dans le cours simulateur",()=>expect(isCrewSimulatorSession({title:"Profil du pilote de ligne - simulateur B737 en équipe de 2 (théorie)",topic:""})).toBe(true));
  it("classe le BE20 en équipe de deux sur le DCX 3226",()=>expect(simulatorAssignmentForTheorySession({title:"Préparation à la licence de pilote de ligne - simulateur BE20 en équipe de 2 - séance 5",topic:""})).toEqual({id:"SIM-DCX",name:"DCX",tcId:"3226"}));
  it("conserve un cours théorique ordinaire dans le registre",()=>expect(isCrewSimulatorSession({title:"Météorologie aéronautique",topic:"PPL 1"})).toBe(false));
});
