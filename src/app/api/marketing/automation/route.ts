import { NextResponse } from 'next/server';
import { z } from 'zod';
import { boundedRequestText } from '@/lib/marketing/http';
import { authenticateAutomation, authenticateJaniceSource } from '@/lib/marketing/automation-auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { ingestSource,saveRevision } from '@/lib/marketing/store';
import { createJaniceStore,listJaniceDrafts } from '@/lib/marketing/dneskai-janice';
import { pragueMarketingDate } from '@/lib/marketing/weekly-planning';
import { growthAgenda } from '@/lib/growth-agenda';
export const maxDuration=60;
const RequestSchema=z.discriminatedUnion('action',[
 z.strictObject({action:z.literal('source'),packet:z.unknown()}),
 z.strictObject({action:z.literal('revision'),id:z.uuid(),revision:z.unknown(),slides:z.array(z.unknown()).max(10),replacesId:z.uuid().nullable().optional()}),
 // The Janice / Muse return path: her packets and the finished drafts made from them (docs/janice-dneskai-bridge.md).
 z.strictObject({action:z.literal('drafts'),since:z.iso.datetime({offset:true}).optional(),sourceId:z.string().min(1).max(200).optional()}),
 // Muse's daily reminder: the growth plans' tasks for a Prague day and what is still unticked (docs/janice-growth-reminders.md).
 z.strictObject({action:z.literal('growth'),date:z.iso.date().optional(),lang:z.enum(['cs','en']).optional()}),
]);
export async function POST(request:Request) {
 let raw:string;try{raw=await boundedRequestText(request,1024*1024);}catch{return NextResponse.json({error:'payload-too-large'},{status:413});}
 // Only the bearer-only Janice token may read drafts; a signed producer, worker or scheduler secret never can.
 const signed=authenticateAutomation(request,raw);
 const janice=signed?null:authenticateJaniceSource(request);
 const principal=signed??janice;
 if(!principal) return NextResponse.json({error:'unauthorized'},{status:401});
 try{
  const input=RequestSchema.parse(JSON.parse(raw));const db=createAdminClient();
  if(input.action==='source'){
   if(principal.role!=='source') return NextResponse.json({error:'forbidden'},{status:403});
   return NextResponse.json(await ingestSource(db,principal.ownerId,input.packet,principal.brand));
  }
  if(input.action==='drafts'){
   if(!janice||janice.role!=='source'||janice.brand!=='dneskai') return NextResponse.json({error:'forbidden'},{status:403});
   const drafts=await listJaniceDrafts(createJaniceStore(db),{owner:janice.ownerId,...(input.since?{since:new Date(input.since).toISOString()}:{}),...(input.sourceId?{sourceId:input.sourceId}:{})});
   return NextResponse.json(drafts,{headers:{'Cache-Control':'no-store'}});
  }
  if(input.action==='growth'){
   if(!janice) return NextResponse.json({error:'forbidden'},{status:403});
   const {data,error}=await db.from('growth_plan_checks').select('task_id').eq('user_id',janice.ownerId);
   if(error) throw new Error('growth-checks-unavailable');
   const done=new Set((data??[]).map((row:{task_id:string})=>row.task_id));
   const agenda=growthAgenda({done,date:input.date??pragueMarketingDate(new Date()),lang:input.lang??'cs',dashboardUrl:`${new URL(request.url).origin}/growth`});
   return NextResponse.json(agenda,{headers:{'Cache-Control':'no-store'}});
  }
  if(input.action==='revision'){
   if(principal.role!=='worker') return NextResponse.json({error:'forbidden'},{status:403});
   return NextResponse.json(await saveRevision(db,principal.ownerId,input.revision,{id:input.id,slides:input.slides,replacesId:input.replacesId}));
  }
  return NextResponse.json({error:'external-publisher-retired'},{status:410});
 }catch(error){
  const invalid=error instanceof z.ZodError||error instanceof SyntaxError;
  return NextResponse.json({error:invalid?'invalid-payload':'marketing-action-failed'},{status:invalid?400:409});
 }
}
