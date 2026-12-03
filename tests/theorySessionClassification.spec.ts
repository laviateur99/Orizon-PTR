import{describe,expect,it}from"vitest";
import{isCrewSimulatorSession,isPilotTrainingOnlineSession,isPreparatoryTheorySession,simulatorAssignmentForTheorySession,theoryLicenseStage}from"../src/features/theory/types";

describe("classification des séances B737 en équipage",()=>{
  it("classe le laboratoire B737 en simulateur",()=>expect(simulatorAssignmentForTheorySession({title:"Profil du pilote de ligne - simulateur B737 en équipe de 2 (laboratoire)",topic:""})).toEqual({id:"SIM-737MAX",name:"737MAX",tcId:"ID303264"}));
  it("classe aussi les séances B737 marquées théorie dans le cours simulateur",()=>expect(isCrewSimulatorSession({title:"Profil du pilote de ligne - simulateur B737 en équipe de 2 (théorie)",topic:""})).toBe(true));
  it("classe le BE20 en équipe de deux sur le DCX 3226",()=>expect(simulatorAssignmentForTheorySession({title:"Préparation à la licence de pilote de ligne - simulateur BE20 en équipe de 2 - séance 5",topic:""})).toEqual({id:"SIM-DCX",name:"DCX",tcId:"3226"}));
  it("conserve un cours théorique ordinaire dans le registre",()=>expect(isCrewSimulatorSession({title:"Météorologie aéronautique",topic:"PPL 1"})).toBe(false));
});

describe("classification des cours Pilot Training en ligne",()=>{
  it("classe la préparation ATPL en ligne",()=>expect(isPilotTrainingOnlineSession({title:"Préparation à la licence de pilote de ligne - séance 1",topic:""})).toBe(true));
  it("classe les évaluations SARON et SAMRA en ligne",()=>{
    expect(isPilotTrainingOnlineSession({title:"Sommatif SARON Orizon 1",topic:""})).toBe(true);
    expect(isPilotTrainingOnlineSession({title:"Synthèse SAMRA Orizon 1",topic:""})).toBe(true);
  });
  it("ne classe pas le simulateur BE20 comme cours en ligne",()=>expect(isPilotTrainingOnlineSession({title:"Préparation à la licence de pilote de ligne - simulateur BE20 en équipe de 2",topic:""})).toBe(false));
  it("conserve un cours ordinaire en personne",()=>expect(isPilotTrainingOnlineSession({title:"Météorologie aéronautique",topic:"PPL 1"})).toBe(false));
});

describe("classification des leçons préparatoires au sol",()=>{
  it("reconnaît le modèle préparatoire du programme intégré",()=>expect(isPreparatoryTheorySession({title:"Connaissance de l’aéronef",topic:"PL2",program:"Programme intégré",courseTemplateId:"aec-ppl-preparatory"})).toBe(true));
  it("reconnaît un programme explicitement identifié",()=>expect(isPreparatoryTheorySession({title:"Leçons 7 et 8",topic:"PL5",program:"Leçons préparatoires",courseTemplateId:""})).toBe(true));
  it("laisse les examens dans la formation théorique",()=>expect(isPreparatoryTheorySession({title:"Examen sommatif",topic:"PL5",program:"Leçons préparatoires",courseTemplateId:"aec-ppl-preparatory"})).toBe(false));
});

describe("classement théorique indépendant du programme AEC",()=>{
  it("respecte le type PPL enregistré par une cohorte",()=>expect(theoryLicenseStage({title:"Cours personnalisé",topic:"",program:"Programme maison",courseTemplateId:"modele-x",courseNumber:"X1",theoryCourseType:"PPL"})).toBe("PPL"));
  it("respecte le type CPL enregistré par une cohorte",()=>expect(theoryLicenseStage({title:"Cours personnalisé",topic:"",program:"Programme maison",courseTemplateId:"modele-y",courseNumber:"Y1",theoryCourseType:"CPL"})).toBe("CPL"));
  it("reconnaît un cours CPL historique sans métadonnée",()=>expect(theoryLicenseStage({title:"Préparation CPAER",topic:"",program:"Formation professionnelle",courseTemplateId:"",courseNumber:"",theoryCourseType:undefined})).toBe("CPL"));
});
