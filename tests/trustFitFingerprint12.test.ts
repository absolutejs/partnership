import {expect,test} from 'bun:test';
import {scoreTrustFit,type PartnershipContext,type TrustFitCheckpoint} from '../src/index';
import {passingChecks} from './trustFitAuditFixture';
const fixture=await Bun.file(new URL('./fixtures/trustFitFingerprint12.json',import.meta.url)).json();
const fields=['audienceOverlap','capability','credibility','mutualValue','yourFit','theirReceptiveness'];
const review=()=>Object.fromEntries(fields.map(field=>[field,{supported:true,issues:[],checks:passingChecks(),claims:[]}])) as Record<string,any>;
const ctx=(calls:string[],onReview?:(r:Record<string,any>)=>void):PartnershipContext=>({generateObject:async req=>{calls.push(req.toolName);const r=review();if(req.toolName==='trust_fit_review')onReview?.(r);return{object:req.validate!(req.toolName==='trust_fit_review'?r:fixture.state.draft)}}});
test('actual released fingerprint12 reuses paid draft but independently reviews every field',async()=>{
 expect(fixture.state.inputHash).toBe('62b827a1ac37fc0a6cf1a3a026ca1d8784219aecf6fef1a8999e3356e88a12e8');const calls:string[]=[];const states:TrustFitCheckpoint[]=[];
 const result=await scoreTrustFit(fixture.input,ctx(calls),{state:fixture.state,save:async s=>{states.push(structuredClone(s))}});
 expect(calls).toEqual(['trust_fit_review']);expect(result.dimensions.capability).toBe(0.5);expect(states[0]?.approved).toEqual({});expect(states[0]?.audits).toEqual({});expect(states[0]?.rejected).toEqual([]);expect(states[0]?.phase).toBe('review');expect(states[0]?.inputHash).not.toBe(fixture.state.inputHash);
});
test('historical approvals cannot evade a current review rejection',async()=>{
 const calls:string[]=[];let reviews=0;const result=await scoreTrustFit(fixture.input,ctx(calls,r=>{if(++reviews===1){r.capability.supported=false;r.capability.issues=['Recheck the delivery premise.'];}}),{state:fixture.state,save:async()=>{}});
 expect(calls).toEqual(['trust_fit_review','trust_fit_score','trust_fit_review']);expect(result.review?.status).toBe('approved');
});
test.each(['member','source','model','priorScores'])('changed %s cannot reuse an unrelated old draft',async change=>{
 const input=structuredClone(fixture.input);const calls:string[]=[];const provider=ctx(calls);if(change==='member')input.member.niche='Different target';if(change==='source')input.partner.evidence.text='Different supplied evidence';if(change==='model')provider.model='different-model';if(change==='priorScores')input.priorScores={yourFit:0.8};
 await scoreTrustFit(input,provider,{state:fixture.state,save:async()=>{}});expect(calls[0]).toBe('trust_fit_score');
});
test('interrupted migration preserves a current review checkpoint without trusted approvals',async()=>{
 let state:TrustFitCheckpoint|undefined;const error=new Error('Review unavailable');const failed:PartnershipContext={generateObject:async()=>{throw error}};
 await expect(scoreTrustFit(fixture.input,failed,{state:fixture.state,save:async s=>{state=structuredClone(s)}})).rejects.toThrow('independent evidence review');expect(state?.phase).toBe('review');expect(state?.approved).toEqual({});expect(state?.draft).toEqual(fixture.state.draft);
 const calls:string[]=[];await scoreTrustFit(fixture.input,ctx(calls),{state,save:async()=>{}});expect(calls).toEqual(['trust_fit_review']);
});
