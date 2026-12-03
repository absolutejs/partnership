import {validateTrustFitFixture} from './trustFitAuditFixture';
import {expect,test} from 'bun:test';
import {scoreTrustFit,type TrustFitCheckpoint,type PartnershipContext,type TrustFitReviewError} from '../src/index';
const passingChecks=()=>Object.fromEntries(['partnerFacts','memberFacts','inference','conditions'].map(key=>[key,{supported:true,explanation:'No unsupported assertion.'}]));
const fields=['audienceOverlap','capability','credibility','mutualValue','yourFit','theirReceptiveness'] as const;
const nil={score:null,reason:'Relevant evidence is insufficient.',basis:'insufficient_evidence' as const,citations:[]};
const draft:TrustFitReviewError['draft']={audienceOverlap:nil,capability:nil,credibility:{score:0.7,reason:'The named founder is linked to this exact company.',basis:'identity_evidence',citations:['source-0-passage-0']},mutualValue:nil,theirReceptiveness:nil,yourFit:{score:0.4,reason:'The stated automation offer aligns with education.',basis:'offer_alignment',citations:['source-0-passage-0']}};
const input={member:{offer:'Founder education'},partner:{evidence:{text:'The founder runs this automation consulting business.'}}};
for(const kind of ['provider','checkpoint'] as const) for(let failAt=1;failAt<=6;failAt++){
 test(`${kind} failure at boundary ${failAt} resumes through corrections and preserves approvals`,async()=>{
  let state:TrustFitCheckpoint|undefined;let calls=0;let writes=0;let reviews=0;
  const ctx:PartnershipContext={generateObject:async request=>{
    calls++;if(kind==='provider'&&calls===failAt)throw Error('Injected provider interruption');
    const requested=JSON.parse(JSON.stringify(request.schema)).required;
    let raw:unknown=draft;
    if(request.toolName==='trust_fit_review'){
      reviews++;
      raw=Object.fromEntries(fields.map(field=>[field,{claims:[],checks:passingChecks(),supported:field!=='yourFit'||reviews>=3,issues:field==='yourFit'&&reviews<3?['Correct this field before approval.']:[]}]))
    }
    if(!request.validate)throw Error('Expected validator');
    return {object:validateTrustFitFixture(request,raw)};
  }};
  const save=async(next:TrustFitCheckpoint)=>{writes++;if(kind==='checkpoint'&&writes===failAt)throw Error('Injected storage interruption');state=structuredClone(next)};
  let result:Awaited<ReturnType<typeof scoreTrustFit>>|undefined;
  for(let attempt=0;attempt<4;attempt++){
    try{result=await scoreTrustFit(input,ctx,{state,save});}catch(error){expect(error).not.toBeInstanceOf(TypeError)}
    if(result?.review?.status==='approved')break;
  }
  expect(result?.review?.status).toBe('approved');expect(result?.yourFit).toBe(0.4);expect(result?.dimensions.credibility).toBe(0.7);expect(state?.phase).toBe('complete');
  const before=calls;const resumed=await scoreTrustFit(input,ctx,{state,save});expect(resumed).toEqual(result!);expect(calls).toBe(before);
 });
}
test('dynamic correction and interrupted review schemas include only pending field',async()=>{
 let state:TrustFitCheckpoint|undefined, generated=0, reviewed=0;
 const schemas:string[][]=[];
 const ctx:PartnershipContext={generateObject:async request=>{
  const requested:string[]=JSON.parse(JSON.stringify(request.schema)).required;
  schemas.push(requested);
  let raw:unknown;
  if(request.toolName==='trust_fit_score'){
   generated++;
   if(generated===1){expect(requested).toHaveLength(6);raw=draft}
   else{expect(requested).toEqual(['yourFit']);raw={yourFit:draft.yourFit}}
  }else{
   reviewed++;
   if(reviewed===2){expect(requested).toEqual(['yourFit']);throw Error('Review interrupted after correction draft was persisted')}
   if(reviewed===3)expect(requested).toEqual(['yourFit']);
   raw=Object.fromEntries(requested.map(field=>[field,{supported:field!=='yourFit'||reviewed>=3,issues:field==='yourFit'&&reviewed<3?['Correct this field.']:[],checks:passingChecks(),claims:[]}]))
  }
  if(!request.validate)throw Error('Missing validator');return {object:validateTrustFitFixture(request,raw)};
 }};
 const save=async(next:TrustFitCheckpoint)=>{state=structuredClone(next)};
 const partial=await scoreTrustFit(input,ctx,{save});expect(partial.review?.status).toBe('partial');expect(state?.phase).toBe('review');expect(Object.keys(state?.approved??{})).toHaveLength(5);
 const complete=await scoreTrustFit(input,ctx,{state,save});expect(complete.review?.status).toBe('approved');expect(complete.yourFit).toBe(0.4);expect(complete.dimensions.credibility).toBe(0.7);expect(generated).toBe(2);expect(reviewed).toBe(3);expect(schemas).toHaveLength(5);
});
