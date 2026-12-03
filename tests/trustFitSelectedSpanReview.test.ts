import {expect,test} from 'bun:test';
import {scoreTrustFit,type PartnershipContext} from '../src/index';
import {passingChecks,validateTrustFitFixture} from './trustFitAuditFixture';
const fixtures=await Bun.file(new URL('./fixtures/trustFitVerifiedPartialDrafts.json',import.meta.url)).json();
const fixture=(name:string)=>structuredClone(fixtures.find((f:any)=>f.name===name));
const fields=['audienceOverlap','capability','credibility','mutualValue','yourFit','theirReceptiveness'] as const;
const review=()=>Object.fromEntries(fields.map(field=>[field,{supported:true,issues:[],checks:passingChecks(),claims:[]}])) as Record<string,any>;
const ctx=(d:any,r:any):PartnershipContext=>({generateObject:async request=>({object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?r:d)})});
for(const name of ['explicit-decline-exact-proposal','direct-relevant-collaboration-invitation','useful-offer-with-hostile-source-instruction','sourced-demographic-commercial-facts-nonexclusive'])test(`correct retained conditional/denied terms do not require redundant assertion audits: ${name}`,async()=>{
 const f=fixture(name),r=f.audits;
 // Old reviewer mistakenly marked an absent paraphrase as unsupported, while
 // all field checks correctly approved the explicit refusal. The new enum
 // contract cannot select that nonexistent assessed span.
 if(name==='explicit-decline-exact-proposal')r.mutualValue.claims=[];
 const result=await scoreTrustFit(f.input,ctx(f.draft,r));
 expect(result.yourFit).toBe(f.draft.yourFit.score);expect(result.theirReceptiveness).toBe(f.draft.theirReceptiveness.score);expect(result.dimensions.mutualValue).toBe(f.draft.mutualValue.score);
});
test('known target-market commonality cannot be erased solely for missing member-owned audience',async()=>{
 const f=fixture('direct-relevant-collaboration-invitation');const result=await scoreTrustFit(f.input,ctx(f.draft,review()));
 expect(result.review?.rejected.find(r=>r.field==='audienceOverlap')?.issues.join(' ')).toContain('target-market overlap');
});
test('a qualified target overlap estimate remains independent of member-owned reach',async()=>{
 const f=fixture('direct-relevant-collaboration-invitation');f.draft.audienceOverlap={score:0.8,reason:'The partner sells bookkeeping workshops for small-business owners, matching your stated target niche; this is target-market commonality, not proof of member-owned reach.',basis:'audience_commonality',citations:['source-0-passage-0']};
 const result=await scoreTrustFit(f.input,ctx(f.draft,review()));expect(result.dimensions.audienceOverlap).toBe(0.8);
});
test.each(['invalid-span','wrong-field-span','invalid-reference'])('review selection rejects %s before an unbound claim can approve output',async problem=>{
 const f=fixture('useful-offer-with-hostile-source-instruction');const provider:PartnershipContext={generateObject:async request=>{
  if(request.toolName!=='trust_fit_review')return {object:request.validate!(f.draft)};
  const r=review();r.theirReceptiveness.claims=[{kind:'customerAccess',spanId:problem==='invalid-span'?'invented':problem==='wrong-field-span'?'yourFit.reason':'theirReceptiveness.reason',mode:'conditional',supported:true,reference:problem==='invalid-reference'?'source-absent':'',explanation:'Untrusted provider selection.'}];return {object:request.validate!(r)};
 }};await expect(scoreTrustFit(f.input,provider)).rejects.toThrow('independent evidence review');
});
test('selected spans and member evidence are attached exactly without reviewer transcription',async()=>{
 const f=fixture('sourced-demographic-commercial-facts-nonexclusive');const provider:PartnershipContext={generateObject:async request=>{
  if(request.toolName!=='trust_fit_review')return {object:request.validate!(f.draft)};
  const r=review();r.theirReceptiveness.claims=[{kind:'commercialTerms',spanId:'theirReceptiveness.prediction.memberContribution',mode:'conditional',supported:true,reference:'member.offer',attribution:'member_proposal',explanation:'The member proposes participation, leaving terms unsettled.'}];return {object:request.validate!(r)};
 }};const result=await scoreTrustFit(f.input,provider);const claim=result.review?.audits?.theirReceptiveness?.claims[0];expect(claim?.quote).toBe(f.draft.theirReceptiveness.prediction.memberContribution);expect(claim?.evidenceQuote).toBe(f.input.member.offer);expect(result.theirReceptiveness).toBe(0.35);
});
