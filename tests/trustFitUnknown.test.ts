import {validateTrustFitFixture} from './trustFitAuditFixture';
import {passingChecks} from './trustFitAuditFixture';
import {expect,test} from 'bun:test';
import {scoreTrustFit,type PartnershipContext} from '../src/index';
const result={audienceOverlap:null,capability:null,credibility:0,mutualValue:null,yourFit:null,theirReceptiveness:null,whyFit:'No audience evidence.',whyYou:'Audience unverified.',whyThem:'No intent evidence.'};
const evidence={text:'The partner has a documented identity concern.'};
const fields=['audienceOverlap','capability','credibility','mutualValue','yourFit','theirReceptiveness'] as const;
const context=(value:typeof result):PartnershipContext=>({generateObject:async request=>({object:validateTrustFitFixture(request,request.toolName === "trust_fit_review" ? Object.fromEntries(fields.map(f=>[f,{supported:true,issues:[],checks:passingChecks(),claims:[]}])) : Object.fromEntries(fields.map(f=>[f,{score:value[f],reason:'Evidence-specific explanation.',basis:value[f]===null?'insufficient_evidence':'identity_evidence',citations:value[f]===null?[]:['source-0-passage-0']}])))})});
test('unknown dimensions and interest remain null while evidenced zero is retained',async()=>{
const scored=await scoreTrustFit({member:{},partner:{evidence}},context(result));
expect(scored.dimensions.audienceOverlap).toBeNull();expect(scored.yourFit).toBeNull();expect(scored.theirReceptiveness).toBeNull();expect(scored.dimensions.credibility).toBe(0);
});
test('invalid numeric scores and provider failures are not converted into defaults',async()=>{
await expect(scoreTrustFit({member:{},partner:{evidence}},context({...result,yourFit:2}))).rejects.toThrow();
await expect(scoreTrustFit({member:{},partner:{evidence}},{generateObject:async()=>{throw Error('provider unavailable')}})).rejects.toThrow('provider unavailable');
});
