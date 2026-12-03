import {validateTrustFitFixture} from './trustFitAuditFixture';
import {passingChecks} from './trustFitAuditFixture';
import {expect,test} from 'bun:test';
import {scoreTrustFit,TrustFitCheckpointError,type TrustFitCheckpoint,type TrustFitInput,type PartnershipContext} from '../src/index';
const fields=['audienceOverlap','capability','credibility','mutualValue','yourFit','theirReceptiveness'] as const;
const source='source-0-passage-0';
const draft=()=>Object.fromEntries(fields.map(f=>[f,{score:f==='yourFit'?0.4:f==='credibility'?0.7:null,reason:'Their automation consulting offer aligns with your proposed educational content.',basis:f==='yourFit'?'offer_alignment':f==='credibility'?'identity_evidence':'insufficient_evidence',citations:f==='yourFit'||f==='credibility'?[source]:[]}]));
const review=()=>Object.fromEntries(fields.map(f=>[f,{supported:true,issues:[],checks:passingChecks(),claims:[]}])) ;
const context=(d:unknown,calls:string[]=[],failAt?:number):PartnershipContext=>({generateObject:async r=>{calls.push(r.toolName);if(calls.length===failAt)throw Error('Provider unavailable');return {object:validateTrustFitFixture(r,r.toolName==='trust_fit_review'?review():d)}}});
const input=(member:TrustFitInput['member']={},text='They offer automation consulting.')=>({member,partner:{evidence:{text}}});
const completed=async(testInput:TrustFitInput=input())=>{let saved:TrustFitCheckpoint|undefined;await scoreTrustFit(testInput,context(draft()),{save:async next=>{saved=structuredClone(next)}});return saved!};

test.each(['Founder education; gender is irrelevant to our target.','Education for women business owners.','Education for men.'])('demographic commercial proxies stay invalid despite member wording: %s',async offer=>{
 const d=draft();d.yourFit!.reason='Their women-focused business is a lower-revenue audience than these founders.';
 const result=await scoreTrustFit(input({offer}),context(d));
 expect(result.yourFit).toBeNull();expect(result.dimensions.credibility).toBe(0.7);expect(result.review?.status).toBe('partial');
});
test.each([
 ['Sports-event automation','Their race timing systems match your sports-event automation needs.'],
 ['Business education','Their educational offer serves women business owners and matches your educational subject matter.'],
 ['Education for women business owners','Their stated audience of women business owners aligns with your requested target.'],
 ['Business education','Their gender does not imply a lower-revenue business. Their educational offer aligns with your subject matter.'],
])('valid demographic descriptions and sports terminology survive: %s',async(offer,reason)=>{
 const d=draft();d.yourFit!.reason=reason;
 const result=await scoreTrustFit(input({offer},reason),context(d));expect(result.yourFit).toBe(0.4);expect(result.review?.status).toBe('approved');
});
test('demographic inference is not permitted in credibility or prediction assumptions',async()=>{
 const d=draft();d.credibility!.reason='Their female leadership implies a less mature company.';
 Object.assign(d.theirReceptiveness!,{score:0.3,basis:'commercial_incentive',citations:[source],prediction:{confidence:'low',partnerBenefit:'Consulting leads.',memberContribution:'Educational content.',assumptions:['Their women-focused business is a lower-revenue audience.']}});
 const result=await scoreTrustFit(input(),context(d));expect(result.dimensions.credibility).toBeNull();expect(result.theirReceptiveness).toBeNull();expect(result.yourFit).toBe(0.4);
});
test.each(['citation','basis','prediction'])('damaged approved %s is corrected without replacing other approvals',async problem=>{
 const state=await completed();
 if(problem==='citation')state.approved.yourFit!.citations=['invented'];
 else if(problem==='basis')state.approved.yourFit!.basis='identity_evidence';
 else Object.assign(state.approved.theirReceptiveness!,{score:0.9,basis:'commercial_incentive',citations:[source]});
 const replacement=draft();replacement.credibility!.score=0.1;const calls:string[]=[];let saved:TrustFitCheckpoint|undefined;
 const result=await scoreTrustFit(input(),context(replacement,calls),{state,save:async next=>{saved=structuredClone(next)}});
 expect(result.dimensions.credibility).toBe(0.7);expect(result.yourFit).toBe(0.4);expect(result.theirReceptiveness).toBeNull();expect(result.review?.status).toBe('approved');expect(calls).toEqual(['trust_fit_score','trust_fit_review']);expect(saved?.phase).toBe('complete');
});
const malformed: [string,(state:TrustFitCheckpoint)=>void][]=[
 ['complete without draft',s=>{delete s.draft}],
 ['complete before review',s=>{s.pass=0}],
 ['missing completed outcome',s=>{delete s.approved.yourFit}],
 ['approved and rejected overlap',s=>{s.rejected=[{field:'yourFit',issues:['Conflict']}]}],
 ['duplicate rejections',s=>{delete s.approved.yourFit;s.pass=3;s.rejected=[{field:'yourFit',issues:['Bad']},{field:'yourFit',issues:['Bad']}]}],
 ['empty rejection issues',s=>{delete s.approved.yourFit;s.pass=3;s.rejected=[{field:'yourFit',issues:[]}]}],
 ['unfinished exhausted pass',s=>{s.phase='review';s.pass=3;delete s.approved.yourFit;s.rejected=[{field:'yourFit',issues:['Bad']}]}],
 ['all approved unfinished',s=>{s.phase='review'}],
 ['partial complete before final pass',s=>{delete s.approved.yourFit;s.rejected=[{field:'yourFit',issues:['Bad']}]}],
];
test.each(malformed)('malformed checkpoint fails actionably before spending: %s',async(_name,change)=>{
 const state=await completed();change(state);const before=structuredClone(state),calls:string[]=[];let saves=0;
 await expect(scoreTrustFit(input(),context(draft(),calls),{state,save:async()=>{saves++}})).rejects.toBeInstanceOf(TrustFitCheckpointError);
 expect(calls).toEqual([]);expect(saves).toBe(0);expect(state).toEqual(before);
});
test('schema malformed checkpoint has actionable error and causes no provider calls',async()=>{
 const calls:string[]=[];await expect(scoreTrustFit(input(),context(draft(),calls),{state:{phase:'wat'},save:async()=>{}})).rejects.toThrow('inputHash');expect(calls).toEqual([]);
});
test.each(['member','evidence','priorScores','model'])('changed %s invalidates completed approvals',async change=>{
 const state=await completed();const calls:string[]=[];const changed:TrustFitInput=input();const ctx=context(draft(),calls);
 if(change==='member')changed.member.offer='A new offer';
 else if(change==='evidence')changed.partner.evidence={text:'A new source'};
 else if(change==='priorScores')changed.priorScores={yourFit:0.9};
 else ctx.model='alternate-model';
 await scoreTrustFit(changed,ctx,{state,save:async()=>{}});expect(calls).toEqual(['trust_fit_score','trust_fit_review']);
});
test('repair review transport failure preserves valid approvals and can resume its saved draft',async()=>{
 const state=await completed();state.approved.yourFit!.citations=['bad'];let saved=state;const calls:string[]=[];
 const result=await scoreTrustFit(input(),context(draft(),calls,2),{state,save:async next=>{saved=structuredClone(next)}});
 expect(result.yourFit).toBeNull();expect(result.dimensions.credibility).toBe(0.7);expect(result.review?.status).toBe('partial');expect(saved.phase).toBe('review');
 const retry:string[]=[];const repaired=await scoreTrustFit(input(),context(draft(),retry),{state:saved,save:async()=>{}});expect(repaired.yourFit).toBe(0.4);expect(retry).toEqual(['trust_fit_review']);
});
test('valid completed partial review remains partial without fresh generation or invented scores',async()=>{
 const state=await completed();delete state.approved.yourFit;state.pass=3;state.rejected=[{field:'yourFit',issues:['Evidence does not support this field.']}];const calls:string[]=[];
 const result=await scoreTrustFit(input(),context(draft(),calls),{state,save:async()=>{}});expect(result.yourFit).toBeNull();expect(result.dimensions.credibility).toBe(0.7);expect(result.review?.status).toBe('partial');expect(calls).toEqual([]);
});

test('repeated invalid citations during restored-state correction exhaust review without crashing or losing valid fields',async()=>{
 const state=await completed();state.approved.yourFit!.citations=['bad'];const d=draft();d.yourFit!.citations=['still-bad'];const calls:string[]=[];let saved=state;
 const result=await scoreTrustFit(input(),context(d,calls),{state,save:async next=>{saved=structuredClone(next)}});
 expect(result.yourFit).toBeNull();expect(result.dimensions.credibility).toBe(0.7);expect(result.review?.rejected.find(r=>r.field==='yourFit')?.issues.join(' ')).toContain('does not identify');expect(calls.length).toBe(6);expect(saved).toMatchObject({phase:'complete',pass:3});
 const resumedCalls:string[]=[];const again=await scoreTrustFit(input(),context(d,resumedCalls),{state:saved,save:async()=>{}});expect(again).toEqual(result);expect(resumedCalls).toEqual([]);
});
test('restored-state correction generation failure preserves approvals without pretending review completed',async()=>{
 const state=await completed();state.approved.yourFit!.basis='identity_evidence';const calls:string[]=[];let writes=0;
 const result=await scoreTrustFit(input(),context(draft(),calls,1),{state,save:async()=>{writes++}});
 expect(result.yourFit).toBeNull();expect(result.dimensions.credibility).toBe(0.7);expect(result.review?.status).toBe('partial');expect(result.review?.rejected[0]?.issues.join(' ')).toContain('did not complete');expect(writes).toBe(0);
});
test('a negated demographic premise cannot excuse a separate commercial proxy claim',async()=>{
 const d=draft();d.yourFit!.reason='Gender does not imply revenue, but their women-focused business is a lower-revenue audience.';
 const result=await scoreTrustFit(input(),context(d));expect(result.yourFit).toBeNull();expect(result.review?.status).toBe('partial');
});

test('source-grounded demographic description and commercial fact are retained without implying causation',async()=>{
 const d=draft();d.yourFit!.reason='They are a women-owned small business with stated revenue $500,000; this aligns with your target.';
 const result=await scoreTrustFit(input({offer:'Business education'},'We are a women-owned small business with annual revenue $500,000.'),context(d));
 expect(result.yourFit).toBe(0.4);expect(result.review?.status).toBe('approved');
});
test('a separately sourced commercial fact cannot justify demographic causation',async()=>{
 const d=draft();d.yourFit!.reason='Their women-owned business is small because women founders run smaller businesses.';
 const result=await scoreTrustFit(input({offer:'Business education'},'We are a women-owned small business with annual revenue $500,000.'),context(d));
 expect(result.yourFit).toBeNull();expect(result.review?.status).toBe('partial');
});

// Captured by executing the published 0.16.4 source (checkpoint v4), not
// recomputing the current implementation's hash helper.
const legacyCompleted=async()=>{
 const state=await completed();
 state.inputHash='13bef2cc8bfb31ab243c53a0d86fa8c30ac39c7c83717f548e01757c99de4cf6';
 delete state.audits;
 return state;
};
test('exact version-4 draft is re-reviewed without buying a new generation or trusting old approvals',async()=>{
 const state=await legacyCompleted();state.draft!.credibility={...state.draft!.credibility,score:0.1};const calls:string[]=[];let saved:TrustFitCheckpoint|undefined;
 const result=await scoreTrustFit(input(),context(draft(),calls),{state,save:async next=>{saved=structuredClone(next)}});
 expect(calls).toEqual(['trust_fit_review']);expect(result.dimensions.credibility).toBe(0.7);expect(saved?.inputHash).not.toBe(state.inputHash);expect(result.review?.status).toBe('approved');
});
test('version-4 approved invalid basis must pass current validation and correction',async()=>{
 const state=await legacyCompleted();state.approved.yourFit!.basis='identity_evidence';state.approved.yourFit!.score=1;const calls:string[]=[];
 const result=await scoreTrustFit(input(),context(draft(),calls),{state,save:async()=>{}});
 expect(calls).toEqual(['trust_fit_review','trust_fit_score','trust_fit_review']);expect(result.yourFit).toBe(0.4);
});
test.each(['member','evidence','model'])('version-4 draft cannot be reused after changing %s',async change=>{
 const state=await legacyCompleted();const calls:string[]=[];const changed:TrustFitInput=input();const ctx=context(draft(),calls);
 if(change==='member')changed.member.offer='Changed offer';else if(change==='evidence')changed.partner.evidence={text:'Changed evidence'};else ctx.model='changed-model';
 await scoreTrustFit(changed,ctx,{state,save:async()=>{}});expect(calls).toEqual(['trust_fit_score','trust_fit_review']);
});
test('legacy review failure retains an unapproved current-version draft for review-only retry',async()=>{
 const state=await legacyCompleted();let saved=state;const calls:string[]=[];
 await expect(scoreTrustFit(input(),context(draft(),calls,1),{state,save:async next=>{saved=structuredClone(next)}})).rejects.toThrow('independent evidence review');
 expect(calls).toEqual(['trust_fit_review']);expect(saved.phase).toBe('review');expect(Object.keys(saved.approved)).toEqual([]);expect(saved.inputHash).not.toBe(state.inputHash);
 const retried:string[]=[];await scoreTrustFit(input(),context(draft(),retried),{state:saved,save:async()=>{}});expect(retried).toEqual(['trust_fit_review']);
});

test('independent source-grounded size explanation is not confused with demographic causation',async()=>{
 const d=draft();d.yourFit!.reason='Their women-owned company is a small business because it reports five employees, consistent with your target.';
 const result=await scoreTrustFit(input({},'We are a women-owned small business. Our team has five employees.'),context(d));
 expect(result.yourFit).toBe(0.4);expect(result.review?.status).toBe('approved');
});

const partialCompleted=async()=>{const state=await completed();delete state.approved.yourFit;state.pass=3;state.rejected=[{field:'yourFit' as const,issues:['The fit inference is unsupported.']}];return state};
test('explicit rejected-field retry persists its reset then corrects only rejected fields with the stronger model',async()=>{
 const state=await partialCompleted();const replacement=draft();replacement.credibility!.score=0.1;const events:string[]=[];let saved=state;
 const base=context(replacement);
 const ctx:PartnershipContext={generateObject:async request=>{events.push(request.toolName);if(request.toolName==='trust_fit_score'){expect(request.model).toBe('claude-opus-4-8');expect(request.messages[1]!.content).toContain('requiredCorrections');}else{expect(JSON.parse(request.messages[0]!.content as string).fieldsToReview).toEqual(['yourFit']);}return base.generateObject(request)}};
 const result=await scoreTrustFit(input(),ctx,{state,retryRejected:true,save:async next=>{events.push(`save:${next.phase}`);saved=structuredClone(next)}});
 expect(events).toEqual(['save:generate','trust_fit_score','save:review','trust_fit_review','save:complete']);expect(result.yourFit).toBe(0.4);expect(result.dimensions.credibility).toBe(0.7);expect(saved.inputHash).toBe(state.inputHash);expect(saved.phase).toBe('complete');
});
test('explicit retry flag does not spend for an all-approved checkpoint',async()=>{
 const state=await completed();const calls:string[]=[];let saves=0;
 await scoreTrustFit(input(),context(draft(),calls),{state,retryRejected:true,save:async()=>{saves++}});expect(calls).toEqual([]);expect(saves).toBe(0);
});
test('explicit retry reset failure stops before provider spend and preserves original checkpoint',async()=>{
 const state=await partialCompleted();const before=structuredClone(state),calls:string[]=[];
 await expect(scoreTrustFit(input(),context(draft(),calls),{state,retryRejected:true,save:async()=>{throw Error('Storage down')}})).rejects.toThrow('checkpoint could not be saved');expect(calls).toEqual([]);expect(state).toEqual(before);
});
test('explicit retry exhaustion remains cached partial until another explicit retry',async()=>{
 const state=await partialCompleted();const d=draft();d.yourFit!.citations=['invalid'];let saved=state;const calls:string[]=[];
 const result=await scoreTrustFit(input(),context(d,calls),{state,retryRejected:true,save:async next=>{saved=structuredClone(next)}});
 expect(result.yourFit).toBeNull();expect(result.dimensions.credibility).toBe(0.7);expect(calls.length).toBe(6);expect(saved).toMatchObject({phase:'complete',pass:3});
 const resumedCalls:string[]=[];await scoreTrustFit(input(),context(draft(),resumedCalls),{state:saved,save:async()=>{}});expect(resumedCalls).toEqual([]);
 const retryCalls:string[]=[];const repaired=await scoreTrustFit(input(),context(draft(),retryCalls),{state:saved,retryRejected:true,save:async()=>{}});expect(repaired.yourFit).toBe(0.4);expect(retryCalls).toEqual(['trust_fit_score','trust_fit_review']);
});
test('interrupted explicit retry resumes review without resetting when flag remains set',async()=>{
 const state=await partialCompleted();let saved=state;const calls:string[]=[];
 const result=await scoreTrustFit(input(),context(draft(),calls,2),{state,retryRejected:true,save:async next=>{saved=structuredClone(next)}});
 expect(result.yourFit).toBeNull();expect(saved.phase).toBe('review');const retried:string[]=[];
 const repaired=await scoreTrustFit(input(),context(draft(),retried),{state:saved,retryRejected:true,save:async()=>{}});expect(repaired.yourFit).toBe(0.4);expect(retried).toEqual(['trust_fit_review']);
});

test.each(['partnerFacts','memberFacts','inference','conditions'] as const)('overall reviewer approval cannot bypass failed %s audit; diagnostic is retained',async failed=>{
 const ctx:PartnershipContext={generateObject:async request=>{
  if(request.toolName==='trust_fit_score')return {object:validateTrustFitFixture(request,draft())};
  const response=review();response.yourFit!.checks[failed]={supported:false,explanation:'Unsupported member audience or unqualified benefit must be corrected.'};
  return {object:validateTrustFitFixture(request,response)};
 }};
 const result=await scoreTrustFit(input(),ctx);
 expect(result.yourFit).toBeNull();expect(result.dimensions.credibility).toBe(0.7);expect(result.review?.audits?.yourFit?.checks[failed].supported).toBe(false);expect(result.review?.rejected.find(r=>r.field==='yourFit')?.issues.join(' ')).toContain(failed);
});
test('mandatory provenance audit cannot be omitted while returning supported=true',async()=>{
 const ctx:PartnershipContext={generateObject:async request=>({object:validateTrustFitFixture(request,request.toolName==='trust_fit_score'?draft():Object.fromEntries(fields.map(f=>[f,{supported:true,issues:[]}])) )})};
 await expect(scoreTrustFit(input(),ctx)).rejects.toThrow('independent evidence review');
});
test('current cached approval lacking provenance audit is re-reviewed and retains independently audited fields',async()=>{
 const state=await completed();delete state.audits!.yourFit;const calls:string[]=[];
 const result=await scoreTrustFit(input(),context(draft(),calls),{state,save:async()=>{}});
 expect(calls).toEqual(['trust_fit_score','trust_fit_review']);expect(result.dimensions.credibility).toBe(0.7);expect(result.review?.audits?.yourFit?.checks.memberFacts.supported).toBe(true);
});
test('current cached approval with a failed provenance check cannot bypass fresh correction',async()=>{
 const state=await completed();state.audits!.yourFit!.checks.memberFacts={supported:false,explanation:'The stated niche was incorrectly promoted into owned reach.'};const calls:string[]=[];
 const result=await scoreTrustFit(input(),context(draft(),calls),{state,save:async()=>{}});
 expect(calls).toEqual(['trust_fit_score','trust_fit_review']);expect(result.yourFit).toBe(0.4);expect(result.review?.audits?.yourFit?.checks.memberFacts.supported).toBe(true);
});
test('generation and review both distinguish proposed contributions from verified member assets and partner permissions',async()=>{
 const prompts:string[]=[];const base=context(draft());
 const ctx:PartnershipContext={generateObject:async request=>{prompts.push(request.systemPrompt);return base.generateObject(request)}};
 await scoreTrustFit(input({niche:'Race directors',offer:'Educational workshops'}),ctx);
 for(const prompt of prompts){expect(prompt).toContain('NOT an audience the member owns');expect(prompt).toContain('does not grant the member access');expect(prompt).toContain('NOT established interest in partnerships');expect(prompt).toContain('irrelevant demographic differences are neither positive nor negative');}
 expect(prompts[1]).toContain('four mandatory provenance checks');expect(prompts[1]).toContain('all prediction metadata');
});

const incentiveDraft=()=>{const d=draft();Object.assign(d.theirReceptiveness!,{score:0.4,basis:'commercial_incentive',citations:[source],reason:'Their paid training offer could benefit from your proposed co-produced content, conditional on agreement.',prediction:{confidence:'low',partnerBenefit:'An additional paid training product is a plausible inferred benefit.',memberContribution:'You propose sports-event training content.',assumptions:['Terms and capacity are unknown.']}});return d};
test('actual live failure cannot pass a generic all-true audit: sales are not established interest, and niche is not owned reach or expertise',async()=>{
 const d=incentiveDraft();d.theirReceptiveness!.reason='Timing Example already sells paid training to race directors and invites event organizers to engage via demonstrations, indicating an established commercial interest in training-adjacent partnerships; a co-produced training offer from a credible specialist is a plausible incremental revenue or catalogue opportunity, though no expressed interest in external co-production is evidenced.';
 Object.assign(d.theirReceptiveness!,{prediction:{confidence:'low',partnerBenefit:'Potential incremental revenue.',memberContribution:'You offer content co-production and potential exposure to your own audience of race directors.',assumptions:['Terms are unconfirmed.']}});
 const result=await scoreTrustFit(input({niche:'Race directors',offer:'Co-produced training'}),context(d));
 expect(result.theirReceptiveness).toBeNull();expect(result.dimensions.credibility).toBe(0.7);const issues=result.review?.rejected.find(r=>r.field==='theirReceptiveness')?.issues.join(' ');expect(issues).toContain('partnershipInterest');expect(issues).toContain('memberAudience');expect(issues).toContain('memberExpertise');
});
test('valid conditional incentive and contingent exposure remain numeric without invented member audience',async()=>{
 const d=incentiveDraft();Object.assign(d.theirReceptiveness!,{prediction:{confidence:'low',partnerBenefit:'Additional training revenue may be possible.',memberContribution:'You propose training content; exposure could help only if you can bring a relevant audience.',assumptions:['No member-owned audience is established; terms and delivery capacity are unknown.']}});
 const result=await scoreTrustFit(input({niche:'Race directors',offer:'Co-produced training'}),context(d));expect(result.theirReceptiveness).toBe(0.4);
});
test('explicitly supplied member-owned audience can support a specifically audited contribution',async()=>{
 const d=incentiveDraft();const quote='Your existing audience could receive the co-produced training if both parties agree.';Object.assign(d.theirReceptiveness!,{prediction:{confidence:'low',partnerBenefit:'Additional training revenue may be possible.',memberContribution:quote,assumptions:['Terms remain unagreed.']}});
 const base=context(d);const ctx:PartnershipContext={generateObject:async request=>{if(request.toolName!=='trust_fit_review')return base.generateObject(request);const r=review();Object.assign(r.theirReceptiveness!,{claims:[{kind:'memberAudience',quote,mode:'asserted',supported:true,reference:'member.ownedAudience',explanation:'The member explicitly reports an owned race-director newsletter.'}]});return{object:validateTrustFitFixture(request,r)}}};
 const result=await scoreTrustFit(input({ownedAudience:'I own a newsletter for race directors.',offer:'Co-produced training'}),ctx);expect(result.theirReceptiveness).toBe(0.4);
});
test('an audit cannot cite target niche as provenance for member-owned audience',async()=>{
 const d=incentiveDraft();const quote='Your audience of race directors provides exposure.';Object.assign(d.theirReceptiveness!,{prediction:{confidence:'low',partnerBenefit:'Additional training revenue.',memberContribution:quote,assumptions:['Terms unknown.']}});
 const base=context(d);const ctx:PartnershipContext={generateObject:async request=>{if(request.toolName!=='trust_fit_review')return base.generateObject(request);const r=review();Object.assign(r.theirReceptiveness!,{claims:[{kind:'memberAudience',quote,mode:'asserted',supported:true,reference:'member.niche',explanation:'Their niche says race directors.'}]});return {object:validateTrustFitFixture(request,r)}}};
 const result=await scoreTrustFit(input({niche:'Race directors'}),ctx);expect(result.theirReceptiveness).toBeNull();expect(result.review?.rejected.find(r=>r.field==='theirReceptiveness')?.issues.join(' ')).toContain('niche, target and proposed offer do not establish');
});
test('quote-specific audit cannot fabricate an assessed claim or source reference',async()=>{
 const d=incentiveDraft();const base=context(d);const ctx:PartnershipContext={generateObject:async request=>{if(request.toolName!=='trust_fit_review')return base.generateObject(request);const r=review();Object.assign(r.theirReceptiveness!,{claims:[{kind:'customerAccess',quote:'An invented access claim.',mode:'asserted',supported:true,reference:'invented-source',explanation:'Pretend evidence.'}]});return {object:validateTrustFitFixture(request,r)}}};
 await expect(scoreTrustFit(input(),ctx)).rejects.toThrow('independent evidence review');
});
test('generation and review correction schemas require only pending fields and omit redundant predictions',async()=>{
 let reviews=0;const requested:string[][]=[];const base=context(draft());
 const ctx:PartnershipContext={generateObject:async request=>{
  const properties=(request.schema as {properties:Record<string,{properties:Record<string,unknown>}>}).properties;
  requested.push(Object.keys(properties));
  if(request.toolName==='trust_fit_score'){expect(properties.credibility?.properties.prediction).toBeUndefined();if(properties.theirReceptiveness)expect(properties.theirReceptiveness.properties.prediction).toBeDefined();}
  if(request.toolName==='trust_fit_review'){const r=review();if(++reviews===1)r.yourFit!.supported=false;return{object:validateTrustFitFixture(request,r)}}
  return base.generateObject(request);
 }};
 const result=await scoreTrustFit(input(),ctx);expect(result.yourFit).toBe(0.4);expect(requested.slice(2)).toEqual([['yourFit'],['yourFit']]);
});
test('legacy non-receptiveness prediction is audited before being removed from a corrected output',async()=>{
 const d=draft();Object.assign(d.yourFit!,{prediction:{confidence:'low',partnerBenefit:'Potential revenue.',memberContribution:'Your own audience gives them customers.',assumptions:['Terms unknown.']}});
 let sawLegacy=false;const base=context(draft());const ctx:PartnershipContext={generateObject:async request=>{if(request.toolName==='trust_fit_review'&&request.messages[0]!.content.includes('Your own audience gives them customers.'))sawLegacy=true;return base.generateObject(request)}};
 const result=await scoreTrustFit(input(),ctx,{draft:d,save:async()=>{}});expect(sawLegacy).toBe(true);expect(result.yourFit).toBe(0.4);expect(result.review?.assessments?.yourFit?.prediction).toBeUndefined();
});

test.each(['Your audience is not established.','No evidence of your audience size was supplied.','Your credentials are unverified.'])('justified uncertainty remains a valid abstention: %s',async reason=>{
 const d=draft();d.theirReceptiveness!.reason=reason;
 const result=await scoreTrustFit(input({niche:'Race directors'}),context(d));expect(result.theirReceptiveness).toBeNull();expect(result.review?.status).toBe('approved');
});
test('audience benefit followed by unknown size still presupposes ownership',async()=>{
 const d=incentiveDraft();d.theirReceptiveness!.reason='Your audience will benefit, although its size is unknown.';
 const result=await scoreTrustFit(input({niche:'Race directors'}),context(d));expect(result.theirReceptiveness).toBeNull();expect(result.review?.rejected.find(r=>r.field==='theirReceptiveness')?.issues.join(' ')).toContain('memberAudience');
});
test('an unrelated member strength does not establish specialist credibility',async()=>{
 const d=incentiveDraft();const quote='Their training could benefit from a credible specialist.';d.theirReceptiveness!.reason=quote;const base=context(d);
 const ctx:PartnershipContext={generateObject:async request=>{if(request.toolName!=='trust_fit_review')return base.generateObject(request);const r=review();Object.assign(r.theirReceptiveness!,{claims:[{kind:'memberExpertise',quote,mode:'asserted',supported:true,reference:'member.strengths.0',explanation:'They have a strength.'}]});return{object:validateTrustFitFixture(request,r)}}};
 const result=await scoreTrustFit(input({strengths:['Flexible scheduling']}),ctx);expect(result.theirReceptiveness).toBeNull();expect(result.review?.rejected.find(r=>r.field==='theirReceptiveness')?.issues.join(' ')).toContain('not an unrelated strength');
});
test('retained live audience-overlap draft and exact audit preserve the explicit no-access-without-permission limitation',async()=>{
 const fixture=await Bun.file(new URL('./fixtures/trustFitAccessNegation.json',import.meta.url)).json();const d=draft();Object.assign(d.audienceOverlap!,fixture.assessment);const base=context(d);
 const ctx:PartnershipContext={generateObject:async request=>{if(request.toolName!=='trust_fit_review')return base.generateObject(request);const r=review();Object.assign(r.audienceOverlap!,fixture.audit);return{object:validateTrustFitFixture(request,r)}}};
 const result=await scoreTrustFit(input({niche:'Race directors and athletics event organizers',offer:'Co-produced sports-event automation training'},'Timing Example builds race timing systems and delivers timing at sporting events. We sell paid training for race directors and invite event organizers to book a timing demonstration.'),ctx);
 expect(result.dimensions.audienceOverlap).toBe(0.75);expect(result.review?.status).toBe('approved');expect(result.review?.assessments?.audienceOverlap?.reason).toBe(fixture.assessment.reason);
});
test('retry of the live access-negation failure preserves five approvals and reviews only audience overlap',async()=>{
 const fixture=await Bun.file(new URL('./fixtures/trustFitAccessNegation.json',import.meta.url)).json();const testInput=input({niche:"Race directors and athletics event organizers"});const state=await completed(testInput);delete state.approved.audienceOverlap;state.pass=3;state.rejected=[{field:'audienceOverlap',draft:fixture.assessment,issues:['Historical false-positive access guard.']}];state.draft!.audienceOverlap=fixture.assessment;
 const d=draft();Object.assign(d.audienceOverlap!,fixture.assessment);const calls:string[]=[];const base=context(d);
 const ctx:PartnershipContext={generateObject:async request=>{calls.push(request.toolName);expect(Object.keys((request.schema as {properties:object}).properties)).toEqual(['audienceOverlap']);if(request.toolName!=='trust_fit_review')return base.generateObject(request);const r=review();Object.assign(r.audienceOverlap!,fixture.audit);return{object:validateTrustFitFixture(request,r)}}};
 const result=await scoreTrustFit(testInput,ctx,{state,retryRejected:true,save:async()=>{}});expect(result.dimensions.audienceOverlap).toBe(0.75);expect(result.dimensions.credibility).toBe(0.7);expect(result.yourFit).toBe(0.4);expect(calls).toEqual(['trust_fit_score','trust_fit_review']);
});
