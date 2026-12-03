import {validateTrustFitFixture} from './trustFitAuditFixture';
import {expect,test} from 'bun:test';
import {scoreTrustFit,type TrustFitCheckpoint,type PartnershipContext,type TrustFitReviewError} from '../src/index';
const fields=['audienceOverlap','capability','credibility','mutualValue','yourFit','theirReceptiveness'] as const;
const checks=['partnerFacts','memberFacts','inference','conditions'] as const;
const nil={score:null,reason:'Relevant evidence is insufficient.',basis:'insufficient_evidence' as const,citations:[]};
const quote='Only if you can bring your own audience would exposure be a benefit.';
const draft:TrustFitReviewError['draft']={audienceOverlap:nil,capability:nil,credibility:nil,mutualValue:nil,theirReceptiveness:nil,yourFit:{score:0.4,reason:'The stated automation offer aligns with education.',basis:'offer_alignment',citations:['source-0-passage-0'],prediction:{confidence:'low',partnerBenefit:'Potential education.',memberContribution:quote,assumptions:['Audience ownership is unestablished.']}}};
const input={member:{offer:'Founder education'},partner:{evidence:{text:'This business sells automation consulting.'}}};
test('approved legacy metadata is retained so its own saved audit remains valid on resume',async()=>{
 let state:TrustFitCheckpoint|undefined;const calls:string[]=[];
 const ctx:PartnershipContext={generateObject:async request=>{
  calls.push(request.toolName);let response:unknown=draft;
  if(request.toolName==='trust_fit_review'){
   const payload=JSON.parse(request.messages[0]!.content);
   response=Object.fromEntries(payload.fieldsToReview.map((field:string)=>[field,{supported:true,issues:[],checks:Object.fromEntries(checks.map(key=>[key,{supported:true,explanation:'Supported or no such assertion.'}])),claims:payload.draft[field]?.prediction?[{kind:'memberAudience',quote,mode:'conditional',supported:true,reference:'',explanation:'Explicitly conditional.'}]:[]}]))
  }
  if(!request.validate)throw Error('Missing validate');return {object:validateTrustFitFixture(request,response)};
 }};
 const result=await scoreTrustFit(input,ctx,{draft,save:async next=>{state=structuredClone(next)}});
 expect(result.review?.status).toBe('approved');expect(result.review?.assessments?.yourFit?.prediction).toEqual(draft.yourFit.prediction);expect(calls).toEqual(['trust_fit_review']);
 calls.length=0;const resumed=await scoreTrustFit(input,ctx,{state,save:async next=>{state=structuredClone(next)}});
 expect(resumed.review?.status).toBe('approved');expect(calls).toEqual([]);
});
