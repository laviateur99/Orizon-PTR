import{describe,expect,it}from"vitest";
import{isB737CrewSimulatorSession}from"../src/features/theory/types";

describe("classification des séances B737 en équipage",()=>{
  it("classe le laboratoire B737 en simulateur",()=>expect(isB737CrewSimulatorSession({title:"Profil du pilote de ligne - simulateur B737 en équipe de 2 (laboratoire)",topic:""})).toBe(true));
  it("classe aussi les séances B737 marquées théorie dans le cours simulateur",()=>expect(isB737CrewSimulatorSession({title:"Profil du pilote de ligne - simulateur B737 en équipe de 2 (théorie)",topic:""})).toBe(true));
  it("conserve un cours théorique ordinaire dans le registre",()=>expect(isB737CrewSimulatorSession({title:"Météorologie aéronautique",topic:"PPL 1"})).toBe(false));
});
