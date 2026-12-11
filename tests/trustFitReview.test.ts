import {validateTrustFitFixture} from './trustFitAuditFixture';
import {passingChecks} from './trustFitAuditFixture';
import {expect,test} from 'bun:test';
import {scoreTrustFit,TrustFitReviewError,type PartnershipContext} from '../src/index';
const fields=['audienceOverlap','capability','credibility','mutualValue','yourFit','theirReceptiveness'] as const;
const evidence={text:'Crewless offers automation services. Andrea Palacio is its founder.'};
const citation='source-0-passage-0';
const draft=()=>Object.fromEntries(fields.map(field=>[field,{score:field==='credibility'?0.7:field==='yourFit'?0.4:null,reason:`Supported explanation for ${field}.`,basis:field==='credibility'?'identity_evidence':field==='yourFit'?'offer_alignment':'insufficient_evidence',citations:field==='credibility'||field==='yourFit'?[citation]:[]}]));
const review=(rejected:string[]=[])=>Object.fromEntries(fields.map(field=>[field,{supported:!rejected.includes(field),issues:rejected.includes(field)?['Unsupported claim for this field.']:[],checks:passingChecks(),claims:[]}]));
test('corrects only rejected fields and retains complete independently approved explanations',async()=>{
 const calls:string[]=[];let reviews=0;const full='Complete supported explanation. '.repeat(40);
 const ctx:PartnershipContext={generateObject:async request=>{calls.push(request.toolName);const d=draft();d.yourFit={...d.yourFit!,score:0.4,reason:full};const value=request.toolName==='trust_fit_review'?review(++reviews===1?['yourFit']:[]):d;return{object:validateTrustFitFixture(request,value)}}};
 const result=await scoreTrustFit({member:{requirements:{targetRevenue:'500K–50M'}},partner:{evidence}},ctx);
 expect(calls).toEqual(['trust_fit_score','trust_fit_review','trust_fit_score','trust_fit_review']);expect(result.reasons.you).toBe(full);expect(result.theirReceptiveness).toBeNull();expect(result.review?.status).toBe('approved');
});
test('one rejected score cannot discard independent approved scores or masquerade as missing evidence',async()=>{
 let generations=0;const ctx:PartnershipContext={generateObject:async request=>{const d=draft();if(request.toolName==='trust_fit_score'&&++generations===2)d.credibility={...d.credibility!,score:0,reason:'Changed by the correction'};return{object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?review(['yourFit']):d)}}};
 const result=await scoreTrustFit({member:{},partner:{evidence}},ctx);
 expect(result.dimensions.credibility).toBe(0.7);expect(result.yourFit).toBeNull();expect(result.reasons.you).toContain('review failure');expect(result.reasons.you).not.toContain('Unsupported claim');expect(result.review).toMatchObject({status:'partial',rejected:[{field:'yourFit',issues:['Unsupported claim for this field.']}]});
});
test('all rejected fields fail closed instead of returning unapproved numerical drafts',async()=>{
 let calls=0;const ctx:PartnershipContext={generateObject:async request=>{calls++;return{object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?review([...fields]):draft())}}};
 await expect(scoreTrustFit({member:{},partner:{evidence}},ctx)).rejects.toBeInstanceOf(TrustFitReviewError);expect(calls).toBe(6);
});
test('first review provider failure stops without exposing the draft',async()=>{
 let calls=0;const ctx:PartnershipContext={generateObject:async request=>{calls++;if(request.toolName==='trust_fit_review')throw Error('Review unavailable');return{object:validateTrustFitFixture(request,draft())}}};
 await expect(scoreTrustFit({member:{},partner:{evidence}},ctx)).rejects.toBeInstanceOf(TrustFitReviewError);expect(calls).toBe(2);
});
test('correction transport failure preserves already reviewed fields and identifies unfinished review',async()=>{
 let calls=0;const ctx:PartnershipContext={generateObject:async request=>{if(++calls===3)throw Error('Connection closed');return{object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?review(['yourFit']):draft())}}};
 const result=await scoreTrustFit({member:{},partner:{evidence}},ctx);expect(calls).toBe(3);expect(result.dimensions.credibility).toBe(0.7);expect(result.review?.rejected[0]?.issues[0]).toContain('did not complete');
});
test('both stages use identical field definitions and do not force scores for justified abstention',async()=>{
 const prompts:string[]=[];const ctx:PartnershipContext={generateObject:async request=>{prompts.push(request.systemPrompt);return{object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?review():draft())}}};
 await scoreTrustFit({member:{},partner:{evidence}},ctx);for(const prompt of prompts){expect(prompt).toContain('Conservative abstention with an accurate explanation is valid');expect(prompt).toContain('A website footer/address does not prove legal registration');expect(prompt).toContain('Never infer revenue, company size, maturity or lifestyle-business status from gender');}
});

test('a mistaken reviewer cannot approve absent, fabricated or wrong-kind supporting evidence',async()=>{
 const ctx:PartnershipContext={generateObject:async request=>{const d=draft();d.credibility.citations=['invented-source'];d.yourFit.citations=[];d.theirReceptiveness={score:0.2,reason:'Reachable founder, no commercial evidence.',basis:'identity_evidence',citations:[citation]};return{object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?review():d)}}};
 const result=await scoreTrustFit({member:{},partner:{evidence}},ctx);expect(result.dimensions.credibility).toBeNull();expect(result.yourFit).toBeNull();expect(result.theirReceptiveness).toBeNull();expect(result.review?.rejected.map(item=>item.field)).toEqual(['credibility','yourFit','theirReceptiveness']);expect(result.review?.rejected.flatMap(item=>item.issues).join(' ')).toContain('does not identify a supplied');
});
test('member requirements cannot supply supporting citations for partner scores',async()=>{
 const ctx:PartnershipContext={generateObject:async request=>({object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?review():draft())})};
 const result=await scoreTrustFit({member:{requirements:evidence},partner:{}},ctx);expect(result.dimensions.credibility).toBeNull();expect(result.yourFit).toBeNull();expect(result.review?.status).toBe('partial');
});

test('source passage selection attaches original text verbatim without generated quote transcription',async()=>{
 const ctx:PartnershipContext={generateObject:async request=>({object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?review():draft())})};
 const result=await scoreTrustFit({member:{},partner:{evidence}},ctx);expect(result.review?.assessments?.credibility?.citations).toEqual([{sourceId:'source-0-passage-0',quote:evidence.text}]);
});

test('resume reviews the retained draft without regenerating it, and changed input cannot reuse it',async()=>{
 let state:unknown;let generates=0;let deny=true;
 const persistence={get state(){return state},save:async(next:unknown)=>{state=structuredClone(next)}};
 const ctx:PartnershipContext={generateObject:async request=>{if(request.toolName==='trust_fit_score'){generates++;return{object:validateTrustFitFixture(request,draft())}}if(deny)throw Error('Review credit reservation denied');return{object:validateTrustFitFixture(request,review())}}};
 const input={member:{},partner:{evidence}};
 await expect(scoreTrustFit(input,ctx,persistence)).rejects.toBeInstanceOf(TrustFitReviewError);
 expect(state).toMatchObject({phase:'review',pass:0});deny=false;
 const result=await scoreTrustFit(input,ctx,persistence);expect(generates).toBe(1);expect(result.review?.status).toBe('approved');
 await scoreTrustFit(input,ctx,persistence);expect(generates).toBe(1);
 await scoreTrustFit({...input,member:{offer:'Changed offer'}},ctx,persistence);expect(generates).toBe(2);
});
test('checkpoint write failure stops before another provider call',async()=>{
 let calls=0;const ctx:PartnershipContext={generateObject:async request=>{calls++;return{object:validateTrustFitFixture(request,draft())}}};
 await expect(scoreTrustFit({member:{},partner:{evidence}},ctx,{save:async()=>{throw Error('DB down')}})).rejects.toThrow('checkpoint could not be saved');expect(calls).toBe(1);
});

test('inferred commercial benefit survives review without expressed interest and retains uncertainty', async()=>{
 const prompts:string[]=[];
 const prediction={confidence:'low',partnerBenefit:'Potential qualified consulting inquiries from educational content.',memberContribution:'Member proposes founder education and revenue sharing.',assumptions:['Relevant business owners would attend; conversion and acceptance are unverified.']};
 const ctx:PartnershipContext={generateObject:async request=>{prompts.push(request.systemPrompt);const d=draft();Object.assign(d.theirReceptiveness,{score:0.35,basis:'commercial_incentive',reason:'Their consulting offer could benefit from relevant inquiries through your education proposal; this is inferred, not expressed interest.',citations:[citation],prediction});return{object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?review():d)}}};
 const auditedCtx:PartnershipContext={...ctx,generateObject:async request=>{if(request.toolName!=='trust_fit_review')return ctx.generateObject(request);prompts.push(request.systemPrompt);const r=review();Object.assign(r.theirReceptiveness!,{claims:[{kind:'commercialTerms',quote:prediction.memberContribution,mode:'conditional',supported:true,reference:'member.offer',evidenceQuote:'Founder education and revenue sharing',attribution:'member_proposal',explanation:'The member proposes revenue sharing; no partner acceptance is claimed.'}]});return{object:validateTrustFitFixture(request,r)}}};
 const result=await scoreTrustFit({member:{offer:'Founder education and revenue sharing'},partner:{evidence}},auditedCtx);
 expect(result.theirReceptiveness).toBe(0.35);expect(result.review?.assessments?.theirReceptiveness?.prediction).toEqual(prediction);
 for(const prompt of prompts)expect(prompt).toContain('The source need not explicitly state that incentive');
 expect(prompts[1]).toContain('Challenge unjustified abstention');
});

test.each(['missing-prediction','false-high-confidence'])('review approval cannot bypass %s uncertainty checks',async problem=>{
 const ctx:PartnershipContext={generateObject:async request=>{const d=draft();Object.assign(d.theirReceptiveness,{score:0.7,basis:'commercial_incentive',citations:[citation],...(problem==='false-high-confidence'?{prediction:{confidence:'high',partnerBenefit:'Potential consulting revenue.',memberContribution:'Educational content.',assumptions:['Unconfirmed terms.']}}:{})});return{object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?review():d)}}};
 const result=await scoreTrustFit({member:{},partner:{evidence}},ctx);
 expect(result.theirReceptiveness).toBeNull();expect(result.review?.rejected.some(r=>r.field==='theirReceptiveness')).toBe(true);expect(result.dimensions.credibility).toBe(0.7);
});

test('unjustified abstention can be corrected without changing already approved fit',async()=>{
 let pass=0;const ctx:PartnershipContext={generateObject:async request=>{if(request.toolName==='trust_fit_review')return{object:validateTrustFitFixture(request,review(pass===1?['theirReceptiveness']:[]))};pass++;const d=draft();if(pass===2){d.yourFit.score=0.9;Object.assign(d.theirReceptiveness,{score:0.3,basis:'commercial_incentive',citations:[citation],reason:'Possible consulting leads, conditional on audience relevance.',prediction:{confidence:'low',partnerBenefit:'Consulting leads.',memberContribution:'Founder education.',assumptions:['Audience suitability not established.']}})}return{object:validateTrustFitFixture(request,d)}}};
 const result=await scoreTrustFit({member:{offer:'Founder education'},partner:{evidence}},ctx);expect(result.theirReceptiveness).toBe(0.3);expect(result.yourFit).toBe(0.4);
});

test('direct interest and supported zero are valid and completed checkpoints retain prediction metadata',async()=>{
 let state:unknown;let calls=0;
 const ctx:PartnershipContext={generateObject:async request=>{calls++;const d=draft();Object.assign(d.theirReceptiveness,{score:0,basis:'expressed_interest',reason:'They explicitly declined this proposed collaboration.',citations:[citation],prediction:{confidence:'high',partnerBenefit:'No accepted benefit for this proposal.',memberContribution:'Proposed educational collaboration.',assumptions:['Their stated decision remains current.']}});return{object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?review():d)}}};
 const input={member:{offer:'Education'},partner:{evidence:{text:'We decline this educational collaboration.'}}};const persistence={get state(){return state},save:async(next:unknown)=>{state=next}};
 const first=await scoreTrustFit(input,ctx,persistence);const again=await scoreTrustFit(input,ctx,persistence);expect(first.theirReceptiveness).toBe(0);expect(again).toEqual(first);expect(calls).toBe(2);
});

test('prior generated refusals are not fed back as partner evidence or scoring constraints',async()=>{
 const ctx:PartnershipContext={generateObject:async request=>{expect(request.messages[0].content).not.toContain('POISONED_PRIOR_REASON');expect(request.systemPrompt).toContain('An unverified requirement is not a failed requirement');expect(request.systemPrompt).toContain('Null audienceOverlap or mutualValue must not automatically veto receptiveness');return{object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?review():draft())}}};
 await scoreTrustFit({member:{offer:'Founder education'},partner:{evidence,reasoning:{matchRationale:'POISONED_PRIOR_REASON'}}},ctx);
});

test('default review uses a stronger model and explicit host model overrides are preserved',async()=>{
 const models:string[]=[];const ctx:PartnershipContext={generateObject:async request=>{models.push(request.model);return{object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?review():draft())}}};
 const input={member:{},partner:{evidence}};await scoreTrustFit(input,ctx);expect(models).toEqual(['claude-sonnet-5-5','claude-opus-5-5']);models.length=0;await scoreTrustFit(input,{...ctx,model:'host-model'});expect(models).toEqual(['host-model','host-model']);
});

test('second targeted correction preserves approved dimensions and checkpoints all attempts',async()=>{
 let generations=0;const checkpoints:unknown[]=[];
 const ctx:PartnershipContext={generateObject:async request=>{if(request.toolName==='trust_fit_score')generations++;const d=draft();if(generations>1)d.credibility.score=0.1;return{object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?review(generations<3?['yourFit']:[]):d)}}};
 const result=await scoreTrustFit({member:{},partner:{evidence}},ctx,{save:async state=>{checkpoints.push(structuredClone(state))}});expect(generations).toBe(3);expect(result.review?.status).toBe('approved');expect(result.dimensions.credibility).toBe(0.7);expect(checkpoints.at(-1)).toMatchObject({pass:3,phase:'complete'});
});

test('a reviewer cannot approve demographic business-size proxies absent explicit member targeting',async()=>{
 const ctx:PartnershipContext={generateObject:async request=>{const d=draft();d.yourFit.reason='Their women-focused business is a lower-revenue audience than these founders.';return{object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?review():d)}}};const result=await scoreTrustFit({member:{niche:'Founders'},partner:{evidence}},ctx);expect(result.yourFit).toBeNull();expect(result.review?.rejected.some(r=>r.issues.some(i=>i.includes('demographic')))).toBe(true);
});
test('retained untrusted draft is reviewed before any generation and invalid drafts cannot reach providers',async()=>{
 const calls:string[]=[];const ctx:PartnershipContext={generateObject:async request=>{calls.push(request.toolName);return{object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?review():draft())}}};
 const result=await scoreTrustFit({member:{},partner:{evidence}},ctx,{draft:draft(),save:async()=>{}});expect(result.yourFit).toBe(0.4);expect(calls).toEqual(['trust_fit_review']);
 await expect(scoreTrustFit({member:{},partner:{evidence}},ctx,{draft:{yourFit:1},save:async()=>{}})).rejects.toThrow();expect(calls).toEqual(['trust_fit_review']);
});
test('untrusted retained draft never carries previous approvals past current runtime evidence checks',async()=>{
 const d=draft();d.yourFit.citations=['fabricated'];const ctx:PartnershipContext={generateObject:async request=>({object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?review():d)})};const result=await scoreTrustFit({member:{},partner:{evidence}},ctx,{draft:d,save:async()=>{}});expect(result.yourFit).toBeNull();expect(result.review?.status).toBe('partial');
});

test('explicit member audience targeting is not blocked by the demographic guard',async()=>{
 const ctx:PartnershipContext={generateObject:async request=>{const d=draft();d.yourFit.reason='Their stated educational offer for women business owners aligns with your explicitly requested audience.';return{object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?review():d)}}};const result=await scoreTrustFit({member:{niche:'Women business owners'},partner:{evidence:{text:'We offer business education for women business owners.'}}},ctx);expect(result.yourFit).toBe(0.4);expect(result.review?.status).toBe('approved');
});
