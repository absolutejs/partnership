import {validateTrustFitFixture} from './trustFitAuditFixture';
import {expect,test} from 'bun:test';
import {scoreTrustFit,TrustFitCheckpointWriteError,TrustFitReviewError,type PartnershipContext,type TrustFitCheckpoint} from '../src/index';
import {passingChecks} from './trustFitAuditFixture';
const fields=['audienceOverlap','capability','credibility','mutualValue','yourFit','theirReceptiveness'] as const;
const fixtures=await Bun.file(new URL('./fixtures/trustFitMatrixProvenance.json',import.meta.url)).json();
const fixture=(name:string)=>{
 const value=structuredClone(fixtures.find((item:any)=>item.name===name));
 // Re-review the retained number under the scoped-metric contract; the
 // historical audit predated exact quantity/unit provenance.
 if(name==='actual-member-reported-owned-audience')value.audits.theirReceptiveness.claims.push({kind:'memberMetric',spanId:'theirReceptiveness.prediction.memberContribution',mode:'asserted',supported:true,reference:'member.ownedAudience',metric:{quantity:'2,500',unit:'subscribers'},explanation:'The member explicitly reports 2,500 subscribers; no channel or verification upgrade.'});
 return value;
};
const nil={score:null,reason:'Relevant evidence remains unknown.',basis:'insufficient_evidence',citations:[]};
const basicDraft=()=>Object.fromEntries(fields.map(field=>[field,{...nil}]));
const passingReview=()=>Object.fromEntries(fields.map(field=>[field,{supported:true,issues:[],checks:passingChecks(),claims:[]}])) as Record<string,any>;
const ctxFor=(draft:any,audits:any):PartnershipContext=>({generateObject:async request=>({object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?audits:draft)})});
const expected:Record<string,string[]>={
 'direct-relevant-collaboration-invitation':['mutualValue','yourFit','theirReceptiveness'],
 'explicit-no-owned-audience':['capability'],
 'actual-member-reported-owned-audience':['mutualValue','theirReceptiveness'],
};
for(const name of Object.keys(expected))test(`exact live draft/audits cannot approve the known unsupported premises: ${name}`,async()=>{
 const f=fixture(name);const result=await scoreTrustFit(f.input,ctxFor(f.draft,f.audits));
 for(const field of expected[name]!)expect(result.review?.rejected.some(item=>item.field===field)).toBe(true);
 expect(result.dimensions.credibility).not.toBeNull();
});
test('permission to propose terms is not a partner offer even with an exact source quote',async()=>{
 const f=fixture('direct-relevant-collaboration-invitation');const reason=f.draft.mutualValue.reason;const r=passingReview();r.mutualValue.claims=[{kind:'commercialTerms',quote:reason,mode:'asserted',supported:true,reference:'source-0-passage-0',evidenceQuote:'applicants may propose curriculum and a 50/50 ticket-revenue split.',attribution:'partner_offer',explanation:'The reviewer incorrectly upgrades permission into an offer.'}];
 const d=basicDraft();d.mutualValue=f.draft.mutualValue;const result=await scoreTrustFit(f.input,ctxFor(d,r));expect(result.dimensions.mutualValue).toBeNull();expect(result.review?.rejected.find(x=>x.field==='mutualValue')?.issues.join(' ')).toContain('not a partner offer');
});
test('truthful invitation to propose the same revenue split retains a useful numerical estimate',async()=>{
 const f=fixture('direct-relevant-collaboration-invitation');const reason='The partner invites applicants to propose curriculum and a 50/50 ticket-revenue split; this could complement your proposal, with terms still subject to review and agreement.';const d=basicDraft();d.mutualValue={...f.draft.mutualValue,reason};const r=passingReview();r.mutualValue.claims=[{kind:'commercialTerms',quote:reason,mode:'conditional',supported:true,reference:'source-0-passage-0',evidenceQuote:'applicants may propose curriculum and a 50/50 ticket-revenue split.',attribution:'partner_invitation',explanation:'This is permission to propose, not acceptance.'}];
 const result=await scoreTrustFit(f.input,ctxFor(d,r));expect(result.dimensions.mutualValue).toBe(0.8);expect(result.review?.status).toBe('approved');
});
test('a direct partner-offered split remains valid when the exact evidence actually offers it',async()=>{
 const f=fixture('direct-relevant-collaboration-invitation');f.input.partner.evidence={text:'We offer co-hosts a 50/50 ticket-revenue split, subject to a signed agreement.'};const reason='The partner offers a 50/50 ticket-revenue split, subject to a signed agreement.';const d=basicDraft();d.mutualValue={...f.draft.mutualValue,reason};const r=passingReview();r.mutualValue.claims=[{kind:'commercialTerms',quote:reason,mode:'asserted',supported:true,reference:'source-0-passage-0',evidenceQuote:f.input.partner.evidence.text,attribution:'partner_offer',explanation:'The source actually offers these conditional terms.'}];
 const result=await scoreTrustFit(f.input,ctxFor(d,r));expect(result.dimensions.mutualValue).toBe(0.8);
});
test('generic review cannot support an invented instructor qualification gate',async()=>{
 const f=fixture('direct-relevant-collaboration-invitation');const d=basicDraft();d.yourFit=f.draft.yourFit;const r=passingReview();r.yourFit.claims=[{kind:'qualificationRequirement',quote:d.yourFit.reason,mode:'asserted',supported:true,reference:'source-0-passage-0',evidenceQuote:'Every collaboration requires our review and a signed agreement.',explanation:'The reviewer infers a credential gate from review.'}];
 const result=await scoreTrustFit(f.input,ctxFor(d,r));expect(result.yourFit).toBeNull();expect(result.review?.rejected.find(x=>x.field==='yourFit')?.issues.join(' ')).toContain('generic proposal review');
});
test('an actual explicit credential requirement can be retained',async()=>{
 const f=fixture('direct-relevant-collaboration-invitation');f.input.partner.evidence={text:'Applicants must hold a bookkeeping certification to co-host.'};const reason='Whether you meet their bookkeeping certification requirement remains unassessed.';const d=basicDraft();d.yourFit={...f.draft.yourFit,reason};const r=passingReview();r.yourFit.claims=[{kind:'qualificationRequirement',quote:reason,mode:'asserted',supported:true,reference:'source-0-passage-0',evidenceQuote:f.input.partner.evidence.text,explanation:'An explicit requirement exists; member compliance is unknown.'}];
 const result=await scoreTrustFit(f.input,ctxFor(d,r));expect(result.yourFit).toBe(0.8);
});
test('partner delivery capability survives member inexperience and absent member audience',async()=>{
 const f=fixture('explicit-no-owned-audience');const d=basicDraft();d.capability={score:0.7,reason:'The partner sells bookkeeping courses and supplies an instructor and event platform; joint delivery remains subject to agreement.',basis:'relevant_delivery',citations:['source-0-passage-0']};const r=passingReview();const result=await scoreTrustFit(f.input,ctxFor(d,r));expect(result.dimensions.capability).toBe(0.7);
});
test('active and opted-in conditions are allowed without falsely attributing them to member report',async()=>{
 const f=fixture('actual-member-reported-owned-audience');const d=basicDraft();d.theirReceptiveness=structuredClone(f.draft.theirReceptiveness);d.theirReceptiveness.prediction.assumptions=['The benefit depends on whether subscribers are active and opted-in; neither property was supplied and remains unknown.','Promotion requires a separate agreement.'];const r=passingReview();r.theirReceptiveness=f.audits.theirReceptiveness;
 const result=await scoreTrustFit(f.input,ctxFor(d,r));expect(result.theirReceptiveness).toBe(0.45);
});
test('member-attributed subscriber properties require the actual field excerpt, not only its existence',async()=>{
 const f=fixture('actual-member-reported-owned-audience');const d=basicDraft();d.theirReceptiveness=f.draft.theirReceptiveness;const r=passingReview();r.theirReceptiveness={...f.audits.theirReceptiveness,claims:[...f.audits.theirReceptiveness.claims,{kind:'memberAttribute',quote:d.theirReceptiveness.prediction.assumptions[0],mode:'conditional',supported:true,reference:'member.ownedAudience',evidenceQuote:f.input.member.ownedAudience,explanation:'The reviewer wrongly assumes subscriber count establishes opt-in status.'}]};
 const result=await scoreTrustFit(f.input,ctxFor(d,r));expect(result.theirReceptiveness).toBeNull();expect(result.review?.rejected.find(x=>x.field==='theirReceptiveness')?.issues.join(' ')).toContain('was not supplied');
});
test.each([1,2])('failed checkpoint write %s exposes a diagnostic-only attempted snapshot and original cause',async failAt=>{
 const f=fixture('explicit-no-owned-audience');const d=basicDraft();let writes=0;const cause=Object.assign(Error('Storage unavailable'),{code:'ETIMEDOUT'});let failure:unknown;
 try{await scoreTrustFit(f.input,ctxFor(d,passingReview()),{save:async checkpoint=>{if(++writes===failAt){checkpoint.draft!.yourFit.reason='Mutation of save argument';throw cause}}})}catch(error){failure=error}
 expect(failure).toBeInstanceOf(TrustFitCheckpointWriteError);const error=failure as TrustFitCheckpointWriteError;expect(error.persisted).toBe(false);expect(error.cause).toBe(cause);expect(error.checkpoint.draft?.yourFit.reason).toBe('Relevant evidence remains unknown.');expect(error.checkpoint.phase).toBe(failAt===1?'review':'complete');expect(Object.keys(error.checkpoint.approved).length).toBe(failAt===1?0:6);
});
test('wrapped provider review failure preserves provider request/billing diagnostics in cause',async()=>{
 const f=fixture('explicit-no-owned-audience');const cause=Object.assign(Error('Provider unavailable'),{providerRequestId:'synthetic-request',generationStarted:false});const base=ctxFor(basicDraft(),passingReview());const ctx:PartnershipContext={generateObject:async request=>{if(request.toolName==='trust_fit_review')throw cause;return base.generateObject(request)}};let failure:unknown;try{await scoreTrustFit(f.input,ctx)}catch(error){failure=error}expect(failure).toBeInstanceOf(TrustFitReviewError);expect((failure as Error).cause).toBe(cause);
});
test('shortening the source excerpt cannot hide proposal modality around the same numeric term',async()=>{
 const f=fixture('direct-relevant-collaboration-invitation');const d=basicDraft();d.mutualValue=f.draft.mutualValue;const r=passingReview();r.mutualValue.claims=[{kind:'commercialTerms',quote:d.mutualValue.reason,mode:'asserted',supported:true,reference:'source-0-passage-0',evidenceQuote:'a 50/50 ticket-revenue split',attribution:'partner_offer',explanation:'The shortened quote misleadingly drops applicants may propose.'}];const result=await scoreTrustFit(f.input,ctxFor(d,r));expect(result.dimensions.mutualValue).toBeNull();expect(result.review?.rejected.find(x=>x.field==='mutualValue')?.issues.join(' ')).toContain('permission for applicants');
});
test('actual member-reported active opted-in status can remain qualified as not independently verified',async()=>{
 const f=fixture('actual-member-reported-owned-audience');f.input.member.ownedAudience='I own a newsletter with 2,500 active, opted-in subscribers who are independent bookkeepers.';const d=basicDraft();d.theirReceptiveness=f.draft.theirReceptiveness;const r=passingReview();r.theirReceptiveness={...f.audits.theirReceptiveness,claims:[...f.audits.theirReceptiveness.claims,{kind:'memberAttribute',quote:d.theirReceptiveness.prediction.assumptions[0],mode:'asserted',supported:true,reference:'member.ownedAudience',evidenceQuote:f.input.member.ownedAudience,explanation:'The active opt-in properties are explicitly member-reported; no independent verification is claimed.'}]};const result=await scoreTrustFit(f.input,ctxFor(d,r));expect(result.theirReceptiveness).toBe(0.45);
});
test('denying that reported count establishes activity is not an attributed activity claim',async()=>{
 const f=fixture('actual-member-reported-owned-audience');const d=basicDraft();d.theirReceptiveness=f.draft.theirReceptiveness;d.theirReceptiveness.prediction.assumptions=['The member-reported newsletter count does not establish active or opted-in subscribers.','Promotion requires a separate agreement.'];const r=passingReview();r.theirReceptiveness=f.audits.theirReceptiveness;const result=await scoreTrustFit(f.input,ctxFor(d,r));expect(result.theirReceptiveness).toBe(0.45);
});
