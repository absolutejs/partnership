import {expect,test} from 'bun:test';
import {scoreTrustFit,TrustFitReviewError,type PartnershipContext} from '../src/index';
const draft={audienceOverlap:null,capability:null,credibility:0.7,mutualValue:null,yourFit:0.4,theirReceptiveness:null,whyFit:'Identity is evidenced, but community reach is unverified.',whyYou:'Operational services are evidenced; creator reach is not.',whyThem:'Commercial interest is not established.'};
test('rejects cross-party claims, corrects once and retains complete reviewed reasons',async()=>{
 const calls:string[]=[];const models:string[]=[];let reviews=0;const full='Complete supported explanation. '.repeat(40);
 const ctx:PartnershipContext={generateObject:async request=>{calls.push(request.toolName);models.push(request.model);const value=request.toolName==='trust_fit_review'?{supported:++reviews===2,issues:reviews===1?['The member ARR tier is not a partner fact.']:[]}:{...draft,whyYou:full};return{object:request.validate!(value)}}};
 const result=await scoreTrustFit({member:{requirements:{targetRevenue:'500K–50M'}},partner:{evidence:{quote:'Service-based business owners'}}},ctx);
 expect(calls).toEqual(['trust_fit_score','trust_fit_review','trust_fit_score','trust_fit_review']);expect(models).toEqual(['claude-haiku-4-5-20251001','claude-sonnet-4-6','claude-sonnet-4-6','claude-sonnet-4-6']);expect(result.reasons.you).toBe(full);expect(result.theirReceptiveness).toBeNull();
});
test('never exposes an unapproved numeric draft after both reviews reject it',async()=>{
 let calls=0;const ctx:PartnershipContext={generateObject:async request=>{calls++;return{object:request.validate!(request.toolName==='trust_fit_review'?{supported:false,issues:['Unsupported partnership intent.']}:draft)}}};
 await expect(scoreTrustFit({member:{},partner:{}},ctx)).rejects.toBeInstanceOf(TrustFitReviewError);expect(calls).toBe(4);
});
test('review provider failure stops without retrying or returning the initial draft',async()=>{
 let calls=0;const ctx:PartnershipContext={generateObject:async request=>{calls++;if(request.toolName==='trust_fit_review')throw Error('Review transport unavailable');return{object:request.validate!(draft)}}};
 await expect(scoreTrustFit({member:{},partner:{}},ctx)).rejects.toThrow('Review transport unavailable');expect(calls).toBe(2);
});
