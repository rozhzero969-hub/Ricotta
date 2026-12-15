const word = (x:unknown) => typeof x==="string" && x.trim().length>0 && x.length<=200;
const qty = (x:unknown) => typeof x==="number" && Number.isFinite(x) && x>=0 && x<=1e10;
export function validShift(kind:string,d:any){
  if (!d || typeof d!=="object") return false;
  switch(kind){
    case "barcode": return word(d.item) && word(d.unit) && qty(d.factor) && d.factor>0;
    case "count": return word(d.item) && word(d.zone) && word(d.unit) && qty(d.quantity);
    case "follow": return word(d.item) && word(d.supplier) && word(d.unit) && (d.source === "" || d.source == null || word(d.source)) && qty(d.original) && d.original>0 && qty(d.remaining) && d.remaining<=d.original;
    case "cutoff": return word(d.supplier) && /^([01]\d|2[0-3]):[0-5]\d$/.test(d.time) && Array.isArray(d.days) && d.days.length>0 && d.days.length<=7 && d.days.every((n:unknown)=>Number.isInteger(n) && Number(n)>=0 && Number(n)<=6) && Number.isInteger(d.lead) && d.lead>=0 && d.lead<=90;
    default:return false;
  }
}
export async function shiftRoute(db:any,account:string,method:string,b:any,canStock:boolean,canReceive:boolean){
  const allowed = [...(canStock?["count","barcode"]:[]),...(canReceive?["follow","cutoff"]:[])];
  const table=()=>db.from("app_rico_shift");
  if(!allowed.length) return {status:403,body:{error:"forbidden"}};
  if(method==="GET"){
    const rows=[];
    for(let offset=0;;){
      const r=await table().select("*").in("kind",allowed).order("kind").order("id").range(offset,offset+199);
      if(r.error) throw r.error;
      if(!r.data.length) break;
      rows.push(...r.data); offset+=r.data.length;
    }
    return {status:200,body:{rows}};
  }
  if(method!=="PUT" || !allowed.includes(b?.kind) || !word(b.id) || !validShift(b.kind,b.data) || !Number.isSafeInteger(b.revision) || b.revision<0) return {status:400,body:{error:"invalid_shift_record"}};
  const values={data:b.data,revision:b.revision+1,updated_by:account,updated_at:new Date().toISOString()};
  const q=b.revision===0?table().insert({...values,id:b.id,kind:b.kind}):table().update(values).eq("kind",b.kind).eq("id",b.id).eq("revision",b.revision);
  const r=await q.select("*").maybeSingle();
  if(r.error && r.error.code!=="23505") throw r.error;
  return r.data?{status:200,body:r.data}:{status:409,body:{error:"shift_conflict"}};
}
