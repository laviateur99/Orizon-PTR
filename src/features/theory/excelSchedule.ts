import {strFromU8,strToU8,unzipSync,zipSync} from "fflate";

export type TheoryExcelRow={
  rowNumber:number;
  courseNumber:string;
  title:string;
  date:string;
  startTime:string;
  endTime:string;
  room:string;
  instructor:string;
  cohort:string;
  notes:string;
};

const normalize=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const cellText=(cell:Element,shared:string[])=>{
  const type=cell.getAttribute("t"),value=cell.querySelector("v")?.textContent||"";
  if(type==="s")return shared[Number(value)]||"";
  if(type==="inlineStr")return Array.from(cell.querySelectorAll("t")).map(item=>item.textContent||"").join("");
  return value;
};
const columnIndex=(reference:string)=>{
  const letters=(reference.match(/[A-Z]+/i)?.[0]||"A").toUpperCase();
  return [...letters].reduce((value,letter)=>value*26+letter.charCodeAt(0)-64,0)-1;
};
const excelDate=(value:string)=>{
  if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value;
  if(/^\d+(\.\d+)?$/.test(value)){
    const date=new Date(Date.UTC(1899,11,30)+Number(value)*86_400_000);
    return Number.isNaN(date.getTime())?value:date.toISOString().slice(0,10);
  }
  const match=value.trim().match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
  return match?`${match[3]}-${match[2].padStart(2,"0")}-${match[1].padStart(2,"0")}`:value.trim();
};
const excelTime=(value:string)=>{
  const trimmed=value.trim();
  if(/^\d+(\.\d+)?$/.test(trimmed)){
    const total=Math.round((Number(trimmed)%1)*24*60);
    return `${String(Math.floor(total/60)%24).padStart(2,"0")}:${String(total%60).padStart(2,"0")}`;
  }
  const match=trimmed.match(/^(\d{1,2}):(\d{2})/);
  return match?`${match[1].padStart(2,"0")}:${match[2]}`:trimmed;
};
const valueFor=(row:string[],headers:Map<string,number>,names:string[])=>{
  for(const name of names){const index=headers.get(normalize(name));if(index!==undefined&&row[index]!==undefined)return String(row[index]).trim();}
  return"";
};

function rowsFromMatrix(matrix:string[][]):TheoryExcelRow[]{
  const headerRow=matrix.findIndex(row=>row.some(value=>["titre","titre du cours","cours"].includes(normalize(value))));
  if(headerRow<0)throw new Error("La ligne d’en-tête est introuvable. Utilisez le modèle Flight Director.");
  const headers=new Map(matrix[headerRow].map((value,index)=>[normalize(value),index]));
  const rows=matrix.slice(headerRow+1).map((row,index)=>({
    rowNumber:headerRow+index+2,
    courseNumber:valueFor(row,headers,["Numéro du cours","No cours","Cours"]),
    title:valueFor(row,headers,["Titre du cours","Titre"]),
    date:excelDate(valueFor(row,headers,["Date"])),
    startTime:excelTime(valueFor(row,headers,["Heure de début","Début"])),
    endTime:excelTime(valueFor(row,headers,["Heure de fin","Fin"])),
    room:valueFor(row,headers,["Local","Salle"]),
    instructor:valueFor(row,headers,["Instructeur","Instructeur assigné"]),
    cohort:valueFor(row,headers,["Cohorte"]),
    notes:valueFor(row,headers,["Notes","Commentaire"])
  })).filter(row=>Object.entries(row).some(([key,value])=>key!=="rowNumber"&&String(value).trim()));
  if(rows.length>200)throw new Error("Un import peut contenir au maximum 200 séances. Divisez le fichier en plusieurs importations.");
  return rows;
}

export async function readTheorySchedule(file:File):Promise<TheoryExcelRow[]>{
  if(file.size>5_000_000)throw new Error("Le fichier dépasse la limite de 5 Mo.");
  if(file.name.toLowerCase().endsWith(".csv")){
    const text=await file.text(),delimiter=(text.split("\n")[0].match(/;/g)||[]).length>(text.split("\n")[0].match(/,/g)||[]).length?";":",";
    const matrix=text.split(/\r?\n/).map(line=>{const values:string[]=[];let value="",quoted=false;for(let i=0;i<line.length;i++){const char=line[i];if(char==='"'&&line[i+1]==='"'){value+='"';i++;}else if(char==='"')quoted=!quoted;else if(char===delimiter&&!quoted){values.push(value);value="";}else value+=char;}values.push(value);return values;});
    return rowsFromMatrix(matrix);
  }
  const archive=unzipSync(new Uint8Array(await file.arrayBuffer())),decode=(path:string)=>archive[path]?strFromU8(archive[path]):"";
  const parser=new DOMParser(),workbook=parser.parseFromString(decode("xl/workbook.xml"),"application/xml"),firstSheet=workbook.querySelector("sheet"),relationId=firstSheet?.getAttribute("r:id")||"rId1",relationships=parser.parseFromString(decode("xl/_rels/workbook.xml.rels"),"application/xml"),target=Array.from(relationships.querySelectorAll("Relationship")).find(item=>item.getAttribute("Id")===relationId)?.getAttribute("Target")||"worksheets/sheet1.xml",sheetPath=target.startsWith("/")?target.slice(1):`xl/${target.replace(/^\.\//,"")}`,sharedXml=decode("xl/sharedStrings.xml"),shared=sharedXml?Array.from(parser.parseFromString(sharedXml,"application/xml").querySelectorAll("si")).map(item=>Array.from(item.querySelectorAll("t")).map(value=>value.textContent||"").join("")):[],sheet=parser.parseFromString(decode(sheetPath),"application/xml");
  if(!sheet.querySelector("sheetData"))throw new Error("La première feuille Excel ne contient aucune donnée lisible.");
  const matrix=Array.from(sheet.querySelectorAll("sheetData > row")).map(row=>{const values:string[]=[];row.querySelectorAll("c").forEach(cell=>{values[columnIndex(cell.getAttribute("r")||"A")]=cellText(cell,shared)});return values;});
  return rowsFromMatrix(matrix);
}

const xmlEscape=(value:string)=>value.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const columnName=(index:number)=>{let value="";for(let n=index+1;n;n=Math.floor((n-1)/26))value=String.fromCharCode((n-1)%26+65)+value;return value;};
export function theoryScheduleTemplate():Blob{
  const values=[
    ["Numéro du cours","Titre du cours","Date","Heure de début","Heure de fin","Local","Instructeur","Cohorte","Notes"],
    ["PPL-01","Connaissance de l’aéronef","2027-01-12","09:00","12:00","Local Mérici","Roger Samson","ATP-A 2027",""]
  ];
  const rows=values.map((row,rowIndex)=>`<row r="${rowIndex+1}">${row.map((value,columnIndexValue)=>`<c r="${columnName(columnIndexValue)}${rowIndex+1}" t="inlineStr"><is><t>${xmlEscape(value)}</t></is></c>`).join("")}</row>`).join("");
  const files:Record<string,Uint8Array>={
    "[Content_Types].xml":strToU8(`<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`),
    "_rels/.rels":strToU8(`<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    "xl/workbook.xml":strToU8(`<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Planification" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    "xl/_rels/workbook.xml.rels":strToU8(`<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`),
    "xl/worksheets/sheet1.xml":strToU8(`<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="18" customWidth="1"/><col min="2" max="2" width="36" customWidth="1"/><col min="3" max="9" width="20" customWidth="1"/></cols><sheetData>${rows}</sheetData></worksheet>`)
  };
  return new Blob([zipSync(files,{level:6})],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
}
