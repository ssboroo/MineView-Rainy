export function periods(values: string[]) {
  const unique=[...new Set(values)];
  if(!unique.length)return [];
  const patterns=[/^\d+$/, /^\d{4} Q[1-4]$/, /^\d{4}-(0[1-9]|1[0-2])$/, /^\d{4}-\d{2}-\d{2}$/];
  const kind=patterns.findIndex(re=>unique.every(v=>re.test(v)));
  if(kind<0 || (kind===0 && unique.some(v=>!Number.isSafeInteger(+v)||String(+v)!==v)) ||
    (kind===3 && unique.some(v=>!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)))
    throw Error("Stage: 1, 2 … | YYYY Q1 | YYYY-MM | YYYY-MM-DD");
  return kind===0?unique.sort((a,b)=>Number(a)-Number(b)):unique.sort();
}
export type WindowMode="period"|"cumulative"|"remaining";
