import {expect,test} from 'bun:test';
import {scoreTrustFit,type PartnershipContext} from '../src/index';
const result={audienceOverlap:null,capability:null,credibility:0,mutualValue:null,yourFit:null,theirReceptiveness:null,whyFit:'No audience evidence.',whyYou:'Audience unverified.',whyThem:'No intent evidence.'};
const context=(value:unknown):PartnershipContext=>({generateObject:async request=>({object:request.validate!(request.toolName === "trust_fit_review" ? {supported:true,issues:[]} : value)})});
test('unknown dimensions and interest remain null while evidenced zero is retained',async()=>{
const scored=await scoreTrustFit({member:{},partner:{}},context(result));
expect(scored.dimensions.audienceOverlap).toBeNull();expect(scored.yourFit).toBeNull();expect(scored.theirReceptiveness).toBeNull();expect(scored.dimensions.credibility).toBe(0);
});
test('invalid numeric scores and provider failures are not converted into defaults',async()=>{
await expect(scoreTrustFit({member:{},partner:{}},context({...result,yourFit:2}))).rejects.toThrow();
await expect(scoreTrustFit({member:{},partner:{}},{generateObject:async()=>{throw Error('provider unavailable')}})).rejects.toThrow('provider unavailable');
});
