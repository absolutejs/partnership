import {expect,test} from 'bun:test';
import {scoreTrustFit,type PartnershipContext,type TrustFitInput,type TrustFitCheckpoint} from '../src/index';
import {passingChecks} from './trustFitAuditFixture';
const fields=['audienceOverlap','capability','credibility','mutualValue','yourFit','theirReceptiveness'] as const;
const input:TrustFitInput={member:{audienceSize:'10k_100k',niche:'Companies with operational bottlenecks',requirements:{top_channels:['LinkedIn (10K+ followers)'],metrics:{linkedin:{followers:10000}},'a.b':'literal key',a:{b:'nested key'}}},partner:{primaryPartyName:'Equity Example',evidence:{text:'We provide startup employees with stock option funding.'}}};
const draft=(reason='The observed service does not establish relevant target access.')=>Object.fromEntries(fields.map(f=>[f,{score:null,reason:f==='yourFit'?reason:'Unassessed.',basis:'insufficient_evidence',citations:f==='yourFit'?['source-0-passage-0']:[]}])) as Record<string,any>;
const review=()=>Object.fromEntries(fields.map(f=>[f,{supported:true,issues:[],checks:passingChecks(),claims:[]}])) as Record<string,any>;
const context=(d:any,claims:any[]=[],callback?:(req:any)=>void):PartnershipContext=>({generateObject:async req=>{callback?.(req);const r=review();r.yourFit.claims=claims;return{object:req.validate!(req.toolName==='trust_fit_review'?r:d)}}});
const claim=(kind:string,reference:string,extra:any={})=>({kind,reference,spanId:'yourFit.reason',mode:'asserted',supported:true,explanation:'Mock approval.',...extra});
test('nested requirement leaves and literal dotted keys are distinct exact references',async()=>{
 const d=draft();let found:any[]=[];await scoreTrustFit(input,context(d,[],req=>{if(req.toolName==='trust_fit_review')found=JSON.parse(req.messages[0].content).evidenceReferences}));
 expect(found).toContainEqual({id:'member.requirements.top_channels.0',text:'LinkedIn (10K+ followers)'});expect(found).toContainEqual({id:'member.requirements.metrics.linkedin.followers',text:'10000'});expect(found).toContainEqual({id:'member.requirements["a.b"]',text:'literal key'});expect(found).toContainEqual({id:'member.requirements.a.b',text:'nested key'});
});
test.each(['The customer base does not overlap with your target niche.','The mission does not intersect with operational buyers.','No relevant client introductions flow either direction.'])('source description cannot prove categorical negative: %s',async reason=>{
 const result=await scoreTrustFit(input,context(draft(reason),[claim('negativeFact','source-0-passage-0')]));expect(result.review?.rejected.find(x=>x.field==='yourFit')?.issues.join(' ')).toContain('negativeFact');
});
test.each(['No relevant introduction pathway is established by the retained sources.','The customer composition is unknown; the observed service offers limited evidence of relevant buyer access.','If its audience does not overlap with the target, distribution would need further validation.'])('qualified unknown and genuine conditional remain valid: %s',async reason=>{expect((await scoreTrustFit(input,context(draft(reason)))).review?.status).toBe('approved');});
test.each([
 ['Our customer audience does not overlap with this target.','Our customer audience does not overlap with this target.'],
 ['No relevant client introductions occurred in 2025.','No relevant client introductions occurred in 2025.'],
])('explicit negative evidence remains valid: %s',async(source,reason)=>{expect((await scoreTrustFit({...input,partner:{...input.partner,evidence:{text:source}}},context(draft(reason),[claim('negativeFact','source-0-passage-0')]))).review?.status).toBe('approved');});
test('a historical negative does not prove an outcome in another year',async()=>{const result=await scoreTrustFit({...input,partner:{...input.partner,evidence:{text:'No introductions occurred in 2025.'}}},context(draft('No introductions occur in 2026.'),[claim('negativeFact','source-0-passage-0')]));expect(result.review?.status).toBe('partial');});
test.each(['member.audienceSize','member.requirements.top_channels.0'])('overall audience tier cannot become LinkedIn follower range via %s',async ref=>{
 const reason='Your member-reported 10k–100k-follower LinkedIn presence could provide exposure.';const result=await scoreTrustFit(input,context(draft(reason),[claim('memberMetric',ref,{metric:{quantity:'10k–100k',unit:'followers',channel:'LinkedIn'}})]));expect(result.review?.rejected.find(x=>x.field==='yourFit')?.issues.join(' ')).toContain('memberMetric');
});
test('missing metric audit cannot let the same wrong channel range through',async()=>{const result=await scoreTrustFit(input,context(draft('Your member-reported 10k–100k-follower LinkedIn presence could provide exposure.')));expect(result.review?.status).toBe('partial');});
test.each([
 ['Your member-reported LinkedIn 10K+ followers are not verified reach.','member.requirements.top_channels.0',{quantity:'10K+',unit:'followers',channel:'LinkedIn'}],
 ['Your member-reported 10k–100k audience tier has no established channel composition.','member.audienceSize',{quantity:'10k–100k',unit:'audience'}],
 ['Your member-reported LinkedIn 10000 followers are not verified reach.','member.requirements.metrics.linkedin.followers',{quantity:'10000',unit:'followers',channel:'LinkedIn'}],
])('exact metric scope remains valid: %s',async(reason,reference,metric)=>{const result=await scoreTrustFit(input,context(draft(reason as string),[claim('memberMetric',reference as string,{metric})]));expect(result.review?.status).toBe('approved');});
test('provider schema excludes asserted ownership with a target-niche reference',async()=>{
 const d=draft('The observed roles match your stated target niche, not verified owned reach.');
 let providerSchema:any; const bad=await scoreTrustFit(input,context(d,[claim('memberAudience','member.niche')],req=>{if(req.toolName==='trust_fit_review')providerSchema=req.schema;}));expect(bad.review?.status).toBe('partial');
 const branches=providerSchema.properties.yourFit.properties.claims.items.anyOf;const asserted=branches.find((branch:any)=>branch.properties.mode?.const==='asserted');expect(asserted.properties.reference.enum).not.toContain('member.niche');
 const good=await scoreTrustFit(input,context(d,[claim('memberTarget','member.niche')]));expect(good.review?.status).toBe('approved');
});
test('explicit retry of an audit-only partial uses retained draft and reviews only pending field',async()=>{
 const d=draft('The partner provides an instructor.');let state:TrustFitCheckpoint|undefined;let initial=0;
 const ctx=context(d,[claim('memberExpertise','source-0-passage-0')],()=>initial++);
 await scoreTrustFit(input,ctx,{save:async s=>{state=structuredClone(s)}});expect(state?.phase).toBe('complete');expect(state?.rejected.every(r=>r.issues.every(i=>i.startsWith('audit:')))).toBe(true);
 const calls:string[]=[];const resets:TrustFitCheckpoint[]=[];
 const repaired=await scoreTrustFit(input,context(d,[claim('partnerExpertise','source-0-passage-0')],req=>{calls.push(req.toolName);if(req.toolName==='trust_fit_review')expect(Object.keys((req.schema as any).properties)).toEqual(['yourFit']);}),{state,retryRejected:true,save:async s=>{resets.push(structuredClone(s))}});
 expect(repaired.review?.status).toBe('approved');expect(calls).toEqual(['trust_fit_review']);expect(resets[0]).toMatchObject({pass:0,phase:'review'});expect(Object.keys(resets[0]!.approved)).toHaveLength(5);expect(initial).toBe(4);
});
test.each([
 ['We do not serve children.','Our customer audience does not overlap with founders.'],
 ['No referrals to contractors occur.','No client introductions flow either direction.'],
])('unrelated negative source scope cannot support a different exclusion: %s',async(source,reason)=>{const result=await scoreTrustFit({...input,partner:{...input.partner,evidence:{text:source}}},context(draft(reason),[claim('negativeFact','source-0-passage-0')]));expect(result.review?.status).toBe('partial');});
test('source exclusion of the actual target remains usable',async()=>{expect((await scoreTrustFit({...input,partner:{...input.partner,evidence:{text:'We do not serve children.'}}},context(draft('Our customer audience does not overlap with children.'),[claim('negativeFact','source-0-passage-0')]))).review?.status).toBe('approved');});
test('equivalent range shorthand retains its scope and bounds',async()=>{expect((await scoreTrustFit(input,context(draft('Your member-reported 10–100K audience tier has unknown channel composition.'),[claim('memberMetric','member.audienceSize',{metric:{quantity:'10–100K',unit:'audience'}})]))).review?.status).toBe('approved');});
test('noun-before-quantity wording cannot transfer an overall tier to LinkedIn',async()=>{const result=await scoreTrustFit(input,context(draft('Your LinkedIn audience of 10k–100k could provide exposure.'),[claim('memberMetric','member.audienceSize',{metric:{quantity:'10k–100k',unit:'audience',channel:'LinkedIn'}})]));expect(result.review?.status).toBe('partial');});
test('a competitor exclusion cannot become the partner own negative fact',async()=>{const result=await scoreTrustFit({...input,partner:{...input.partner,evidence:{text:'Our competitor does not serve founders.'}}},context(draft('Our customer audience does not overlap with founders.'),[claim('negativeFact','source-0-passage-0')]));expect(result.review?.status).toBe('partial');});
test('a named partner explicit exclusion remains valid',async()=>{expect((await scoreTrustFit({...input,partner:{...input.partner,evidence:{text:'Equity Example does not serve children.'}}},context(draft('Our customer audience does not overlap with children.'),[claim('negativeFact','source-0-passage-0')]))).review?.status).toBe('approved');});

test('a fit compared with a stated partner criterion is a target claim; owned-reach fields are not',async()=>{
 const withCriteria:TrustFitInput={...input,member:{...input.member,partnerCriteria:['Field-service software companies (e.g. Jobber)']}};
 const d=draft('You listed field-service software companies as a partner type you want, which this platform is.');
 expect((await scoreTrustFit(withCriteria,context(d,[claim('memberTarget','member.partnerCriteria.0')]))).review?.status).toBe('approved');
 expect((await scoreTrustFit(withCriteria,context(d,[claim('memberTarget','member.requirements.top_channels.0')]))).review?.rejected.find(x=>x.field==='yourFit')?.issues.join(' ')).toContain('memberTarget needs');
 expect((await scoreTrustFit(withCriteria,context(d,[claim('memberTarget','source-0-passage-0')]))).review?.status).toBe('partial');
});

test('a fit compared with a stated goal is a target claim',async()=>{
 const withGoals:TrustFitInput={...input,member:{...input.member,goals:['Land an anchor landscape association partnership within 90 days'],requirements:{...input.member.requirements,goal_90d:'Land an anchor landscape association partnership'}}};
 const d=draft('You said you want an anchor landscape association partnership, and this is a landscape association.');
 expect((await scoreTrustFit(withGoals,context(d,[claim('memberTarget','member.goals.0')]))).review?.status).toBe('approved');
 expect((await scoreTrustFit(withGoals,context(d,[claim('memberTarget','member.requirements.goal_90d')]))).review?.rejected.find(x=>x.field==='yourFit')?.issues.join(' ')).toContain('memberTarget needs');
});
