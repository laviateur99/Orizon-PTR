import {describe,expect,it} from "vitest";
import {freezingPrecipitationCodes,operationalWeatherHazards} from "../src/features/dashboard/weatherAssessment";

describe("freezingPrecipitationCodes",()=>{
  it.each(["FZRA","-FZRA","+FZRA","VCFZRA"])("bloque le code %s",code=>{
    expect(freezingPrecipitationCodes(`CYQB 071500Z 06008KT 2SM ${code} OVC008`)).toContain("FZRA");
  });

  it.each(["FZDZ","-FZDZ","+FZDZ"])("bloque le code %s",code=>{
    expect(freezingPrecipitationCodes(`CYQB 071500Z 06008KT 2SM ${code} OVC008`)).toContain("FZDZ");
  });

  it("ne bloque pas une précipitation verglaçante seulement récente",()=>{
    expect(freezingPrecipitationCodes("CYQB 071500Z 06008KT 6SM BR OVC020 REFZRA")).toEqual([]);
  });

  it("ne bloque pas la pluie ordinaire",()=>{
    expect(freezingPrecipitationCodes("CYQB 071500Z 06008KT 6SM -RA OVC020")).toEqual([]);
  });
});

describe("operationalWeatherHazards",()=>{
  it.each(["TS","TSRA","-TSRA","+TSRAGR","VCTS"])("bloque un orage codé %s",code=>{
    expect(operationalWeatherHazards(`CYQB 071500Z 06008KT 2SM ${code} BKN008CB`)).toContainEqual({code:"TS",label:"orage"});
  });

  it("bloque une ligne de grain",()=>{
    expect(operationalWeatherHazards("CYQB 071500Z 24025G45KT 1SM SQ BKN008")).toContainEqual({code:"SQ",label:"ligne de grain"});
  });

  it("ne bloque pas un orage seulement récent",()=>{
    expect(operationalWeatherHazards("CYQB 071500Z 06008KT 6SM BR OVC020 RETSRA")).toEqual([]);
  });

  it("détecte séparément un risque prévu au TAF",()=>{
    const metar="CYQB 071048Z 06012KT 5SM -RA BR OVC027";
    const taf="TAF AMD CYQB 071027Z 0710/0806 07012G22KT 3SM FZRA BR OVC012";
    expect(operationalWeatherHazards(metar)).toEqual([]);
    expect(operationalWeatherHazards(taf)).toContainEqual({code:"FZRA",label:"pluie verglaçante"});
  });
});
