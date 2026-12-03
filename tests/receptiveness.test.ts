import {expect,test} from 'bun:test';
import {classifyRelationship,RECEPTIVENESS_RUBRIC,type PartnershipContext} from '../src/index';
test('discovery classification allows unknown rather than fabricating a percentage',async()=>{
 const ctx:PartnershipContext={generateObject:async request=>{expect(request.systemPrompt).toContain(RECEPTIVENESS_RUBRIC);expect(request.systemPrompt).not.toContain('Smaller, reachable companies score higher');return{object:request.validate!({officialName:'Unidentified',relationshipType:'adjacent',receptivenessScore:null,website:null})}}};
 expect((await classifyRelationship({company:{name:'Unidentified'},member:{}},ctx)).receptivenessScore).toBeNull();
});
