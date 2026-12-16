import {expect,test} from 'bun:test';
import {reviewAssetContent,assetContentIssues,ASSET_CONTENT_POLICY} from '../src/assetContentReview';
import {presentAssetEvidenceDocument,buildAssetEvidence,renderAssetEvidencePlan} from '../src/assetEvidence';
const sources=[{id:'intake',label:'Intake',content:'Our target is 137 new customers.'}];
const fact=buildAssetEvidence(sources)[0]!;
const rendered=renderAssetEvidencePlan(sources,{sections:[{heading:'Results',blocks:[{kind:'source',evidenceId:fact.id}]}],missingInputs:[]});
const input={assetType:'qbr' as const,sources,document:rendered.evidenceDocument,markdown:rendered.markdown};
test('reviews source-backed blocks in their section context and gates required inputs',async()=>{
 const review=await reviewAssetContent(input,{generateObject:async req=>{
  const data=JSON.parse(req.messages[0]!.content);
  expect(data.format).not.toHaveProperty('headings');
  expect(data.format.permittedHeadings).toContain('Results');
  expect(data).not.toHaveProperty('sources');
  expect(data).not.toHaveProperty('evidence');
  expect(data.blocks[0]).toMatchObject({heading:'Results',text:'Target is 137 new customers.'});
  expect(req.systemPrompt).toContain('Results/Progress must not present goals');
  expect(()=>req.validate({blocks:[],documentFindings:[],requiredInputs:[]})).toThrow('every block');
  expect(()=>req.validate({blocks:[{index:1,kind:"none",issue:null}],documentFindings:[],requiredInputs:[]})).toThrow('every block');
  return {object:req.validate({blocks:[{index:0,kind:'context',issue:'Move the customer target to Objectives.'}],documentFindings:[],requiredInputs:['Provide the review period and actual partnership results.']})};
 }});
 expect(assetContentIssues(review)).toEqual(['Move the customer target to Objectives.','Provide the review period and actual partnership results.']);
});
test('changed evidence fails before paid content review',async()=>{
 let calls=0;
 await expect(reviewAssetContent({...input,markdown:'changed'},{generateObject:async()=>{calls++;throw Error('must not call');}})).rejects.toThrow('source-backed');
 expect(calls).toBe(0);
});
test('policy rejects operative defaults and unconfirmed announcements even when proposed',()=>{
 expect(ASSET_CONTENT_POLICY).toContain('even when labeled Proposed');
 expect(ASSET_CONTENT_POLICY).toContain('not a collection of intake fields');
 expect(ASSET_CONTENT_POLICY).toContain('stale correction chatter');
 expect(ASSET_CONTENT_POLICY).toContain('Never ask the member to rewrite');
 expect(ASSET_CONTENT_POLICY).toContain('A member-provided confirmation is sufficient');
});

test('unselected intake history is not sent to the paid reviewer',async()=>{
 const largeSources=[...sources,{id:'unselected',label:'Old conversation',content:'UNSELECTED_PRIVATE_CONTEXT '.repeat(10000)}];
 const doc=renderAssetEvidencePlan(largeSources,{sections:[{heading:'Results',blocks:[{kind:'source',evidenceId:fact.id}]}],missingInputs:[]});
 await reviewAssetContent({...input,sources:largeSources,document:doc.evidenceDocument,markdown:doc.markdown},{generateObject:async req=>{
  expect(req.messages[0]!.content).not.toContain('UNSELECTED_PRIVATE_CONTEXT');
  expect(req.messages[0]!.content.length).toBeLessThan(5000);
  return {object:req.validate({blocks:[{index:0,kind:"none",issue:null}],documentFindings:[],requiredInputs:[]})};
 }});
});

test('legacy legal proposals remain blocked even if the reviewer approves them',async()=>{
 const doc=renderAssetEvidencePlan([],{sections:[{heading:'Termination',blocks:[{kind:'proposal',text:'Either party may terminate on 14 days notice.'}]}],missingInputs:[]});
 const result=await reviewAssetContent({assetType:'term_sheet',sources:[],document:doc.evidenceDocument,markdown:doc.markdown},{generateObject:async req=>({object:req.validate({blocks:[{index:0,kind:"none",issue:null}],documentFindings:[],requiredInputs:[]})})});
 expect(assetContentIssues(result)[0]).toContain('was not supplied as a source');
});
test('announcement paragraphs preserve cited evidence and readable prose without implying verification',()=>{
 const record=buildAssetEvidence(sources)[0]!;
 const doc=renderAssetEvidencePlan(sources,{sections:[{heading:'Announcement',blocks:[{kind:'statement',text:'The company targets 137 new customers.',evidenceIds:[record.id]}]}],missingInputs:[]});
 expect(doc.evidenceDocument.citations[0]?.text).toBe('Our target is 137 new customers.');
 expect(()=>renderAssetEvidencePlan(sources,{sections:[{heading:'Announcement',blocks:[{kind:'statement',text:'Unsupported.',evidenceIds:['invented']}]}],missingInputs:[]})).toThrow('Unknown');
 const display=presentAssetEvidenceDocument(sources,doc.markdown,doc.evidenceDocument,{assetType:'press_release'});
 expect(display.markdown).toContain('The company targets 137 new customers');
 expect(display.markdown).not.toContain('To confirm');
 expect(display.markdown).toContain('[1]');
});

test('sell-sheet review receives the same enablement purpose as composition',async()=>{
 const doc=renderAssetEvidencePlan(sources,{sections:[{heading:'Offer',blocks:[{kind:'source',evidenceId:fact.id}]}],missingInputs:[]});
 await reviewAssetContent({assetType:'sell_sheet',sources,document:doc.evidenceDocument,markdown:doc.markdown},{generateObject:async req=>{
  const payload=JSON.parse(req.messages[0]!.content);
  expect(payload.format.purpose).toContain('sales-enablement');
  expect(payload.format.purpose).toContain('not a pitch to recruit');
  expect(req.systemPrompt).toContain('Never request their removal merely to sound confident');
  return {object:req.validate({blocks:[{index:0,kind:"none",issue:null}],documentFindings:[],requiredInputs:[]})};
 }});
});

test('review receives revision scope and separates optional improvements from blocking defects',async()=>{
 const instructions='Commercial terms are intentionally omitted from this introductory draft.';
 const result=await reviewAssetContent({...input,instructions},{generateObject:async req=>{
 expect(JSON.parse(req.messages[0]!.content).revisionInstructions).toBe(instructions);
 return {object:req.validate({blocks:[{index:0,kind:"none",issue:null}],documentFindings:[],requiredInputs:[],suggestions:['A shorter heading could improve clarity.']})};
 }});
 expect(assetContentIssues(result)).toEqual([]);
 expect(result.suggestions).toHaveLength(1);
});

test('source-block review sees the exported phrasing and retains the original evidence',async()=>{
 const source=[{id:'intake',label:'Intake',content:'We sell workshops.'}];
 const record=buildAssetEvidence(source)[0]!;
 const doc=renderAssetEvidencePlan(source,{sections:[{heading:'Offer',blocks:[{kind:'source',evidenceId:record.id}]}],missingInputs:[]});
 await reviewAssetContent({assetType:'sell_sheet',sources:source,document:doc.evidenceDocument,markdown:doc.markdown},{generateObject:async req=>{
 const payload=JSON.parse(req.messages[0]!.content);
 expect(payload.blocks[0].text).toBe('Offer: workshops.');
 expect(payload.blocks[0].supportingEvidence[0].text).toBe('We sell workshops.');
 expect(payload.document).toContain('Offer: workshops');
 return {object:req.validate({blocks:[{index:0,kind:"none",issue:null}],documentFindings:[],requiredInputs:[]})};
 }});
});


test('quotation polish is a suggestion while real context and factual defects still block',async()=>{
 const result=await reviewAssetContent(input,{generateObject:async req=>({object:req.validate({blocks:[{index:0,kind:'style',issue:'Combine the quoted answers into third-person prose.'}],documentFindings:[{kind:'style',issue:'Use a more consistent voice.'},{kind:'context',issue:'Do not present a target as an achieved result.'}],requiredInputs:[]})})});
 expect(result.blocks[0]?.issue).toBeNull();
 expect(result.suggestions).toContain('Combine the quoted answers into third-person prose.');
 expect(assetContentIssues(result)).toEqual(['Do not present a target as an achieved result.']);
 const factual=await reviewAssetContent(input,{generateObject:async req=>({object:req.validate({blocks:[{index:0,kind:'factual',issue:'The claimed achievement is not established.'}],documentFindings:[],requiredInputs:[]})})});
 expect(assetContentIssues(factual)).toEqual(['The claimed achievement is not established.']);
});

test('a reported defect cannot be classified as none',async()=>{
 await expect(reviewAssetContent(input,{generateObject:async req=>({object:req.validate({blocks:[{index:0,kind:'none',issue:'Unclassified problem.'}],documentFindings:[],requiredInputs:[]})})})).rejects.toThrow('classify every reported defect');
});

test("proposal review sees only explicitly selected, unrestricted research excerpts", async () => {
 const selected = {id:"service",kind:"research",label:"Provider",content:"We compare two estimates."};
 const sources = [selected, { ...selected, id:"private",content:"PRIVATE" }, { ...selected,id:"restricted",evidenceSelection:[],content:"RESTRICTED" }, { ...selected,id:"background",kind:"intake",content:"INTAKE" }];
 const doc = renderAssetEvidencePlan(sources,{sections:[{heading:"Offer",blocks:[{kind:"proposal",text:"Try comparing your estimates."}]}],missingInputs:[]});
 for (const proposalSourceIds of [undefined, ["service","restricted","background"]]) {
  await reviewAssetContent({assetType:"one_pager",sources,proposalSourceIds,document:doc.evidenceDocument,markdown:doc.markdown},{generateObject:async req=>{
   const body = req.messages[0]!.content;
   expect(body).not.toMatch(/PRIVATE|RESTRICTED|INTAKE/u);
   expect(JSON.parse(body).proposalEvidence).toEqual(proposalSourceIds ? [{id:"service",label:"Provider",content:selected.content}] : undefined);
   return {object:req.validate({blocks:[{index:0,kind:"none",issue:null}],documentFindings:[],requiredInputs:[]})};
  }});
 }
});

import {compactReviewTokens,indexReviewEvidence} from "../src/assetContentReview";
test("short reviews opt in without truncating larger jobs or dropping indexed checks",async()=>{
  const blocks=Array.from({length:8},(_,i)=>({kind:"proposal",text:"Inspect part "+i}));
  const doc=renderAssetEvidencePlan(sources,{sections:[{heading:"Offer",blocks}],missingInputs:[]});
  for(const compactReview of [true,false]){
    const checked=await reviewAssetContent({...input,compactReview,markdown:doc.markdown,document:doc.evidenceDocument},{generateObject:async req=>{
      expect(req.maxTokens).toBe(compactReview?1280:4000);
      const good=blocks.map((_,index)=>({index,kind:"none",issue:null}));
      const wrap=(blocks:unknown[])=>({blocks,documentFindings:[],requiredInputs:[]});
      for(const invalid of [good.slice(1),[good[1],...good.slice(1)],[{index:0,kind:"none",issue:"Check access"},...good.slice(1)]])
        expect(()=>req.validate(wrap(invalid))).toThrow();
      const answer=wrap([{index:0,kind:"factual",issue:"Missing access"},...good.slice(1)]);
      return {object:req.validate({...answer,documentFindings:[{kind:"purpose",issue:"No decision"}],requiredInputs:["Confirm access"]})};
    }});
    expect(assetContentIssues(checked)).toEqual(["Missing access","No decision","Confirm access"]);
  }
  expect(compactReviewTokens("claims",blocks.map(b=>b.text))).toBe(1536);
  expect(compactReviewTokens("claims",["short"])).toBe(1024);
  for(const lines of [[],[" "],["a".repeat(501)],Array(10).fill("short")])
    expect(compactReviewTokens("claims",lines)).toBeUndefined();
});
test("evidence indices preserve the precise citation scope even for identical excerpts",()=>{
  const first={sourceId:"a",sourceExcerpt:"Q",sourceContext:"2023"};
  const groups=[[first,{...first,sourceId:"b"}],[],[{...first,sourceContext:"2025"},{...first}]];
  const {evidence,references}=indexReviewEvidence(groups);
  expect(evidence.length).toBe(3);
  expect(references.map(group=>group.map(i=>evidence[i]))).toEqual(groups);
});
