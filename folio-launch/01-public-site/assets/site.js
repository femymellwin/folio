/* Local interactions only. No analytics, cookies, provider calls or form submissions. */
const contact="support@fullecloud.com";
const campaign=new URLSearchParams(window.location.search);
const attribution=["utm_source","utm_medium","utm_campaign"].flatMap(key=>{
  const value=campaign.get(key);
  return value&&/^[a-zA-Z0-9_-]{1,64}$/.test(value)?[[key,value]]:[];
});
for(const link of document.querySelectorAll("a[data-demo]")){
  const url=new URL(link.href);
  for(const [key,value] of attribution)url.searchParams.set(key,value);
  link.href=url.href;
}
for(const link of document.querySelectorAll("a[data-access]")){
  const body=["Hello, I’d like to try Folio’s free early access.","","My role:","Tools I use (Jira / Azure DevOps / GitHub):","What I’d like help with:","","Please do not include work tokens, passwords or confidential tickets in this email."];
  if(attribution.length)body.push("","Referral: "+attribution.map(([key,value])=>key+"="+value).join("; "));
  link.href="mailto:"+contact+"?subject="+encodeURIComponent("Folio free early access")+"&body="+encodeURIComponent(body.join("\n"));
}
const copyButton=document.querySelector("[data-copy-email]");
copyButton?.addEventListener("click",async()=>{
  const status=document.querySelector("[data-copy-status]");
  try{await navigator.clipboard.writeText(contact);if(status)status.textContent="Email address copied.";}
  catch{if(status)status.textContent="Please copy the visible email address above.";}
});
