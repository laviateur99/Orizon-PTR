export type ExamQuestionStatus="Brouillon"|"Publié"|"Archivé";
export type ExamAnswer={id:string;text:string};
export type ExamQuestion={id:string;source:"speedexam"|"flight-director";sourceId:string;sectionId:string;sectionName:string;type:string;prompt:string;answers:ExamAnswer[];correctAnswerIds:string[];explanation:string;marks:number;negativeMarksPercent:number;difficulty:number;tags:string[];status:ExamQuestionStatus;createdBy?:string;createdAt?:string;updatedBy?:string;updatedAt?:string;};
export type ExamSection={id:string;name:string;questionCount:number;createdAt?:string;updatedAt?:string};
export type ParsedSpeedExamQuestion=Omit<ExamQuestion,"id"|"sectionId"|"sectionName"|"status"|"createdBy"|"createdAt"|"updatedBy"|"updatedAt">;
