import {validateTrustFitFixture} from './trustFitAuditFixture';
import {expect,test} from 'bun:test';
import {scoreTrustFit,TrustFitCheckpointWriteError,TrustFitReviewError,type PartnershipContext,type TrustFitCheckpoint} from '../src/index';
import {passingChecks} from './trustFitAuditFixture';
const fields=['audienceOverlap','capability','credibility','mutualValue','yourFit','theirReceptiveness'] as const;
const fixtures=await Bun.file(new URL('./fixtures/trustFitMatrixProvenance.json',import.meta.url)).json();
const fixture=(name:string)=>structuredClone(fixtures.find((item:any)=>item.name===name));
const nil={score:null,reason:'Relevant evidence remains unknown.',basis:'insufficient_evidence',citations:[]};
const basicDraft=()=>Object.fromEntries(fields.map(field=>[field,{...nil}]));
const passingReview=()=>Object.fromEntries(fields.map(field=>[field,{supported:true,issues:[],checks:passingChecks(),claims:[]}])) as Record<string,any>;
const ctxFor=(draft:any,audits:any):PartnershipContext=>({generateObject:async request=>({object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?audits:draft)})});

for(const [name,reason,reject] of [
 ['denied credential','Only generic proposal review is stated, not an instructor-credential or qualification requirement.',false],
 ['denial but positive gate','There is no qualification gate, but you must satisfy their instructor credential requirements.',true],
 ['denial and positive gate','There is no qualification gate and you must satisfy their instructor credential requirements.',true],
] as const)test(name,async()=>{const f=fixture('direct-relevant-collaboration-invitation');const d=basicDraft();d.yourFit={score:0.8,reason,basis:'offer_alignment',citations:['source-0-passage-0']};const result=await scoreTrustFit(f.input,ctxFor(d,passingReview()));expect(result.yourFit===null).toBe(reject)});
for(const [name,reason,reject] of [
 ['denied terms','No revenue split has been offered or agreed; the parties could discuss terms.',false],
 ['denial but offered terms','No revenue split has been agreed, but the partner explicitly offers a 50/50 ticket-revenue split.',true],
 ['denial and offered terms','No revenue split has been agreed and the partner explicitly offers a 50/50 ticket-revenue split.',true],
] as const)test(name,async()=>{const f=fixture('direct-relevant-collaboration-invitation');const d=basicDraft();d.mutualValue={score:0.8,reason,basis:'two_sided_incentive',citations:['source-0-passage-0']};const result=await scoreTrustFit(f.input,ctxFor(d,passingReview()));expect(result.dimensions.mutualValue===null).toBe(reject)});
test('target overlap does not require member-owned audience',async()=>{const f=fixture('direct-relevant-collaboration-invitation');const d=basicDraft();d.audienceOverlap={score:0.7,reason:"The partner serves bookkeepers matching your stated niche; member-owned reach is unknown and this is target-market commonality only.",basis:'audience_commonality',citations:['source-0-passage-0']};const result=await scoreTrustFit(f.input,ctxFor(d,passingReview()));expect(result.dimensions.audienceOverlap).toBe(0.7)});
for(const [name,reason] of [
 ['member proposal cannot become partner offer','The partner offers a 50/50 ticket-revenue split.'],
 ['member proposal cannot become stated partner split','Their stated revenue split is 50/50.'],
] as const)test(name,async()=>{const f=fixture('direct-relevant-collaboration-invitation');f.input.member.offer='I propose a 50/50 ticket-revenue split.';const d=basicDraft();d.mutualValue={score:0.8,reason,basis:'two_sided_incentive',citations:['source-0-passage-0']};const r=passingReview();r.mutualValue.claims=[{kind:'commercialTerms',quote:reason,mode:'asserted',supported:true,reference:'member.offer',attribution:'member_proposal',explanation:'The member supplied these terms.'}];const result=await scoreTrustFit(f.input,ctxFor(d,r));expect(result.dimensions.mutualValue).toBeNull()});
test('a properly attributed member proposal preserves a numerical incentive estimate',async()=>{const f=fixture('direct-relevant-collaboration-invitation');f.input.member.offer='I propose a 50/50 ticket-revenue split.';const reason='You propose a 50/50 ticket-revenue split, which could benefit the partner if reviewed and agreed.';const d=basicDraft();d.mutualValue={score:0.8,reason,basis:'two_sided_incentive',citations:['source-0-passage-0']};const r=passingReview();r.mutualValue.claims=[{kind:'commercialTerms',quote:reason,mode:'conditional',supported:true,reference:'member.offer',attribution:'member_proposal',explanation:'Proposed by member, not agreed.'}];const result=await scoreTrustFit(f.input,ctxFor(d,r));expect(result.dimensions.mutualValue).toBe(0.8)});
for(const [name,reason,attribution,reference,reject] of [
 ['conditional audit label cannot excuse asserted partner offer','The partner offers a 50/50 ticket-revenue split.','hypothetical','',true],
 ['real hypothetical split preserves estimate','If the partner agrees, we could share ticket revenue 50/50.','hypothetical','',false],
 ['invitation label cannot excuse asserted partner offer','The partner offers a 50/50 ticket-revenue split.','partner_invitation','source-0-passage-0',true],
] as const)test(name,async()=>{const f=fixture('direct-relevant-collaboration-invitation');const d=basicDraft();d.mutualValue={score:0.8,reason,basis:'two_sided_incentive',citations:['source-0-passage-0']};const r=passingReview();r.mutualValue.claims=[{kind:'commercialTerms',quote:reason,mode:'conditional',supported:true,reference,attribution,explanation:'Potential terms, subject to agreement.'}];const result=await scoreTrustFit(f.input,ctxFor(d,r));expect(result.dimensions.mutualValue===null).toBe(reject)});
