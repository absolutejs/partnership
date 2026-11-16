import { z } from "zod";
import { expect, test } from "bun:test";
import { ASSET_FORMATS } from "../src/assetFormats";
import { PARTNERSHIP_ASSET_TYPES, draftPartnershipAsset, editPartnershipAsset } from "../src/assets";
import { ASSET_PLAN_LIMITS, presentAssetEvidenceDocument } from "../src/assetEvidence";
const sources=[{id:'intake',label:'Intake',kind:'intake',content:'We sell workshops. We sold 41 tickets.'}];
for(const assetType of PARTNERSHIP_ASSET_TYPES){
 test(`${assetType} receives its own structure and preserves cited facts`,async()=>{
  const format=ASSET_FORMATS[assetType];
  const result=await draftPartnershipAsset({assetType,bounds:{markdownMin:1,markdownMax:10000,titleMin:1,titleMax:100},sources,profile:{},match:{}},{generateObject:async req=>{
   const payload=JSON.parse(req.messages[0]!.content);
   expect(payload.format).toEqual(format);
   expect(JSON.stringify(req.schema)).toContain(format.headings[0]);
   const block={kind:'source',evidenceId:'e1',use:'background'};
   const deduped=req.validate({sections:[{heading:format.headings[0],blocks:[block]},{heading:format.headings[0],blocks:[block]}],missingInputs:[]});
   expect(deduped.sections).toHaveLength(1);
   expect(deduped.sections[0].blocks).toHaveLength(1);
   const perSection=ASSET_PLAN_LIMITS.blocksPerSection;
   expect(payload.compositionBudget.targetTotalBlocks).toBe(format.maxBlocks);
   expect(payload.compositionBudget.targetSections).toBe(format.maxSections);
   expect(payload.compositionBudget.maxBlocksPerSection).toBe(perSection);
   expect(JSON.stringify(req.schema)).toContain('\"maxItems\":'+perSection);
   expect(()=>req.validate({sections:[{heading:format.headings[0],blocks:Array.from({length:perSection+1},()=>({kind:'proposal',text:'Consider a discovery conversation.'}))}],missingInputs:[]})).toThrow();
   return {object:req.validate({sections:[{heading:format.headings[0],blocks:[block]}],missingInputs:[]})};
  }});
  const display=presentAssetEvidenceDocument(sources,result.markdown,result.evidenceDocument,{assetType});
  expect(display.markdown).toContain(format.mode === 'email' ? 'We sell workshops' : 'Offer: workshops');
  expect(display.sources[0]!.excerpts).toEqual(['We sell workshops.']);
 });
}
test('editorial word targets preserve complete source content without truncating it',async()=>{
 const result = await draftPartnershipAsset({assetType:'outreach_email',bounds:{markdownMin:1,markdownMax:50000,titleMin:1,titleMax:100},sources:[{id:'long',label:'Intake',content:'Words '.repeat(250)+'.'}],match:{},profile:{}},{generateObject:async req=>({object:req.validate({sections:[{heading:'Opening',blocks:[{kind:'source',evidenceId:'e1',use:'background'}]}],missingInputs:[]})})});
 expect(result.evidenceDocument.citations[0]?.text).toBe('Words '.repeat(250)+'.');
});

test('legal generation delegates draft status to the renderer',()=>{
 for(const key of ['loi','mou','term_sheet'] as const)expect([...ASSET_FORMATS[key].headings]).not.toContain('Non-binding status');
});

test('legal construction cannot invent terms behind a proposed label',async()=>{
 for(const assetType of ['loi','mou','term_sheet'] as const){
 await expect(draftPartnershipAsset({assetType,bounds:{markdownMin:1,markdownMax:10000,titleMin:1,titleMax:100},sources,profile:{},match:{}},{generateObject:async req=>({object:req.validate({sections:[{heading:ASSET_FORMATS[assetType].headings[0],blocks:[{kind:'proposal',text:'Either party may terminate on 14 days notice.'}]}],missingInputs:[]})})})).rejects.toThrow();
 }
});
test('generation rejects semantic placement errors before rendering exact source records',async()=>{
 await draftPartnershipAsset({assetType:'qbr',bounds:{markdownMin:1,markdownMax:10000,titleMin:1,titleMax:100},sources,profile:{},match:{}},{generateObject:async req=>{
  const plan=(heading:string,use:string)=>({sections:[{heading,blocks:[{kind:'source',evidenceId:'e1',use}]}],missingInputs:[]});
  expect(()=>req.validate(plan('Results','objective'))).toThrow('achieved outcomes');
  expect(()=>req.validate(plan('Results','baseline'))).toThrow('achieved outcomes');
  expect(()=>req.validate(plan('Progress','background'))).toThrow('actual activity');
  expect(()=>req.validate(plan('Decision','superseded'))).toThrow('correction chatter');
  const accepted=req.validate(plan('Objectives','objective'));
  expect(accepted.sections[0]?.blocks[0]).not.toHaveProperty('use');
  return {object:accepted};
 }});
});

test('composition exposes expanded quotation costs without rejecting complete facts over an editorial target', async () => {
 await draftPartnershipAsset({assetType:'sell_sheet',bounds:{markdownMin:1,markdownMax:50000,titleMin:1,titleMax:100},sources:[{id:'facts',label:'Intake',content:'We sell workshops. '+ 'Detail '.repeat(310)+'.'}],match:{},profile:{}},{generateObject:async req=>{
  const payload=JSON.parse(req.messages[0]!.content);
  const records=payload.sources[0].records;
  expect(records[0].words).toBe(3);
  expect(records[1].words).toBeGreaterThan(300);
  expect(payload.compositionBudget.targetWords).toBeLessThan(300);
  expect(req.validate({sections:[{heading:'Offer',blocks:[{kind:'source',evidenceId:records[1].reference,use:'background'}]}],missingInputs:[]}).sections[0]?.blocks).toHaveLength(1);
  return {object:req.validate({sections:[{heading:'Offer',blocks:[{kind:'source',evidenceId:records[0].reference,use:'background'}]}],missingInputs:[]})};
 }});
});

test('non-legal sheets can compose concise cited prose without changing their evidence',async()=>{
 const result=await draftPartnershipAsset({assetType:'sell_sheet',bounds:{markdownMin:1,markdownMax:10000,titleMin:1,titleMax:100},sources,profile:{},match:{}},{generateObject:async req=>{
  expect(()=>req.validate({sections:[{heading:'Offer',blocks:[{kind:'statement',text:'Workshops are available.',evidenceIds:['invented']}]}],missingInputs:[]})).toThrow('Unknown statement source');
  return {object:req.validate({sections:[{heading:'Offer',blocks:[{kind:'statement',text:'Workshops are available.',evidenceIds:['e1']}]}],missingInputs:[]})};
 }});
 expect(result.evidenceDocument?.citations[0]?.text).toBe('We sell workshops.');
 expect(result.markdown).toContain('Workshops are available');
 await expect(draftPartnershipAsset({assetType:'term_sheet',bounds:{markdownMin:1,markdownMax:10000,titleMin:1,titleMax:100},sources,profile:{},match:{}},{generateObject:async req=>({object:req.validate({sections:[{heading:'Scope',blocks:[{kind:'statement',text:'Workshops are available.',evidenceIds:['e1']}]}],missingInputs:[]})})})).rejects.toThrow();
});

test('FAQ answers longer than 33 words and uneven sections retain all text and citations',async()=>{
 const text='Before agreeing to a workshop, the partner should confirm the intended audience, available dates, delivery location, accessibility requirements, and the responsibilities of each team. These are proposed preparation steps, not agreed commercial terms, and any unresolved details must be confirmed together.';
 expect(text.split(/\s+/).length).toBeGreaterThan(33);
 const result=await draftPartnershipAsset({assetType:'partnership_faq',bounds:{markdownMin:1,markdownMax:10000,titleMin:1,titleMax:100},sources,profile:{},match:{}},{generateObject:async req=>{
  const payload=JSON.parse(req.messages[0]!.content);
  expect(payload.compositionBudget).not.toHaveProperty('maxAuthoredBlockWords');
  const object={sections:[{heading:'Offer',blocks:[{kind:'statement',text:'We sell workshops.',evidenceIds:['e1']},...Array.from({length:4},()=>({kind:'proposal',text}))]},{heading:'Next steps',blocks:[{kind:'question',text:'Who will confirm the details?'}]}],missingInputs:[]};
  const providerValidated = z.fromJSONSchema(req.schema).parse(object);
  return {object:req.validate(providerValidated)};
 }});
 expect(result.evidenceDocument.plan.sections[0]?.blocks).toHaveLength(5);
 expect(result.markdown.replaceAll("\\.", ".")).toContain(text);
 expect(result.evidenceDocument.citations[0]?.text).toBe('We sell workshops.');
});

for(const assetType of ['sell_sheet','enablement_guide','pitch_deck'] as const) test(`${assetType} accepts longer complete answers within the document budget`,async()=>{
 const text='Consider holding an introductory discussion to identify the intended audience, agree on the questions that need answers, establish responsibilities for gathering supporting information, and determine whether a subsequent planning session would help both teams evaluate the proposed opportunity.';
 const result=await draftPartnershipAsset({assetType,bounds:{markdownMin:1,markdownMax:10000,titleMin:1,titleMax:100},sources,profile:{},match:{}},{generateObject:async req=>({object:req.validate({sections:[{heading:ASSET_FORMATS[assetType].headings[0],blocks:[{kind:'proposal',text}]}],missingInputs:[]})})});
 expect(result.markdown.replaceAll("\\.", ".")).toContain(text);
});

test('bounded repairs preserve every untouched block and its exact citations',async()=>{
 const input={assetType:'sell_sheet' as const,bounds:{markdownMin:1,markdownMax:10000,titleMin:1,titleMax:100},sources,profile:{},match:{}};
 const original=await draftPartnershipAsset(input,{generateObject:async req=>({object:req.validate({sections:[
 {heading:'Offer',blocks:[{kind:'statement',text:'We sell workshops.',evidenceIds:['e1']}]},
 {heading:'Audience',blocks:[{kind:'statement',text:'Everyone buys workshops.',evidenceIds:['e1']}]},
 {heading:'Talking points',blocks:[{kind:'source',evidenceId:'e2',use:'past_result'}]},
 ],missingInputs:[]})})});
 const result=await editPartnershipAsset({...input,currentMarkdown:original.markdown,currentTitle:original.title,currentEvidenceDocument:original.evidenceDocument,instructions:'Correct the unsupported audience.'},{generateObject:async req=>{
 const patch={replacements:[{index:1,blocks:[{kind:'statement',text:'Workshop customers.',evidenceIds:['e1']}]}],additionalSections:[],missingInputs:[]};
 expect(JSON.parse(req.messages[0]!.content).current.blocks).toHaveLength(3);
 expect(req.maxTokens).toBe(2200);
 expect(()=>req.validate({...patch,replacements:[...patch.replacements,...patch.replacements]})).toThrow('only once');
 expect(()=>req.validate({...patch,replacements:[{...patch.replacements[0],index:99}]})).toThrow();
 expect(()=>req.validate({...patch,replacements:[{index:1,blocks:[{kind:'statement',text:'Unsupported.',evidenceIds:['invented']}]}]})).toThrow('Unknown statement source');
 return {object:req.validate(patch)};
 }});
 expect(result.evidenceDocument.plan.sections[0]).toEqual(original.evidenceDocument.plan.sections[0]);
 expect(result.evidenceDocument.plan.sections[2]).toEqual(original.evidenceDocument.plan.sections[2]);
 expect(result.evidenceDocument.citations).toEqual(original.evidenceDocument.citations);
 expect(result.markdown).not.toContain('Everyone');
 await expect(editPartnershipAsset({...input,currentMarkdown:original.markdown+'changed',currentTitle:original.title,currentEvidenceDocument:original.evidenceDocument,instructions:'Edit'}, {generateObject:async()=>{throw Error('Provider must not run');}})).rejects.not.toThrow('Provider must not run');
});

test('bounded repairs cannot carry proposal blocks into a legal document',async()=>{
 const input={assetType:'proposal' as const,bounds:{markdownMin:1,markdownMax:10000,titleMin:1,titleMax:100},sources,profile:{},match:{}};
 const original=await draftPartnershipAsset(input,{generateObject:async req=>({object:req.validate({sections:[{heading:'Scope',blocks:[{kind:'proposal',text:'Consider a workshop pilot.'}]}],missingInputs:[]})})});
 await expect(editPartnershipAsset({...input,assetType:'term_sheet',currentMarkdown:original.markdown,currentTitle:original.title,currentEvidenceDocument:original.evidenceDocument,instructions:'Keep the scope.'},{generateObject:async req=>({object:req.validate({replacements:[],additionalSections:[],missingInputs:[]})})})).rejects.toThrow('Legal documents may contain only');
});

test('rejected factual blocks can require exact evidence while preserving other content',async()=>{
 const input={assetType:'sell_sheet' as const,bounds:{markdownMin:1,markdownMax:10000,titleMin:1,titleMax:100},sources,profile:{},match:{}};
 const original=await draftPartnershipAsset(input,{generateObject:async req=>({object:req.validate({sections:[{heading:'Offer',blocks:[{kind:'statement',text:'Guaranteed workshop results.',evidenceIds:['e1']}]}],missingInputs:[]})})});
 const result=await editPartnershipAsset({...input,currentMarkdown:original.markdown,currentTitle:original.title,currentEvidenceDocument:original.evidenceDocument,sourceOnlyBlockIndexes:[0],instructions:'Correct the unsupported promise.'},{generateObject:async req=>{
 const patch=(blocks:unknown[])=>({replacements:[{index:0,blocks}],additionalSections:[],missingInputs:[]});
 expect(()=>req.validate(patch([{kind:'statement',text:'Different guaranteed results.',evidenceIds:['e1']}]))).toThrow('complete source references');
 expect(()=>req.validate(patch([{kind:'proposal',text:'We guarantee workshop results.'}]))).toThrow('complete source references');
 expect(JSON.parse(req.messages[0]!.content).current.blocks[0].sourceOnly).toBe(true);
 return {object:req.validate(patch([{kind:'source',evidenceId:'e1',use:'background'}]))};
 }});
 expect(result.evidenceDocument.plan.sections[0]?.blocks[0]?.kind).toBe('source');
 expect(result.evidenceDocument.citations[0]?.text).toBe('We sell workshops.');
});


test('source fallback expands rejected blocks without discarding verified content at the document cap',async()=>{
 const input={assetType:'sell_sheet' as const,bounds:{markdownMin:1,markdownMax:10000,titleMin:1,titleMax:100},sources,profile:{},match:{}};
 const section=(heading:string)=>({heading,blocks:[{kind:'statement',text:'We sell workshops.',evidenceIds:['e1']},{kind:'statement',text:'We sold tickets.',evidenceIds:['e2']}]});
 const original=await draftPartnershipAsset(input,{generateObject:async req=>({object:req.validate({sections:[section('Offer')],missingInputs:[]})})});
 const patch={replacements:[{index:0,blocks:[{kind:'source',evidenceId:'e1',use:'background'},{kind:'source',evidenceId:'e2',use:'past_result'}]}],additionalSections:[],missingInputs:[]};
 const edit=(draft:typeof original)=>editPartnershipAsset({...input,currentMarkdown:draft.markdown,currentTitle:draft.title,currentEvidenceDocument:draft.evidenceDocument,sourceOnlyBlockIndexes:[0],instructions:'Use the exact sources.'},{generateObject:async req=>({object:req.validate(patch)})});
 const repaired=await edit(original);
 expect(repaired.evidenceDocument.plan.sections[0]?.blocks).toHaveLength(3);
 expect(repaired.evidenceDocument.plan.sections[0]?.blocks[2]).toEqual(original.evidenceDocument.plan.sections[0]?.blocks[1]);
 const full=await draftPartnershipAsset(input,{generateObject:async req=>({object:req.validate({sections:ASSET_FORMATS.sell_sheet.headings.slice(0,6).map(section),missingInputs:[]})})});
 const expanded=await edit(full);
 expect(expanded.evidenceDocument.plan.sections.flatMap(section=>section.blocks)).toHaveLength(13);
 expect(expanded.evidenceDocument.plan.sections.slice(1)).toEqual(full.evidenceDocument.plan.sections.slice(1));
 const expandedWithoutSpecialCase = await editPartnershipAsset({...input,currentMarkdown:full.markdown,currentTitle:full.title,currentEvidenceDocument:full.evidenceDocument,instructions:'Add prose.'},{generateObject:async req=>({object:req.validate(patch)})});
 expect(expandedWithoutSpecialCase.evidenceDocument.plan.sections.flatMap(section=>section.blocks)).toHaveLength(13);
});


test('bounded prose repair uses remaining document words instead of the initial per-block allocation',async()=>{
 const input={assetType:'sell_sheet' as const,bounds:{markdownMin:1,markdownMax:10000,titleMin:1,titleMax:100},sources,profile:{},match:{}};
 const original=await draftPartnershipAsset(input,{generateObject:async req=>({object:req.validate({sections:[{heading:'Offer',blocks:[{kind:'statement',text:'We sell workshops.',evidenceIds:['e1']},{kind:'statement',text:'We sold 41 tickets.',evidenceIds:['e2']}]}],missingInputs:[]})})});
 const text="On exclusivity: Lantern Harbor does not grant exclusivity. Lantern Harbor's intended direction is to build a repeatable cohost network with regional partners over the next twelve months.";
 const result=await editPartnershipAsset({...input,currentMarkdown:original.markdown,currentTitle:original.title,currentEvidenceDocument:original.evidenceDocument,instructions:'Correct the wording.'},{generateObject:async req=>{
 const patch=(value:string)=>({replacements:[{index:0,blocks:[{kind:'statement',text:value,evidenceIds:['e1']}]}],additionalSections:[],missingInputs:[]});
 expect(req.validate(patch(Array(300).fill('one').join(' '))).sections[0]?.blocks[0]).toMatchObject({text:Array(300).fill('one').join(' ')});
 return {object:req.validate(patch(text))};
 }});
 expect(result.evidenceDocument.plan.sections[0]?.blocks[0]).toMatchObject({kind:'statement',text});
 expect(result.evidenceDocument.plan.sections[0]?.blocks[1]).toEqual(original.evidenceDocument.plan.sections[0]?.blocks[1]);
});


test('citation metadata does not consume the content allowance but explicit storage limits still hold',async()=>{
 const longSources=[{id:'intake',label:'Recorded company intake '.repeat(80),kind:'intake',content:'We sell workshops.'}];
 const run=(bounds:{markdownMax:number;serializedMarkdownMax?:number})=>draftPartnershipAsset({assetType:'partnership_faq',bounds:{markdownMin:1,titleMin:1,titleMax:100,...bounds},sources:longSources,profile:{},match:{}},{generateObject:async req=>({object:req.validate({sections:[{heading:'Offer',blocks:[{kind:'statement',text:'We sell workshops.',evidenceIds:['e1']}]}],missingInputs:[]})})});
 const result=await run({markdownMax:100});
 expect(result.markdown.length).toBeGreaterThan(100);
 expect(result.evidenceDocument.citations[0]?.sourceLabel).toBe(longSources[0]!.label);
 await expect(run({markdownMax:10})).rejects.toThrow('content limit is 10');
 await expect(run({markdownMax:100,serializedMarkdownMax:100})).rejects.toThrow('host storage limit is 100');
});

test('source-only recovery may expand a section past twelve physical blocks',async()=>{
 const input={assetType:'partnership_faq' as const,bounds:{markdownMin:1,markdownMax:8000,titleMin:1,titleMax:100},sources,profile:{},match:{}};
 const original=await draftPartnershipAsset(input,{generateObject:async req=>({object:req.validate({sections:[{heading:'Offer',blocks:Array.from({length:12},()=>({kind:'statement',text:'We sell workshops.',evidenceIds:['e1']}))}],missingInputs:[]})})});
 const result=await editPartnershipAsset({...input,currentMarkdown:original.markdown,currentTitle:original.title,currentEvidenceDocument:original.evidenceDocument,sourceOnlyBlockIndexes:[0],instructions:'Correct only the rejected block.'},{generateObject:async req=>({object:req.validate({replacements:[{index:0,blocks:[{kind:'source',evidenceId:'e1',use:'background'},{kind:'source',evidenceId:'e2',use:'past_result'}]}],additionalSections:[],missingInputs:[]})})});
 expect(result.evidenceDocument.plan.sections[0]!.blocks).toHaveLength(13);
 expect(result.evidenceDocument.plan.sections[0]!.blocks.slice(2)).toEqual(original.evidenceDocument.plan.sections[0]!.blocks.slice(1));
});


test('an eight-thousand-character FAQ allowance is not exhausted by generated references',async()=>{
 const text=Array(33).fill('workshop').join(' ')+'.';
 const headings=['Offer','Audience','Roles and responsibilities','Commercial terms','Resources','Next steps'];
 const result=await draftPartnershipAsset({assetType:'partnership_faq',bounds:{markdownMin:1,markdownMax:8000,titleMin:1,titleMax:100},sources:[{id:'source',label:'Recorded partnership intake and business background with source attribution',content:text}],profile:{},match:{}},{generateObject:async req=>({object:req.validate({sections:headings.map(heading=>({heading,blocks:Array.from({length:4},()=>({kind:'statement',text,evidenceIds:['e1']}))})),missingInputs:[]})})});
 expect(result.markdown.length).toBeGreaterThan(8000);
 expect(result.evidenceDocument.plan.sections.flatMap(section=>section.blocks)).toHaveLength(24);
});

test('a complete deal memo may exceed 24 total blocks and 700 words without losing content', async () => {
 const text = Array(30).fill('workshop').join(' ') + '.';
 const result = await draftPartnershipAsset({assetType:'deal_memo',bounds:{markdownMin:1,markdownMax:8000,titleMin:1,titleMax:100},sources:[{id:'intake',label:'Intake',content:text}],profile:{},match:{}},{generateObject:async req=>{
  const plan={sections:['Recommendation','Offer','Opportunity','Next steps'].map(heading=>({heading,blocks:Array.from({length:7},()=>({kind:'statement',text,evidenceIds:['e1']}))})),missingInputs:[]};
  const contract=z.fromJSONSchema(req.schema).parse(plan);
  return {object:req.validate(contract)};
 }});
 expect(result.evidenceDocument.plan.sections.flatMap(section=>section.blocks)).toHaveLength(28);
 expect(result.evidenceDocument.plan.sections.flatMap(section=>section.blocks).every(block=>block.kind==='statement'&&block.text===text)).toBe(true);
 expect(result.evidenceDocument.citations[0]?.text).toBe(text);
});

test('section targets are guidance while shared structural and host storage limits still hold', async () => {
 await draftPartnershipAsset({assetType:'deal_memo',bounds:{markdownMin:1,markdownMax:8000,titleMin:1,titleMax:100},sources,profile:{},match:{}},{generateObject:async req=>{
  const section={heading:'Offer',blocks:[{kind:'statement',text:'We sell workshops.',evidenceIds:['e1']}]};
  const plan={sections:Array.from({length:9},()=>section),missingInputs:[]};
  expect(z.fromJSONSchema(req.schema).parse(plan)).toBeDefined();
  expect(()=>req.validate({...plan,sections:Array.from({length:ASSET_PLAN_LIMITS.sections+1},()=>section)})).toThrow();
  expect(()=>req.validate({...plan,sections:[{...section,blocks:[{kind:'statement',text:'A factual assertion.',evidenceIds:['missing']}]}]})).toThrow('Unknown statement source');
  return {object:req.validate(plan)};
 }});
});
