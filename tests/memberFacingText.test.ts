import {expect,test} from 'bun:test';
import {validateTrustFitFixture,passingChecks} from './trustFitAuditFixture';
import {memberFacingTextIssues,scoreTrustFit,type PartnershipContext} from '../src/index';

test('flags third-person member references, internal field keys and HTML',()=>{
 expect(memberFacingTextIssues('Their audience matches your niche.')).toEqual([]);
 expect(memberFacingTextIssues("The member's offer fits their buyers.")[0]).toContain('"you"');
 expect(memberFacingTextIssues('Per collab_notes, you ran webinars.')[0]).toContain('"collab_notes"');
 expect(memberFacingTextIssues('<strong>Leading</strong> platform &amp; community.')).toHaveLength(1);
});
test('underscores inside URLs and email addresses are not field keys',()=>{
 expect(memberFacingTextIssues('See https://example.com/some_page and write to first_last@example.com.')).toEqual([]);
});

const fields=['audienceOverlap','capability','credibility','mutualValue','yourFit','theirReceptiveness'] as const;
const evidence={text:'Crewless offers automation services. Andrea Palacio is its founder.'};
const draft=(reason:string)=>Object.fromEntries(fields.map(field=>[field,{score:field==='credibility'?0.7:null,reason:field==='credibility'?reason:`Supported explanation for ${field}.`,basis:field==='credibility'?'identity_evidence':'insufficient_evidence',citations:field==='credibility'?['source-0-passage-0']:[]}]));
const review=()=>Object.fromEntries(fields.map(field=>[field,{supported:true,issues:[],checks:passingChecks(),claims:[]}]));

test('a reason addressing "the member" is corrected once',async()=>{
 const calls:string[]=[];let generations=0;
 const ctx:PartnershipContext={generateObject:async request=>{calls.push(request.toolName);if(request.toolName==='trust_fit_review')return{object:validateTrustFitFixture(request,review())};generations++;return{object:validateTrustFitFixture(request,draft(generations===1?'Crewless is a real business the member can approach.':'Crewless is a real business you can approach.'))}}};
 const result=await scoreTrustFit({member:{},partner:{evidence}},ctx);
 expect(calls).toEqual(['trust_fit_score','trust_fit_review','trust_fit_score','trust_fit_review']);
 expect(result.dimensions.credibility).toBe(0.7);expect(result.review?.assessments?.credibility?.reason).toBe('Crewless is a real business you can approach.');
});
test('a wording defect that survives the correction never fails a supported score',async()=>{
 let calls=0;
 const ctx:PartnershipContext={generateObject:async request=>{calls++;return{object:validateTrustFitFixture(request,request.toolName==='trust_fit_review'?review():draft('Crewless is a real business the member can approach.'))}}};
 const result=await scoreTrustFit({member:{},partner:{evidence}},ctx);
 expect(calls).toBe(4);expect(result.dimensions.credibility).toBe(0.7);expect(result.review?.status).toBe('approved');
});
