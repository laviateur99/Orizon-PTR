export type TheoryCourseTemplate={
  id:string;
  courseNumbers:string[];
  title:string;
  durationHours:number;
};

// Catalogue minimal extrait des horaires AEC AUT26 transmis. Les contenus détaillés,
// dates et personnes des PDF ne font volontairement pas partie du modèle réutilisable.
export const AEC_AUT26_THEORY_TEMPLATES:TheoryCourseTemplate[]=[
  {id:"aec-ppl-1",courseNumbers:["280-E00-ME","280-E58-ME"],title:"PPL 1",durationHours:48.5},
  {id:"aec-ppl-preparatory",courseNumbers:["280-E02-ME","280-E61-ME"],title:"Leçons préparatoires",durationHours:42},
  {id:"aec-ppl-2",courseNumbers:["280-E03-ME","280-E60-ME"],title:"PPL 2",durationHours:63},
  {id:"aec-night",courseNumbers:["280-E11-ME"],title:"Vol de nuit",durationHours:15},
  {id:"aec-cpaer",courseNumbers:["280-E12-ME"],title:"Préparation CPAER",durationHours:99},
  {id:"aec-inrat",courseNumbers:["280-E05-ME"],title:"Vol aux instruments monomoteur — INRAT",durationHours:45},
  {id:"aec-multi",courseNumbers:["280-E06-ME"],title:"Vol aux instruments multimoteur",durationHours:45},
  {id:"aec-atpl-theory",courseNumbers:["280-E07-ME"],title:"Préparation à la licence de pilote de ligne — ATPL théorique",durationHours:90},
  {id:"aec-airline-profile",courseNumbers:["280-E08-ME"],title:"Profil du pilote de ligne",durationHours:75},
];
