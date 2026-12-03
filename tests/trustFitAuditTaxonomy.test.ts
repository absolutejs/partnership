import {expect,test} from 'bun:test';
import {scoreTrustFit,type PartnershipContext,type TrustFitCheckpoint} from '../src/index';
import {passingChecks,validateTrustFitFixture} from './trustFitAuditFixture';
const fixture=await Bun.file(new URL('./fixtures/trustFitPartnerExpertiseTaxonomy.json',import.meta.url)).json();
const prior=await Bun.file(new URL('./fixtures/trustFitMatrixProvenance.json',import.meta.url)).json();
const input=prior.find((f:any)=>f.name==='explicit-no-owned-audience').input;
const fields=['audienceOverlap','capability','credibility','mutualValue','yourFit','theirReceptiveness'] as const;
const draft=()=>Object.fromEntries(fields.map(f=>[f,f==='capability'?structuredClone(fixture.assessment):{score:null,reason:'This dimension remains unassessed.',basis:'insufficient_evidence',citations:[]}])) as Record<string,any>;
const review=()=>Object.fromEntries(fields.map(f=>[f,{supported:true,issues:[],checks:passingChecks(),claims:[]}])) as Record<string,any>;
test('correct live partner capability is retained with partner-scoped taxonomy and original exact source',async()=>{
 const calls:string[]=[];let state:TrustFitCheckpoint|undefined;
 const ctx:PartnershipContext={generateObject:async request=>{calls.push(request.toolName);if(request.toolName!=='trust_fit_review')return{object:request.validate!(draft())};const r=review();r.capability=structuredClone(fixture.audit);r.capability.claims[0].kind='partnerExpertise';return{object:validateTrustFitFixture(request,r)}}};
 const result=await scoreTrustFit(input,ctx,{save:async next=>{state=structuredClone(next)}});expect(result.dimensions.capability).toBe(0.55);expect(result.review?.audits?.capability?.claims[0]?.kind).toBe('partnerExpertise');expect(result.review?.audits?.capability?.claims[0]?.evidenceQuote).toContain('we supply the instructor and event platform');
 await scoreTrustFit(input,ctx,{state,save:async()=>{}});expect(calls).toEqual(['trust_fit_score','trust_fit_review']);
});
test.each(['capability','credibility'] as const)('new %s reason schema cannot classify partner evidence as member expertise',async field=>{
 const ctx:PartnershipContext={generateObject:async request=>{if(request.toolName!=='trust_fit_review')return{object:request.validate!(draft())};const r=review();r[field].claims=[{kind:'memberExpertise',spanId:`${field}.reason`,mode:'conditional',supported:true,reference:'source-0-passage-0',explanation:'Wrong party label despite a partner reference.'}];return{object:request.validate!(r)}}};
 await expect(scoreTrustFit(input,ctx)).rejects.toThrow('independent evidence review');
});
test('genuine invented member expertise cannot pass partner capability through empty broad approvals',async()=>{
 const d=draft();d.capability.reason='You are a credible specialist in bookkeeping.';
 const ctx:PartnershipContext={generateObject:async request=>({object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?review():d)})};const result=await scoreTrustFit(input,ctx);expect(result.dimensions.capability).toBeNull();expect(result.review?.rejected.find(r=>r.field==='capability')?.issues.join(' ')).toContain('memberExpertise');
});
test('pairing-field taxonomy error receives bounded audit-only repair without regenerating a valid draft',async()=>{
 const d=draft();d.yourFit={...fixture.assessment,basis:'offer_alignment'};let reviews=0;const calls:string[]=[];const checkpoints:TrustFitCheckpoint[]=[];
 const ctx:PartnershipContext={generateObject:async request=>{calls.push(request.toolName);if(request.toolName!=='trust_fit_review')return{object:request.validate!(d)};const r=review();r.yourFit.claims=[{kind:++reviews===1?'memberExpertise':'partnerExpertise',spanId:'yourFit.reason',mode:'asserted',supported:true,reference:'source-0-passage-0',explanation:'The span concerns the partner-supplied instructor and platform.'}];return{object:request.validate!(r)}}};
 const result=await scoreTrustFit(input,ctx,{save:async next=>{checkpoints.push(structuredClone(next))}});expect(result.yourFit).toBe(0.55);expect(calls).toEqual(['trust_fit_score','trust_fit_review','trust_fit_review']);expect(checkpoints[1]).toMatchObject({phase:'review',pass:1});
});
test('conditional-mode member taxonomy cannot mislabel partner evidence indefinitely',async()=>{
 const d=draft();d.yourFit={...fixture.assessment,basis:'offer_alignment'};const calls:string[]=[];
 const ctx:PartnershipContext={generateObject:async request=>{calls.push(request.toolName);if(request.toolName!=='trust_fit_review')return{object:request.validate!(d)};const r=review();r.yourFit.claims=[{kind:'memberExpertise',spanId:'yourFit.reason',mode:'conditional',supported:true,reference:'source-0-passage-0',explanation:'Still wrongly labeled.'}];return{object:request.validate!(r)}}};
 const result=await scoreTrustFit(input,ctx);expect(result.yourFit).toBeNull();expect(calls).toEqual(['trust_fit_score','trust_fit_review','trust_fit_review','trust_fit_review']);
});
test('target-market audit taxonomy is repaired without regenerating the paid assessment',async()=>{
 const d=draft();d.audienceOverlap={score:0.7,reason:'The partner serves the small-business roles in your stated target niche; owned reach is unassessed.',basis:'audience_commonality',citations:['source-0-passage-0']};let reviews=0;const calls:string[]=[];
 const ctx:PartnershipContext={generateObject:async request=>{calls.push(request.toolName);if(request.toolName!=='trust_fit_review')return{object:request.validate!(d)};const r=review();r.audienceOverlap.claims=[{kind:++reviews===1?'memberAudience':'memberTarget',spanId:'audienceOverlap.reason',mode:'asserted',supported:true,reference:'member.niche',explanation:'This is desired targeting, not owned reach.'}];return{object:request.validate!(r)}}};
 const result=await scoreTrustFit(input,ctx);expect(result.dimensions.audienceOverlap).toBe(0.7);expect(calls).toEqual(['trust_fit_score','trust_fit_review','trust_fit_review']);expect(result.review?.audits?.audienceOverlap?.claims[0]?.kind).toBe('memberTarget');
});
test('memberTarget label cannot launder a genuine owned audience assertion',async()=>{
 const d=draft();d.audienceOverlap={score:0.7,reason:'Your own audience supplies the partner with customers.',basis:'audience_commonality',citations:['source-0-passage-0']};
 const ctx:PartnershipContext={generateObject:async request=>{if(request.toolName!=='trust_fit_review')return{object:request.validate!(d)};const r=review();r.audienceOverlap.claims=[{kind:'memberTarget',spanId:'audienceOverlap.reason',mode:'asserted',supported:true,reference:'member.niche',explanation:'Mistaken approval.'}];return{object:request.validate!(r)}}};
 const result=await scoreTrustFit(input,ctx);expect(result.dimensions.audienceOverlap).toBeNull();expect(result.review?.rejected.find(r=>r.field==='audienceOverlap')?.issues.join(' ')).toContain('memberAudience');
});
test('partial admission failure preserves original provider diagnostics and approved fields',async()=>{
 const d=draft();let reviews=0;const cause=Object.assign(new Error('Reservation exceeds remaining budget'),{name:'CreditReservationError',requestId:'request-test'});
 const ctx:PartnershipContext={generateObject:async request=>{if(request.toolName!=='trust_fit_review')return{object:request.validate!(d)};if(++reviews>1)throw cause;const r=review();r.yourFit.supported=false;r.yourFit.issues=['Correct unsupported claim.'];return{object:request.validate!(r)}}};
 const result=await scoreTrustFit(input,ctx);expect(result.review?.status).toBe('partial');expect(result.dimensions.capability).toBe(0.55);expect(result.review?.interruption).toMatchObject({stage:'review',name:'CreditReservationError',message:cause.message});expect(result.review?.interruption?.cause).toBe(cause);
});
test('generation and review both receive population scope and complete target criteria rules',async()=>{
 const seen:string[]=[];const ctx:PartnershipContext={generateObject:async request=>{seen.push(request.systemPrompt!);return{object:request.validate!(request.toolName==='trust_fit_review'?review():draft())}}};
 await scoreTrustFit(input,ctx);expect(seen).toHaveLength(2);for(const prompt of seen){expect(prompt).toContain('not a representative sample or customer distribution');expect(prompt).toContain('a founder ARR qualifier does not automatically restrict operators');expect(prompt).toContain('Such unknowns cannot be used as established mismatch');}
});
