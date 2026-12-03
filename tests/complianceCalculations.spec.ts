import{describe,expect,it}from"vitest";
import{calculateIfrRecency,calculateOrizonMedicalExpiry}from"../src/features/employees/complianceCalculations";

describe("validité médicale — politique Orizon fondée sur le RAC 404.04",()=>{
  it("calcule 12 mois avant 40 ans depuis le premier jour du mois suivant",()=>expect(calculateOrizonMedicalExpiry("2026-01-15","1990-06-01")?.expiresAt).toBe("2027-02-01"));
  it("calcule 6 mois à partir de 40 ans",()=>expect(calculateOrizonMedicalExpiry("2026-01-15","1980-01-15")?.expiresAt).toBe("2026-08-01"));
  it("n’applique plus le report automatique de 90 jours",()=>expect(calculateOrizonMedicalExpiry("2026-01-15","1990-06-01","2026-02-15")).toMatchObject({expiresAt:"2027-02-01",renewalWindowApplied:false}));
  it("exige la date de naissance et la date d’examen",()=>{expect(calculateOrizonMedicalExpiry("","1990-06-01")).toBeNull();expect(calculateOrizonMedicalExpiry("2026-01-15","")).toBeNull()});
});

describe("récence IFR — RAC 401.05",()=>{
  const event="2026-01-15",requiredFrom="2026-08-01";
  it("commence l’exigence des six approches au 7e mois",()=>expect(calculateIfrRecency(event,{instrumentApproaches:0},"2026-07-31")).toMatchObject({sixSixRequiredFrom:requiredFrom,status:"recent"}));
  it("exige les approches dès la date du 7e mois",()=>expect(calculateIfrRecency(event,{instrumentApproaches:0,instrumentExperienceAsOf:"2026-08-01"},"2026-08-01")?.status).toBe("six-six-missing"));
  it("accepte six approches sans seuil de six heures",()=>expect(calculateIfrRecency(event,{instrumentHours:0,instrumentApproaches:6,instrumentExperienceAsOf:"2026-08-01"},"2026-08-01")?.status).toBe("six-six-required"));
  it("refuse cinq approches",()=>expect(calculateIfrRecency(event,{instrumentApproaches:5,instrumentExperienceAsOf:"2026-08-01"},"2026-08-01")?.status).toBe("six-six-missing"));
  it("place un ancien dossier sans preuve datée à vérifier",()=>expect(calculateIfrRecency(event,{instrumentApproaches:6},"2026-08-01")?.status).toBe("needs-verification"));
  it("place une preuve vieille de plus de six mois à vérifier",()=>expect(calculateIfrRecency(event,{instrumentApproaches:6,instrumentExperienceAsOf:"2026-01-31"},"2026-08-01")?.status).toBe("needs-verification"));
  it("exige un nouvel événement après 24 mois",()=>expect(calculateIfrRecency(event,{instrumentApproaches:6,instrumentExperienceAsOf:"2028-01-16"},"2028-01-16")?.status).toBe("not-current"));
});
