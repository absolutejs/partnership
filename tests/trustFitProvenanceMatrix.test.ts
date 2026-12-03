import {validateTrustFitFixture} from './trustFitAuditFixture';
import {expect,test} from 'bun:test';
import {scoreTrustFit,type TrustFitCheckpoint,type PartnershipContext,type TrustFitReviewError} from '../src/index';
const fields=['audienceOverlap','capability','credibility','mutualValue','yourFit','theirReceptiveness'] as const;
const checks=['partnerFacts','memberFacts','inference','conditions'] as const;
const nil={score:null,reason:'Relevant evidence is insufficient.',basis:'insufficient_evidence' as const,citations:[]};
const draft:TrustFitReviewError['draft']={audienceOverlap:nil,capability:nil,credibility:{score:0.7,reason:'The named founder is linked to this exact company.',basis:'identity_evidence',citations:['source-0-passage-0']},mutualValue:nil,theirReceptiveness:nil,yourFit:{score:0.4,reason:'The stated automation offer aligns with education.',basis:'offer_alignment',citations:['source-0-passage-0']}};
const input={member:{offer:'Founder education'},partner:{evidence:{text:'The founder runs this automation consulting business.'}}};
const passingChecks=()=>Object.fromEntries(checks.map(key=>[key,{supported:true,explanation:'The stated premise is supported, or this field makes no such assertion.'}]));
for(const field of fields)for(const check of checks)for(const cached of [false,true]){
 test(`${field}/${check} failed ${cached?'restored':'fresh'} audit cannot be bypassed by top-level supported=true`,async()=>{
  let state:TrustFitCheckpoint|undefined;let calls=0;let fail=false;
  const ctx:PartnershipContext={generateObject:async request=>{
   calls++;
   const audits=Object.fromEntries(fields.map(key=>[key,{supported:true,issues:[],checks:passingChecks(),claims:[]}]));
   if(fail)audits[field]!.checks[check]={supported:false,explanation:'This premise is unsupported.'};
   if(!request.validate)throw Error('Expected validator');
   return {object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?audits:draft)};
  }};
  if(cached){await scoreTrustFit(input,ctx,{save:async next=>{state=structuredClone(next)}});state!.audits![field]!.checks[check]={supported:false,explanation:'This retained premise is unsupported.'};}
  fail=true;const beforeCalls=calls;
  const result=await scoreTrustFit(input,ctx,{state,save:async next=>{state=structuredClone(next)}});
  expect(result.review?.status).toBe('partial');expect(result.review?.assessments?.[field]).toBeUndefined();expect(result.review?.rejected.some(r=>r.field===field&&r.issues.some(i=>i.includes(check)))).toBe(true);expect(result.review?.audits?.[field]?.checks[check].supported).toBe(false);expect(Object.keys(result.review?.assessments??{})).toHaveLength(5);expect(calls-beforeCalls).toBe(6);
 });
}
