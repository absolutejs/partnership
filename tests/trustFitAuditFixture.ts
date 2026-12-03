export const passingChecks = () => ({
 partnerFacts: {supported:true,explanation:'Mock audit: cited partner facts supported.'},
 memberFacts: {supported:true,explanation:'Mock audit: no invented member facts.'},
 inference: {supported:true,explanation:'Mock audit: inference conditional.'},
 conditions: {supported:true,explanation:'Mock audit: prerequisites explicit and requested criteria relevant.'},
});

/** Adapt legacy test audit objects to the current selection-only provider contract. */
export const validateTrustFitFixture = (request: any, raw: any) => {
 if(request.toolName !== 'trust_fit_review')return request.validate(raw);
 const context=JSON.parse(request.messages[0].content);
 if(!context.assessmentSpans)return request.validate(raw);
 const selected=Object.fromEntries(Object.entries(raw).map(([field,value]:[string,any])=>[field,{
  ...value,
  claims:(value.claims??[]).map((claim:any)=>{
   if(claim.spanId)return claim;
   const span=context.assessmentSpans[field]?.find((candidate:any)=>candidate.text.includes(claim.quote)||claim.quote.includes(candidate.text));
   const {quote,evidenceQuote,...rest}=claim;
   return {...rest,spanId:span?.id??'invalid-span'};
  }),
 }]));
 return request.validate(selected);
};
