import {expect,test} from 'bun:test';
import {scoreTrustFit,type PartnershipContext} from '../src/index';
import {passingChecks} from './trustFitAuditFixture';
const fields=['audienceOverlap','capability','credibility','mutualValue','yourFit','theirReceptiveness'] as const;
const base={score:null,reason:'Unassessed.',basis:'insufficient_evidence',citations:[]};
async function run(reason:string,source='Testimonials name an Operations Director, CFO and CEO. We provide AI consulting and automation services.',niche='Founders (500K–50M ARR), revenue operators, agency owners, C-level executives',field:'audienceOverlap'|'mutualValue'='audienceOverlap'){
 const input={member:{niche,offer:'Co-produced educational webinars'},partner:{primaryPartyName:'Example',evidence:{text:source}}};
 const d=Object.fromEntries(fields.map(f=>[f,f===field?{score:0.4,reason,basis:field==='audienceOverlap'?'audience_commonality':'two_sided_incentive',citations:['source-0-passage-0']}:base]));
 const r=Object.fromEntries(fields.map(f=>[f,{supported:true,issues:[],checks:passingChecks(),claims:[]}]));
 const ctx:PartnershipContext={generateObject:async req=>({object:req.validate!(req.toolName==='trust_fit_review'?r:d)})};
 return scoreTrustFit(input,ctx);
}
test.each([
 "Sourced testimonials name an Operations Director, a CFO and CEO; this partially matches your target but skews toward operational-efficiency buyers rather than your 500K–50M ARR founder-growth tier.",
 "Its evidenced customer segment does not clearly map to the member's 500K–50M ARR founder community target.",
 "Their consulting delivery model and operator customers only partially align with your founder-growth target.",
])('actual unsupported customer segment comparison is rejected despite unanimous reviewer approval: %s',async reason=>{
 const result=await run(reason);expect(result.dimensions.audienceOverlap).toBeNull();expect(result.review?.rejected[0]?.issues.join(' ')).toMatch(/customerPopulation|customerFinancialTier|memberTargetScope/);
});
test('same unsupported financial premise is rejected in mutual value',async()=>{const result=await run('Their customer segment does not clearly map to your 500K–50M ARR founder target.',undefined,undefined,'mutualValue');expect(result.dimensions.mutualValue).toBeNull();});
test.each([
 'Testimonials identify operators and C-level roles matching your stated target; customer ARR and population composition remain unknown.',
 'We cannot establish how customers skew from these testimonials. Observed operators match your target; customer ARR is unknown.',
 'Operator customers match your target. Overall collaboration fit remains partial because co-hosting delivery is unassessed.',
])('valid observed overlap and separate unknowns survive: %s',async reason=>{expect((await run(reason)).dimensions.audienceOverlap).toBe(0.4);});
test('explicit sourced population financial evidence supports qualified comparison',async()=>{expect((await run('The partner reports that customers primarily have ARR below your 500K founder threshold. This is a source-reported population, not independently verified.','Our customers primarily have ARR below500K.','Founders with ARR500K–50M only')).dimensions.audienceOverlap).toBe(0.4);});
test('founder-only target can have a sourced role distinction without inventing customer finances',async()=>{expect((await run('Operator customers only partially align with your founder-growth target. Customer revenue is unknown.','We serve employed operations executives.','Founders only')).dimensions.audienceOverlap).toBe(0.4);});
test.each(['Founders, not operators','Founders excluding operators'])('explicit operator exclusion is not an accepted subgroup: %s',async niche=>{expect((await run('Operator customers only partially align with your founder-growth target. Customer revenue is unknown.','We serve employed operations executives.',niche)).dimensions.audienceOverlap).toBe(0.4);});
test('partner own ARR cannot support customer financial-tier comparison',async()=>{const result=await run('Their customer segment does not clearly map to your500K–50M ARR founder target.','Our company ARR is10M. Our customers include operators and founders.');expect(result.dimensions.audienceOverlap).toBeNull();});
test('primarily describing a proposed customer benefit does not assert population composition',async()=>{expect((await run('Customer lead generation is primarily a proposed benefit, conditional on a relevant audience. Customer composition remains unknown.')).dimensions.audienceOverlap).toBe(0.4);});
test('negated ARR evidence cannot exempt a later AND population assertion',async()=>{expect((await run('We cannot establish customer ARR and customers are primarily operational-efficiency buyers rather than founders.')).dimensions.audienceOverlap).toBeNull();});
test('explicitly unknown customer distribution in a source does not support an asserted distribution',async()=>{expect((await run('Customers are primarily operational-efficiency buyers rather than founders.','Whether customers are primarily operational-efficiency buyers is unknown. Testimonials name a CFO.')).dimensions.audienceOverlap).toBeNull();});
test('a sourced distinct geographic requirement remains evaluable for an accepted role',async()=>{expect((await run('Operator customers only partially align with your founder-growth target because you require a US audience and all described customers are Canadian.','Our customers are Canadian operations executives.','Founders or operators in the US')).dimensions.audienceOverlap).toBe(0.4);});
test('invented separate requirement cannot excuse subgroup mismatch',async()=>{expect((await run('Operator customers only partially align with your founder-growth target because you require a US audience and all described customers are Canadian.','Our customers are Canadian operations executives.','Founders or operators worldwide')).dimensions.audienceOverlap).toBeNull();});
test('a denied source distribution cannot support the opposite asserted population',async()=>{expect((await run('Customers are primarily operational-efficiency buyers rather than founders.','Our customers are not primarily operational-efficiency buyers. Testimonials include operators and founders.')).dimensions.audienceOverlap).toBeNull();});
test('standard US/United States alias preserves a genuine separate source-grounded criterion',async()=>{expect((await run('Operator customers only partially align with your founder-growth target because you require a US audience and all described customers are Canadian.','Our customers are Canadian operations executives.','Founders or operators in the United States')).dimensions.audienceOverlap).toBe(0.4);});
